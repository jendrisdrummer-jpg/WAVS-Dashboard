import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Runtime } from '../server/runtime.js';
import { normalizeSettings } from '../server/orgs.js';
import { computeAlerts } from '../server/alerts.js';

/** A runtime with one simulated two-channel receiver (not started: we set the mic state by hand). */
function fresh(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-rt-'));
  const settings = normalizeSettings({
    control: { pushNamesToReceivers: true },
    mics: { receivers: [{ id: 'rx', name: 'RX', type: 'simulator', channels: [{ label: 'HH 1' }, { label: 'HH 2' }] }] },
  });
  const rt = new Runtime({ orgId: 'o', place: dir, settings });
  rt.hub.update('receivers', 'rx', { name: 'RX', online: true });
  rt.hub.update('mics', 'rx.1', { online: true, txType: null, rfDbm: -128 }); // transmitter off
  rt.hub.update('mics', 'rx.2', { online: true, txType: 'SLXD2', rfDbm: -50, battMinutes: 10 }); // low battery
  t.after(() => { rt.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  return rt;
}
const alert = (rt, key) => rt.alerts.find((a) => a.key === key);

test('a snoozed mic alert comes back when it gets worse or the mic changes hands', (t) => {
  const rt = fresh(t);
  const dan = rt.store.addPerson({ name: 'Dan Brown' });
  const amy = rt.store.addPerson({ name: 'Amy' });
  rt.store.assign('rx.1', { personId: dan.id, status: 'picked-up' });
  rt.refreshAlerts();
  assert.equal(alert(rt, 'tx:rx.1').level, 'serious');

  rt.snooze('tx:rx.1', 10);
  assert.ok(alert(rt, 'tx:rx.1').snoozedUntil);
  rt.store.assign('rx.1', { status: 'picked-up', note: 'in the green room' }); // nothing worse: stays snoozed
  rt.refreshAlerts();
  assert.ok(alert(rt, 'tx:rx.1').snoozedUntil);

  rt.store.assign('rx.1', { status: 'on-stage' }); // walks on stage: critical, and not snoozed
  rt.refreshAlerts();
  assert.equal(alert(rt, 'tx:rx.1').level, 'critical');
  assert.equal(alert(rt, 'tx:rx.1').snoozedUntil, undefined);

  // Same level, but the mic is given to someone else.
  rt.snooze('tx:rx.1', 10);
  assert.ok(alert(rt, 'tx:rx.1').snoozedUntil);
  rt.store.assign('rx.1', { personId: amy.id, status: 'on-stage' }); // straight from one person to the next
  rt.refreshAlerts();
  assert.match(alert(rt, 'tx:rx.1').text, /^Amy/);
  assert.equal(alert(rt, 'tx:rx.1').snoozedUntil, undefined);

  // Low battery: warning while nobody has it, serious once it's in use.
  assert.equal(alert(rt, 'batt:rx.2').level, 'warning');
  rt.snooze('batt:rx.2', 10);
  assert.ok(alert(rt, 'batt:rx.2').snoozedUntil);
  rt.store.assign('rx.2', { personId: dan.id, status: 'picked-up' });
  rt.refreshAlerts();
  assert.equal(alert(rt, 'batt:rx.2').level, 'serious');
  assert.equal(alert(rt, 'batt:rx.2').snoozedUntil, undefined);

  rt.snooze('batt:rx.2', 0); // wake: nothing left snoozed
  rt.snooze('tx:rx.1', 10);
  rt.snooze('tx:rx.1', 0);
  assert.ok(rt.alerts.every((a) => !a.snoozedUntil));
});

test('weak RF alert text does not change with every meter reading', () => {
  const cfg = { alerts: { batteryBars: 1, batteryMinutes: 30, rfLowDbm: -80 } };
  const slots = [{ id: 'rx.1', label: 'HH 1' }];
  const greenroom = { people: [{ id: 'p1', name: 'Sam' }], assignments: { 'rx.1': { personId: 'p1', status: 'on-stage' } } };
  const at = (rfDbm) => computeAlerts({ receivers: {}, propresenter: {}, switchers: {}, mics: { 'rx.1': { online: true, txType: 'SLXD2', rfDbm } } }, greenroom, slots, cfg);
  const a = at(-85);
  assert.equal(a.length, 1);
  assert.equal(a[0].key, 'rf:rx.1');
  assert.deepEqual(at(-91), a);
});

test('receiver names follow clearing mics, removing and renaming people', (t) => {
  const rt = fresh(t);
  const name = (mic) => rt.hub.state.mics[mic].chanName;
  const alice = rt.store.addPerson({ name: 'Alice Smith' });
  const bob = rt.store.addPerson({ name: 'Bob' });
  rt.store.assign('rx.1', { personId: alice.id });
  rt.store.assign('rx.2', { personId: bob.id });
  rt.pushNames();
  assert.equal(name('rx.1'), 'Alice');
  assert.equal(name('rx.2'), 'Bob');

  rt.updatePerson(alice.id, { name: 'Alicia Smith' });
  assert.equal(name('rx.1'), 'Alicia');
  rt.removePerson(bob.id);
  assert.equal(name('rx.2'), 'HH 2');
  rt.clearAssignments();
  assert.equal(name('rx.1'), 'HH 1');
  assert.deepEqual(rt.store.data.assignments, {});

  // Turned off: the receivers are left alone.
  rt.settings.control.pushNamesToReceivers = false;
  rt.store.assign('rx.1', { personId: alice.id });
  rt.updatePerson(alice.id, { name: 'Al' });
  assert.equal(name('rx.1'), 'HH 1');
});

test('mics of any brand that are not connected: listed and assignable, never offline or alerting', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-rt-'));
  const settings = normalizeSettings({
    mics: { receivers: [{ name: 'Sennheiser rack', type: 'manual', brand: 'Sennheiser', model: 'EW-D', host: '10.0.0.9', channels: Array.from({ length: 12 }, (_, i) => ({ label: `HH ${i + 1}` })) }] },
  });
  const rx = settings.mics.receivers[0];
  assert.equal(rx.type, 'manual');
  assert.equal(rx.brand, 'Sennheiser');
  assert.equal(rx.model, 'EW-D');
  assert.equal(rx.host, undefined); // nothing to connect to
  assert.equal(rx.channels.length, 12); // up to 16 (connected receivers: 8)
  const rt = new Runtime({ orgId: 'o', place: dir, settings });
  t.after(() => { rt.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  rt.receivers[rx.id].start();
  assert.equal(rt.micSlots.length, 12);
  assert.ok(rt.micSlots.every((m) => m.manual && m.brand === 'Sennheiser'));
  assert.equal(rt.hub.state.receivers[rx.id].manual, true);
  const p = rt.store.addPerson({ name: 'Dan Brown' });
  rt.store.assign(rt.micSlots[0].id, { personId: p.id, status: 'on-stage' });
  rt.refreshAlerts();
  assert.deepEqual(rt.alerts, []); // no "receiver offline", no "transmitter off"
  assert.equal(rt.pushName(rt.micSlots[0].id), false);
});

test('a channel marked "Not in use" is kept but hidden, and never alerts', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-rt-'));
  const settings = normalizeSettings({ mics: { receivers: [{ id: 'rx', name: 'RX', type: 'simulator', channels: [{ label: 'SOP 1' }, { label: 'Spare', hidden: true }] }] } });
  assert.equal(settings.mics.receivers[0].channels[1].hidden, true);
  const rt = new Runtime({ orgId: 'o', place: dir, settings });
  t.after(() => { rt.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  assert.equal(rt.micSlots[1].hidden, true);
  rt.hub.update('receivers', 'rx', { name: 'RX', online: true });
  rt.hub.update('mics', 'rx.2', { online: true, txType: 'SLXD2', rfDbm: -50, battMinutes: 5 }); // low battery, but not in use
  rt.refreshAlerts();
  assert.equal(rt.alerts.find((a) => a.key === 'batt:rx.2'), undefined);
});
