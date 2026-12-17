/**
 * Reopen WAVS Wall after a full crash of the Electron process (native crash, kill -9, the GPU
 * process taking the main process down), not only after an uncaughtException.
 *
 * Default OFF (Lead, Dec 8): with the setting off, or on a copy that isn't installed in
 * /Applications, startup is the old path: take the single-instance lock and run. No launchctl call,
 * no plist written, no handover, no run marker. The operator turns it on in the Wall menu.
 *
 * How it works (when on)
 * - A per-user LaunchAgent, ~/Library/LaunchAgents/com.wavs.wall.keepalive.plist, runs the installed
 *   app's executable with KeepAlive { SuccessfulExit: false }: a normal Quit exits 0 and stays closed,
 *   anything else (signal, non-zero exit) is started again by launchd (ThrottleInterval 5 s).
 * - launchd only restarts a process it started itself. So when the operator opens the app the normal
 *   way (Finder, Dock, the updater's `open`), that copy hands over: it writes a handover token,
 *   releases the single-instance lock, asks launchd to start the job, waits until the launchd copy
 *   has taken the token, then exits 0. If the hand-over does not complete within 10 s, it takes the
 *   token back and runs the wall itself (unprotected, logged).
 * - SuccessfulExit implies RunAtLoad (launchd.plist(5)); the plist also says RunAtLoad true so the
 *   behaviour does not depend on that. The launchd copy therefore decides itself whether it has a
 *   reason to run: a fresh handover token, or a previous run that did not end with a clean quit
 *   (its run marker is still there and its pid is gone). With no reason (login after a clean quit,
 *   or the job being loaded) it exits 0 without touching the single-instance lock.
 * - Give-up rule: more than MAX_CRASHES crashes within CRASH_WINDOW_MS and the launchd copy stays
 *   down (exit 0, so launchd does not restart it), with a log line and a dialog.
 *
 * The pure helpers (no Electron, no fs) are tested in test/keepalive.test.js.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const BUNDLE_ID = 'com.wavs.wall'; // package.json build.appId
export const LABEL = `${BUNDLE_ID}.keepalive`;
export const LAUNCHD_ENV = 'WAVS_WALL_LAUNCHD';
export const THROTTLE_S = 5;
export const TOKEN_MAX_AGE_MS = 60 * 1000;
export const HANDOVER_WAIT_MS = 10 * 1000;

/* ---------- pure helpers ---------- */

export function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** The LaunchAgent plist (XML) that keeps `exe` running until it exits 0. */
export function buildPlist({ label = LABEL, exe, bundleId = BUNDLE_ID, stderrPath, throttle = THROTTLE_S }) {
  if (!exe || !path.isAbsolute(exe)) throw new Error(`executable must be an absolute path (got ${exe})`);
  const s = (v) => `<string>${xmlEscape(v)}</string>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>Label</key>
\t${s(label)}
\t<key>AssociatedBundleIdentifiers</key>
\t<array>
\t\t${s(bundleId)}
\t</array>
\t<key>ProgramArguments</key>
\t<array>
\t\t${s(exe)}
\t</array>
\t<key>EnvironmentVariables</key>
\t<dict>
\t\t<key>${LAUNCHD_ENV}</key>
\t\t${s('1')}
\t</dict>
\t<key>RunAtLoad</key>
\t<true/>
\t<key>KeepAlive</key>
\t<dict>
\t\t<key>SuccessfulExit</key>
\t\t<false/>
\t</dict>
\t<key>ThrottleInterval</key>
\t<integer>${Math.max(1, Math.round(throttle))}</integer>
\t<key>ProcessType</key>
\t${s('Interactive')}
\t<key>LimitLoadToSessionType</key>
\t${s('Aqua')}
\t<key>AbandonProcessGroup</key>
\t<true/>
${stderrPath ? `\t<key>StandardErrorPath</key>\n\t${s(stderrPath)}\n` : ''}</dict>
</plist>
`;
}

/** The .app bundle that contains `exe`, or null. */
export function bundleOf(exe) {
  const m = /^(.*?\.app)\/Contents\/MacOS\/[^/]+$/.exec(String(exe || ''));
  return m ? m[1] : null;
}

