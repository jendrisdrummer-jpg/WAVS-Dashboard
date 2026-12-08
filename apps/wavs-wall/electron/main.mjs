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

if (!app.requestSingleInstanceLock()) app.quit();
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

function placeOutput() {
  const s = wall.show.settings.output;
  if (!s.enabled) {
    if (output) { output.destroy(); output = null; }
    return;
  }
  const d = targetDisplay();
  const onlyOneDisplay = screen.getAllDisplays().length === 1;
  // With just one display, use a window so the control window stays usable.
  const windowed = s.windowed || onlyOneDisplay;
  // A window's frame can't change after it's made, so switching modes means a new window.
  if (output && output.__windowed !== windowed) { output.destroy(); output = null; }
  if (!output) {
    output = new BrowserWindow({
      title: 'WAVS Wall Output',
      backgroundColor: '#000000',
      frame: windowed,
      show: false,
      enableLargerThanScreen: true,
      webPreferences: { backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
    });
    output.setMenuBarVisibility(false);
    output.loadURL(`http://127.0.0.1:${PORT}/output`);
    output.on('closed', () => { output = null; });
    output.once('ready-to-show', () => output?.showInactive());
    output.webContents.on('render-process-gone', () => setTimeout(() => output?.reload(), 500));
  }
  output.__windowed = windowed;
  if (windowed) {
    if (output.isSimpleFullScreen?.()) output.setSimpleFullScreen(false);
    output.setAlwaysOnTop(false);
    const b = d.workArea;
    output.setBounds({ x: b.x + 40, y: b.y + 40, width: Math.min(960, b.width - 80), height: Math.min(400, b.height - 80) });
  } else {
    output.setBounds(d.bounds);
    output.setAlwaysOnTop(true, 'screen-saver');
    output.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // Simple fullscreen: no Spaces animation and nothing else can cover it.
    if (process.platform === 'darwin') output.setSimpleFullScreen(true); else output.setFullScreen(true);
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
    // Closing the control window during a service shouldn't kill the wall by accident.
    const choice = dialog.showMessageBoxSync(control, { type: 'question', buttons: ['Quit WAVS Wall', 'Cancel'], defaultId: 1, cancelId: 1, message: 'Quit WAVS Wall?', detail: 'The LED wall output will stop.' });
    if (choice !== 0) e.preventDefault();
    else app.quit();
  });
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
app.on('before-quit', async () => { await wall?.stop().catch(() => {}); });
