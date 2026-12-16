// Home: what's happening now, where to go, and whether the gear is healthy.
import { start, store, onRender, esc, setHTML, icon, fmtDuration, can, api, toast, confirmBox, alertChips } from './common.js';
import { installUpdate } from './updates.js';
import { currentInfo, serviceClock, planSource, firstUp } from './plan.js';
import { fmtWhen, micChanges, changesHtml, scheduleAction, autoNote, earlyNote } from './schedulekit.js';

await start({ page: 'home' });

const cfg = store.config;

setHTML(document.getElementById('links'), [
  ['/greenroom', 'mic', 'Green Room', 'Who has which mic'],
  ['/rf', 'rf', 'RF & batteries', 'Every channel and frequency'],
  ['/schedule', 'calendar', 'Schedule', 'Services planned ahead', 'producer'],
  ['/admin', 'list', 'Live service', 'Order of service, who has which mic', 'producer'],
  ['/people', 'users', 'People', 'Your team and their photos', 'producer'],
  ['/comms/control', 'headset', 'Comms', 'Channels, people, cues', 'producer'],
  ['/gear', 'plug', 'Gear', 'Connections and setup', 'admin'],
  ['/settings', 'settings', 'Settings', 'Accounts, branding, updates', 'admin'],
].filter((l) => !l[4] || can(l[4])).map(([href, ic, title, sub]) => `<a class="htile" href="${href}">${icon(ic, 'ic htile-ic')}<b>${title}</b><small>${sub}</small></a>`).join(''));

function gearSummary() {
  const rows = [
    ...Object.values(store.state.receivers).filter((r) => !r.manual).map((r) => ['Wireless', r.name, r.online, r.error, r.placeholder]),
    ...Object.values(store.state.switchers).map((r) => ['Switcher', r.name, r.online, r.error, r.placeholder]),
    ...Object.values(store.state.propresenter).map((r) => ['ProPresenter', r.name, r.online, r.error, r.placeholder]),
  ];
  if (cfg.planningCenter) rows.push(['Plans', 'Planning Center', store.service.pco?.ok !== false, store.service.pco?.error]);
  if (!rows.length) return `<p class="muted">No gear added yet.</p><a class="btn primary" href="/gear">${icon('plus')} Add gear</a>`;
  const live = rows.filter((r) => !r[4]); // placeholders (no IP address yet) don't count
  const ok = live.filter((r) => r[2]).length;
  const waiting = rows.length - live.length;
  // Gear without an IP address yet is listed, not counted as connected or offline: say how many.
  const sum = live.length === rows.length ? `<b>${ok} of ${live.length}</b> connected`
    : `<b>${ok} of ${live.length}</b> connected <span class="muted">· ${waiting} still need${waiting === 1 ? 's' : ''} an IP address</span>`;
  return `<div class="gear-sum ${ok === live.length ? 'all-ok' : 'some-bad'}">${sum}</div>
    <div class="gear-rows">${rows.map(([kind, name, on, err, ph]) => `<div class="gear-row ${on ? 'g-ok' : ph ? '' : 'g-bad'}" title="${esc(err || '')}">
      <span class="dev-dot"></span><span>${esc(name)}</span><small class="muted">${kind}</small><b>${on ? 'Connected' : ph ? 'No IP yet' : 'Offline'}</b></div>`).join('')}</div>
    <a class="btn small" href="/gear">Open Gear</a>`;
}