/**
 * Can this copy use the LaunchAgent? Only an installed, packaged copy directly in /Applications
 * (not the dmg, not App Translocation, not `npm start`): the agent points at a fixed path.
 */
export function eligibility({ platform, isPackaged, exe }) {
  if (platform !== 'darwin') return { ok: false, reason: 'not macOS' };
  if (!isPackaged) return { ok: false, reason: 'running from source (npm start)' };
  const bundle = bundleOf(exe);
  if (!bundle) return { ok: false, reason: `not inside an .app bundle (${exe})` };
  if (bundle.startsWith('/Volumes/')) return { ok: false, reason: `running from the disk image (${bundle})` };
  if (bundle.includes('/AppTranslocation/')) return { ok: false, reason: `running from a temporary location (${bundle})` };
  if (path.dirname(bundle) !== '/Applications') return { ok: false, reason: `not in /Applications (${bundle})` };
  return { ok: true, bundle, exe };
}

/**
 * Setting default: OFF (Lead decision, Dec 8: unverified on macOS; turn it on by hand from the Wall
 * menu for testing, flip the default to ON in a later version once the hardware steps pass).
 * Only an explicit `reopenAfterCrash: true` on an eligible copy turns it on.
 */
export const DEFAULT_ENABLED = false;
export function isEnabled(settings, eligible) {
  if (!eligible) return false;
  const v = settings?.reopenAfterCrash;
  return typeof v === 'boolean' ? v : DEFAULT_ENABLED;
}

export function tokenFresh(token, now, maxAge = TOKEN_MAX_AGE_MS) {
  return Boolean(token && typeof token.time === 'number' && token.time <= now + 5000 && now - token.time < maxAge);
}

/**
 * Started NOT by launchd: run here, or hand over to launchd?
 * @returns {{ action: 'run'|'handover', reason: string }}
 */
export function decideManualStart({ enabled, eligible }) {
  if (!eligible) return { action: 'run', reason: 'reopen-after-crash not available here' };
  if (!enabled) return { action: 'run', reason: 'reopen-after-crash is turned off' };
  return { action: 'handover', reason: 'reopen-after-crash is on: handing over to launchd' };
}

/**
 * Started by launchd (the LaunchAgent): is there a reason to run?
 * Called BEFORE the single-instance lock is taken, so a copy with no reason never touches it.
 * @param {object} o
 * @param {boolean} o.enabled      the setting (false also when not eligible)
 * @param {object|null} o.token    handover token { pid, time } or null
 * @param {object|null} o.marker   run marker { pid, started, crashRecorded } of the previous run, or null
 * @param {boolean} o.markerPidAlive the marker's pid is a live process
 * @param {number[]} o.crashes     recent crash times (within the window), NOT including this one
 * @returns {{ action: 'run'|'exit'|'stay-down', reason: string, recordCrash: boolean, via: string|null, crashCount: number }}
 */
export function decideLaunchdStart({ enabled, token, marker, markerPidAlive, crashes = [], now, maxCrashes = 3 }) {
  const count = crashes.length;
  if (!enabled) return { action: 'exit', reason: 'reopen-after-crash is turned off (or not available): unloading the LaunchAgent', recordCrash: false, via: null, crashCount: count };
  if (tokenFresh(token, now)) {
    // The operator opened the app; never refuse that. Still count a crash the previous run left behind.
    const unclean = Boolean(marker && !markerPidAlive);
    const record = unclean && !marker.crashRecorded;
    return { action: 'run', reason: 'handover from a manual launch', recordCrash: record, via: 'handover', crashCount: count + (record ? 1 : 0) };
  }
  if (!marker) return { action: 'exit', reason: 'started by launchd at load with nothing to recover (last quit was clean)', recordCrash: false, via: null, crashCount: count };
  if (markerPidAlive) return { action: 'exit', reason: `WAVS Wall is already running (pid ${marker.pid})`, recordCrash: false, via: null, crashCount: count };
  const record = !marker.crashRecorded;
  const total = count + (record ? 1 : 0);
  if (total > maxCrashes) {
    return { action: 'stay-down', reason: `${total} crashes in the last 5 minutes: staying down (more than ${maxCrashes})`, recordCrash: record, via: null, crashCount: total };
  }
  return { action: 'run', reason: `previous run (pid ${marker.pid}) did not quit cleanly: reopened by launchd (crash ${total} of ${maxCrashes} allowed in 5 minutes)`, recordCrash: record, via: 'crash', crashCount: total };
}

