import fs from 'node:fs';
import path from 'node:path';

/**
 * Updates for a host computer (laptop / Mac Studio), so nobody has to go looking for them:
 *  - checks GitHub every half hour, so the Home page can say "Update available";
 *  - installs by itself (when it runs as the background service, which can restart itself)
 *    only while it's safe: no service live, none starting soon, none that just started.
 *
 * The choice (on by default) is saved in <data>/updates.json, for this computer only.
 */
export const SOON_MS = 3 * 3600 * 1000; // a service starting within 3 hours: wait
export const RECENT_MS = 2 * 3600 * 1000; // a service whose start was up to 2 hours ago: wait

/**
 * Why updating now would get in the way (a sentence), or null when it's safe.
 * schedules: [{ org, services }] with each service { name, state, start: "2026-12-28T19:00" (local) }.
 */
export function busyReason(schedules, now = Date.now()) {
  for (const { org, services } of schedules) {
    for (const s of services || []) {
      const at = new Date(s.start).getTime();
      const where = schedules.length > 1 ? ` (${org})` : '';
      if (s.state === 'live') return `${s.name}${where} is live`;
      if (s.state !== 'planned' || !Number.isFinite(at)) continue;
      if (at > now && at - now < SOON_MS) return `${s.name}${where} starts soon`;
      if (at <= now && now - at < RECENT_MS) return `${s.name}${where} was due to start just now`;
    }
  }
  return null;
}

export class AutoUpdater {
  /**
   * system: System (check / update / restartSoon / asService / isGit).
   * schedules(): the schedules of the organizations running here (see busyReason).
   */
  constructor({ system, dataDir, schedules, everyMs = 30 * 60000, onChange = () => {} }) {
    this.system = system;
    this.schedules = schedules;
    this.everyMs = everyMs;
    this.onChange = onChange;
    this.file = path.join(dataDir, 'updates.json');
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* defaults */ }
    this.auto = saved.auto !== false;
    this.info = { behind: 0, changes: [], checkedAt: null, error: null };
    this.installing = false;
  }

  start(firstMs = 2 * 60000) {
    if (!this.system.isGit) return this;
    this.first = setTimeout(() => this.tick(), firstMs);
    this.timer = setInterval(() => this.tick(), this.everyMs);
    this.first.unref?.();
    this.timer.unref?.();
    return this;
  }

  stop() { clearTimeout(this.first); clearInterval(this.timer); }

  setAuto(on) {
    this.auto = Boolean(on);
    fs.writeFileSync(this.file, JSON.stringify({ auto: this.auto }));
    this.onChange(this.view());
    return this.view();
  }

  busy() { return busyReason(this.schedules()); }

  /** For the Home banner and Settings. */
  view() {
    return {
      ...this.info,
      auto: this.auto,
      canRestart: this.system.asService,
      // Installs by itself only as the background service (it can't restart a copy started in Terminal).
      autoActive: this.auto && this.system.asService,
      waitingFor: this.info.behind ? this.busy() : null,
      installing: this.installing,
    };
  }

  /** Remember a check made from Settings ("Check for updates"), so the banner agrees. */
  remember(r) {
    if (!r?.git) return;
    this.info = { behind: r.behind || 0, changes: r.changes || [], checkedAt: new Date().toISOString(), error: null };
    this.onChange(this.view());
  }

  async tick() {
    if (this.installing) return;
    try {
      this.remember(await this.system.check());
    } catch (e) {
      this.info = { ...this.info, error: e.message, checkedAt: new Date().toISOString() };
      this.onChange(this.view());
      return;
    }
    if (!this.info.behind || !this.auto || !this.system.asService) return;
    const why = this.busy();
    if (why) { console.log(`[updates] ${this.info.behind} waiting: ${why}`); return; }
    await this.install('automatically');
  }

  /** Update and restart (the background service starts it again; screens reload by themselves). */
  async install(how = 'now') {
    if (this.installing) throw new Error('An update is already running');
    this.installing = true;
    this.onChange(this.view());
    try {
      const r = await this.system.update();
      console.log(`[updates] installed ${r.updated} change(s) ${how}`);
      this.info = { ...this.info, behind: 0, changes: [], error: null };
      if (r.restart) this.system.restartSoon();
      return r;
    } catch (e) {
      this.info = { ...this.info, error: e.message };
      console.error(`[updates] ${e.message}`);
      throw e;
    } finally {
      this.installing = false;
      this.onChange(this.view());
    }
  }
}
