// Run with npm test (node --test test/*.test.js). Pure keepalive helpers only; no Electron, no launchctl.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LABEL, LAUNCHD_ENV, DEFAULT_ENABLED, createKeepAlive, buildPlist, bundleOf, eligibility, isEnabled, tokenFresh,
  decideManualStart, decideLaunchdStart, parseLaunchctlPrint, xmlEscape,
} from '../electron/keepalive.mjs';

const EXE = '/Applications/WAVS Wall.app/Contents/MacOS/WAVS Wall';

test('label is derived from the bundle id', () => {
  assert.equal(LABEL, 'com.wavs.wall.keepalive');
});

test('plist has the keys launchd needs, with the right values', () => {
  const xml = buildPlist({ exe: EXE, stderrPath: '/Users/x/Library/Logs/WAVS Wall/launchd-stderr.log' });
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<!DOCTYPE plist/);
  assert.match(xml, /<key>Label<\/key>\s*<string>com\.wavs\.wall\.keepalive<\/string>/);
  assert.match(xml, /<key>ProgramArguments<\/key>\s*<array>\s*<string>\/Applications\/WAVS Wall\.app\/Contents\/MacOS\/WAVS Wall<\/string>\s*<\/array>/);
  assert.match(xml, /<key>KeepAlive<\/key>\s*<dict>\s*<key>SuccessfulExit<\/key>\s*<false\/>\s*<\/dict>/);
  assert.match(xml, /<key>RunAtLoad<\/key>\s*<true\/>/);
  assert.match(xml, /<key>ThrottleInterval<\/key>\s*<integer>5<\/integer>/);
  assert.match(xml, /<key>ProcessType<\/key>\s*<string>Interactive<\/string>/);
  assert.match(xml, /<key>LimitLoadToSessionType<\/key>\s*<string>Aqua<\/string>/);
  assert.match(xml, /<key>AbandonProcessGroup<\/key>\s*<true\/>/);
  assert.match(xml, new RegExp(`<key>${LAUNCHD_ENV}</key>\\s*<string>1</string>`));
  assert.ok(!xml.includes('Documents'), 'launchd cannot open files in ~/Documents (TCC)');
});

test('plist escapes XML special characters and rejects relative paths', () => {
  const xml = buildPlist({ exe: '/Applications/A&B <x>.app/Contents/MacOS/A&B' });
  assert.ok(xml.includes('/Applications/A&amp;B &lt;x&gt;.app/Contents/MacOS/A&amp;B'));
  assert.ok(!xml.includes('StandardErrorPath'));
  assert.throws(() => buildPlist({ exe: 'WAVS Wall' }));
  assert.throws(() => buildPlist({}));
  assert.equal(xmlEscape(`"'`), '&quot;&apos;');
});

