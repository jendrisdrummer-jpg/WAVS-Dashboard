/**
 * WAVS Wall for Mac: runs the engine, opens the control window, and puts the output window
 * fullscreen on the display that feeds the LED processor.
 */
import * as electron from 'electron';
import { app, BrowserWindow, Menu, dialog, powerMonitor, powerSaveBlocker, screen, session, shell, systemPreferences } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWall } from '../engine/server.js';
import { createUpdater } from './updater.mjs';
import { createKeepAlive } from './keepalive.mjs';
import { wallIsMoving } from './guards.mjs';

const PORT = Number(process.env.WAVS_WALL_PORT || 7300);
const OSC_PORT = Number(process.env.WAVS_WALL_OSC || 7000);

let wall;
let control = null;
let output = null;
let identifyWins = [];
let quitConfirmed = false; // the operator said Quit (or there's nothing to ask about)
let quitting = false;      // windows are closing; the engine stops in will-quit
let quitAsking = false;    // the Quit question is open (a second Cmd+Q must not open another)
let stopping = false;
let engineStopped = false;
// Wall > Full Screen Output: force the output fullscreen even with one display. Session only,
// never saved, so a restart with one display is back in the safe windowed mode.
let forceFullscreen = false;

/*
 * Logs: ~/Documents/WAVS Wall/logs/wall-YYYY-MM-DD.log (same data folder as the engine).
 * Written synchronously so the last lines before a crash are on disk. Logging never throws.
 */
const DATA_DIR = process.env.WAVS_WALL_DATA || path.join(os.homedir(), 'Documents', 'WAVS Wall');
const LOG_DIR = path.join(DATA_DIR, 'logs');
const CRASH_FILE = path.join(LOG_DIR, 'crashes.json'); // times of recent main-process crashes
const CRASH_WINDOW_MS = 5 * 60 * 1000;
const MAX_CRASHES = 3; // more than this many in CRASH_WINDOW_MS: stay down

function pad(n, w = 2) { return String(n).padStart(w, '0'); }
function stamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}
function logFile(d = new Date()) { return path.join(LOG_DIR, `wall-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.log`); }

function log(...parts) {
  const text = parts.map((p) => (p instanceof Error ? (p.stack || p.message) : typeof p === 'string' ? p : safeJson(p))).join(' ');
  const line = `${stamp()} [pid ${process.pid}] ${text}\n`;
  try { process.stdout.write(line); } catch { /* no console */ }
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(logFile(), line);
  } catch { /* disk full or no permission: keep running */ }
}
function safeJson(v) { try { return JSON.stringify(v); } catch { return String(v); } }

/** Delete log files older than 30 days so the folder doesn't grow forever. */
function pruneLogs() {
  try {
    const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
    for (const f of fs.readdirSync(LOG_DIR)) {
      if (!/^wall-\d{4}-\d{2}-\d{2}\.log$/.test(f)) continue;
      const full = path.join(LOG_DIR, f);
      if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
    }
  } catch { /* ignore */ }
}

function recentCrashes(now = Date.now()) {
  try {
    const list = JSON.parse(fs.readFileSync(CRASH_FILE, 'utf8'));
    return Array.isArray(list) ? list.filter((t) => typeof t === 'number' && now - t < CRASH_WINDOW_MS && t <= now) : [];
  } catch { return []; }
}
function saveCrashes(list) {
  try { fs.mkdirSync(LOG_DIR, { recursive: true }); fs.writeFileSync(CRASH_FILE, JSON.stringify(list)); } catch { /* ignore */ }
}

/*
 * Reopen after a full crash (electron/keepalive.mjs): a LaunchAgent restarts the app when it exits
 * with anything but 0. Decided here, before the single-instance lock and before anything else starts.
 */
let keepalive = null;

/*
 * Main-process crash: log it, then relaunch, unless this is crash number 4+ within 5 minutes,
 * in which case show an error and stay down (no relaunch loop). Runs at most once.
 */