/** The interesting lines of `launchctl print gui/<uid>/<label>`. */
export function parseLaunchctlPrint(text) {
  const out = {};
  for (const line of String(text || '').split('\n')) {
    const m = /^\s*([a-z][a-z ]*[a-z])\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const k = m[1];
    if (['state', 'pid', 'runs', 'last exit code', 'last terminating signal', 'program', 'path'].includes(k) && !(k in out)) out[k] = m[2].trim();
  }
  return out;
}

/* ---------- Electron side (macOS) ---------- */

function sleepSync(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/**
 * @param {object} o
 * @param {Electron.App} o.app
 * @param {(...parts) => void} o.log
 * @param {string} o.dataDir   ~/Documents/WAVS Wall (settings file)
 * @param {string} o.stateDir  where the run marker and handover token live (the logs folder)
 * @param {() => number[]} o.recentCrashes
 * @param {(times: number[]) => void} o.saveCrashes
 * @param {number} o.maxCrashes
 */
export function createKeepAlive({
  app, log, dataDir, stateDir, recentCrashes, saveCrashes, maxCrashes,
  // Injected only by tests:
  platform = process.platform, homeDir = os.homedir(), env = process.env, runLaunchctl = null,
}) {
  const uid = typeof process.getuid === 'function' ? process.getuid() : 0;
  const domain = `gui/${uid}`;
  const service = `${domain}/${LABEL}`;
  const plistPath = path.join(homeDir, 'Library', 'LaunchAgents', `${LABEL}.plist`);
  const stderrPath = path.join(homeDir, 'Library', 'Logs', 'WAVS Wall', 'launchd-stderr.log'); // not ~/Documents: launchd can't open files there (TCC)
  const settingsFile = path.join(dataDir, 'app-settings.json');
  const markerFile = path.join(stateDir, 'run-marker.json');
  const tokenFile = path.join(stateDir, 'handover.json');

  // Read and clear the flag so nothing we spawn (swap script, relaunch) inherits it.
  const underLaunchd = env[LAUNCHD_ENV] === '1';
  delete env[LAUNCHD_ENV];

  const elig = eligibility({ platform, isPackaged: app.isPackaged, exe: app.getPath('exe') });
  let settings = readJson(settingsFile) || {};
  let unloadAtExit = false;
  let launchedVia = underLaunchd ? 'launchd' : 'manual';

  const launchctl = (...args) => {
    if (runLaunchctl) return runLaunchctl(args);
    try {
      const out = execFileSync('/bin/launchctl', args, { timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      return { ok: true, out };
    } catch (e) {
      return { ok: false, out: `${e.stdout || ''}${e.stderr || ''}`.trim() || e.message, code: e.status };
    }
  };
  const loaded = () => launchctl('print', service).ok;

  function saveSettings() {
    try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2)); } catch (e) { log('keepalive: could not save settings:', e); }
  }

  function trimStderrLog() {
    try { if (fs.statSync(stderrPath).size > 5 * 1024 * 1024) fs.truncateSync(stderrPath, 0); } catch { /* none yet */ }
  }

  /** Write the plist; (re)load it if it changed or isn't loaded. Only call while no launchd copy runs the wall. */
  function install() {
    const want = buildPlist({ exe: elig.exe, stderrPath });
    let have = null;
    try { have = fs.readFileSync(plistPath, 'utf8'); } catch { /* not there */ }
    const isLoaded = loaded();
    if (have === want && isLoaded) return true;
    if (isLoaded) { const r = launchctl('bootout', service); log(`keepalive: LaunchAgent changed; bootout ${r.ok ? 'ok' : `failed: ${r.out}`}`); }
    fs.mkdirSync(path.dirname(plistPath), { recursive: true });
    fs.mkdirSync(path.dirname(stderrPath), { recursive: true });
    fs.writeFileSync(plistPath, want);
    launchctl('enable', service); // in case it was disabled with `launchctl disable`
    const r = launchctl('bootstrap', domain, plistPath);
    if (!r.ok && !loaded()) { log(`keepalive: launchctl bootstrap failed: ${r.out}`); return false; }
    log(`keepalive: LaunchAgent loaded (${plistPath} -> ${elig.exe})`);
    return true;
  }

  function uninstallNow() {
    try { fs.rmSync(plistPath, { force: true }); } catch (e) { log('keepalive: could not remove plist:', e); }
    if (loaded()) { const r = launchctl('bootout', service); log(`keepalive: LaunchAgent unloaded ${r.ok ? '' : `(bootout: ${r.out})`}`); }
  }

  /** Unload after this process has gone (booting out our own job would kill us now). */
  function uninstallAfterExit() {
    try { fs.rmSync(plistPath, { force: true }); } catch { /* ignore */ }
    try {
      const child = spawn('/bin/sh', ['-c', `sleep 2; /bin/launchctl bootout '${service}' 2>/dev/null; exit 0`], { detached: true, stdio: 'ignore' });
      child.unref();
    } catch (e) { log('keepalive: could not schedule bootout:', e); }
  }

  function writeMarker() {
    try {
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(markerFile, JSON.stringify({ pid: process.pid, started: Date.now(), via: launchedVia, crashRecorded: false }));
    } catch (e) { log('keepalive: could not write run marker:', e); }
  }

  function recordCrash(now = Date.now()) { saveCrashes([...recentCrashes(now), now]); }

  /**
   * Decide before anything else runs. Returns 'run' (take the single-instance lock and start
   * normally) or 'exit' (exit 0 now; already logged). `requestLock` / `releaseLock` wrap
   * app.requestSingleInstanceLock / releaseSingleInstanceLock.
   */
  function startup({ requestLock, releaseLock }) {
    const enabled = isEnabled(settings, elig.ok);
    const marker = readJson(markerFile);
    const markerAlive = Boolean(marker && pidAlive(marker.pid) && marker.pid !== process.pid);
    const now = Date.now();

    if (!underLaunchd) {
      if (marker && !markerAlive) {
        log(`keepalive: previous run (pid ${marker.pid}, started ${new Date(marker.started).toISOString()}) did not quit cleanly${marker.crashRecorded ? ' (crash already logged)' : ''}`);
      }
      const d = decideManualStart({ enabled, eligible: elig.ok });
      if (!elig.ok) log(`keepalive: Reopen Automatically After a Crash not available: ${elig.reason}`);
      if (!requestLock()) return { action: 'exit', lock: false, reason: 'another WAVS Wall is already running; this one quits' };
      if (d.action === 'run') {
        // Protection off or not available: exactly the old startup (lock only). No launchctl, no plist,
        // no handover token, no run marker, no crash counting.
        return { action: 'run', lock: true };
      }
      // Hand over to launchd.
      try {
        trimStderrLog();
        fs.mkdirSync(stateDir, { recursive: true });
        fs.writeFileSync(tokenFile, JSON.stringify({ pid: process.pid, time: now }));
        releaseLock();
        if (!install()) throw new Error('LaunchAgent could not be loaded');
        const k = launchctl('kickstart', service); // no-op if RunAtLoad already started it
        if (!k.ok) log(`keepalive: kickstart: ${k.out}`);
        const until = Date.now() + HANDOVER_WAIT_MS;
        while (Date.now() < until) {
          if (!fs.existsSync(tokenFile)) {
            log(`keepalive: handed over to launchd (${service}); this copy exits`);
            return { action: 'exit', lock: false };
          }
          sleepSync(100);
        }
        // Take the token back atomically; if that fails, the launchd copy took it just now.
        try { fs.renameSync(tokenFile, `${tokenFile}.cancelled`); } catch {
          log('keepalive: handed over to launchd (late); this copy exits');
          return { action: 'exit', lock: false };
        }
        throw new Error(`the launchd copy did not start within ${HANDOVER_WAIT_MS / 1000} s`);
      } catch (e) {
        try { fs.rmSync(tokenFile, { force: true }); } catch { /* ignore */ }
        log(`keepalive: HANDOVER FAILED (${e.message}); running without crash protection this time`);
        launchedVia = 'manual (handover failed)';
        if (!requestLock()) return { action: 'exit', lock: false, reason: 'another WAVS Wall took over; this one quits' };
        if (marker && !markerAlive && !marker.crashRecorded) recordCrash(now);
        writeMarker();
        return { action: 'run', lock: true };
      }
    }

    // Started by launchd.
    const token = readJson(tokenFile);
    const d = decideLaunchdStart({ enabled, token, marker, markerPidAlive: markerAlive, crashes: recentCrashes(now), now, maxCrashes });
    if (d.recordCrash && d.action !== 'run') recordCrash(now);
    if (d.action === 'exit') {
      log(`keepalive: launchd start, not running: ${d.reason}`);
      if (!enabled) uninstallAfterExit();
      return { action: 'exit', lock: false };
    }
    if (d.action === 'stay-down') {
      log(`keepalive: ${d.reason}. Open WAVS Wall by hand to start it again.`);
      try { fs.rmSync(markerFile, { force: true }); } catch { /* ignore */ }
      return { action: 'exit', lock: false, stayDown: d };
    }
    if (!requestLock()) { log('keepalive: launchd start, but another WAVS Wall holds the lock; this one exits'); return { action: 'exit', lock: false }; }
    if (d.via === 'handover') {
      try { fs.renameSync(tokenFile, `${tokenFile}.taken`); } catch { /* the manual copy cancelled; we hold the lock, so we run and it quits */ }
      launchedVia = 'launchd (handover)';
    } else {
      launchedVia = 'launchd (after crash)';
    }
    if (d.recordCrash) recordCrash(now);
    log(`keepalive: RELAUNCH REASON: ${d.reason}`);
    writeMarker();
    return { action: 'run', lock: true, via: d.via };
  }

  return {
    underLaunchd,
    eligible: elig,
    get launchedVia() { return launchedVia; },
    enabled: () => isEnabled(settings, elig.ok),
    startup,
    /** onFatal: the crash is already counted; the next start must not count it again. */
    markCrashRecorded() {
      const m = readJson(markerFile);
      if (m && m.pid === process.pid) { try { fs.writeFileSync(markerFile, JSON.stringify({ ...m, crashRecorded: true })); } catch { /* ignore */ } }
    },
    /** Clean exit (Quit, update, give-up): the next launchd start has nothing to recover. */
    markCleanExit() {
      const m = readJson(markerFile);
      if (m && m.pid === process.pid) { try { fs.rmSync(markerFile, { force: true }); } catch { /* ignore */ } }
      if (unloadAtExit) uninstallAfterExit();
    },
    /** After ready: log what launchd knows about the previous exit. */
    logLaunchdStatus() {
      if (!underLaunchd) return;
      const r = launchctl('print', service);
      const p = parseLaunchctlPrint(r.out);
      log(`keepalive: launchd job ${service}: state ${p.state ?? '?'}, runs ${p.runs ?? '?'}, last exit code ${p['last exit code'] ?? '?'}${p['last terminating signal'] ? `, last terminating signal ${p['last terminating signal']}` : ''}`);
    },
    /** Wall menu checkbox. Returns a message for the operator, or null. */
    setEnabled(on) {
      on = Boolean(on);
      settings = { ...settings, reopenAfterCrash: on };
      saveSettings();
      log(`keepalive: Reopen Automatically After a Crash turned ${on ? 'ON' : 'OFF'} (Wall menu; running ${launchedVia})`);
      if (!elig.ok) return null;
      if (on) {
        unloadAtExit = false;
        if (underLaunchd) {
          // Our job is still loaded (bootout was deferred): put the plist file back for the next login.
          try { fs.writeFileSync(plistPath, buildPlist({ exe: elig.exe, stderrPath })); } catch (e) { log('keepalive: could not write plist:', e); }
          return null;
        }
        return 'Crash protection starts the next time WAVS Wall is opened. It is not active for this session.';
      }
      if (underLaunchd) {
        unloadAtExit = true; // booting out our own job now would close the wall
        try { fs.rmSync(plistPath, { force: true }); } catch { /* ignore */ }
        return null;
      }
      uninstallNow();
      return null;
    },
  };
}