test('plist parses as a property list with the expected values', (t) => {
  // plistlib is Python's plist parser (what plutil -lint checks on the Mac).
  let py;
  try { execFileSync('python3', ['-c', 'import plistlib'], { stdio: 'ignore' }); py = 'python3'; } catch { t.skip('python3 not available'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keepalive-test-'));
  const file = path.join(dir, 'a.plist');
  fs.writeFileSync(file, buildPlist({ exe: EXE, stderrPath: '/Users/x/Library/Logs/WAVS Wall/launchd-stderr.log' }));
  const out = execFileSync(py, ['-I', '-c', 'import plistlib,json,sys; print(json.dumps(plistlib.load(open(sys.argv[1],"rb"))))', file], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(JSON.parse(out), {
    Label: 'com.wavs.wall.keepalive',
    AssociatedBundleIdentifiers: ['com.wavs.wall'],
    ProgramArguments: [EXE],
    EnvironmentVariables: { [LAUNCHD_ENV]: '1' },
    RunAtLoad: true,
    KeepAlive: { SuccessfulExit: false },
    ThrottleInterval: 5,
    ProcessType: 'Interactive',
    LimitLoadToSessionType: 'Aqua',
    AbandonProcessGroup: true,
    StandardErrorPath: '/Users/x/Library/Logs/WAVS Wall/launchd-stderr.log',
  });
});

test('bundleOf finds the .app around the executable', () => {
  assert.equal(bundleOf(EXE), '/Applications/WAVS Wall.app');
  assert.equal(bundleOf('/usr/local/bin/electron'), null);
  assert.equal(bundleOf(undefined), null);
});

test('only an installed, packaged copy in /Applications is eligible', () => {
  assert.deepEqual(eligibility({ platform: 'darwin', isPackaged: true, exe: EXE }), { ok: true, bundle: '/Applications/WAVS Wall.app', exe: EXE });
  assert.equal(eligibility({ platform: 'linux', isPackaged: true, exe: EXE }).ok, false);
  assert.equal(eligibility({ platform: 'darwin', isPackaged: false, exe: '/repo/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron' }).ok, false);
  assert.match(eligibility({ platform: 'darwin', isPackaged: true, exe: '/Volumes/WAVS Wall 0.2.1/WAVS Wall.app/Contents/MacOS/WAVS Wall' }).reason, /disk image/);
  assert.match(eligibility({ platform: 'darwin', isPackaged: true, exe: '/private/var/folders/ab/T/AppTranslocation/1234/d/WAVS Wall.app/Contents/MacOS/WAVS Wall' }).reason, /temporary/);
  assert.match(eligibility({ platform: 'darwin', isPackaged: true, exe: '/Users/x/Downloads/WAVS Wall.app/Contents/MacOS/WAVS Wall' }).reason, /not in \/Applications/);
  assert.equal(eligibility({ platform: 'darwin', isPackaged: true, exe: '/Applications/Sub/WAVS Wall.app/Contents/MacOS/WAVS Wall' }).ok, false);
});

test('setting defaults to OFF; only an explicit true on an eligible copy turns it on', () => {
  assert.equal(DEFAULT_ENABLED, false);
  assert.equal(isEnabled({}, true), false);
  assert.equal(isEnabled(null, true), false);
  assert.equal(isEnabled({ reopenAfterCrash: 'yes' }, true), false);
  assert.equal(isEnabled({ reopenAfterCrash: false }, true), false);
  assert.equal(isEnabled({ reopenAfterCrash: true }, true), true);
  assert.equal(isEnabled({ reopenAfterCrash: true }, false), false);
});

test('handover token freshness', () => {
  const now = 1_000_000;
  assert.equal(tokenFresh({ time: now - 1000 }, now), true);
  assert.equal(tokenFresh({ time: now - 61_000 }, now), false);
  assert.equal(tokenFresh({ time: now + 60_000 }, now), false, 'clock far in the future');
  assert.equal(tokenFresh(null, now), false);
  assert.equal(tokenFresh({}, now), false);
});

test('manual start hands over only when eligible and enabled', () => {
  assert.equal(decideManualStart({ enabled: true, eligible: true }).action, 'handover');
  assert.equal(decideManualStart({ enabled: false, eligible: true }).action, 'run');
  assert.equal(decideManualStart({ enabled: true, eligible: false }).action, 'run');
});

const now = 10_000_000;
const dead = { pid: 4242, started: now - 60_000, crashRecorded: false };

test('launchd start: turned off -> exit (and unload)', () => {
  const d = decideLaunchdStart({ enabled: false, token: { time: now }, marker: dead, markerPidAlive: false, now });
  assert.equal(d.action, 'exit');
  assert.equal(d.recordCrash, false);
});

test('launchd start at login after a clean quit -> exit without running', () => {
  const d = decideLaunchdStart({ enabled: true, token: null, marker: null, markerPidAlive: false, now });
  assert.equal(d.action, 'exit');
  assert.match(d.reason, /nothing to recover/);
});

test('launchd start with a fresh handover token -> run, even after many crashes', () => {
  const d = decideLaunchdStart({ enabled: true, token: { pid: 1, time: now - 500 }, marker: null, markerPidAlive: false, crashes: [now - 1, now - 2, now - 3, now - 4], now });
  assert.equal(d.action, 'run');
  assert.equal(d.via, 'handover');
  assert.equal(d.recordCrash, false);
});

test('handover after an unclean previous run counts that crash once', () => {
  assert.equal(decideLaunchdStart({ enabled: true, token: { time: now }, marker: dead, markerPidAlive: false, now }).recordCrash, true);
  assert.equal(decideLaunchdStart({ enabled: true, token: { time: now }, marker: { ...dead, crashRecorded: true }, markerPidAlive: false, now }).recordCrash, false);
});

test('stale token is ignored', () => {
  const d = decideLaunchdStart({ enabled: true, token: { time: now - 120_000 }, marker: null, markerPidAlive: false, now });
  assert.equal(d.action, 'exit');
});

test('launchd start while the marker pid is alive -> exit (already running)', () => {
  const d = decideLaunchdStart({ enabled: true, token: null, marker: dead, markerPidAlive: true, now });
  assert.equal(d.action, 'exit');
  assert.match(d.reason, /already running/);
});

test('kill -9 sequence: crashes 1-3 reopen, the 4th stays down', () => {
  const crashes = [];
  const results = [];
  for (let i = 0; i < 4; i++) {
    const t = now + i * 15_000;
    const d = decideLaunchdStart({ enabled: true, token: null, marker: { ...dead, crashRecorded: false }, markerPidAlive: false, crashes: [...crashes], now: t, maxCrashes: 3 });
    if (d.recordCrash) crashes.push(t);
    results.push(d.action);
    assert.equal(d.crashCount, i + 1);
  }
  assert.deepEqual(results, ['run', 'run', 'run', 'stay-down']);
});

test('uncaughtException crash (already counted by onFatal) is not counted twice', () => {
  const d = decideLaunchdStart({ enabled: true, token: null, marker: { ...dead, crashRecorded: true }, markerPidAlive: false, crashes: [now - 1000, now - 2000, now - 3000], now, maxCrashes: 3 });
  assert.equal(d.action, 'run');
  assert.equal(d.recordCrash, false);
  assert.equal(d.crashCount, 3);
  assert.equal(d.via, 'crash');
});

test('parseLaunchctlPrint picks the useful lines', () => {
  const text = `gui/501/com.wavs.wall.keepalive = {
\tactive count = 1
\tpath = /Users/x/Library/LaunchAgents/com.wavs.wall.keepalive.plist
\ttype = LaunchAgent
\tstate = running

\tprogram = /Applications/WAVS Wall.app/Contents/MacOS/WAVS Wall
\truns = 3
\tpid = 1234
\tlast exit code = (never exited)
\tlast terminating signal = Killed: 9
\tenvironment = {
\t\tWAVS_WALL_LAUNCHD => 1
\t}
}`;
  const p = parseLaunchctlPrint(text);
  assert.equal(p.state, 'running');
  assert.equal(p.pid, '1234');
  assert.equal(p.runs, '3');
  assert.equal(p['last terminating signal'], 'Killed: 9');
  assert.equal(p.program, '/Applications/WAVS Wall.app/Contents/MacOS/WAVS Wall');
  assert.deepEqual(parseLaunchctlPrint(''), {});
});

/* ---------- startup with launchctl, home dir and platform injected (no real launchctl) ---------- */

function harness({ settings, exe = EXE, isPackaged = true, env = {}, onLaunchctl } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'keepalive-startup-'));
  const dataDir = path.join(root, 'data');
  const stateDir = path.join(dataDir, 'logs');
  const homeDir = path.join(root, 'home');
  fs.mkdirSync(stateDir, { recursive: true });
  if (settings) fs.writeFileSync(path.join(dataDir, 'app-settings.json'), JSON.stringify(settings));
  const calls = { launchctl: [], request: 0, release: 0, logs: [] };
  let crashes = [];
  const ka = createKeepAlive({
    app: { isPackaged, getPath: () => exe },
    log: (...p) => calls.logs.push(p.join(' ')),
    dataDir, stateDir, maxCrashes: 3,
    recentCrashes: () => crashes, saveCrashes: (l) => { crashes = l; },
    platform: 'darwin', homeDir, env,
    runLaunchctl: (args) => { calls.launchctl.push(args); return onLaunchctl ? onLaunchctl(args, { stateDir }) : { ok: false, out: 'not loaded' }; },
  });
  const lock = { requestLock: () => { calls.request++; return true; }, releaseLock: () => { calls.release++; } };
  const files = () => {
    const list = [];
    const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else list.push(path.relative(root, p)); } };
    walk(root);
    return list.sort();
  };
  return { ka, lock, calls, files, stateDir, cleanup: () => fs.rmSync(root, { recursive: true, force: true }), getCrashes: () => crashes };
}