let crashing = false;
function onFatal(kind, err) {
  if (crashing) { log(`${kind} while already handling a crash:`, err instanceof Error ? err : String(err)); return; }
  crashing = true;
  quitting = true; // window close handlers must not hold anything up
  log(`FATAL ${kind}:`, err instanceof Error ? err : String(err));
  saveBeforeExit(kind);
  const now = Date.now();
  const crashes = [...recentCrashes(now), now];
  saveCrashes(crashes);
  keepalive?.markCrashRecorded();
  if (crashes.length > MAX_CRASHES) {
    log(`${crashes.length} crashes in the last 5 minutes: NOT relaunching. Start WAVS Wall again by hand.`);
    keepalive?.markCleanExit(); // the LaunchAgent must not start it either
    try {
      dialog.showErrorBox('WAVS Wall stopped',
        `WAVS Wall crashed ${crashes.length} times in 5 minutes, so it will not restart by itself.\n\n`
        + `${err instanceof Error ? err.message : String(err)}\n\n`
        + `Open WAVS Wall again to restart it. Logs: ${LOG_DIR}`);
    } catch { /* no UI available */ }
    app.exit(0); // exit 0: launchd treats it as a normal quit and does not restart it
    return;
  }
  if (keepalive?.underLaunchd) {
    // launchd restarts us after the non-zero exit; app.relaunch() would start a second copy.
    log(`exiting with code 1 so launchd reopens WAVS Wall (crash ${crashes.length} of ${MAX_CRASHES} allowed in 5 minutes)`);
    app.exit(1);
    return;
  }
  log(`relaunching (crash ${crashes.length} of ${MAX_CRASHES} allowed in 5 minutes)`);
  try { app.relaunch(); } catch (e) { log('relaunch failed:', e); }
  app.exit(1);
}
/** Write the show and live state to disk before an app.exit() that skips will-quit. Never throws. */
function saveBeforeExit(why) {
  try {
    if (wall && typeof wall.flush === 'function') { wall.flush(); log(`show and live state saved (${why})`); }
  } catch (e) { log(`saving before exit failed (${why}):`, e); }
}
process.on('uncaughtException', (err) => onFatal('uncaughtException', err));
// A failed promise (a dropped network request, say) is logged, not treated as a crash: relaunching would
// blank the wall for a few seconds over something the engine already recovers from.
process.on('unhandledRejection', (reason) => log(`unhandledRejection (not fatal): ${reason?.stack || reason}`));

let startup;
try {
  keepalive = createKeepAlive({ app, log, dataDir: DATA_DIR, stateDir: LOG_DIR, recentCrashes, saveCrashes, maxCrashes: MAX_CRASHES });
  startup = keepalive.startup({ requestLock: () => app.requestSingleInstanceLock(), releaseLock: () => app.releaseSingleInstanceLock() });
} catch (e) {
  // Never let crash protection stop the app from starting: fall back to the plain single-instance lock.
  log('keepalive: setup failed; running without it:', e);
  const keepaliveFailed = keepalive?.underLaunchd ? 'launchd' : 'manual';
  keepalive = { underLaunchd: keepaliveFailed === 'launchd', eligible: { ok: false }, launchedVia: `${keepaliveFailed} (keepalive setup failed)`, enabled: () => false, markCrashRecorded() {}, markCleanExit() {}, logLaunchdStatus() {}, setEnabled: () => null };
  startup = (app.hasSingleInstanceLock() || app.requestSingleInstanceLock()) ? { action: 'run' } : { action: 'exit', reason: 'another WAVS Wall is already running; this one quits' };
}
const gotLock = startup.action === 'run';
if (!gotLock && !startup.stayDown) {
  if (startup.reason) log(startup.reason);
  quitConfirmed = true; quitting = true; // no question, no QUIT log line
  app.quit();
}
app.on('second-instance', () => { if (control) { if (control.isMinimized()) control.restore(); control.focus(); } });