/** Live and next scheduled service, with "Next service" and what changes on the mics. */
function scheduleCard() {
  const sc = store.schedule;
  const el = document.getElementById('sched');
  const live = sc.services.find((s) => s.id === sc.liveId);
  const next = sc.services.find((s) => s.id === sc.nextId);
  const pl = store.service.playlist || {};
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const wrongPlaylist = pl.expected && pl.active && norm(pl.expected) !== norm(pl.active);
  el.classList.toggle('hidden', !live && !next && !(can('producer') && store.config.setupComplete));
  const stale = !live && store.service.plan && can('producer'); // a plan is still loaded with nothing live
  const undoBtn = sc.canUndo && can('producer') ? '<button class="btn small" data-undo>↶ Undo</button>' : '';
  if (!live && !next) {
    setHTML(el, `<div class="panel-body sched-empty">${icon('calendar')} <span>${sc.services.length ? 'No service is live and nothing else is scheduled.' : 'Plan services ahead: a conference\'s sessions or next month\'s Sundays.'}</span>
      ${stale ? '<button class="btn small" data-clear>Clear the loaded plan</button>' : ''}${undoBtn} <a class="btn small" href="/schedule">Open Schedule</a></div>`);
    return;
  }
  const changes = live && next ? micChanges(live.mics, next.mics) : [];
  setHTML(el, `<div class="panel-body sched-card">
    <div class="sched-col"><small class="muted">Live now</small><b>${live ? esc(live.name) : 'Nothing'}</b><span class="muted">${live ? fmtWhen(live.start) : 'No scheduled service is live'}</span>
      ${stale ? `<span class="sched-warn">An order of service is still loaded (${esc(store.service.plan.title || 'plan')}), so dashboards still show it. <button class="btn small" data-clear>Clear it</button></span>` : ''}
      ${wrongPlaylist ? `<span class="sched-warn">⚠ ProPresenter has “${esc(pl.active)}” open; this service uses “${esc(pl.expected)}”.</span>` : ''}</div>
    <div class="sched-col"><small class="muted">Up next</small><b>${next ? esc(next.name) : '—'}</b>
      <span class="muted">${next ? `${fmtWhen(next.start)}${autoNote(sc, next)}` : 'Nothing else scheduled'}</span></div>
    ${live && next ? `<div class="sched-col sched-chg"><small class="muted">Mic changes for ${esc(next.name)}</small>${changesHtml(changes, { max: 6 })}</div>` : ''}
    <div class="sched-btns">${next && can('producer') ? '<button class="btn primary" data-next>Next service ▶</button>' : ''}
      ${can('producer') && (live || undoBtn) ? `<span class="sched-row">${undoBtn}${live ? `<button class="btn small" data-unstart title="Started by mistake? Put ${esc(live.name)} back to not started">Not started</button><button class="btn small" data-end>End service</button>` : ''}</span>` : ''}
      <a class="btn small" href="/schedule">Schedule</a></div>
  </div>`);
}

document.getElementById('sched').addEventListener('click', async (e) => {
  if (scheduleAction(e)) return;
  if (!e.target.closest('[data-next]')) return;
  const next = store.schedule.services.find((s) => s.id === store.schedule.nextId);
  const early = earlyNote(store.schedule, next);
  if (!next || !await confirmBox(`${early ? `Start “${next.name}” early?${early}` : `Go to “${next.name}” now?`} Its mic plan and order of service are loaded, and everyone's mic goes back to “Assigned”.${early ? ' (Undo puts things back.)' : ''}`, { ok: early ? 'Start early' : 'Go' })) return;
  try { await api('POST', '/api/schedule/next', { expectId: next.id }); toast(`${next.name} is live`); } catch (err) { toast(err.message, true); }
});

// ---------------------------------------------------------------- setup checklist
// For admins of a new organization (or a new admin): the steps that make the dashboard useful,
// ticked off as they're done. Hidden when everything is done, or with "Hide".
let system = null;
if (can('admin')) api('GET', '/api/system').then((s) => { system = s; render(); }).catch(() => {});
const HIDE_CHECK = `wavs-checklist-hidden:${cfg.orgId}`;
let checkHidden = false;
try { checkHidden = localStorage.getItem(HIDE_CHECK) === '1'; } catch { /* ignore */ }