test('OFF (default, no settings file): startup is the old path, no launchctl, no plist, no files', () => {
  const h = harness();
  try {
    const before = h.files();
    const r = h.ka.startup(h.lock);
    assert.deepEqual(r, { action: 'run', lock: true });
    assert.equal(h.ka.enabled(), false);
    assert.equal(h.calls.launchctl.length, 0, 'no launchctl calls');
    assert.equal(h.calls.request, 1);
    assert.equal(h.calls.release, 0, 'lock never released (no handover)');
    assert.deepEqual(h.files(), before, 'no plist, token or run marker written');
    h.ka.logLaunchdStatus(); h.ka.markCleanExit(); h.ka.markCrashRecorded();
    assert.equal(h.calls.launchctl.length, 0);
    assert.deepEqual(h.files(), before);
  } finally { h.cleanup(); }
});

test('OFF explicitly, after an unclean previous run: still the old path, crash counter untouched', () => {
  const h = harness({ settings: { reopenAfterCrash: false } });
  try {
    // A marker left by an earlier run with protection on, whose pid is gone.
    fs.writeFileSync(path.join(h.stateDir, 'run-marker.json'), JSON.stringify({ pid: 2 ** 22 + 12345, started: Date.now() - 60000, crashRecorded: false }));
    const before = h.files();
    const r = h.ka.startup(h.lock);
    assert.equal(r.action, 'run');
    assert.equal(h.calls.launchctl.length, 0);
    assert.equal(h.calls.release, 0);
    assert.deepEqual(h.files(), before);
    assert.deepEqual(h.getCrashes(), []);
  } finally { h.cleanup(); }
});

