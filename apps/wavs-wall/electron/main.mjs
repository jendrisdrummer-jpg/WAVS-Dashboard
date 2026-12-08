/**
 * WAVS Wall for Mac: runs the engine, opens the control window, and puts the output window
 * fullscreen on the display that feeds the LED processor.
 */
import { app, BrowserWindow, Menu, dialog, powerSaveBlocker, screen, session, shell, systemPreferences } from 'electron';
import { createWall } from '../engine/server.js';

const PORT = Number(process.env.WAVS_WALL_PORT || 7300);
const OSC_PORT = Number(process.env.WAVS_WALL_OSC || 7000);

let wall;
let control = null;
let output = null;
let identifyWins = [];
let quitConfirmed = false; // the operator said Quit (or there's nothing to ask about)
let quitting = false;      // windows are closing; the engine stops in will-quit
let stopping = false;
let engineStopped = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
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
  // control window stays usable.
  const windowed = Boolean(s.windowed) || screen.getAllDisplays().length === 1;
  if (windowed) {
    const b = d.workArea;
    return { windowed, displayId: d.id, bounds: { x: b.x + 40, y: b.y + 40, width: Math.min(960, b.width - 80), height: Math.min(400, b.height - 80) } };
  }
  return { windowed, displayId: d.id, bounds: { ...d.bounds } };
}

let appliedPlan = ''; // JSON of the plan last applied to the shown output window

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
  win.loadURL(`http://127.0.0.1:${PORT}/output`);
  // The output only goes away when the app quits or Output on is turned off (that path uses
  // destroy(), which skips 'close'). Cmd+W or Window > Close on the output must not blank the wall.
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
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
  win.webContents.on('render-process-gone', () => setTimeout(() => { if (!win.isDestroyed()) win.reload(); }, 500));
  return win;
}

function placeOutput() {
  if (quitting) return;
  const plan = outputPlan();
  if (!plan) {
    if (output) { output.destroy(); output = null; appliedPlan = ''; }
    return;
  }
  if (!output) { output = createOutput(plan); return; } // placed once it's shown
  if (!output.isVisible()) return;
  // Only touch the window when the display, its bounds or the settings changed (#29).
  const key = JSON.stringify(plan);
  if (key === appliedPlan) return;
  appliedPlan = key;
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
    output.setAlwaysOnTop(true, 'screen-saver');
    output.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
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
}

function buildMenu() {
  const template = [
    { role: 'appMenu' },
    { role: 'editMenu' },
    {
      label: 'Wall',
      submenu: [
        { label: 'Blackout', accelerator: 'CmdOrCtrl+B', click: () => wall.run('blackout', 'toggle') },
        { label: 'Clear Everything', accelerator: 'CmdOrCtrl+Shift+Backspace', click: () => wall.run('clear', 'all') },
        { label: 'Test Pattern', accelerator: 'CmdOrCtrl+T', click: () => wall.run('test', 'toggle') },
        { type: 'separator' },
        { label: 'Reload Output', click: () => output?.reload() },
        { label: 'Identify Displays', click: identify },
        { label: 'Open Media Folder', click: () => shell.openPath(`${wall.dataDir}/media`) },
      ],
    },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  if (!gotLock) return; // another WAVS Wall is running; this one is quitting
  // Capture devices: allow camera access for our own pages only.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(['media', 'mediaKeySystem', 'speaker-selection'].includes(permission) && wc.getURL().startsWith(`http://127.0.0.1:${PORT}/`)));
  session.defaultSession.setPermissionCheckHandler((wc, permission) => ['media', 'speaker-selection'].includes(permission));
  if (process.platform === 'darwin') systemPreferences.askForMediaAccess?.('camera').catch(() => {});

  wall = createWall({ port: PORT, oscPort: OSC_PORT, host: '0.0.0.0', electron: true, getDisplays: displays, appInfo: { version: app.getVersion() } });
  try {
    await wall.start();
  } catch (err) {
    dialog.showErrorBox('WAVS Wall could not start', err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is WAVS Wall already running?` : err.message);
    app.quit();
    return;
  }
  // Don't let the Mac sleep or dim the wall.
  powerSaveBlocker.start('prevent-display-sleep');

  buildMenu();
  createControl();
  placeOutput();

  let last = JSON.stringify(wall.show.settings.output);
  wall.events.on('settings', (s) => {
    const now = JSON.stringify(s.output);
    if (now !== last) { last = now; placeOutput(); }
  });
  wall.events.on('identify', identify);
  const onDisplays = () => { placeOutput(); wall.displaysChanged(); };
  screen.on('display-added', onDisplays);
  screen.on('display-removed', onDisplays);
  screen.on('display-metrics-changed', onDisplays);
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
    app.focus({ steal: true });
    const choice = dialog.showMessageBoxSync({ type: 'question', buttons: ['Quit WAVS Wall', 'Cancel'], defaultId: 1, cancelId: 1, message: 'Quit WAVS Wall?', detail: 'The LED wall output will stop.' });
    if (choice !== 0) { e.preventDefault(); return; }
  }
  quitConfirmed = true;
  quitting = true;
});

app.on('will-quit', (e) => {
  if (engineStopped || !wall) return;
  e.preventDefault();
  if (stopping) return;
  stopping = true;
  const timeout = new Promise((r) => setTimeout(r, 3000)); // never hang the quit
  Promise.race([wall.stop().catch(() => {}), timeout]).finally(() => { engineStopped = true; app.exit(0); });
});