function checklist() {
  const el = document.getElementById('check');
  if (!can('admin') || checkHidden) { el.classList.add('hidden'); return; }
  const devices = [...Object.values(store.state.receivers), ...Object.values(store.state.propresenter), ...Object.values(store.state.switchers)];
  const steps = [
    ['Add your gear', 'Wireless receivers, ProPresenter, the switcher', '/gear', devices.length > 0],
    ['Add your team', 'Names and photos for the mic board', '/people', store.greenroom.people.length > 0],
    ['Plan a service', 'A conference session or a repeating Sunday', '/schedule', store.schedule.services.length > 0],
    ['Set up comms', 'Channels, positions, who talks to whom', '/comms/control', (store.comms.members || []).length > 0],
    ['Invite your crew', 'Accounts so people can sign in (Settings → Accounts)', '/settings#accounts', Boolean(cfg.auth?.enabled)],
    ['Run it in the background', 'Starts with the computer, no Terminal needed', '/settings', Boolean(system?.service?.installed)],
  ];
  const done = steps.filter((x) => x[3]).length;
  if (done === steps.length) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  setHTML(el, `<h2>Getting set up <span class="muted">${done} of ${steps.length} done</span><button class="btn small" data-hide-check>Hide</button></h2>
    <div class="panel-body check-steps">${steps.map(([t, sub, href, ok]) => `<a class="check-step ${ok ? 'ok' : ''}" href="${href}">
      <span class="check-box">${ok ? '✓' : ''}</span><span><b>${t}</b><small>${sub}</small></span></a>`).join('')}</div>`);
}
document.getElementById('check').addEventListener('click', (e) => {
  if (!e.target.closest('[data-hide-check]')) return;
  checkHidden = true;
  try { localStorage.setItem(HIDE_CHECK, '1'); } catch { /* ignore */ }
  render();
});

