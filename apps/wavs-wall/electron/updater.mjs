/**
 * In-app updates for an ad-hoc signed app (no Squirrel, no electron-updater).
 *
 * - Check: GitHub Releases API, highest non-draft, non-prerelease `wall-v*` release that has the
 *   asset `WAVS-Wall-<version>-mac.zip`. A silent check 20 s after launch only changes the menu
 *   label; nothing is ever downloaded or installed without the operator clicking Install.
 * - Install: download the zip, `ditto -x -k`, check the bundle (id, version, executable), then a
 *   detached shell script waits for this process to exit, moves the running bundle to
 *   ~/Documents/WAVS Wall/backups/WAVS Wall <old>.app, moves the new one into place and opens it.
 * - Roll back: the same script, with a backup as the "new" bundle. Never to a version older than
 *   MIN_ROLLBACK_VERSION: 0.1.x does not know 0.2 layers and rewrites the open show (P1-9).
 * - Before any install or roll back, ~/Documents/WAVS Wall/shows is copied to
 *   backups/shows-<running version>-<date>/ (the last KEEP_SHOW_BACKUPS are kept). If the copy
 *   fails, nothing is installed.
 *
 * The pure helpers (parseVersion, compareVersions, pickRelease, backupVersion, pickRollback,
 * showsBackupName) have no Electron dependency so they can be tested with plain Node; backupShows
 * only needs node:fs.
 */
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const RELEASES_URL = 'https://api.github.com/repos/jendrisdrummer-jpg/WAVS-Dashboard/releases?per_page=20';
export const TAG_PREFIX = 'wall-v';
export const assetName = (version) => `WAVS-Wall-${version}-mac.zip`;
const USER_AGENT = 'WAVS-Wall-Updater';
const SILENT_CHECK_MS = 20 * 1000;
const KEEP_BACKUPS = 2;
const KEEP_SHOW_BACKUPS = 5;
/** Oldest version Roll Back may offer: 0.1.x destroys 0.2 shows. */
export const MIN_ROLLBACK_VERSION = '0.2.0';
const BLACK_WARNING = "The wall output will go black for about 10 seconds. Don't do this during a service.";

/* ---------- pure helpers ---------- */

/** "1.2.3" or "1.2.3-rc.1" (optional leading v) -> { major, minor, patch, pre: [] } or null. */
export function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(v ?? '').trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ? m[4].split('.') : [] };
}

/** Semver order: -1, 0 or 1. Invalid versions sort below every valid one. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (const k of ['major', 'minor', 'patch']) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) { if (Number(p) !== Number(q)) return Number(p) < Number(q) ? -1 : 1; continue; }
    if (pn !== qn) return pn ? -1 : 1;
    if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

/**
 * From the GitHub releases list, the highest-version release that is not a draft, not a
 * prerelease, has a `wall-v<semver>` tag and carries the mac zip. Returns
 * { version, tag, name, notes, url, asset: { name, url, size }, newer } or null if there is none.
 */
export function pickRelease(releases, currentVersion) {
  let best = null;
  for (const r of Array.isArray(releases) ? releases : []) {
    if (!r || r.draft || r.prerelease || typeof r.tag_name !== 'string' || !r.tag_name.startsWith(TAG_PREFIX)) continue;
    const version = r.tag_name.slice(TAG_PREFIX.length);
    if (!parseVersion(version)) continue;
    const a = (r.assets || []).find((x) => x && x.name === assetName(version) && x.browser_download_url);
    if (!a) continue;
    if (best && compareVersions(version, best.version) <= 0) continue;
    best = {
      version,
      tag: r.tag_name,
      name: r.name || r.tag_name,
      notes: String(r.body || '').trim(),
      url: r.html_url || '',
      asset: { name: a.name, url: a.browser_download_url, size: Number(a.size) || 0 },
    };
  }
  if (best) best.newer = compareVersions(best.version, currentVersion) > 0;
  return best;
}

/** "WAVS Wall 0.2.0.app" -> "0.2.0"; anything else -> null. */
export function backupVersion(fileName) {
  const m = /^WAVS Wall (.+)\.app$/.exec(fileName);
  return m && parseVersion(m[1]) ? m[1] : null;
}

/**
 * From app backups [{ file, version, mtime }] sorted newest first, the one Roll Back offers: the
 * newest that is not the running version and not older than MIN_ROLLBACK_VERSION. Or null.
 */