test('not eligible (dmg) even with the setting ON: old path, no launchctl', () => {
  const h = harness({ settings: { reopenAfterCrash: true }, exe: '/Volumes/WAVS Wall/WAVS Wall.app/Contents/MacOS/WAVS Wall' });
  try {
    const before = h.files();
    assert.equal(h.ka.startup(h.lock).action, 'run');
    assert.equal(h.calls.launchctl.length, 0);
    assert.deepEqual(h.files(), before);
  } finally { h.cleanup(); }
});

test('ON by hand: a manual launch writes the plist and hands over to launchd', () => {
  const h = harness({
    settings: { reopenAfterCrash: true },
    // Simulate launchd: kickstart starts the launchd copy, which takes the handover token.
    onLaunchctl: (args, { stateDir }) => {
      if (args[0] === 'kickstart') fs.renameSync(path.join(stateDir, 'handover.json'), path.join(stateDir, 'handover.json.taken'));
      return { ok: args[0] !== 'print', out: '' };
    },
  });
  try {
    const r = h.ka.startup(h.lock);
    assert.equal(r.action, 'exit');
    assert.equal(h.calls.release, 1);
    assert.deepEqual(h.calls.launchctl.map((a) => a[0]), ['print', 'enable', 'bootstrap', 'kickstart']);
    assert.ok(h.files().some((f) => f.endsWith(path.join('LaunchAgents', 'com.wavs.wall.keepalive.plist'))));
  } finally { h.cleanup(); }
});