// ---------------------------------------------------------------- ready for the event
// Producers, when services are coming up in the next two weeks: the things that would make one
// not start, or start without its order of service, in plain words, each with where to fix it.
const READY_DAYS = 14;
let readyOpen = false;
function readyCheck() {
  const el = document.getElementById('ready');
  const sc = store.schedule;
  const now = Date.now();
  const soon = sc.services.filter((s) => s.state === 'planned' && new Date(s.start).getTime() > now - 3 * 3600000
    && new Date(s.start).getTime() < now + READY_DAYS * 86400000).sort((a, b) => a.start.localeCompare(b.start));
  if (!can('producer') || !soon.length) { el.classList.add('hidden'); return; }
  const missing = store.service.missingPlans || [];
  const names = (list) => list.map((s) => `“${esc(s.name)}” (${fmtWhen(s.start)})`).join(', ');
  const rows = []; // [ok, title, detail, fix link html]
  const deleted = soon.filter((s) => s.plan?.source === 'pco' && missing.includes(String(s.plan.planId)));
  rows.push([!deleted.length, 'Every Planning Center plan still exists',
    deleted.length ? `Deleted or moved in Planning Center: ${names(deleted)}. Edit each and pick its new plan.` : '', '<a class="btn small" href="/schedule">Schedule</a>']);
  const noPlan = soon.filter((s) => !['pco', 'manual', 'propresenter'].includes(s.plan?.source));
  rows.push([!noPlan.length, 'Every service has an order of service',
    noPlan.length ? `${names(noPlan)} keep${noPlan.length === 1 ? 's' : ''} whatever is loaded. Edit to pick its plan, if it has one.` : '', '<a class="btn small" href="/schedule">Schedule</a>']);
  if (cfg.planningCenter) {
    const pco = store.service.pco || {};
    rows.push([pco.ok !== false, 'Planning Center is connected', pco.ok === false ? esc(pco.error || 'It can\'t be reached.') : '', can('admin') ? '<a class="btn small" href="/gear">Gear</a>' : '']);
  }
  rows.push([Boolean(sc.auto), 'Services go live by themselves',
    sc.auto ? '' : 'Turned off: someone has to press Next service for each one.', '<a class="btn small" href="/schedule">Turn on</a>']);
  const manual = soon.filter((s) => s.noAuto);
  rows.push([!sc.auto || !manual.length, 'No service is set to start by hand',
    sc.auto && manual.length ? `${names(manual)} won't go live by itself (it was undone or added late).` : '',
    manual.length === 1 && manual[0].noAuto === true ? `<button class="btn small" data-allow-auto="${esc(manual[0].id)}">Start by itself</button>` : '<a class="btn small" href="/schedule">Schedule</a>']);
  const gear = [...Object.values(store.state.receivers).filter((r) => !r.manual), ...Object.values(store.state.switchers), ...Object.values(store.state.propresenter)];
  const offline = gear.filter((g) => !g.placeholder && !g.online);
  const noIp = gear.filter((g) => g.placeholder);
  rows.push([!offline.length && !noIp.length, 'All gear is connected',
    [offline.length ? `Offline: ${offline.map((g) => esc(g.name)).join(', ')}.` : '', noIp.length ? `No IP address yet: ${noIp.map((g) => esc(g.name)).join(', ')}.` : ''].filter(Boolean).join(' '),
    can('admin') ? '<a class="btn small" href="/gear">Gear</a>' : '']);
  if (can('admin') && system && !cfg.hosted) {
    rows.push([Boolean(system.service?.installed), 'Runs in the background',
      system.service?.installed ? '' : 'If this computer restarts or Terminal is closed, the dashboard stops until someone starts it again.', '<a class="btn small" href="/settings">Settings</a>']);
  }
  const bad = rows.filter((r) => !r[0]);
  const ev = sc.events.find((e) => e.id === soon[0].eventId);
  const what = ev ? esc(ev.name) : `the next ${soon.length === 1 ? 'service' : `${soon.length} services`}`;
  el.classList.remove('hidden');
  el.classList.toggle('all-ok', !bad.length);
  const shown = bad.length || readyOpen ? rows : [];
  setHTML(el, `<h2>${bad.length ? `⚠ Ready for ${what}? <span class="muted">${bad.length} thing${bad.length > 1 ? 's' : ''} to fix</span>` : `✓ Ready for ${what} <span class="muted">${soon.length} service${soon.length > 1 ? 's' : ''} coming up, starting ${fmtWhen(soon[0].start)}</span>`}
    ${bad.length ? '' : `<button class="btn small" data-ready-toggle type="button">${readyOpen ? 'Hide' : 'Show'} checks</button>`}</h2>
    ${shown.length ? `<div class="panel-body ready-rows">${shown.map(([ok, title, detail, fix]) => `<div class="ready-row ${ok ? 'ok' : 'bad'}">
      <span class="check-box">${ok ? '✓' : '!'}</span><span><b>${title}</b>${detail ? `<small>${detail}</small>` : ''}</span>${ok ? '' : fix}</div>`).join('')}</div>` : ''}`);
}
document.getElementById('ready').addEventListener('click', (e) => {
  if (scheduleAction(e)) return;
  if (!e.target.closest('[data-ready-toggle]')) return;
  readyOpen = !readyOpen;
  readyCheck();
});

// Phones: the few things people do from a phone, as big buttons.
setHTML(document.getElementById('phone-actions'), [
  ['/comms', 'headset', 'Comms'],
  ['/greenroom', 'mic', 'Green Room'],
  ['/admin', 'list', 'Live service', 'producer'],
  ['/schedule', 'calendar', 'Schedule', 'producer'],
].filter((l) => !l[3] || can(l[3])).map(([href, ic, label]) => `<a class="phone-act" href="${href}">${icon(ic)}<b>${label}</b></a>`).join(''));