export function pickRollback(backups, currentVersion) {
  for (const b of Array.isArray(backups) ? backups : []) {
    if (!b || !parseVersion(b.version) || b.version === currentVersion) continue;
    if (compareVersions(b.version, MIN_ROLLBACK_VERSION) < 0) continue;
    return b;
  }
  return null;
}

/** "shows-0.2.3-2026-12-08-213005" (local time): sorts by date within a version. */
export function showsBackupName(version, d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const safe = String(version).replace(/[^0-9A-Za-z.+-]/g, '_');
  return `shows-${safe}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/**
 * Copy <dataDir>/shows to <dataDir>/backups/shows-<version>-<date>/ and keep only the newest `keep`
 * shows-* copies. Returns the copy's path, or null when there is no shows folder. Throws if the
 * copy fails (the caller then must not install anything); a failed prune is only logged.
 */
export function backupShows({ dataDir, version, now = new Date(), keep = KEEP_SHOW_BACKUPS, log = () => {} }) {
  const showsDir = path.join(dataDir, 'shows');
  const backupsDir = path.join(dataDir, 'backups');
  if (!fs.existsSync(showsDir)) { log(`updater: no shows folder at ${showsDir}; nothing to back up`); return null; }
  fs.mkdirSync(backupsDir, { recursive: true });
  let dest = path.join(backupsDir, showsBackupName(version, now));
  for (let i = 2; fs.existsSync(dest); i++) dest = path.join(backupsDir, `${showsBackupName(version, now)}-${i}`);
  try {
    fs.cpSync(showsDir, dest, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
  } catch (e) {
    try { fs.rmSync(dest, { recursive: true, force: true }); } catch { /* ignore */ }
    throw e;
  }
  const stamp = Date.now();
  try { fs.utimesSync(dest, stamp / 1000, stamp / 1000); } catch { /* ordering falls back to the copy time */ }
  log(`updater: shows backed up to ${dest}`);
  let old = [];
  try {
    old = fs.readdirSync(backupsDir)
      .filter((f) => /^shows-/.test(f))
      .map((f) => { const full = path.join(backupsDir, f); return { full, mtime: fs.statSync(full).mtimeMs }; })
      .sort((a, b) => b.mtime - a.mtime || (a.full < b.full ? 1 : -1))
      .slice(Math.max(1, keep));
  } catch (e) { log('updater: could not list show backups:', e); }
  for (const o of old) {
    if (o.full === dest) continue;
    try { fs.rmSync(o.full, { recursive: true, force: true }); log(`updater: removed old show backup ${o.full}`); } catch (e) { log('updater: could not remove show backup', o.full, e); }
  }
  return dest;
}

/* ---------- the shell script that swaps bundles after we exit ---------- */

const SWAP_SCRIPT = `#!/bin/bash
# WAVS Wall updater: replace the app bundle once the running app has quit.
# Args: PID CURRENT_APP NEW_APP BACKUP_APP LOG_FILE WHAT
PID="$1"; CURRENT="$2"; NEW="$3"; BACKUP="$4"; LOG="$5"; WHAT="$6"
log() { echo "$(date '+%Y-%m-%d %H:%M:%S.000') [updater script $$] $WHAT: $*" >> "$LOG"; }
log "waiting for WAVS Wall (pid $PID) to quit"
i=0
while kill -0 "$PID" 2>/dev/null; do
  i=$((i+1))
  if [ "$i" -gt 600 ]; then log "still running after 60 s; nothing changed"; exit 1; fi
  sleep 0.1
done
sleep 0.5
if [ ! -d "$NEW" ]; then log "new app missing at $NEW; reopening the current one"; open "$CURRENT"; exit 1; fi
mkdir -p "$(dirname "$BACKUP")"
rm -rf "$BACKUP"
if ! mv "$CURRENT" "$BACKUP"; then log "could not move $CURRENT to $BACKUP; reopening the current one"; open "$CURRENT"; exit 1; fi
touch "$BACKUP"
log "old app moved to $BACKUP"
if ! mv "$NEW" "$CURRENT"; then
  log "could not move the new app into place; restoring the old one"
  rm -rf "$CURRENT"
  mv "$BACKUP" "$CURRENT" && log "old app restored" || log "RESTORE FAILED: the old app is at $BACKUP"
  open "$CURRENT"
  exit 1
fi
xattr -dr com.apple.quarantine "$CURRENT" 2>/dev/null
log "new app in place at $CURRENT; opening it"
open "$CURRENT" || log "open failed; start WAVS Wall by hand"
`;

/* ---------- Electron side ---------- */

function run(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 120000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { err.message += stderr ? `: ${String(stderr).trim()}` : ''; reject(err); } else resolve(String(stdout));
    });
  });
}

async function plistKey(appPath, key) {
  return (await run('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', path.join(appPath, 'Contents', 'Info.plist')])).trim();
}

/**
 * @param {object} o
 * @param {typeof import('electron')} o.electron
 * @param {(...parts) => void} o.log            the app's log function
 * @param {() => string} o.logFile              path of today's log file (the swap script appends to it)
 * @param {string} o.dataDir                    ~/Documents/WAVS Wall
 * @param {() => Electron.BrowserWindow|null} o.getControl
 * @param {() => void} o.onMenuChange           rebuild the application menu
 * @param {(why: string) => void} o.quitWithoutAsking
 * @param {() => void} [o.flush]                write the open show to disk now (before the shows backup)
 */
export function createUpdater({ electron, log, logFile, dataDir, getControl, onMenuChange, quitWithoutAsking, flush = () => {} }) {
  const { app, dialog, net, shell } = electron;
  const backupsDir = path.join(dataDir, 'backups');
  let available = null; // release found by a check that is newer than this app
  let busy = false;     // a check, download or swap is in progress

  const progress = (f) => { const c = getControl(); if (c && !c.isDestroyed()) c.setProgressBar(f); };
  const box = async (opts) => {
    try { app.focus({ steal: true }); } catch { /* ignore */ }
    return dialog.showMessageBox({ buttons: ['OK'], ...opts });
  };
  const fail = (message, detail) => { log(`updater: ${message}${detail ? ` (${detail})` : ''}`); return box({ type: 'warning', message, detail }); };

  /** Path of the running .app bundle, or null when running from source. */
  function bundlePath() {
    let p = app.getPath('exe');
    while (p && p !== path.dirname(p)) {
      if (p.endsWith('.app')) return p;
      p = path.dirname(p);
    }
    return null;
  }

  /** Why the running bundle can't be replaced, or null if it can. */
  function notReplaceable(bundle) {
    if (process.platform !== 'darwin') return 'Updates are only supported on the Mac.';
    if (!app.isPackaged || !bundle) return 'WAVS Wall is running from source code, not an installed app. Update it with git instead.';
    if (bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/')) {
      return 'WAVS Wall is running from the disk image or a temporary location. Quit it, drag WAVS Wall into the Applications folder, open it from there, then try again.';
    }
    try {
      fs.accessSync(path.dirname(bundle), fs.constants.W_OK);
      fs.accessSync(bundle, fs.constants.W_OK);
    } catch {
      return `WAVS Wall can't replace itself at ${bundle} (no permission). Drag WAVS Wall into the Applications folder (or any folder you can write to), open it from there, then try again.`;
    }
    return null;
  }

  function listBackups() {
    try {
      return fs.readdirSync(backupsDir)
        .map((f) => ({ file: path.join(backupsDir, f), version: backupVersion(f) }))
        .filter((b) => b.version)
        .map((b) => ({ ...b, mtime: fs.statSync(b.file).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
    } catch { return []; }
  }

  /** Newest backup of a version other than the running one, never older than MIN_ROLLBACK_VERSION. */
  function rollbackTarget() {
    return pickRollback(listBackups(), app.getVersion());
  }

  function pruneBackups() {
    for (const b of listBackups().slice(KEEP_BACKUPS)) {
      try { fs.rmSync(b.file, { recursive: true, force: true }); log(`updater: removed old backup ${b.file}`); } catch (e) { log('updater: could not remove backup', b.file, e); }
    }
  }

  async function fetchLatest() {
    let res;
    try {
      res = await net.fetch(RELEASES_URL, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    } catch (e) {
      const err = new Error("Couldn't reach GitHub. Check the internet connection and try again.");
      err.cause = e;
      throw err;
    }
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
      const when = reset > Date.now() ? ` Try again after ${new Date(reset).toLocaleTimeString()}.` : ' Try again in an hour.';
      throw new Error(`GitHub is limiting update checks from this network right now.${when}`);
    }
    if (!res.ok) throw new Error(`GitHub answered ${res.status} ${res.statusText}. Try again later.`);
    return pickRelease(await res.json(), app.getVersion());
  }

  /** silent: no dialogs at all (launch check). */
  async function check({ silent }) {
    if (busy) { if (!silent) await box({ type: 'info', message: 'An update is already in progress.' }); return; }
    busy = true;
    let rel;
    try {
      log(`updater: checking for updates (${silent ? 'automatic' : 'menu'}; this is ${app.getVersion()})`);
      rel = await fetchLatest();
    } catch (e) {
      log(`updater: check failed: ${e.message}${e.cause ? ` (${e.cause.message || e.cause})` : ''}`);
      busy = false;
      if (!silent) await box({ type: 'warning', message: "Couldn't check for updates", detail: e.message });
      return;
    }
    busy = false;
    log(`updater: latest release ${rel ? `${rel.version} (${rel.newer ? 'newer' : 'not newer'})` : 'none found'}`);
    const was = available?.version;
    available = rel && rel.newer ? rel : null;
    if (was !== available?.version) onMenuChange();
    if (silent) return;
    if (!available) {
      await box({ type: 'info', message: "You're up to date", detail: `WAVS Wall ${app.getVersion()} is the newest version.` + (rel ? '' : ' (No WAVS Wall release was found on GitHub.)') });
      return;
    }
    await offerInstall(available);
  }

  async function offerInstall(rel) {
    const notes = rel.notes.length > 1500 ? `${rel.notes.slice(0, 1500)}\n…` : rel.notes;
    const { response } = await box({
      type: 'info',
      buttons: ['Install and Restart', 'Later'],
      defaultId: 1,
      cancelId: 1,
      message: `WAVS Wall ${rel.version} is available`,
      detail: `You have ${app.getVersion()}.\n\n${notes || '(No release notes.)'}\n\n${BLACK_WARNING}`,
    });
    if (response !== 0) { log(`updater: operator chose Later for ${rel.version}`); return; }
    log(`updater: operator chose Install and Restart for ${rel.version}`);
    await install(rel);
  }

  async function download(rel, dest) {
    log(`updater: downloading ${rel.asset.url} (${rel.asset.size} bytes) to ${dest}`);
    const ac = new AbortController();
    let stall = setTimeout(() => ac.abort(), 30000);
    const fd = fs.openSync(dest, 'w');
    let got = 0;
    try {
      const res = await net.fetch(rel.asset.url, { headers: { 'User-Agent': USER_AGENT }, signal: ac.signal, cache: 'no-store' });
      if (!res.ok || !res.body) throw new Error(`download answered ${res.status} ${res.statusText}`);
      const total = Number(res.headers.get('content-length')) || rel.asset.size;
      const reader = res.body.getReader();
      let lastPct = -1;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(stall);
        stall = setTimeout(() => ac.abort(), 30000);
        fs.writeSync(fd, value);
        got += value.length;
        if (total) {
          progress(Math.min(got / total, 1));
          const pct = Math.floor((got / total) * 10) * 10;
          if (pct !== lastPct) { lastPct = pct; log(`updater: downloaded ${pct}%`); }
        }
      }
    } catch (e) {
      throw new Error(ac.signal.aborted ? 'The download stalled (no data for 30 seconds).' : `The download failed: ${e.message}`);
    } finally {
      clearTimeout(stall);
      fs.closeSync(fd);
    }
    if (rel.asset.size && got !== rel.asset.size) throw new Error(`The download is incomplete (${got} of ${rel.asset.size} bytes).`);
    log(`updater: download complete (${got} bytes)`);
  }

  /** Check a bundle before swapping it in. Throws with a plain-English reason. */
  async function verifyBundle(appPath, version, current) {
    if (!fs.existsSync(path.join(appPath, 'Contents', 'Info.plist'))) throw new Error(`${appPath} is not an app (no Info.plist).`);
    const got = await plistKey(appPath, 'CFBundleShortVersionString');
    if (got !== version) throw new Error(`The app says it is version ${got}, expected ${version}.`);
    const id = await plistKey(appPath, 'CFBundleIdentifier');
    const ourId = await plistKey(current, 'CFBundleIdentifier').catch(() => null);
    if (ourId && id !== ourId) throw new Error(`The app is ${id}, not WAVS Wall (${ourId}).`);
    const exe = path.join(appPath, 'Contents', 'MacOS', await plistKey(appPath, 'CFBundleExecutable'));
    fs.accessSync(exe, fs.constants.X_OK);
    log(`updater: ${appPath} checked: ${id} ${got}, executable ${exe}`);
  }

  /**
   * Back up the shows, start the detached swap script, then quit through the normal quit path
   * without asking. Throws (and changes nothing) if the shows can't be backed up.
   */
  function swapAndQuit({ current, next, what }) {
    try { flush(); } catch (e) { log('updater: saving the show before the backup failed:', e); }
    try {
      backupShows({ dataDir, version: app.getVersion(), log });
    } catch (e) {
      throw new Error(`Your shows could not be backed up to ${backupsDir} (${e.message}). Check free disk space.`);
    }
    const backup = path.join(backupsDir, `WAVS Wall ${app.getVersion()}.app`);
    const script = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-wall-swap-')), 'swap.sh');
    fs.writeFileSync(script, SWAP_SCRIPT, { mode: 0o755 });
    const args = [script, String(process.pid), current, next, backup, logFile(), what];
    log(`updater: starting swap script ${script}: current ${current}, new ${next}, backup ${backup}`);
    const child = spawn('/bin/bash', args, { detached: true, stdio: 'ignore' });
    child.on('error', (e) => log('updater: swap script failed to start:', e));
    child.unref();
    quitWithoutAsking(`${what}: restarting into the new version`);
  }

  async function install(rel) {
    const current = bundlePath();
    const why = notReplaceable(current);
    if (why) { await fail("WAVS Wall can't update itself here", why); return; }
    if (busy) { await box({ type: 'info', message: 'An update is already in progress.' }); return; }
    busy = true;
    let tmp = null;
    try {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-wall-update-'));
      const zip = path.join(tmp, rel.asset.name);
      progress(0);
      await download(rel, zip);
      progress(2); // indeterminate while unzipping
      const out = path.join(tmp, 'app');
      fs.mkdirSync(out);
      log(`updater: unzipping with ditto to ${out}`);
      await run('/usr/bin/ditto', ['-x', '-k', zip, out]);
      const apps = fs.readdirSync(out).filter((f) => f.endsWith('.app'));
      const name = apps.includes('WAVS Wall.app') ? 'WAVS Wall.app' : apps.length === 1 ? apps[0] : null;
      if (!name) throw new Error(`The download doesn't contain WAVS Wall.app (found: ${apps.join(', ') || 'nothing'}).`);
      const next = path.join(out, name);
      await verifyBundle(next, rel.version, current);
      fs.rmSync(zip, { force: true });
      progress(-1);
      swapAndQuit({ current, next, what: `update ${app.getVersion()} -> ${rel.version}` });
    } catch (e) {
      progress(-1);
      busy = false;
      if (tmp) fs.rm(tmp, { recursive: true, force: true }, () => {});
      await fail('The update was not installed', `${e.message}\n\nNothing was changed; WAVS Wall keeps running.`);
    }
  }

  async function rollBack() {
    const target = rollbackTarget();
    if (!target) { await box({ type: 'info', message: 'There is no previous version to roll back to.' }); return; }
    const current = bundlePath();
    const why = notReplaceable(current);
    if (why) { await fail("WAVS Wall can't roll back here", why); return; }
    if (busy) { await box({ type: 'info', message: 'An update is already in progress.' }); return; }
    const { response } = await box({
      type: 'warning',
      buttons: ['Roll Back and Restart', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: `Roll back to WAVS Wall ${target.version}?`,
      detail: `You have ${app.getVersion()}. It will be kept as a backup.\n\n${BLACK_WARNING}`,
    });
    if (response !== 0) { log(`updater: roll back to ${target.version} cancelled`); return; }
    log(`updater: operator chose roll back to ${target.version} (${target.file})`);
    busy = true;
    try {
      await verifyBundle(target.file, target.version, current);
      swapAndQuit({ current, next: target.file, what: `roll back ${app.getVersion()} -> ${target.version}` });
    } catch (e) {
      busy = false;
      await fail('The roll back did not happen', `${e.message}\n\nNothing was changed; WAVS Wall keeps running.`);
    }
  }

  const guard = (fn) => () => { fn().catch((e) => { busy = false; progress(-1); log('updater: unexpected error:', e); }); };

  return {
    /** Prune old backups and schedule the silent check. Call once after the app is ready. */
    start() {
      pruneBackups();
      setTimeout(() => { check({ silent: true }).catch((e) => log('updater: silent check error:', e)); }, SILENT_CHECK_MS);
    },
    /** Items for the app menu (rebuild the menu when onMenuChange is called). */
    menuItems() {
      const items = [available
        ? { id: 'check-updates', label: `Update Available (v${available.version})…`, click: guard(() => offerInstall(available)) }
        : { id: 'check-updates', label: 'Check for Updates…', click: guard(() => check({ silent: false })) }];
      const back = rollbackTarget();
      if (back) items.push({ id: 'roll-back', label: `Roll Back to Previous Version (v${back.version})…`, click: guard(rollBack) });
      return items;
    },
  };
}