// Video must keep playing smoothly even when the window isn't focused.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function displays() {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: String(d.id),
    label: d.label || `Display ${i + 1}`,
    primary: d.id === primary,
    bounds: d.bounds,
    size: d.size,
    scaleFactor: d.scaleFactor,
    pixels: { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) },
  }));
}

/** The chosen display, or else the first display that isn't the main one, or else the main one. */
function targetDisplay() {
  const s = wall.show.settings.output;
  const all = screen.getAllDisplays();
  return all.find((d) => String(d.id) === String(s.displayId))
    || all.find((d) => d.id !== screen.getPrimaryDisplay().id)
    || screen.getPrimaryDisplay();
}

/**
 * Where the output window should be: fullscreen on a display, or a fixed-size window.
 * Returns null when the output is turned off.
 */
function outputPlan() {
  const s = wall.show.settings.output;
  if (!s.enabled) return null;
  const d = targetDisplay();
  // With just one display (for example the wall display was unplugged), use a window so the
  // control window stays usable, unless the operator forced fullscreen from the Wall menu.
  const only = screen.getAllDisplays().length === 1;
  const windowed = !forceFullscreen && (Boolean(s.windowed) || only);
  // The override is part of the plan, so toggling it changes the plan key (#29).
  const forced = forceFullscreen;
  if (windowed) {
    const b = d.workArea;
    return { windowed, forced, onTop: false, displayId: d.id, bounds: { x: b.x + 40, y: b.y + 40, width: Math.min(960, b.width - 80), height: Math.min(400, b.height - 80) } };
  }
  // Forced fullscreen on the only display: not always-on-top, so Cmd+Tab, the control window and
  // the Quit question can still come in front of it.
  return { windowed, forced, onTop: !(forced && only), displayId: d.id, bounds: { ...d.bounds } };
}

/** Forced fullscreen and the output covers the only display: nothing should be raised over it. */
function forcedOnOnlyDisplay() {
  return forceFullscreen && screen.getAllDisplays().length === 1;
}

/**
 * A display was added or removed: drop the override (before placing the output), so a cable glitch
 * on the wall can never leave the output covering the operator's only screen.
 */
function clearForceFullscreen(why) {
  if (!forceFullscreen) return;
  forceFullscreen = false;
  const item = Menu.getApplicationMenu()?.getMenuItemById('force-fullscreen');
  if (item) item.checked = false;
  log(`Full Screen Output OFF (${why}; cleared automatically)`);
}

function setForceFullscreen(on) {
  on = Boolean(on);
  const item = Menu.getApplicationMenu()?.getMenuItemById('force-fullscreen');
  if (item) item.checked = on;
  if (on === forceFullscreen) return;
  forceFullscreen = on;
  log(`Full Screen Output ${on ? 'ON' : 'OFF'} (Wall menu, this session only; ${screen.getAllDisplays().length} display(s), output ${output ? 'open' : 'off'})`);
  placeOutput();
  if (on) {
    // Bring the output to the front; raise nothing over it.
    if (output && !output.isDestroyed() && output.isVisible()) { output.moveTop(); output.focus(); }
  } else if (control && !control.isDestroyed()) {
    if (control.isMinimized()) control.restore();
    control.show();
    control.focus();
  }
}

let appliedPlan = ''; // JSON of the plan last applied to the shown output window

/*
 * Renderer watchdog for the output and control windows.
 * - render-process-gone (crash, OOM, killed): reload, with a growing delay if it keeps crashing.
 * - hung: every second the main process runs a no-op in the page; if one hasn't answered after
 *   5 s, the renderer is killed and reloaded. Skipped while the page is loading. Chromium's own
 *   'unresponsive' event is logged too, but it can come much later than 5 s.
 * Sleep: on resume the pending ping is dropped so time asleep never counts as hung.
 */