function render() {
  checklist();
  scheduleCard();
  readyCheck();
  const svc = store.service;
  const info = currentInfo(svc);
  const first = !info && firstUp(svc); // a plan is loaded but nothing is cued yet
  const clock = serviceClock(svc);
  const now = new Date();
  // Using the schedule and nothing is live (and no plan loaded): say so, and what's next.
  const sc = store.schedule;
  const idle = sc.services.length && !sc.liveId && !svc.plan;
  const nextUp = sc.services.find((s) => s.id === sc.nextId);
  setHTML(document.getElementById('hero'), `
    <div class="hero-main">
      <small class="muted">${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</small>
      <h1>${idle ? 'No service live' : esc(store.greenroom.service?.name || svc.plan?.title || cfg.org.serviceName || cfg.org.name)}</h1>
      <p class="muted">${idle ? (nextUp ? `Next: ${esc(nextUp.name)} · ${fmtWhen(nextUp.start)}` : 'Nothing else is scheduled. <a href="/schedule">Open Schedule</a>')
    : svc.plan ? `${esc(svc.plan.title || '')}${svc.plan.seriesTitle ? ` · ${esc(svc.plan.seriesTitle)}` : ''} · ${planSource(svc)}` : 'No service plan loaded. <a href="/admin#plan">Add one</a>'}</p>
    </div>
    <div class="hero-stats">
      <div class="hero-stat"><small>Now</small><b>${info ? esc(info.item.title) : first ? '<span class="muted">Not started</span>' : '—'}</b>${info ? `<span class="mono ${info.item.length && info.remaining < 0 ? 'over' : 'ok'}">${info.item.length ? fmtDuration(info.remaining) : fmtDuration(info.elapsed)}</span>` : ''}</div>
      <div class="hero-stat"><small>Up next</small><b>${info?.next ? esc(info.next.title) : first ? esc(first.title) : '—'}</b></div>
      <div class="hero-stat"><small>${clock ? esc(clock.label) : 'Service clock'}</small><b class="mono ${clock?.tone || ''}">${clock ? fmtDuration(clock.seconds) : '—'}</b></div>
    </div>`);

  setHTML(document.getElementById('dashes'), store.dashboards.map((d) => `<a class="htile" href="/d/${encodeURIComponent(d.slug)}">${icon('grid', 'ic htile-ic')}<b>${esc(d.name)}</b><small>${d.widgets.length} widgets</small></a>`).join('')
    + (can('producer') ? `<a class="htile add" href="/dashboards?new=1">${icon('plus', 'ic htile-ic')}<b>New dashboard</b><small>Build one for a role or screen</small></a>` : ''));

  setHTML(document.getElementById('gear'), gearSummary());
  setHTML(document.getElementById('alerts'), alertChips(store.alerts, { empty: '<div class="w-empty ok">✓ All clear</div>' }));
}

onRender(render);
setInterval(render, 1000);

// ---------------------------------------------------------------- "Update available" (admins, this computer)
let upd = null;
let updBusy = '';
async function loadUpdate() {
  if (!can('admin') || cfg.hosted) return;
  try { upd = await api('GET', '/api/system/updates'); } catch { upd = null; }
  drawUpdate();
}
function drawUpdate() {
  const el = document.getElementById('update');
  const show = upd?.git && (upd.behind > 0 || updBusy);
  el.classList.toggle('hidden', !show);
  if (!show) return;
  const n = upd.behind;
  const when = upd.autoActive
    ? (upd.waitingFor ? `It installs by itself after the service (${esc(upd.waitingFor)}).` : 'It installs by itself within half an hour, while no service is live.')
    : upd.canRestart ? 'Automatic updates are off (Settings → This computer).' : '';
  setHTML(el, `<div class="upd-main"><b>${updBusy ? esc(updBusy) : `Update available: ${n} change${n > 1 ? 's' : ''}`}</b>
      ${updBusy ? '' : `<small>${esc(upd.changes.slice(0, 3).join(' · '))}${upd.changes.length > 3 ? ' …' : ''}</small><small class="muted">${when}</small>`}</div>
    ${updBusy ? '' : '<button class="btn primary" data-update type="button">Update now</button>'}`);
}
document.getElementById('update').addEventListener('click', async (e) => {
  if (!e.target.closest('[data-update]')) return;
  await installUpdate((t) => { updBusy = t; drawUpdate(); }, { live: Boolean(upd?.waitingFor) });
  if (!store.holdReload) { updBusy = ''; loadUpdate(); }
});
loadUpdate();
setInterval(loadUpdate, 5 * 60000);
