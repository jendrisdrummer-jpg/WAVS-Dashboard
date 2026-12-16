import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Hub } from './hub.js';
import { GreenroomStore } from './store.js';
import { computeAlerts } from './alerts.js';
import { ShureReceiver } from './drivers/shure.js';
import { ProPresenter } from './drivers/propresenter.js';
import { AtemSwitcher, VmixSwitcher } from './drivers/switchers.js';
import { SimReceiver, SimProPresenter, SimSwitcher } from './drivers/simulator.js';
import { PlanningCenter } from './drivers/planningcenter.js';
import { ServiceManager } from './service.js';
import { Board, Dashboards } from './collab.js';
import { defaultDashboards } from './default-dashboards.js';
import { Comms } from './comms.js';
import { Streams } from './streams.js';
import { Schedule } from './schedule.js';

const RECEIVER_DRIVERS = { shure: ShureReceiver, simulator: SimReceiver };
const PP_DRIVERS = { propresenter: ProPresenter, simulator: SimProPresenter };
const SWITCHER_DRIVERS = { atem: AtemSwitcher, vmix: VmixSwitcher, simulator: SimSwitcher };
export const micIdFor = (rxId, ch) => `${rxId}.${ch}`;

/** Constant-time PIN check; true when the organization has no PIN. */
export function checkPin(expected, given) {
  if (!expected) return true;
  const a = Buffer.from(String(given ?? ''));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Everything that belongs to the active organization: gear connections, people,
 * dashboards, notes, service plan and alerts. Switching organization (or saving gear
 * settings) stops this and starts a new one. Emits 'message' for the browser.
 */
export class Runtime extends EventEmitter {
  /** place: where this organization's things are saved ({ docs, prefix }, or a data folder). */
  /** cloud: running on the website, which can't reach a venue's gear (only the demo gear runs). */
  constructor({ orgId, place, settings, accounts = () => false, cloud = false }) {
    super();
    this.cloud = cloud;
    this.orgId = orgId;
    this.settings = settings;
    this.hub = new Hub();
    this.store = new GreenroomStore(place);
    this.board = new Board(place);
    this.dashboards = new Dashboards(place, defaultDashboards(settings));
    this.service = new ServiceManager({
      dataDir: place,
      pco: settings.planningCenter ? new PlanningCenter(settings.planningCenter) : null,
      cfg: settings.service,
    });
    // Once accounts exist the PIN no longer opens anything; signed-in roles do instead.
    this.comms = new Comms(place, { checkPin: (pin) => !accounts() && checkPin(settings.security.adminPin, pin), orgName: settings.org.name });
    this.streams = new Streams(settings.streams || [], this.hub);
    this.schedule = new Schedule(place);
    // Planning Center plans that scheduled services (not yet done) use, to warn when one is deleted.
    this.service.scheduledPlans = () => this.schedule.data.services
      .filter((s) => s.state !== 'done' && s.plan?.source === 'pco' && s.plan.planId)
      .map((s) => ({ serviceTypeId: s.plan.serviceTypeId, planId: s.plan.planId }));
    this.alerts = [];
    this.buildDevices();
  }

  /** Real drivers for devices with an address; a placeholder for ones still waiting for their IP. */
  driver(section, Driver, cfg) {
    if (cfg.type === 'manual') {
      // Not connected (any brand): listed with its mics, but nothing to read from it.
      const { hub } = this;
      return {
        start() { hub.update(section, cfg.id, { name: cfg.name || cfg.id, type: 'manual', brand: cfg.brand || null, model: cfg.model || null, online: false, manual: true }); },
        stop() {},
        async thumbnail() { return null; },
      };
    }
    if (cfg.type === 'simulator' || (cfg.host && !this.cloud)) return new Driver(cfg, this.hub, micIdFor);
    const { hub } = this;
    const why = this.cloud ? 'Connects through the venue computer (coming soon). The website can\'t reach gear on your network yet.' : 'No IP address yet. Add it on the Gear page.';
    return {
      start() {
        hub.update(section, cfg.id, { name: cfg.name || cfg.id, type: cfg.type, host: cfg.host || '', online: false, placeholder: true, error: why });
        for (let ch = 1; section === 'receivers' && ch <= cfg.channels; ch++) hub.update('mics', micIdFor(cfg.id, ch), { online: false });
      },
      stop() {},
      async thumbnail() { return null; },
      async setStageMessage() { throw new Error(why); },
    };
  }

  buildDevices() {
    const s = this.settings;
    this.micSlots = [];
    this.receivers = {};
    for (const rx of s.mics.receivers) {
      const Driver = RECEIVER_DRIVERS[rx.type];
      rx.channels.forEach((slot, i) => {
        this.micSlots.push({
          id: micIdFor(rx.id, i + 1),
          receiverId: rx.id,
          receiverName: rx.name,
          channel: i + 1,
          label: slot.label,
          kind: slot.kind,
          color: slot.color || null,
          hidden: Boolean(slot.hidden),
          ...(rx.type === 'manual' ? { manual: true, brand: rx.brand || null } : {}),
        });
      });
      this.receivers[rx.id] = this.driver('receivers', Driver, { ...rx, channels: rx.channels.length });
    }
    this.propresenters = Object.fromEntries(s.propresenter.map((pp) => [pp.id, this.driver('propresenter', PP_DRIVERS[pp.type], pp)]));
    this.switchers = Object.fromEntries(s.switchers.map((sw) => [sw.id, this.driver('switchers', SWITCHER_DRIVERS[sw.type], sw)]));
  }

  devices() { return [...Object.values(this.receivers), ...Object.values(this.propresenters), ...Object.values(this.switchers)]; }

  start() {
    const send = (msg) => this.emit('message', msg);
    this.hub.on('update', (u) => send({ type: 'update', ...u }));
    this.hub.on('meters', (meters) => send({ type: 'meters', meters }));
    this.store.on('change', (data) => { send({ type: 'greenroom', greenroom: data }); this.refreshAlerts(); });
    this.service.on('change', (data) => send({ type: 'service', service: data }));
    this.board.on('change', (data) => send({ type: 'board', board: data }));
    this.dashboards.on('change', () => send({ type: 'dashboards', dashboards: this.dashboards.list() }));
    this.comms.on('change', () => send({ type: 'comms', comms: this.comms.summary() }));
    this.streams.on('change', (msg) => send({ ...msg, type: `stream-${msg.type}` }));
    // (Work out when the next service goes live first, so pages can show it right away.)
    this.schedule.on('change', () => { this.schedule.due(Date.now(), this.liveEnd()); send({ type: 'schedule', schedule: this.schedule.view() }); });
    // Mic changes made while a service is live are kept with that service.
    this.store.on('change', (data) => this.schedule.syncLive({
      name: data.service?.name || undefined,
      mics: Object.fromEntries(Object.entries(data.assignments).map(([mic, a]) => [mic, { personId: a.personId, note: a.note }])),
    }));

    // Auto-track the service: ProPresenter changing presentation moves the plan along.
    // The cued playlist item is the strongest signal; the presentation name covers
    // presentations triggered from the library (outside a playlist).
    const lastPresentation = {};
    const lastPlaylist = {};
    this.hub.on('update', ({ section, id, data }) => {
      if (section !== 'propresenter' || !data) return;
      const pl = data.playlist;
      const plKey = pl ? `${pl.uuid}:${pl.index}:${pl.items.length}` : '';
      if (pl && lastPlaylist[id] !== plKey) {
        lastPlaylist[id] = plKey;
        lastPresentation[id] = data.presentation?.name;
        this.service.onPlaylist(pl);
        return;
      }
      if (!data.presentation?.name || lastPresentation[id] === data.presentation.name) return;
      lastPresentation[id] = data.presentation.name;
      this.service.onPresentation(data.presentation.name);
    });
    // A newly loaded plan picks up wherever ProPresenter already is.
    this.service.on('planLoaded', () => {
      for (const pp of Object.values(this.hub.state.propresenter)) {
        if (!pp.online) continue;
        if (pp.playlist) this.service.onPlaylist(pp.playlist);
        else if (pp.presentation?.name) this.service.onPresentation(pp.presentation.name);
      }
    });

    for (const d of this.devices()) d.start();
    this.streams.start();
    this.service.start().catch((e) => console.error(`[service] ${e.message}`));
    this.alertTimer = setInterval(() => this.refreshAlerts(), 1000);
    this.alertTimer.unref();
    this.schedule.materialize();
    this.scheduleTimer = setInterval(() => this.checkSchedule(), 20000);
    this.scheduleTimer.unref();
    this.checkSchedule();
  }

  /** Recurring services for the weeks ahead, and the next service going live by itself. */
  checkSchedule() {
    const today = new Date().toDateString();
    if (this.scheduleDay !== today) { this.scheduleDay = today; this.schedule.materialize(); }
    const before = this.schedule.switchAt;
    const due = this.schedule.due(Date.now(), this.liveEnd());
    if (due) { this.goLive(due.id, 'auto'); return; }
    if (before !== this.schedule.switchAt) this.emit('message', { type: 'schedule', schedule: this.schedule.view() });
  }

  /** How the green room and plan are now (for Undo). */
  snapshot4undo() {
    return {
      greenroom: structuredClone({ service: this.store.data.service, assignments: this.store.data.assignments }),
      plan: structuredClone(this.service.saved),
    };
  }

  /**
   * Nothing live: no order of service (so no countdowns), no service name, no mic assignments.
   * end: also mark the live service done ("End service"); either way it can be undone.
   */
  clearLive({ end = true, unstart = false } = {}) {
    const undo = this.snapshot4undo();
    if (unstart) this.schedule.unstartLive({ undo });
    else if (end) this.schedule.endLive({ undo });
    else this.schedule.data.undo = { ...undo, serviceId: null, cleared: true, at: new Date().toISOString() };
    this.store.data.service = { ...this.store.data.service, name: null, notes: '' };
    this.store.data.assignments = {};
    this.store.save();
    if (this.settings.control?.pushNamesToReceivers) for (const m of this.micSlots) this.pushName(m.id);
    this.service.clear();
    this.schedule.save();
  }

  /** Undo going live: the previous service, everyone's mics (and statuses) and the plan come back. */
  undoLive() {
    const u = this.schedule.undoLive();
    this.store.data.service = u.greenroom.service;
    this.store.data.assignments = u.greenroom.assignments;
    this.store.save();
    if (this.settings.control?.pushNamesToReceivers) for (const m of this.micSlots) this.pushName(m.id);
    this.service.restore(u.plan);
    console.log('[schedule] undid going live');
  }

  /** When the live service is expected to end: its start plus the plan's length (or 75 minutes). */
  liveEnd() {
    const live = this.schedule.live();
    if (!live) return null;
    const total = (this.service.plan?.items || []).reduce((n, i) => n + (Number(i.length) || 0), 0);
    return new Date(live.start).getTime() + (total > 0 ? total * 1000 : 75 * 60000);
  }

  /**
   * Make a scheduled service the live one: its name, mics (everyone back to "assigned") and notes
   * go to the green room, its order of service to the service plan, and only its ProPresenter
   * playlist is followed (if it names one).
   */
  goLive(id, by = 'manual', { reloadPlan = true } = {}) {
    // How things are now, so "Undo" can put them back (not for edits to the live service).
    const undo = by === 'edit' ? null : this.snapshot4undo();
    const svc = this.schedule.setLive(id, { undo });
    const slots = new Set(this.micSlots.map((m) => m.id));
    const now = new Date().toISOString();
    const assignments = {};
    const before = by === 'edit' ? this.store.data.assignments : {};
    for (const [mic, a] of Object.entries(svc.mics || {})) {
      if (!slots.has(mic) || !this.store.person(a.personId)) continue;
      const kept = before[mic]?.personId === a.personId ? before[mic] : null; // same person: keep "On stage" etc.
      assignments[mic] = { personId: a.personId, status: kept?.status || 'assigned', updatedAt: kept?.updatedAt || now, ...(a.note ? { note: a.note } : {}) };
    }
    this.store.data.service = { ...this.store.data.service, name: svc.name, notes: svc.notes || '' };
    this.store.data.assignments = assignments;
    this.store.save();
    if (this.settings.control?.pushNamesToReceivers) for (const m of this.micSlots) this.pushName(m.id);

    const p = svc.plan || {};
    this.service.expectPlaylist(p.playlist);
    if (!reloadPlan) return svc;
    const start = svc.start.slice(11, 16);
    if (p.source === 'manual') this.service.setManual({ title: svc.name, text: p.text, start, date: svc.start.slice(0, 10) });
    else if (p.source === 'propresenter') this.service.useProPresenter();
    else if (p.source === 'pco' && p.planId) this.service.selectPco(p.serviceTypeId, p.planId).catch((e) => console.error(`[schedule] ${e.message}`));
    console.log(`[schedule] live: ${svc.name} (${svc.start.replace('T', ' ')})${by === 'auto' ? ', automatically' : ''}`);
    return svc;
  }

  stop() {
    clearInterval(this.alertTimer);
    clearInterval(this.scheduleTimer);
    for (const d of this.devices()) d.stop?.();
    this.service.stop();
    this.comms.stop();
    this.streams.stop();
    this.hub.stop();
    for (const e of [this.store, this.board, this.dashboards, this.schedule]) { e.close(); e.removeAllListeners(); }
    this.removeAllListeners();
  }

  /**
   * Snooze an alert for everyone (it comes back when the time is up, or straight away if it clears
   * and happens again). minutes 0 = wake it now.
   */
  snooze(key, minutes) {
    this.snoozed ||= new Map();
    key = String(key);
    const m = Math.min(120, Math.max(0, Number(minutes) || 0));
    const alert = this.alerts.find((a) => a.key === key);
    // Remember how bad it was and who had the mic, so a worse problem isn't hidden by this snooze.
    if (m) this.snoozed.set(key, { until: Date.now() + m * 60000, level: alert?.level, holder: this.alertHolder(key) });
    else this.snoozed.delete(key);
    this.refreshAlerts();
  }

  /** Who has the mic an alert is about ("tx:slxd-a.1" -> that mic's person), or null. */
  alertHolder(key) {
    return this.store.data.assignments[key.slice(key.indexOf(':') + 1)]?.personId || null;
  }

  refreshAlerts() {
    const now = Date.now();
    const raw = computeAlerts(this.hub.state, this.store.data, this.micSlots, this.settings);
    // Snoozes end when their time is up, when the problem goes away, when it gets worse
    // (e.g. the person walks on stage) or when the mic is given to someone else.
    if (this.snoozed?.size) {
      const live = new Map(raw.map((a) => [a.key, a]));
      const rank = { critical: 0, serious: 1, warning: 2 };
      for (const [k, s] of this.snoozed) {
        const a = live.get(k);
        if (s.until <= now || !a || rank[a.level] < (rank[s.level] ?? 3) || this.alertHolder(k) !== s.holder) this.snoozed.delete(k);
      }
    }
    const next = raw.map((a) => (this.snoozed?.has(a.key) ? { ...a, snoozedUntil: new Date(this.snoozed.get(a.key).until).toISOString() } : a));
    if (JSON.stringify(next) !== JSON.stringify(this.alerts)) {
      this.alerts = next;
      this.emit('message', { type: 'alerts', alerts: next });
    }
  }

  snapshot() {
    return {
      type: 'snapshot', state: this.hub.state, slots: this.micSlots, greenroom: this.store.data, alerts: this.alerts,
      service: this.service.state(), board: this.board.data, dashboards: this.dashboards.list(), comms: this.comms.summary(), streams: this.streams.snapshot(), schedule: this.schedule.view(),
    };
  }

  /** Write names to the receivers (when that's turned on): the given mics, or all of them. */
  pushNames(micIds = this.micSlots.map((m) => m.id)) {
    if (this.settings.control?.pushNamesToReceivers) for (const id of micIds) this.pushName(id);
  }

  /** The mics a person has. */
  micsOf(personId) {
    return Object.entries(this.store.data.assignments).filter(([, a]) => a.personId === personId).map(([mic]) => mic);
  }

  // People and assignment changes that also change the names on the receivers' displays.
  updatePerson(id, fields) {
    const before = this.store.person(id)?.name;
    const p = this.store.updatePerson(id, fields);
    if (p.name !== before) this.pushNames(this.micsOf(id));
    return p;
  }

  removePerson(id) {
    const mics = this.micsOf(id);
    this.store.removePerson(id);
    this.pushNames(mics);
  }

  clearAssignments() {
    this.store.clearAssignments();
    this.pushNames();
  }

  pushName(micId) {
    const slot = this.micSlots.find((m) => m.id === micId);
    const a = this.store.data.assignments[micId];
    const person = a && this.store.person(a.personId);
    const rx = slot && this.receivers[slot.receiverId];
    if (!rx?.setChannelName) return false;
    rx.setChannelName(slot.channel, person ? person.name.split(' ')[0] : slot.label);
    return true;
  }
}
