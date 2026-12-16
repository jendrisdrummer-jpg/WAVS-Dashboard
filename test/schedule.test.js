import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Schedule, ymd } from '../server/schedule.js';
import { Runtime } from '../server/runtime.js';
import { normalizeSettings } from '../server/orgs.js';

const withSchedule = (fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-sched-'));
  try { return fn(new Schedule(dir), dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};
const at = (s) => new Date(s).getTime();

test('schedule: an event with several services; the next one goes live before it starts', () => withSchedule((sc, dir) => {
  // (Dates far ahead: a service added after its start time waits for Go live.)
  const ev = sc.addEvent({ name: 'Spring Conference' });
  const a = sc.addService({ name: 'Fri 7pm Opening', start: '2036-05-01T19:00', eventId: ev.id, mics: { 'rx.1': { personId: 'p1' } } });
  const b = sc.addService({ name: 'Sat 9am Session 2', start: '2036-05-02T09:00', eventId: ev.id });
  const c = sc.addService({ name: 'Sat 11am Session 3', start: '2036-05-02T11:00', eventId: ev.id });
  assert.throws(() => sc.addService({ name: 'x', start: 'tomorrow' }), /date and start time/);

  // Nothing live: the first one goes live 90 minutes before it starts.
  assert.equal(sc.due(at('2036-05-01T17:00')), null);
  assert.equal(sc.due(at('2036-05-01T17:31'))?.id, a.id);
  sc.setLive(a.id);
  assert.equal(sc.next().id, b.id);

  // Saturday 7:31: 90 minutes before Session 2, and the opening night is long over.
  assert.equal(sc.due(at('2036-05-02T07:31'), at('2036-05-01T20:30'))?.id, b.id);
  sc.setLive(b.id);
  assert.equal(sc.get(a.id).state, 'done');

  // Back-to-back: Session 2 is still running (planned to end 10:40), so Session 3 waits for it…
  assert.equal(sc.due(at('2036-05-02T09:45'), at('2036-05-02T10:40')), null);
  // …but never later than 15 minutes before Session 3 starts.
  assert.equal(sc.due(at('2036-05-02T10:45'), at('2036-05-02T11:30'))?.id, c.id);

  sc.setOptions({ auto: false });
  assert.equal(sc.due(at('2036-05-02T10:59')), null);

  // Saved to disk.
  assert.equal(new Schedule(dir).data.services.length, 3);
}));

test('schedule: changes made while live are kept with the service; duplicating copies mics', () => withSchedule((sc) => {
  const s = sc.addService({ name: 'Sunday', start: '2026-05-03T09:00', plan: { source: 'manual', text: '5:00 Welcome' }, mics: { 'rx.1': { personId: 'p1' } } });
  sc.setLive(s.id);
  sc.syncLive({ mics: { 'rx.1': { personId: 'p2', note: 'spare battery' } } });
  assert.deepEqual(sc.get(s.id).mics, { 'rx.1': { personId: 'p2', note: 'spare battery' } });
  const copy = sc.duplicate(s.id, { start: '2026-05-10T09:00' });
  assert.equal(copy.state, 'planned');
  assert.deepEqual(copy.mics, sc.get(s.id).mics);
  assert.equal(copy.plan.text, '5:00 Welcome');
}));

test('schedule: weekly and every-other-week templates fill the weeks ahead', () => withSchedule((sc) => {
  const now = new Date('2026-05-04T12:00'); // a Monday
  const t = sc.saveTemplate({ name: 'Sunday 9:00', weekday: 0, time: '09:00', every: 1, from: '2026-05-04', weeksAhead: 4, mics: { 'rx.1': { personId: 'p1' } } });
  sc.materialize({ now });
  let sundays = sc.data.services.filter((s) => s.templateId === t.id).map((s) => s.start).sort();
  assert.deepEqual(Schedule.dates(t, now), ['2026-05-10', '2026-05-17', '2026-05-24', '2026-05-31']);
  assert.ok(sundays.includes('2026-05-10T09:00'));

  // Change one week by hand; then change the template: the hand-changed one stays as it is.
  const may17 = sc.data.services.find((s) => s.start === '2026-05-17T09:00');
  sc.updateService(may17.id, { name: 'Baptism Sunday' });
  sc.saveTemplate({ ...t, id: t.id, time: '10:00', from: '2026-05-04', weeksAhead: 4 });
  sc.materialize({ now });
  assert.equal(sc.get(may17.id).name, 'Baptism Sunday');
  assert.equal(sc.get(may17.id).start, '2026-05-17T09:00');
  sundays = sc.data.services.filter((s) => s.templateId === t.id && !s.edited).map((s) => s.start.slice(11));
  assert.ok(sundays.length && sundays.every((x) => x === '10:00'));

  // Deleting one week doesn't bring it back.
  const may24 = sc.data.services.find((s) => s.start.startsWith('2026-05-24'));
  sc.removeService(may24.id);
  sc.materialize({ now });
  assert.ok(!sc.data.services.some((s) => s.start.startsWith('2026-05-24')));

  // Every other week, counted from the first Sunday on/after "from".
  const t2 = sc.saveTemplate({ name: 'Youth', weekday: 3, time: '19:00', every: 2, from: '2026-05-04', weeksAhead: 5 });
  assert.deepEqual(Schedule.dates(t2, now), ['2026-05-06', '2026-05-20', '2026-06-03']);

  // Removing the template drops its untouched upcoming services, keeps the changed one.
  sc.removeTemplate(t.id, { now });
  assert.ok(sc.get(may17.id));
  assert.equal(sc.data.services.filter((s) => s.name === 'Sunday 9:00').length, 0);
  assert.equal(ymd(new Date('2026-05-04T23:59')), '2026-05-04');
}));

test('schedule: undo going live puts the previous service back; the undone one waits to be started by hand', () => withSchedule((sc) => {
  const a = sc.addService({ name: 'Session 1', start: '2026-05-02T09:00' });
  const b = sc.addService({ name: 'Session 2', start: '2026-05-02T11:00' });
  sc.setLive(a.id, { undo: { greenroom: 'before-a' } });
  sc.setLive(b.id, { undo: { greenroom: 'before-b' } });
  assert.ok(sc.canUndo());
  assert.equal(sc.view().undo, undefined); // the saved state isn't sent to browsers

  const u = sc.undoLive();
  assert.equal(u.greenroom, 'before-b');
  assert.equal(sc.data.liveId, a.id);
  assert.equal(sc.get(a.id).state, 'live');
  assert.equal(sc.get(a.id).endedAt, undefined);
  assert.equal(sc.get(b.id).state, 'planned');
  assert.ok(sc.canUndo()); // one more step back (before Session 1) is still there; see below

  // It won't go live by itself again, but Next service still goes to it.
  assert.equal(sc.due(at('2026-05-02T10:59'), at('2026-05-02T10:00')), null);
  assert.equal(sc.next().id, b.id);
  sc.setLive(b.id);
  assert.equal(sc.get(b.id).noAuto, undefined);

  // End: done, nothing live, no undo.
  sc.endLive();
  assert.equal(sc.data.liveId, null);
  assert.equal(sc.get(b.id).state, 'done');
  assert.ok(!sc.canUndo());
  assert.throws(() => sc.endLive(), /No service is live/);
}));

test('schedule: End service and Clear can be undone', () => withSchedule((sc) => {
  const a = sc.addService({ name: 'Session 1', start: '2026-05-02T09:00' });
  sc.setLive(a.id);
  sc.endLive({ undo: { greenroom: 'during-a' } });
  assert.ok(sc.canUndo());
  assert.equal(sc.undoLive().greenroom, 'during-a');
  assert.equal(sc.data.liveId, a.id);
  assert.equal(sc.get(a.id).state, 'live');

  sc.endLive();
  sc.data.undo = { greenroom: 'old plan', serviceId: null, cleared: true };
  assert.ok(sc.canUndo());
  assert.equal(sc.undoLive().greenroom, 'old plan');
  assert.equal(sc.data.liveId, null);
  assert.ok(!sc.canUndo());
}));

// Local "YYYY-MM-DDTHH:MM" for a time relative to now.
const local = (ms) => { const d = new Date(Date.now() + ms); return `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const H = 3600 * 1000;

test('schedule: moving one week of a repeating service to another day leaves no copy behind', () => withSchedule((sc) => {
  const now = new Date('2026-12-15T12:00');
  const t = sc.saveTemplate({ name: 'Sunday 9', weekday: 0, time: '09:00', from: '2026-12-15', weeksAhead: 4 });
  sc.materialize({ now });
  const dec27 = sc.data.services.find((s) => s.start === '2026-12-27T09:00');
  sc.updateService(dec27.id, { start: '2026-12-26T18:00' });
  sc.saveTemplate({ ...t, id: t.id, name: 'Sunday 9am' });
  sc.materialize({ now });
  assert.deepEqual(sc.data.services.filter((s) => s.start.startsWith('2026-12-2')).map((s) => s.start).sort(), ['2026-12-20T09:00', '2026-12-26T18:00']);
  // A change of time on the same day isn't a skip.
  const jan3 = sc.data.services.find((s) => s.start === '2027-01-03T09:00');
  sc.updateService(jan3.id, { start: '2027-01-03T10:00' });
  assert.ok(!sc.data.templates[0].skip.includes('2027-01-03'));
}));

test('schedule: "Repeat weekly" on a service makes it the first week, not a second copy', () => withSchedule((sc) => {
  const start = local(48 * H).slice(0, 10) + 'T19:00';
  const s = sc.addService({ name: 'Thursday Night', start, mics: { 'rx.1': { personId: 'p1' } } });
  const t = sc.saveTemplate({ name: 'Thursday Night', weekday: new Date(start).getDay(), time: '19:30', from: start.slice(0, 10), weeksAhead: 4, fromServiceId: s.id });
  const that = sc.data.services.filter((x) => x.start.startsWith(start.slice(0, 10)));
  assert.equal(that.length, 1);
  assert.equal(that[0].id, s.id);
  assert.equal(that[0].templateId, t.id);
  assert.equal(that[0].start, `${start.slice(0, 10)}T19:30`, 'follows what was set in the repeat dialog');
  // A different weekday: the service is left as it is.
  const s2 = sc.addService({ name: 'Other', start });
  sc.saveTemplate({ name: 'Other', weekday: (new Date(start).getDay() + 1) % 7, time: '19:00', weeksAhead: 2, fromServiceId: s2.id });
  assert.equal(sc.get(s2.id).templateId, null);
}));

test('schedule: a service added after its start time does not take over by itself', () => withSchedule((sc) => {
  const past = local(-2 * H);
  const s = sc.addService({ name: 'Already started', start: past });
  assert.ok(s.noAuto);
  assert.equal(sc.due(), null);
  assert.equal(sc.next().id, s.id, 'Next service can still go to it');
  // A duplicate moved to a future time goes live by itself again.
  const copy = sc.duplicate(s.id);
  assert.ok(copy.noAuto);
  sc.updateService(copy.id, { start: local(30 * 60000) });
  assert.equal(sc.get(copy.id).noAuto, undefined);
  assert.equal(sc.due()?.id, copy.id);

  // A repeating service made today after today's time: today's copy waits for Go live.
  const now = new Date();
  sc.saveTemplate({ name: 'Prayer', weekday: now.getDay(), time: past.slice(11), weeksAhead: 2 });
  const today = sc.data.services.find((x) => x.name === 'Prayer' && x.start === past);
  assert.ok(today?.noAuto);
  assert.equal(sc.due()?.id, copy.id);
}));

test('schedule: going live on a service months ahead keeps the history and can be undone', () => withSchedule((sc) => {
  const old = sc.addService({ name: 'Last week', start: local(-7 * 24 * H) });
  sc.setLive(old.id);
  const cur = sc.addService({ name: 'Edit Race', start: local(H) });
  sc.setLive(cur.id, { undo: { greenroom: 'x' } });
  const easter = sc.addService({ name: 'Easter', start: local(100 * 24 * H) });
  sc.setLive(easter.id, { undo: { greenroom: 'during edit race' } });
  assert.ok(sc.get(old.id), 'done services from the last two months stay');
  assert.equal(sc.undoLive().greenroom, 'during edit race');
  assert.equal(sc.data.liveId, cur.id);
  assert.equal(sc.get(cur.id).state, 'live');

  // Very old ones still go when something goes live.
  sc.data.services.push({ id: 'ancient', name: 'Ancient', start: '2020-01-05T09:00', state: 'done' });
  sc.setLive(easter.id);
  assert.equal(sc.get('ancient'), undefined);
}));

test('schedule: after End service, the next one going live right away can be undone, then the End too', () => withSchedule((sc) => {
  const b = sc.addService({ name: 'B', start: local(-30 * 60000) });
  const c = sc.addService({ name: 'C', start: local(70 * 60000) });
  sc.setLive(b.id);
  sc.endLive({ undo: { greenroom: 'during B' } });
  assert.equal(sc.due()?.id, c.id);
  sc.setLive(c.id, { undo: { greenroom: 'after End' } });
  assert.equal(sc.get(b.id).state, 'done');
  assert.equal(sc.undoLive().greenroom, 'after End');
  assert.equal(sc.data.liveId, null);
  assert.equal(sc.get(c.id).state, 'planned');
  assert.ok(sc.canUndo(), 'the End can still be undone');
  assert.equal(sc.undoLive().greenroom, 'during B');
  assert.equal(sc.data.liveId, b.id);
  assert.ok(!sc.canUndo());
}));

test('schedule: an End service from hours ago is not kept for Undo when the next one goes live', () => withSchedule((sc) => {
  const b = sc.addService({ name: 'Yesterday', start: local(-26 * H) });
  const c = sc.addService({ name: 'Today', start: local(30 * 60000) });
  sc.setLive(b.id);
  sc.endLive({ undo: { greenroom: 'yesterday' } });
  sc.data.undo.at = new Date(Date.now() - 20 * H).toISOString();
  sc.setLive(c.id, { undo: { greenroom: 'before today' } });
  assert.equal(sc.undoLive().greenroom, 'before today');
  assert.ok(!sc.canUndo(), 'yesterday\'s End is not offered');
  assert.equal(sc.get(b.id).state, 'done');
}));

test('schedule: moving an undone service to a later time keeps it from going live by itself', () => withSchedule((sc) => {
  const s = sc.addService({ name: 'Soon', start: local(30 * 60000) });
  sc.setLive(s.id, { undo: { greenroom: 'x' } });
  sc.undoLive();
  assert.equal(sc.get(s.id).noAuto, true);
  sc.updateService(s.id, { start: local(45 * 60000) });
  assert.equal(sc.get(s.id).noAuto, true);
  assert.equal(sc.due(), null);
  // Moved to before now and back again: still the Undo's, not lifted.
  sc.updateService(s.id, { start: local(-H) });
  sc.updateService(s.id, { start: local(H) });
  assert.equal(sc.get(s.id).noAuto, true);
}));

test('schedule: Next service says which one it is for, so a double tap does not skip one', () => withSchedule((sc) => {
  const a = sc.addService({ name: 'Live', start: local(-10 * 60000) });
  const s1 = sc.addService({ name: 'Session 1', start: local(H) });
  sc.addService({ name: 'Session 2', start: local(2 * H) });
  sc.setLive(a.id);
  assert.equal(sc.nextFor(s1.id).id, s1.id);
  sc.setLive(s1.id);
  assert.throws(() => sc.nextFor(s1.id), /moved on: Session 1 is live/);
  assert.equal(sc.nextFor().name, 'Session 2', 'without an id (older pages) it still works');
}));

test('schedule: Up next names the one that goes live by itself', () => withSchedule((sc) => {
  const undone = sc.addService({ name: 'Undone', start: local(H) });
  const later = sc.addService({ name: 'Later', start: local(5 * H) });
  sc.setLive(undone.id, { undo: { greenroom: 'x' } });
  sc.undoLive();
  sc.due();
  const v = sc.view();
  assert.equal(v.nextId, undone.id);
  assert.equal(v.autoNextId, later.id);
}));

const withRuntime = (fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-sched-rt-'));
  const rt = new Runtime({ orgId: 'o', place: dir, settings: normalizeSettings({ mics: { receivers: [{ id: 'rx', name: 'RX', type: 'simulator', channels: 2 }] } }) });
  try { return fn(rt); } finally { rt.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
};

test('schedule: End service, the next one goes live by itself right away, Undo twice brings the ended one back', () => withRuntime((rt) => {
  const joe = rt.store.addPerson({ name: 'Joe' });
  const b = rt.schedule.addService({ name: 'B', start: local(-30 * 60000), mics: { 'rx.1': { personId: joe.id } } });
  const c = rt.schedule.addService({ name: 'C', start: local(70 * 60000) });
  rt.goLive(b.id);
  rt.store.assign('rx.1', { status: 'on-stage' });
  // As POST /api/schedule/end does.
  rt.clearLive({ end: true });
  rt.checkSchedule();
  assert.equal(rt.schedule.data.liveId, c.id);
  rt.undoLive();
  assert.equal(rt.schedule.data.liveId, null);
  assert.ok(rt.schedule.canUndo());
  rt.undoLive();
  assert.equal(rt.schedule.data.liveId, b.id);
  assert.equal(rt.store.data.service.name, 'B');
  assert.deepEqual([rt.store.data.assignments['rx.1'].personId, rt.store.data.assignments['rx.1'].status], [joe.id, 'on-stage']);
}));

test('schedule: editing only the notes of the live service keeps the green room as the crew left it', () => withRuntime((rt) => {
  const alice = rt.store.addPerson({ name: 'Alice' });
  const bob = rt.store.addPerson({ name: 'Bob' });
  const s = rt.schedule.addService({ name: 'Edit Race', start: local(H), mics: { 'rx.1': { personId: alice.id } } });
  rt.goLive(s.id);
  rt.store.assign('rx.1', { personId: bob.id });
  rt.store.assign('rx.1', { status: 'on-stage' });
  rt.schedule.syncLive({ mics: { 'rx.1': { personId: bob.id } } }); // (Runtime.start wires this to green room changes)
  // As PUT /api/schedule/services/:id does with what the Schedule page now sends: only the change.
  rt.schedule.updateService(s.id, { notes: 'Communion' });
  rt.goLive(s.id, 'edit', { reloadPlan: false });
  assert.deepEqual([rt.store.data.assignments['rx.1'].personId, rt.store.data.assignments['rx.1'].status], [bob.id, 'on-stage']);
  assert.equal(rt.store.data.service.notes, 'Communion');
}));

test('schedule: undoing a test run days ahead keeps the real service automatic', () => withSchedule((sc) => {
  const p = (n) => String(n).padStart(2, '0');
  const local = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const night = sc.addService({ name: 'Monday Night', start: local(Date.now() + 13 * 24 * 3600000) });
  sc.setLive(night.id, { undo: {} });
  sc.undoLive();
  assert.equal(sc.get(night.id).state, 'planned');
  assert.equal(sc.get(night.id).noAuto, undefined, 'far ahead: still goes live by itself');

  // Left manual by an older version: lifted on the next check, long before its time.
  sc.get(night.id).noAuto = true;
  sc.due();
  assert.equal(sc.get(night.id).noAuto, undefined);

  // Undone close to its time: it waits for Go live (it would go straight back live otherwise).
  const soon = sc.addService({ name: 'Soon', start: local(Date.now() + 30 * 60000) });
  sc.setLive(soon.id, { undo: {} });
  sc.undoLive();
  assert.equal(sc.get(soon.id).noAuto, true);
  sc.due();
  assert.equal(sc.get(soon.id).noAuto, true, 'not lifted: its time is close');
  sc.allowAuto(soon.id);
  assert.equal(sc.get(soon.id).noAuto, undefined, '"Start by itself" turns it back on');

  const past = sc.addService({ name: 'Earlier', start: local(Date.now() - 3600000) });
  assert.throws(() => sc.allowAuto(past.id), /Use Go live/);
}));

test('schedule: Undo steps back more than once (Next service, then Undo, Undo)', () => withSchedule((sc) => {
  const a = sc.addService({ name: 'Monday Night', start: '2036-05-01T19:00' });
  const b = sc.addService({ name: 'Tuesday Morning', start: '2036-05-02T10:00' });
  const c = sc.addService({ name: 'Tuesday Night', start: '2036-05-02T19:00' });
  sc.setLive(a.id, { undo: { greenroom: 'before Monday' } });
  sc.setLive(b.id, { undo: { greenroom: 'during Monday' } });
  sc.setLive(c.id, { undo: { greenroom: 'during Tuesday' } });
  assert.equal(sc.undoLive().greenroom, 'during Tuesday');
  assert.equal(sc.data.liveId, b.id);
  assert.equal(sc.undoLive().greenroom, 'during Monday');
  assert.equal(sc.data.liveId, a.id);
  assert.equal(sc.get(b.id).state, 'planned');
  assert.equal(sc.undoLive().greenroom, 'before Monday');
  assert.equal(sc.data.liveId, null);
  assert.equal(sc.get(a.id).state, 'planned');
  assert.equal(sc.get(a.id).noAuto, undefined); // days ahead: still goes live by itself
  assert.ok(!sc.canUndo());

  // At most three steps are kept.
  sc.setLive(a.id, { undo: { greenroom: '1' } });
  sc.setLive(b.id, { undo: { greenroom: '2' } });
  sc.setLive(c.id, { undo: { greenroom: '3' } });
  sc.setLive(a.id, { undo: { greenroom: '4' } });
  for (const g of ['4', '3', '2']) assert.equal(sc.undoLive().greenroom, g);
  assert.ok(!sc.canUndo());
}));

test('schedule: Not started puts the live service back to planned, and Undo makes it live again', () => withSchedule((sc) => {
  const a = sc.addService({ name: 'Monday Night', start: '2036-05-01T19:00' });
  sc.setLive(a.id);
  const liveAt = sc.get(a.id).liveAt;
  sc.unstartLive({ undo: { greenroom: 'during Monday' } });
  assert.equal(sc.data.liveId, null);
  assert.equal(sc.get(a.id).state, 'planned');
  assert.equal(sc.get(a.id).liveAt, undefined);
  assert.equal(sc.get(a.id).noAuto, undefined); // days ahead: goes live by itself at its time
  assert.equal(sc.next().id, a.id);
  assert.ok(sc.view().undoUnstarted);
  assert.equal(sc.undoLive().greenroom, 'during Monday');
  assert.equal(sc.data.liveId, a.id);
  assert.equal(sc.get(a.id).liveAt, liveAt);
  assert.throws(() => (sc.endLive(), sc.unstartLive()), /No service is live/);

  // Close to its time it would go straight back live: it waits for Go live / Next service.
  const soon = sc.addService({ name: 'Soon', start: new Date(Date.now() + 30 * 60000).toISOString().slice(0, 16) });
  sc.setLive(soon.id);
  sc.unstartLive();
  assert.equal(sc.get(soon.id).noAuto, true);
}));