const HANG_MS = 5000;
const watchdogs = new Set();
// While a native dialog of ours is open (the Quit question, Clear Everything?), the main process may be
// stuck in a modal loop and can't see the pages answer: don't judge hangs, and start fresh afterwards.
// A sheet on a visible window doesn't block, so hang checks go on while it is open.
let watchdogHold = 0;
function holdWatchdogs(modal) { if (modal) watchdogHold++; return modal; }
function releaseWatchdogs(held) {
  if (held) watchdogHold = Math.max(0, watchdogHold - 1);
  for (const w of watchdogs) w.resume();
}

function watchRenderer(win, name) {
  const wc = win.webContents;
  let reloadTimer = null;
  let recentGone = []; // times of recent crashes, for back-off
  let ping = null;     // { id, sent } of the outstanding ping
  let pingId = 0;
  const mono = () => Number(process.hrtime.bigint() / 1000000n); // doesn't advance while asleep

  const reloadSoon = (why) => {
    if (quitting || crashing || win.isDestroyed() || reloadTimer) return;
    const now = Date.now();
    recentGone = recentGone.filter((t) => now - t < 60000);
    recentGone.push(now);
    const delay = [500, 1000, 2000, 5000][Math.min(recentGone.length - 1, 3)];
    log(`${name} window: ${why}; reloading in ${delay} ms (${recentGone.length} in the last minute)`);
    reloadTimer = setTimeout(() => {
      reloadTimer = null;
      ping = null;
      if (quitting || win.isDestroyed()) return;
      try { wc.reload(); } catch (e) { log(`${name} window: reload failed:`, e); }
    }, delay);
  };

  wc.on('render-process-gone', (_e, details) => {
    if (quitting) return;
    reloadSoon(`renderer gone (reason ${details?.reason}, exit code ${details?.exitCode})`);
  });
  win.on('unresponsive', () => log(`${name} window: Chromium reports it unresponsive`));
  win.on('responsive', () => log(`${name} window: responsive again`));
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (isMainFrame) log(`${name} window: failed to load ${url}: ${code} ${desc}`);
  });
  wc.on('did-finish-load', () => { ping = null; });

  const timer = setInterval(() => {
    if (quitting || win.isDestroyed()) return;
    if (watchdogHold || reloadTimer || wc.isLoading() || wc.isCrashed()) { ping = null; return; }
    if (ping) {
      if (mono() - ping.sent > HANG_MS) {
        ping = null;
        log(`${name} window: page has not responded for over ${HANG_MS / 1000} s; killing its renderer`);
        try { wc.forcefullyCrashRenderer(); } catch (e) { log(`${name} window: could not kill renderer:`, e); }
        reloadSoon('renderer hung'); // render-process-gone may also fire; reloadSoon runs once
      }
      return;
    }
    const id = ++pingId;
    ping = { id, sent: mono() };
    wc.executeJavaScript('0', false).then(
      () => { if (ping && ping.id === id) ping = null; },
      () => { if (ping && ping.id === id) ping = null; }, // navigation or a reload: not a hang
    );
  }, 1000);

  // resume(): forget the outstanding ping (after sleep, or after one of our modal dialogs).
  const dog = { resume: () => { ping = null; } };
  watchdogs.add(dog);
  win.on('closed', () => { clearInterval(timer); clearTimeout(reloadTimer); watchdogs.delete(dog); });
}

function createOutput(plan) {
  // Always frameless: the same window serves fullscreen and windowed mode, so it is never
  // recreated when the wall display goes away and comes back (#28). A recreated window would
  // reload the page and restart backgrounds and clips.
  const win = new BrowserWindow({
    title: 'WAVS Wall Output',
    backgroundColor: '#000000',
    frame: false,
    show: false,
    ...plan.bounds,
    enableLargerThanScreen: true,
    webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.setMenuBarVisibility(false);
  // main=1: this window is the one output that reports clip time, clip ends, errors and devices.
  win.loadURL(`http://127.0.0.1:${PORT}/output?main=1`);
  // The output only goes away when the app quits or Output on is turned off (that path uses
  // destroy(), which skips 'close'). Cmd+W or Window > Close on the output must not blank the wall.
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    if (forcedOnOnlyDisplay()) return; // forced fullscreen on the only display: raise nothing over it
    if (control && !control.isDestroyed()) { if (control.isMinimized()) control.restore(); control.show(); control.focus(); }
  });
  win.on('closed', () => { if (output === win) { output = null; appliedPlan = ''; } });
  // Fullscreen is applied only after the window is shown: simple fullscreen on a hidden window
  // can misbehave. If ready-to-show never comes (page failed to paint), show it anyway.
  const reveal = () => {
    clearTimeout(fallback);
    if (win.isDestroyed() || win.isVisible()) return;
    win.showInactive();
    placeOutput();
  };
  const fallback = setTimeout(reveal, 5000);
  win.once('ready-to-show', reveal);
  watchRenderer(win, 'Output');
  log('output window created', plan);
  return win;
}

function placeOutput() {
  if (quitting) return;
  const plan = outputPlan();
  if (!plan) {
    if (output) { log('output turned off: closing output window'); output.destroy(); output = null; appliedPlan = ''; }
    return;
  }
  if (!output) { output = createOutput(plan); return; } // placed once it's shown
  if (!output.isVisible()) return;
  // Only touch the window when the display, its bounds or the settings changed (#29).
  const key = JSON.stringify(plan);
  if (key === appliedPlan) return;
  appliedPlan = key;
  log('placing output window', plan);
  const mac = process.platform === 'darwin';
  // Leave fullscreen first: simple fullscreen fills the screen the window is on, so moving to
  // another display (or a changed resolution) means out, move, back in.
  if (mac ? output.isSimpleFullScreen() : output.isFullScreen()) {
    if (mac) output.setSimpleFullScreen(false); else output.setFullScreen(false);
  }
  if (plan.windowed) {
    output.setAlwaysOnTop(false);
    output.setVisibleOnAllWorkspaces(false);
    output.setBounds(plan.bounds);
  } else {
    output.setBounds(plan.bounds);
    if (plan.onTop) {
      output.setAlwaysOnTop(true, 'screen-saver');
      output.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } else {
      output.setAlwaysOnTop(false);
      output.setVisibleOnAllWorkspaces(false);
    }
    // Simple fullscreen: no Spaces animation and nothing else can cover it.
    if (mac) output.setSimpleFullScreen(true); else output.setFullScreen(true);
  }
}

function identify() {
  for (const w of identifyWins) w.destroy();
  identifyWins = screen.getAllDisplays().map((d, i) => {
    const w = new BrowserWindow({ ...d.bounds, frame: false, transparent: true, alwaysOnTop: true, focusable: false, skipTaskbar: true, hasShadow: false });
    w.setIgnoreMouseEvents(true);
    const label = `${d.label || `Display ${i + 1}`}<br><small>${Math.round(d.size.width * d.scaleFactor)}×${Math.round(d.size.height * d.scaleFactor)}</small>`;
    w.loadURL(`data:text/html,${encodeURIComponent(`<body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font:800 9vh Helvetica;color:#fff;text-align:center;background:rgba(37,99,235,.75)">${label}</body>`)}`);
    return w;
  });
  setTimeout(() => { for (const w of identifyWins) w.destroy(); identifyWins = []; }, 3000);
}

function createControl() {
  control = new BrowserWindow({
    title: 'WAVS Wall',
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0b0d12',
    webPreferences: { backgroundThrottling: false },
  });
  control.loadURL(`http://127.0.0.1:${PORT}/control`);
  control.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  control.on('close', (e) => {
    // Closing the control window means quitting: send it through the one quit path, which asks.
    if (quitConfirmed) return;
    e.preventDefault();
    setImmediate(() => app.quit());
  });
  control.on('closed', () => { control = null; });
  watchRenderer(control, 'Control');
}

/*
 * Updates (WAVS Wall > Check for Updates…). Never installs on its own: the launch check only changes
 * the menu label. Installing quits through the normal quit path without the question, because the
 * operator already confirmed in the update dialog.
 */
const updater = createUpdater({
  electron,
  log,
  logFile: () => logFile(),
  dataDir: DATA_DIR,
  getControl: () => control,
  onMenuChange: () => buildMenu(),
  flush: () => { if (wall && typeof wall.flush === 'function') wall.flush(); },
  quitWithoutAsking: (why) => {
    log(`QUIT for ${why} (operator confirmed in the update dialog)`);
    quitConfirmed = true;
    app.quit();
  },
});

function buildMenu() {
  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        ...updater.menuItems(),
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'Wall',
      submenu: [
        // No keyboard shortcuts on these three (P2-1): a menu shortcut fires whenever any WAVS Wall
        // window has focus, including while typing in the control page, and Clear Everything would
        // skip the question the control page asks. Use the menu or the control page buttons.
        { label: 'Blackout', click: () => { log('Blackout toggled (Wall menu)'); wall.run('blackout', 'toggle'); } },
        { label: 'Clear Everything…', click: () => { clearEverythingFromMenu(); } },
        { label: 'Test Pattern', click: () => { log('Test Pattern toggled (Wall menu)'); wall.run('test', 'toggle'); } },
        { type: 'separator' },
        {
          id: 'force-fullscreen',
          label: 'Full Screen Output',
          type: 'checkbox',
          checked: forceFullscreen,
          accelerator: 'CmdOrCtrl+Shift+F',
          click: (item) => setForceFullscreen(item.checked),
        },
        { label: 'Reload Output', click: () => { log('Reload Output (menu)'); output?.reload(); } },
        { label: 'Identify Displays', click: identify },
        { label: 'Open Media Folder', click: () => shell.openPath(`${wall.dataDir}/media`) },
        {
          id: 'reopen-after-crash',
          label: keepalive.eligible.ok ? 'Reopen Automatically After a Crash' : 'Reopen Automatically After a Crash (installed app only)',
          type: 'checkbox',
          checked: keepalive.enabled(),
          enabled: keepalive.eligible.ok,
          click: (item) => {
            const msg = keepalive.setEnabled(item.checked);
            if (msg) dialog.showMessageBox({ type: 'info', message: 'Reopen Automatically After a Crash is on', detail: msg, buttons: ['OK'] }).catch(() => {});
          },
        },
        { label: 'Open Logs Folder', click: () => { try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch { /* ignore */ } shell.openPath(LOG_DIR); } },
      ],
    },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** Wall > Clear Everything…: asks first (Cancel is the default) when a video, audio clip or camera is live. */
let clearAsking = false;
async function clearEverythingFromMenu() {
  if (clearAsking || !wall) return;
  if (wallIsMoving(wall.show, wall.live)) {
    clearAsking = true;
    const parent = control && !control.isDestroyed() && control.isVisible() && !control.isMinimized() ? control : null;
    const held = holdWatchdogs(!parent);
    let response = 1;
    try {
      const opts = { type: 'warning', buttons: ['Clear Everything', 'Cancel'], defaultId: 1, cancelId: 1, message: 'Clear everything?', detail: 'A video or camera is on the wall right now. It will be cut.' };
      ({ response } = await (parent ? dialog.showMessageBox(parent, opts) : dialog.showMessageBox(opts)));
    } catch (e) {
      log('Clear Everything question failed; nothing cleared:', e);
    } finally {
      clearAsking = false;
      releaseWatchdogs(held);
    }
    if (response !== 0) { log('Clear Everything (Wall menu) cancelled'); return; }
  }
  if (quitting || !wall) return;
  log('Clear Everything (Wall menu)');
  wall.run('clear', 'all');
}

app.whenReady().then(async () => {
  if (startup.stayDown) {
    try {
      dialog.showErrorBox('WAVS Wall stopped',
        `WAVS Wall crashed ${startup.stayDown.crashCount} times in 5 minutes, so it will not reopen by itself.\n\n`
        + `Open WAVS Wall again to restart it. Logs: ${LOG_DIR}`);
    } catch { /* no UI */ }
    app.exit(0); // 0: launchd leaves it closed
    return;
  }
  if (!gotLock) return; // another WAVS Wall is running, or this copy handed over to launchd; quitting
  pruneLogs();
  const crashes = recentCrashes();
  log(`START WAVS Wall ${app.getVersion()} (Electron ${process.versions.electron}, macOS ${process.getSystemVersion?.() || os.release()})`
    + `, launched ${keepalive.launchedVia}, reopen after crash ${keepalive.enabled() ? 'ON' : 'OFF'}`
    + (crashes.length ? `, ${crashes.length} crash(es) in the last 5 minutes` : ''));
  keepalive.logLaunchdStatus();
  if (startup.via === 'handover') app.focus({ steal: true }); // the operator just opened it; a crash relaunch doesn't steal focus
  log('displays', displays().map((d) => `${d.label} id ${d.id}${d.primary ? ' (main)' : ''} ${d.pixels.width}x${d.pixels.height} @${d.scaleFactor}x at ${d.bounds.x},${d.bounds.y}`).join('; '));
  // Capture devices: allow camera access for our own pages only.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(['media', 'mediaKeySystem', 'speaker-selection'].includes(permission) && wc.getURL().startsWith(`http://127.0.0.1:${PORT}/`)));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => ['media', 'speaker-selection'].includes(permission));
  if (process.platform === 'darwin') systemPreferences.askForMediaAccess?.('camera').catch(() => {});

  try {
    wall = createWall({ port: PORT, oscPort: OSC_PORT, host: '0.0.0.0', electron: true, getDisplays: displays, appInfo: { version: app.getVersion() } });
  } catch (err) {
    // P1-5: no data folder (disk full, no permission, a file where the folder should be). Say so, then
    // quit with exit code 0 so the keepalive LaunchAgent doesn't reopen it in a loop.
    wall = undefined;
    log('engine could not be created (data folder):', err);
    const reason = err?.code ? `${err.message || err.code}` : String(err?.message || err);
    try {
      dialog.showErrorBox('WAVS Wall could not start',
        `WAVS Wall can't save to ${DATA_DIR}: ${reason}.\n\nCheck free disk space, and that the folder exists and is not locked. Logs: ${LOG_DIR}`);
    } catch { /* no UI */ }
    quitConfirmed = true; quitting = true;
    keepalive.markCleanExit();
    app.exit(0);
    return;
  }
  try {
    await wall.start();
  } catch (err) {
    log('engine could not start:', err);
    dialog.showErrorBox('WAVS Wall could not start', err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is WAVS Wall already running?` : err.message);
    app.quit();
    return;
  }
  // Don't let the Mac sleep or dim the wall.
  powerSaveBlocker.start('prevent-display-sleep');

  buildMenu();
  createControl();
  placeOutput();
  updater.start();

  let last = JSON.stringify(wall.show.settings.output);
  wall.events.on('settings', (s) => {
    const now = JSON.stringify(s.output);
    if (now !== last) { last = now; placeOutput(); }
  });
  wall.events.on('identify', identify);
  const describe = (d) => `${d.label || 'display'} id ${d.id} ${Math.round(d.size.width * d.scaleFactor)}x${Math.round(d.size.height * d.scaleFactor)} @${d.scaleFactor}x at ${d.bounds.x},${d.bounds.y}`;
  const onDisplays = () => { placeOutput(); wall.displaysChanged(); };
  screen.on('display-added', (_e, d) => { log('display added:', describe(d)); clearForceFullscreen('display added'); onDisplays(); });
  screen.on('display-removed', (_e, d) => { log('display removed:', describe(d)); clearForceFullscreen('display removed'); onDisplays(); });
  screen.on('display-metrics-changed', (_e, d, changed) => { log(`display changed (${(changed || []).join(', ')}):`, describe(d)); onDisplays(); });
  powerMonitor.on('suspend', () => log('Mac going to sleep'));
  powerMonitor.on('resume', () => { log('Mac woke up'); for (const w of watchdogs) w.resume(); });
  app.on('child-process-gone', (_e, d) => log(`child process gone: ${d.type} ${d.name || ''} reason ${d.reason} exit code ${d.exitCode}`));
  log('started; engine on port', String(PORT));
});

app.on('window-all-closed', () => app.quit());

/*
 * Quitting (#26). Every way of quitting (Cmd+Q, Dock > Quit, closing the control window, which
 * calls app.quit()) goes through before-quit first, then Electron closes the windows, then will-quit.
 * - before-quit: ask once. Cancel: preventDefault, nothing has changed. Quit: remember it.
 * - window close events: the control window lets itself close because quitConfirmed is set;
 *   the output window never asks.
 * - will-quit: hold the quit until the engine has saved and stopped, then exit.
 */
app.on('before-quit', (e) => {
  if (!quitConfirmed && control && !control.isDestroyed()) {
    // Asynchronous question (P1-8): the main process keeps running, so the output keeps getting
    // engine messages and the watchdog can't mistake the wait for a hung page.
    e.preventDefault();
    if (quitAsking) { // Cmd+Q again, Dock > Quit, or the control window's close button: one question only
      try { app.focus({ steal: true }); if (control.isMinimized()) control.restore(); control.focus(); } catch { /* ignore */ }
      return;
    }
    quitAsking = true;
    try { app.focus({ steal: true }); } catch { /* ignore */ }
    if (control.isMinimized()) control.restore();
    // As a sheet on the control window when it's showing (never blocks); otherwise a plain dialog,
    // which on macOS runs a modal loop, so the watchdogs pause until it closes.
    const parent = control.isVisible() ? control : null;
    const held = holdWatchdogs(!parent);
    const opts = { type: 'question', buttons: ['Quit WAVS Wall', 'Cancel'], defaultId: 1, cancelId: 1, message: 'Quit WAVS Wall?', detail: 'The LED wall output will stop.' };
    (parent ? dialog.showMessageBox(parent, opts) : dialog.showMessageBox(opts))
      .then(({ response }) => response, (err) => { log('Quit question failed; keeps running:', err); return 1; })
      .then((response) => {
        quitAsking = false;
        releaseWatchdogs(held);
        if (quitConfirmed || quitting) return; // something else (an update install) already quit
        if (response !== 0) { log('quit cancelled by operator'); return; }
        quitConfirmed = true;
        app.quit(); // back through here: logs QUIT confirmed once, then the windows close
      });
    return;
  }
  if (!quitting) log('QUIT confirmed');
  quitConfirmed = true;
  quitting = true;
});

app.on('will-quit', (e) => {
  if (engineStopped) return;
  if (!wall) { keepalive.markCleanExit(); return; } // quit before the engine existed: still a clean quit
  e.preventDefault();
  if (stopping) return;
  stopping = true;
  const timeout = new Promise((r) => setTimeout(r, 3000)); // never hang the quit
  Promise.race([wall.stop().catch((err) => log('engine stop failed:', err)), timeout]).finally(() => { engineStopped = true; log('engine stopped; exiting'); keepalive.markCleanExit(); app.exit(0); });
});
