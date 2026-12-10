/**
 * WAVS Wall control page: run the show (Live), set up screens, lyrics, ProPresenter cues, media and settings.
 * Works in the Mac app's main window and in any browser on the network.
 * Layout follows ProPresenter: toolbar on top, show sidebar left, cue rows in the middle with a media bin
 * under them, "on the wall" preview + clear buttons on the right.
 */
import { Renderer } from './renderer.js';

// ------------------------------------------------------------------ icons (inline SVG, Lucide-style strokes; no network)
const ICONS = {
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  screens: '<rect x="2" y="7" width="4" height="10"/><rect x="7" y="4" width="10" height="16"/><rect x="18" y="7" width="4" height="10"/>',
  type: '<path d="M4 7V5h16v2"/><path d="M9 19h6"/><path d="M12 5v14"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  grid: '<rect x="3" y="5" width="18" height="12" rx="1"/><path d="M3 9h18M9 5v12M15 5v12"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7l10-5z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  video: '<rect x="2" y="5" width="20" height="14" rx="2"/><polygon points="10 9 15 12 10 15 10 9"/>',
  camera: '<path d="m22 8-6 4 6 4V8z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  rotate: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  skip: '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>',
  sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M9.9 4.2A10 10 0 0 1 12 5c7 0 10 7 10 7a13 13 0 0 1-1.7 2.7"/><path d="M6.6 6.6A13 13 0 0 0 2 12s3 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="m2 2 20 20"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  alignl: '<path d="M21 6H3M15 12H3M17 18H3"/>',
  alignc: '<path d="M21 6H3M17 12H7M19 18H5"/>',
  alignr: '<path d="M21 6H3M21 12H9M21 18H7"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  scenes: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  rows: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  tilesm: '<rect x="8" y="8" width="8" height="8" rx="1"/>',
  tilelg: '<rect x="3" y="3" width="18" height="18" rx="2"/>',
  pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  alert: '<path d="m21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3z"/><path d="M12 9v4M12 17h.01"/>',
};
const ic = (name, size = '') => h('span', { class: `ic ${size}`.trim(), html: `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>` });

// ------------------------------------------------------------------ constants
const FONTS = ['Helvetica Neue', 'Arial', 'Avenir Next', 'Futura', 'Gill Sans', 'Montserrat', 'Inter', 'Georgia', 'Times New Roman', 'Impact', 'Arial Black', 'Gotham', 'Proxima Nova', 'Bebas Neue'];
const DEFAULT_FX = { blur: 0, brightness: 1, contrast: 1, saturate: 1, hue: 0, speed: 1, mirror: false, opacity: 1 };
// ------------------------------------------------------------------ state
const S = {
  show: null, live: null, rev: 0, slug: '', info: null, time: null,
  page: (location.hash.slice(1) || 'live'),
  sel: null, // cue id open in the inspector
  selScene: null, // scene id open in the inspector
  advOpen: false,
  shows: null, folders: [], folderOpen: (() => { try { return JSON.parse(localStorage.getItem('wavs.folderOpen') || '{}'); } catch { return {}; } })(), showCur: '', offline: false, binTab: 'media', binQ: '', lib: null, libFilter: 'all', libSig: '',
  selScreen: null,
  displays: [],
  previewOn: localStorage.getItem('wall.preview') !== '0',
  sample: false,
  clientId: Math.random().toString(36).slice(2),
  pendingSave: false,
  rtab: 'wall', sbSel: null, sideQ: '', outlines: false,
  tileW: Number(localStorage.getItem('wall.tileW')) || 200,
  listView: localStorage.getItem('wall.view') === 'list',
  binW: Number(localStorage.getItem('wall.binTile')) || 112,
  binH: Number(localStorage.getItem('wall.binH')) || 210,
};
let ws;
const $main = document.getElementById('main');

// ------------------------------------------------------------------ tiny DOM helper
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [p, x] of Object.entries(v)) { if (p.startsWith('--')) e.style.setProperty(p, x); else e.style[p] = x; } }
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) e.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return e;
}
const uid = (p) => p + Math.random().toString(16).slice(2, 12);
const clone = (o) => JSON.parse(JSON.stringify(o));
const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmtSize = (b) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(0)} MB` : `${Math.round(b / 1e3)} KB`);
const cueById = (id) => S.show.cues.find((c) => c.id === id);
const mediaById = (id) => S.show.media.find((m) => m.id === id);
const targetName = (t) => (t === 'all' ? 'All screens' : t === 'span' ? 'Whole canvas' : S.show.screens.find((s) => s.id === t)?.name || t);

function toast(msg, err = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = `on${err ? ' err' : ''}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.className = ''; }, err ? 4500 : 2200);
}

// ------------------------------------------------------------------ server
let reqN = 0;
const pending = new Map();
function cmd(name, ...args) {
  return new Promise((resolve, reject) => {
    if (ws?.readyState !== 1) { toast('Not connected to WAVS Wall', true); return reject(new Error('offline')); }
    const reqId = ++reqN;
    pending.set(reqId, { resolve, reject });
    ws.send(JSON.stringify({ type: 'cmd', name, args, reqId }));
  });
}
async function api(path, opts = {}) {
  const res = await fetch(path, { headers: opts.body && typeof opts.body === 'string' ? { 'content-type': 'application/json' } : undefined, ...opts });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.ok === false) throw new Error(j.error || `Request failed (${res.status})`);
  return j;
}

let saveTimer;
/** Change the show. The page updates at once; the server gets it a moment later. */
function edit(fn, { render = 'page' } = {}) {
  fn(S.show);
  S.pendingSave = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 250);
  preview?.setShow(withSample(S.show));
  if (render === 'page') renderPage();
  else if (render === 'layers') renderLayers();
}
async function flushSave() {
  clearTimeout(saveTimer);
  if (!S.pendingSave) return;
  S.pendingSave = false;
  try {
    await api('/api/show', { method: 'PUT', body: JSON.stringify({ show: S.show, from: S.clientId }) });
  } catch (err) { toast(`Could not save: ${err.message}`, true); }
}
window.addEventListener('pagehide', () => {
  if (!S.pendingSave) return;
  fetch('/api/show', { method: 'PUT', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ show: S.show, from: S.clientId }) }).catch(() => {});
});

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=control`);
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'hello') {
      Object.assign(S, { show: m.show, live: m.live, rev: m.rev, slug: m.slug, info: m.info });
      setupPreview();
      renderPage();
      renderAlerts();
      renderStatus(false);
      loadShowsSoon();
      loadLibrary();
      loadCheckSoon(300);
    } else if (m.type === 'show') {
      S.rev = m.rev;
      S.slug = m.slug;
      libCheck(m);
      loadCheckSoon(1500);
      if (m.from === S.clientId) {
        // Our own change coming back: keep what we have (we may already be typing the next letter),
        // but take the server's media list.
        S.show.media = m.show.media;
        return;
      }
      if (S.pendingSave) { S.show.media = m.show.media; return; }
      const focused = document.activeElement;
      S.show = m.show;
      preview?.setShow(withSample(S.show));
      renderAlerts();
      loadShowsSoon();
      // Don't redraw under someone typing.
      if (focused && /INPUT|TEXTAREA|SELECT/.test(focused.tagName) && $main.contains(focused)) renderLayers();
      else renderPage();
      renderStatus();
    } else if (m.type === 'live') {
      const devChanged = JSON.stringify(m.live.devices) !== JSON.stringify(S.live?.devices);
      const sig = `${m.live.outputs}|${m.live.pp?.state}|${m.live.saveError || ''}|${m.live.mediaError?.at || ''}`;
      if (sig !== S.checkSig) { S.checkSig = sig; loadCheckSoon(600); }
      S.live = m.live;
      preview?.setLive(withSampleLive(S.live));
      renderAlerts();
      renderLive();
      renderStatus();
      if (devChanged && document.querySelector('[data-devices]')) refreshDevicePickers();
    } else if (m.type === 'time') {
      S.time = m.time;
      renderTime();
    } else if (m.type === 'displays') {
      if (S.page === 'settings') loadDisplays();
    } else if (m.type === 'ok' || m.type === 'error') {
      const p = pending.get(m.reqId);
      if (!p) { if (m.type === 'error') toast(m.error, true); return; }
      pending.delete(m.reqId);
      if (m.type === 'ok') p.resolve(m.result); else { toast(m.error, true); p.reject(new Error(m.error)); }
    }
  };
  ws.onclose = () => { renderStatus(true); setTimeout(connect, 1000); };
}

// ------------------------------------------------------------------ preview
let preview = null;
let previewHost = null;
function setupPreview() {
  if (preview) return;
  previewHost = h('div', { class: 'preview-stage' });
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(location.hostname);
  preview = new Renderer(previewHost, { role: 'preview', cameras: local });
  preview.setShow(withSample(S.show));
  preview.setLive(withSampleLive(S.live));
  window.addEventListener('resize', () => fitPreview());
}
let fitObserved = null;
function fitPreview() {
  if (!previewHost?.parentElement) return;
  const wrap = previewHost.parentElement;
  const avail = wrap.parentElement;
  if (avail && fitObserved !== avail) { fitObserved?.disconnect?.(); fitObserved = avail; new ResizeObserver(() => fitPreview()).observe(avail); }
  // Fit the whole canvas inside the column: by width, but never taller than a share of the window,
  // so a portrait wall gets a narrow preview instead of pushing the transport and Panic off screen.
  const { w: cw, h: ch } = S.show.canvas;
  const maxW = (avail?.clientWidth || wrap.clientWidth) - 0;
  const maxH = Math.max(150, Math.min(340, window.innerHeight * 0.3));
  const s = Math.max(0.0001, Math.min(maxW / cw, maxH / ch));
  wrap.style.width = `${Math.floor(cw * s)}px`;
  wrap.style.margin = '0 auto';
  preview.root.style.transform = `scale(${s})`;
  previewHost.style.height = `${S.show.canvas.h * s}px`;
  previewHost.dataset.scale = s;
  drawOverlay();
}
const SAMPLE = 'Amazing grace, how sweet the sound\nThat saved a wretch like me';
function withSample(show) { return show; }
function withSampleLive(live) {
  if (!S.sample || live.lyrics.text) return live;
  return { ...live, lyrics: { ...live.lyrics, text: SAMPLE, on: true } };
}

/** Preview with screen outlines and a draggable box for whatever is being positioned. */
function previewBlock(label = 'On the wall') {
  const wrap = h('div', { class: 'preview-wrap' });
  const toggle = () => { S.previewOn = !S.previewOn; localStorage.setItem('wall.preview', S.previewOn ? '1' : '0'); renderPage(); };
  const head = h('div', { class: 'pvlabel' }, h('span', {}, label),
    h('span', { class: 'pvs' }, h('span', { class: 'pill-live', 'data-pvstate': '' }, 'LIVE'),
      h('button', { class: 'eyebtn', title: S.previewOn ? 'Hide the preview (saves this computer some work)' : 'Show the preview', onclick: toggle }, ic(S.previewOn ? 'eye' : 'eyeoff', 's'))));
  if (!S.previewOn) {
    wrap.append(h('div', { class: 'preview-off', style: { aspectRatio: `${S.show.canvas.w} / ${S.show.canvas.h}` } }, 'Preview is off.'));
    return h('div', {}, head, wrap);
  }
  wrap.append(previewHost, h('div', { class: 'overlay', id: 'overlay' }), h('div', { class: 'pv-state', 'data-pvmsg': '' }));
  requestAnimationFrame(fitPreview);
  return h('div', {}, head, wrap);
}

/** What can be dragged on the preview right now: the open cue, or the lyrics box on the Lyrics page. */
function editTarget() {
  if (S.page === 'lyrics' && S.show.lyrics.source !== 'off') {
    const ly = S.show.lyrics;
    return { box: ly.box, target: ly.target, label: 'Lyrics', set: (b) => edit((s) => { s.lyrics.box = b; }, { render: 'none' }), after: () => renderLyricsBoxFields() };
  }
  const cue = S.sel && cueById(S.sel);
  if (S.page === 'live' && cue) {
    return { box: cue.box, target: cue.target === 'all' ? S.show.screens[0]?.id : cue.target, label: cue.name, set: (b) => edit(() => { cue.box = b; }, { render: 'none' }), after: () => renderBoxFields(cue) };
  }
  return null;
}

function rectOf(target) {
  const { canvas, screens } = S.show;
  if (target === 'span' || target === 'all' || !target) return { x: 0, y: 0, w: canvas.w, h: canvas.h };
  const s = screens.find((x) => x.id === target);
  return s || { x: 0, y: 0, w: canvas.w, h: canvas.h };
}

function drawOverlay() {
  const ov = document.getElementById('overlay');
  if (!ov || !previewHost) return;
  const editing = editTarget();
  const s = Number(previewHost.dataset.scale) || 1;
  ov.textContent = '';
  // On the Live page the preview stays clean until something is being positioned.
  if (S.page === 'live' && !editing && !S.outlines) { ov.textContent = ''; return; }
  for (const sc of S.show.screens) {
    ov.append(h('div', { class: 'scr', style: { left: `${sc.x * s}px`, top: `${sc.y * s}px`, width: `${sc.w * s}px`, height: `${sc.h * s}px` } }, h('span', {}, sc.name)));
  }
  const t = editing;
  if (!t) return;
  const r = rectOf(t.target);
  const b = t.box;
  const box = h('div', { class: 'handle-box', style: { left: `${(r.x + b.x * r.w) * s}px`, top: `${(r.y + b.y * r.h) * s}px`, width: `${b.w * r.w * s}px`, height: `${b.h * r.h * s}px` } },
    h('div', { class: 'tag' }, `${t.label}: drag to move`), h('div', { class: 'rs', title: 'Drag to resize' }));
  ov.append(box);
  box.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const resize = e.target.classList.contains('rs');
    const start = { x: e.clientX, y: e.clientY, b: { ...t.box } };
    box.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const dx = (ev.clientX - start.x) / s / r.w;
      const dy = (ev.clientY - start.y) / s / r.h;
      const nb = { ...start.b };
      if (resize) {
        nb.w = Math.max(0.02, start.b.w + dx);
        nb.h = ev.shiftKey ? nb.w * (start.b.h / start.b.w) : Math.max(0.02, start.b.h + dy);
      } else {
        nb.x = start.b.x + dx;
        nb.y = start.b.y + dy;
        // Snap to the centre and the edges (hold Alt/Option to place freely).
        if (!ev.altKey) {
          const snap = 0.012;
          const cx = nb.x + nb.w / 2, cy = nb.y + nb.h / 2;
          if (Math.abs(cx - 0.5) < snap) nb.x = 0.5 - nb.w / 2;
          if (Math.abs(cy - 0.5) < snap) nb.y = 0.5 - nb.h / 2;
          if (Math.abs(nb.x) < snap) nb.x = 0;
          if (Math.abs(nb.y) < snap) nb.y = 0;
          if (Math.abs(nb.x + nb.w - 1) < snap) nb.x = 1 - nb.w;
          if (Math.abs(nb.y + nb.h - 1) < snap) nb.y = 1 - nb.h;
        }
      }
      for (const k of ['x', 'y', 'w', 'h']) nb[k] = Math.round(nb[k] * 10000) / 10000;
      t.set(nb);
      t.box = nb;
      Object.assign(box.style, { left: `${(r.x + nb.x * r.w) * s}px`, top: `${(r.y + nb.y * r.h) * s}px`, width: `${nb.w * r.w * s}px`, height: `${nb.h * r.h * s}px` });
      t.after?.();
    };
    const up = () => { box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); };
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
  });
}

// ------------------------------------------------------------------ toolbar & status
const TB = { pages: {}, dots: {} };
const PAGES = [['live', 'Live', 'play'], ['screens', 'Screens', 'screens'], ['lyrics', 'Lyrics', 'type'], ['triggers', 'Triggers', 'zap'], ['media', 'Media', 'folder'], ['settings', 'Settings', 'settings']];
/** Fire-and-forget command from a button: errors are already toasted by cmd(). */
const send = (name, ...args) => cmd(name, ...args).catch(() => {});

/** Old builds had a Show/Edit lock; forget its saved value so nothing can stay hidden. */
try { localStorage.removeItem('wall.mode'); } catch { /* private mode */ }

/** Wall state the operator must never misread: 'none' (no output window), 'blk' (blackout), 'test' (test pattern), 'live'. */
const wallState = () => (!S.live ? 'live' : !S.live.outputs ? 'none' : S.live.blackout ? 'blk' : S.live.test ? 'test' : 'live');

/** Layer icon by what the layer is called (the clear strip and the layer list use it). */
const layerIcon = (l) => (/cam/i.test(l.name) ? 'camera' : /video|movie|clip/i.test(l.name) ? 'video' : /back|bg/i.test(l.name) ? 'image' : 'layers');

/** Toolbar like ProPresenter's: small icon with its label underneath; status lights are a dot with a label underneath. */
function buildToolbar() {
  const bar = document.getElementById('toolbar');
  TB.bar = bar;
  TB.name = h('span', {}, '');
  const showBtn = h('button', { class: 'showname', title: 'Switch or create a show', onclick: (e) => openShowMenu(e.currentTarget) }, TB.name, ic('chevron', 's'));
  const pageBtns = PAGES.map(([id, label, i]) => (TB.pages[id] = h('button', { class: 'tb', title: id === 'triggers' ? 'Triggers: fire wall cues when ProPresenter reaches a slide' : label, onclick: () => go(id) }, ic(i, 'l'), h('span', {}, label))));
  const light = (id, label) => { TB.dots[id] = h('i', { class: 'dot' }); return h('div', { class: 'tb light', 'data-light': id }, TB.dots[id], h('span', {}, label)); };
  TB.test = h('button', { class: 'tb', id: 'btnTest', title: 'Test pattern: show the screen layout on the wall. Press again to take it off.', onclick: () => send('test', 'toggle') }, ic('grid', 'l'), h('span', {}, 'Test'));
  TB.black = h('button', { class: 'tb black', id: 'btnBlackout', title: 'Blackout: turn the whole wall black at once. Press again to bring it back.', onclick: () => send('blackout', 'toggle') }, ic('ban', 'l'), h('span', {}, 'Blackout'));
  TB.checkBtn = h('button', { class: 'tb tb-check', id: 'btnCheck', title: 'Check the show for problems before the service', onclick: () => openCheck() }, h('span', { class: 'ckic' }, ic('check', 'l'), TB.checkBadge = h('i', { class: 'badge' })), h('span', {}, 'Check show'));
  bar.replaceChildren(showBtn, ...pageBtns, h('div', { class: 'grow' }), h('div', { class: 'offline-chip' }, 'Not connected to WAVS Wall'),
    TB.checkBtn, h('div', { class: 'sep' }), light('output', 'Output'), light('pp', 'ProPresenter'), light('camera', 'Camera'),
    h('div', { class: 'sep' }), TB.test, TB.black);
}

function renderStatus(offline) {
  if (offline !== undefined) S.offline = offline;
  if (!TB.name) return;
  TB.bar.classList.toggle('offline', Boolean(S.offline));
  for (const [id, b] of Object.entries(TB.pages)) b.classList.toggle('on', id === S.page);
  if (!S.live || !S.show) return;
  TB.name.textContent = S.show.name;
  const L = S.live, pp = L.pp, src = S.show.lyrics.source;
  document.body.dataset.wall = wallState();
  const dot = (id, cls, tip) => { TB.dots[id].className = `dot ${cls}`; TB.dots[id].parentElement.title = tip; };
  dot('output', L.outputs ? 'ok' : 'bad', L.outputs ? 'The output window is connected' : 'No output window is open: nothing reaches the LED wall');
  dot('pp', src !== 'network' ? '' : pp.state === 'online' ? 'ok' : pp.state === 'connecting' ? 'warn' : 'bad', src === 'network' ? (pp.state === 'online' ? 'ProPresenter is connected' : pp.error || pp.state) : 'Lyrics are not coming from ProPresenter');
  const nCam = L.devices?.video?.length || 0;
  dot('camera', !nCam && S.show.layers.some((l) => liveEntries(l.id).some((e) => cueById(e.cueId)?.kind === 'camera')) ? 'bad' : nCam ? 'ok' : '', nCam ? `${nCam} capture device${nCam > 1 ? 's' : ''} found` : 'No capture device found yet');
  TB.test.classList.toggle('on', Boolean(L.test));
  TB.test.lastChild.textContent = L.test ? 'Test ON' : 'Test';
  TB.black.classList.toggle('on', Boolean(L.blackout));
  TB.black.lastChild.textContent = L.blackout ? 'BLACKOUT ON' : 'Blackout';
  renderCheckBadge();
}

function closeMenu() { document.querySelector('.menu')?.remove(); }
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.menu') && !e.target.closest('.showname')) closeMenu(); });
async function openShowMenu(anchor) {
  closeMenu();
  const { shows, current } = await api('/api/shows').catch(() => ({ shows: [], current: '' }));
  const r = anchor.getBoundingClientRect();
  const m = h('div', { class: 'menu', style: { left: `${r.left}px`, top: `${r.bottom + 4}px` } },
    shows.map((s) => h('button', { class: s.slug === current ? 'cur' : '', onclick: () => { closeMenu(); if (s.slug !== current) openShow(s); } }, s.name, h('span', { class: 'n' }, s.slug === current ? 'open' : `${s.folder ? `${s.folder} · ` : ''}${s.cues} cues`))),
    h('hr'),
    ...newMenuButtons());
  document.body.append(m);
}
/** New show / New folder / Duplicate: the same three entries in the toolbar menu and the sidebar "+". */
function newMenuButtons() {
  return [
    h('button', { onclick: () => { closeMenu(); newShow(false); } }, ic('plus', 's'), 'New show…'),
    h('button', { onclick: () => { closeMenu(); newFolder(); } }, ic('folder', 's'), 'New folder…'),
    h('button', { onclick: () => { closeMenu(); newShow(true); } }, ic('copy', 's'), 'Duplicate this show…'),
  ];
}
/** A small floating menu at x,y. items: [{ label, icon, onclick, disabled, danger, sub: [items] }] or 'hr'. */
function popMenu(x, y, items) {
  closeMenu();
  const m = h('div', { class: 'menu', style: { left: `${x}px`, top: `${y}px` } });
  const fill = (list, back) => {
    m.replaceChildren(...(back ? [h('button', { onclick: () => fill(back) }, ic('chevron', 's'), 'Back'), h('hr')] : []),
      ...list.map((it) => it === 'hr' ? h('hr') : h('button', { class: it.danger ? 'danger' : '', disabled: it.disabled || null, title: it.title || '',
        onclick: () => { if (it.sub) fill(it.sub, list); else { closeMenu(); it.onclick?.(); } } }, it.icon ? ic(it.icon, 's') : null, it.label, it.sub ? h('span', { class: 'n' }, '▸') : null)));
  };
  fill(items);
  document.body.append(m);
  const r = m.getBoundingClientRect();
  if (r.right > innerWidth - 8) m.style.left = `${Math.max(8, innerWidth - r.width - 8)}px`;
  if (r.bottom > innerHeight - 8) m.style.top = `${Math.max(8, innerHeight - r.height - 8)}px`;
}

// ---- in-page dialogs (Electron has no window.prompt; we never use the browser's dialogs)
/** Fire on the first click at once; a second click on the same tile within 400 ms (a double-click) is ignored. */
function onceClick(fn) {
  let last = -Infinity;
  return (e) => { const now = performance.now(); if (now - last < 400) { e?.preventDefault?.(); return; } last = now; fn(e); };
}
function askDialog({ title, label, value, okLabel = 'OK', danger = false, safe = false }) {
  return new Promise((resolve) => {
    closeMenu();
    const withInput = value !== undefined;
    const input = withInput ? h('input', { class: 'ask-input', value, 'aria-label': label || title, autocomplete: 'off', spellcheck: 'false' }) : null;
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey, true);
      bg.remove();
      resolve(v);
    };
    const ok = () => finish(withInput ? input.value : true);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(withInput ? null : false); }
      else if (e.key === 'Enter' && !(e.target.tagName === 'BUTTON')) { e.preventDefault(); e.stopImmediatePropagation(); ok(); }
      else if (e.key !== 'Tab') e.stopImmediatePropagation(); // Space / arrows must not fire scenes while a dialog is open
    };
    document.addEventListener('keydown', onKey, true);
    const bg = h('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) finish(withInput ? null : false); } },
      h('div', { class: 'modal ask', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('h2', {}, title),
        label ? h('p', { class: 'hint', style: { margin: '6px 0 10px' } }, label) : null,
        input,
        h('div', { class: 'row ask-btns' }, h('span', { class: 'grow' }),
          h('button', { class: 'btn', onclick: () => finish(withInput ? null : false) }, 'Cancel'),
          h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: ok }, okLabel))));
    document.body.append(bg);
    // safe: Enter and Space land on Cancel, so a nervous double-press never confirms.
    (input || bg.querySelector(safe || danger ? '.btn:first-of-type' : '.btn:last-child')).focus();
    input?.select();
  });
}
/** Ask for a line of text: resolves to the string, or null when cancelled. */
const askText = (o) => askDialog({ ...o, value: o.value ?? '' });
/** Yes/no: resolves to true or false. */
const askConfirm = (o) => askDialog({ ...o, value: undefined });

async function newFolder() {
  const name = (await askText({ title: 'New folder', label: 'Folders group your shows in the list.', value: 'Folder', okLabel: 'Create folder' }))?.trim();
  if (!name) return;
  try { await api('/api/folders', { method: 'POST', body: JSON.stringify({ name }) }); S.folderOpen[name] = true; saveFolderOpen(); toast(`Folder "${name}" created`); } catch (err) { toast(err.message, true); }
  loadShowsList();
}
async function deleteFolder(name) {
  try { await api(`/api/folders/${encodeURIComponent(name)}`, { method: 'DELETE' }); toast(`Folder "${name}" deleted`); } catch (err) { toast(err.message, true); }
  loadShowsList();
}
async function moveShow(slug, folder) {
  try { await api('/api/shows/move', { method: 'POST', body: JSON.stringify({ slug, folder }) }); } catch (err) { toast(err.message, true); }
  loadShowsList();
}
async function deleteShow(s) {
  if (!(await askConfirm({ title: `Delete the show "${s.name}"?`, label: 'The show is removed. Media files stay.', okLabel: 'Delete show', danger: true }))) return;
  try { await api(`/api/shows/${s.slug}`, { method: 'DELETE' }); } catch (err) { toast(err.message, true); }
  loadShowsList();
  if (document.getElementById('showList')) loadShows();
}
/** True when anything is on the wall (any layer, lyrics, test or blackout). */
function wallHasContent() {
  const L = S.live;
  if (!L || !S.show) return false;
  return layersOf().some((l) => liveEntries(l.id).length) || Boolean(L.lyrics?.on || L.test || L.blackout);
}
async function openShow(s) {
  const busy = wallHasContent();
  if (!(await askConfirm({ title: `Switch to the show "${s.name}"?`, label: busy ? 'The wall will be CLEARED (the new show has different cues). Cancel keeps this show and the wall as they are.' : 'The wall is empty now and stays empty.', okLabel: 'Open show', safe: busy }))) return;
  await flushSave();
  await api('/api/shows/open', { method: 'POST', body: JSON.stringify({ slug: s.slug }) }).catch((err) => toast(err.message, true));
  toast(`Opened ${s.name}`);
  loadShowsList();
}
async function loadShowsList() {
  try { const r = await api('/api/shows'); S.shows = r.shows; S.showCur = r.current; S.folders = r.folders || []; } catch { return; }
  renderSideShows();
}
let showsTimer;
const loadShowsSoon = () => { clearTimeout(showsTimer); showsTimer = setTimeout(loadShowsList, 1200); };

// ------------------------------------------------------------------ pages
function go(page) {
  S.page = page;
  location.hash = page;
  if (page !== 'live') { S.sel = null; S.selScene = null; }
  renderPage();
}
window.addEventListener('hashchange', () => { const p = location.hash.slice(1); if (p && p !== S.page) go(p); });

function renderPage() {
  if (!S.show) return;
  if (!TB.bar) buildToolbar();
  const scroller = () => document.getElementById('rows') || $main.firstElementChild;
  const scroll = scroller()?.scrollTop || 0;
  const pages = { live: pageLive, screens: pageScreens, lyrics: pageLyrics, triggers: pageTriggers, media: pageMedia, settings: pageSettings };
  $main.replaceChildren((pages[S.page] || pageLive)());
  document.body.classList.toggle('with-drawer', S.page === 'live' && Boolean(S.sel || S.selScene));
  queueMicrotask(() => { const sc = scroller(); if (sc) sc.scrollTop = scroll; });
  renderLive();
  renderStatus();
}

// ================================================================== LIVE
// Layer colours: cool blues, violets and teals only. Red means LIVE/danger, orange/amber means NEXT/warning, green means OK: layers never use them.
const LCOLS = ['#8b7cf6', '#4da3ff', '#36bfd0', '#c07ce8', '#7d8cff', '#5fb4e8', '#a58cf0', '#4fc3c9', '#94a3b8', '#74a8f7', '#b79df0', '#6ec6e6'];
const layersOf = () => S.show.layers || [];
const layerById = (id) => layersOf().find((l) => l.id === id);
const lcol = (id) => LCOLS[Math.max(0, layersOf().findIndex((l) => l.id === id)) % LCOLS.length];
const liveEntries = (id) => { const v = S.live.layers[id]; return Array.isArray(v) ? v : v ? [v] : []; };
/** A video/audio entry the operator paused (engine sets entry.paused = seconds into the clip). */
const isPausedEntry = (e) => typeof e?.paused === 'number';
const layerPaused = (id) => { const es = liveEntries(id); return es.length > 0 && es.some(isPausedEntry); };
/** Layers that have a video or audio clip on them (the only ones play/pause means anything for). */
const layerHasClip = (id) => liveEntries(id).some((e) => { const c = cueById(e.cueId); const m = c?.kind === 'media' ? mediaById(c.mediaId) : null; return Boolean(m && (m.kind === 'video' || m.kind === 'audio')); });
/** True while any live cue on any layer plays this media. */
const mediaOnWall = (mediaId) => Boolean(S.live) && Object.keys(S.live.layers || {}).some((l) => liveEntries(l).some((e) => cueById(e.cueId)?.mediaId === mediaId));
const LIVE_DEL = 'On the wall now: clear it first (the Clear button for its layer), then remove it.';
const isOnLayer = (layerId, cueId) => liveEntries(layerId).some((e) => e.cueId === cueId);
const playable = () => (S.show.scenes || []).filter((k) => k.kind !== 'header');

/** Problem banners on every page. Red, in the page: no output window, saveError, showProblem (rare and serious). Amber, floating over the page so nothing moves under the operator's mouse: mediaError (can be dismissed). */
function renderAlerts() {
  const box = document.getElementById('alerts');
  const float = document.getElementById('alertsFloat');
  if (!box || !float) return;
  const L = S.live || {};
  const items = [];
  const floatItems = [];
  if (S.live && !S.offline && !L.outputs) items.push(h('div', { class: 'alert-banner bad', 'data-alert': 'output' },
    h('b', { class: 'grow' }, 'NOT REACHING THE WALL — no output window is open'),
    h('span', {}, 'Nothing you press will show on the LED wall. Tell the tech lead now.'),
    h('button', { class: 'btn small', onclick: () => go('settings') }, 'How to fix')));
  if (L.saveError) items.push(h('div', { class: 'alert-banner bad', 'data-alert': 'save' },
    h('span', { class: 'grow' }, `Your changes are NOT being saved: ${L.saveError}. The wall still works. Tell the tech lead now, and do not close the app (changes made since the last good save would be lost).`)));
  if (L.showProblem) items.push(h('div', { class: 'alert-banner bad', 'data-alert': 'show' },
    h('span', { class: 'grow' }, `${L.showProblem} Check that this is the show you want. If it is not, open the right show from the list. Tell the tech lead.`)));
  const me = L.mediaError;
  if (me && S.mediaSeen !== me.at) {
    const idx = S.show ? layersOf().findIndex((l) => l.id === me.layer) : -1;
    const cue = S.show ? cueById(me.cueId) : null;
    const where = idx >= 0 ? `layer ${idx + 1}` : 'a layer';
    floatItems.push(h('div', { class: 'alert-banner warn', 'data-alert': 'media' },
      h('span', { class: 'grow' }, `The wall could not play "${cue ? cue.name : 'a cue'}" on ${where}${me.error ? ` (${me.error})` : ''}. The wall may be showing something else or nothing. Press Clear on that layer, or fire a different cue. Tell the tech lead after the service: the file may be missing.`),
      h('button', { class: 'btn small', onclick: () => { S.mediaSeen = me.at; renderAlerts(); } }, 'Dismiss')));
  }
  const key = items.map((i) => i.textContent).join('|');
  if (box.dataset.key !== key) { box.dataset.key = key; box.replaceChildren(...items); }
  const fkey = floatItems.map((i) => i.textContent).join('|');
  if (float.dataset.key !== fkey) { float.dataset.key = fkey; float.replaceChildren(...floatItems); }
}

// ---- Check show: GET /api/check, a badge on the toolbar button, markers on tiles, and a panel that jumps to each problem
S.check = null;
async function loadCheck() {
  try { const r = await fetch('/api/check'); S.check = await r.json(); if (!Array.isArray(S.check.problems)) { S.check = null; return; } } catch { return; }
  renderCheckBadge();
  markProblems();
  if (document.getElementById('checkPanel')) fillCheckPanel();
}
let checkTimer;
const loadCheckSoon = (ms = 1200) => { clearTimeout(checkTimer); checkTimer = setTimeout(loadCheck, ms); };
setInterval(() => { if (S.show && !document.hidden) loadCheck(); }, 20000);
const problemsOf = () => [...(S.check?.problems || [])].sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
function renderCheckBadge() {
  if (!TB.checkBadge) return;
  const p = problemsOf();
  const errs = p.filter((x) => x.level === 'error').length;
  TB.checkBadge.textContent = p.length ? String(p.length) : '';
  TB.checkBtn.classList.toggle('has-err', errs > 0);
  TB.checkBtn.classList.toggle('has-warn', !errs && p.length > 0);
  TB.checkBtn.classList.toggle('is-ok', Boolean(S.check) && !p.length);
}
/** Red (error) or amber (warning) corner marker on every tile a problem points at. */
function markProblems() {
  const byCue = new Map(), byScene = new Map();
  for (const p of S.check?.problems || []) {
    const put = (m, id) => { const cur = m.get(id); if (!cur || (cur.level !== 'error' && p.level === 'error')) m.set(id, p); };
    if (p.cueId) put(byCue, p.cueId);
    if (p.sceneId) put(byScene, p.sceneId);
  }
  for (const card of document.querySelectorAll('.cue[data-cue], .cue[data-scene]')) {
    const p = card.dataset.cue ? byCue.get(card.dataset.cue) : byScene.get(card.dataset.scene);
    card.classList.toggle('prob-err', p?.level === 'error');
    card.classList.toggle('prob-warn', p?.level === 'warn');
    const mk = card.querySelector('.errmark');
    if (mk) mk.title = p ? p.text : '';
  }
}
function closeCheck() { document.getElementById('checkPanel')?.remove(); document.removeEventListener('keydown', checkKey, true); document.removeEventListener('pointerdown', checkAway, true); }
const checkKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); closeCheck(); } };
const checkAway = (e) => { if (!e.target.closest('#checkPanel') && !e.target.closest('#btnCheck')) closeCheck(); };
async function openCheck() {
  if (document.getElementById('checkPanel')) { closeCheck(); return; }
  closeMenu();
  const panel = h('div', { class: 'check-panel', id: 'checkPanel', role: 'dialog', 'aria-label': 'Check show' });
  document.body.append(panel);
  document.addEventListener('keydown', checkKey, true);
  document.addEventListener('pointerdown', checkAway, true);
  fillCheckPanel(true);
  await loadCheck();
}
function fillCheckPanel(loading = false) {
  const panel = document.getElementById('checkPanel');
  if (!panel) return;
  const probs = problemsOf();
  const nScenes = playable().length;
  const list = probs.map((p) => {
    const where = p.sceneId ? scene_(p.sceneId)?.name : p.cueId ? cueById(p.cueId)?.name : '';
    const goes = Boolean(p.sceneId || p.cueId || p.kind === 'output' || p.kind === 'lyrics');
    return h('button', { class: `chk-item ${p.level}`, disabled: !goes || null, onclick: () => gotoProblem(p) },
      h('span', { class: 'chk-dot' }, ic(p.level === 'error' ? 'x' : 'alert', 's')),
      h('span', { class: 'chk-text' }, p.text, where && !p.text.includes(where) ? h('i', {}, ` (${where})`) : null),
      goes ? h('span', { class: 'chk-go' }, p.kind === 'output' ? 'Settings' : p.kind === 'lyrics' ? 'Lyrics page' : 'Show me') : null);
  });
  panel.replaceChildren(
    h('div', { class: 'chk-head' }, h('b', {}, 'Check show'), h('span', { class: 'grow' }), h('button', { class: 'btn small', onclick: () => { fillCheckPanel(true); loadCheck(); } }, 'Check again'), h('button', { class: 'btn small', onclick: closeCheck }, 'Close')),
    loading && !S.check ? h('div', { class: 'chk-empty' }, 'Checking…')
      : probs.length ? h('div', { class: 'chk-list' }, list)
        : h('div', { class: 'chk-ok' }, ic('check'), h('div', {}, h('b', {}, 'No problems found'), h('div', { class: 'hint' }, `${nScenes} scene${nScenes === 1 ? '' : 's'}, ${S.show.media.length} file${S.show.media.length === 1 ? '' : 's'}, output connected.`))),
    probs.length ? h('div', { class: 'chk-foot' }, `${probs.filter((x) => x.level === 'error').length} to fix, ${probs.filter((x) => x.level !== 'error').length} to look at. Red items can stop or blank the wall.`) : null);
}
const scene_ = (id) => (S.show.scenes || []).find((k) => k.id === id);
function gotoProblem(p) {
  if (p.kind === 'output') { closeCheck(); go('settings'); return; }
  if (p.kind === 'lyrics') { closeCheck(); go('lyrics'); return; }
  if (S.page !== 'live') go('live');
  const sel = p.sceneId && p.kind !== 'cue' ? `.cue[data-scene="${CSS.escape(p.sceneId)}"]` : `.cue[data-cue="${CSS.escape(p.cueId || '')}"]`;
  const flash = () => {
    let el = document.querySelector(sel) || (p.sceneId && document.querySelector(`.cue[data-scene="${CSS.escape(p.sceneId)}"]`)) || document.querySelector(`.cue[data-cue="${CSS.escape(p.cueId || '')}"]`);
    if (!el) return;
    if (el.closest('.lanes') && !S.stripOpen) { setStrip(true); }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash-me');
    setTimeout(() => el.classList.remove('flash-me'), 2200);
  };
  { if (p.cueId && p.kind === 'cue') openInspector(p.cueId); else if (p.sceneId) openSceneInspector(p.sceneId); }
  requestAnimationFrame(() => requestAnimationFrame(flash));
}

function restoredBanner() {
  const at = S.live?.restored;
  if (!at || S.restoredSeen === at) return null;
  const t = new Date(at);
  const when = Number.isNaN(t.getTime()) ? '' : ` (${t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`;
  const b = h('div', { class: 'restored-banner', role: 'status' },
    h('span', { class: 'grow' }, `The wall was put back the way it was before the app restarted${when}. Play-once videos were not restarted.`),
    h('button', { class: 'btn small', onclick: () => { S.restoredSeen = at; b.remove(); } }, 'Dismiss'));
  return b;
}
function pageLive() {
  const { w, h: ch } = S.show.canvas;
  const rows = h('div', { class: `rows${S.listView ? ' list' : ''}`, id: 'rows', style: { '--tile-w': `${S.tileW}px` } });
  const live = h('div', { class: 'livepage', style: { '--th-ar': `${w} / ${ch}`, '--ar-n': String(w / ch) } }, restoredBanner(), sidebar(),
    h('section', { class: 'centre' }, rows, gridBar(), layersStrip(), bin()), rightPanel(), inspector());
  queueMicrotask(() => { renderLayers(); renderBinItems(); renderSideShows(); if (!S.shows) loadShowsList(); });
  return live;
}
/** Bottom-right of the grid, like ProPresenter: grid / list toggle and the thumbnail size slider. Both are remembered. */
function gridBar() {
  const setView = (list) => {
    S.listView = list; localStorage.setItem('wall.view', list ? 'list' : 'grid');
    document.getElementById('rows')?.classList.toggle('list', list);
    for (const b of document.querySelectorAll('.viewseg button')) b.classList.toggle('on', (b.dataset.v === 'list') === list);
  };
  return h('div', { class: 'gridbar' },
    h('span', { class: 'gb-hint' }, 'Click a scene to put it on the wall · Space or → next · ← back'), h('span', { class: 'grow' }),
    h('div', { class: 'viewseg' },
      h('button', { class: S.listView ? '' : 'on', 'data-v': 'grid', title: 'Big thumbnails', 'aria-label': 'Grid view', onclick: () => setView(false) }, ic('scenes', 's')),
      h('button', { class: S.listView ? 'on' : '', 'data-v': 'list', title: 'One scene per line', 'aria-label': 'List view', onclick: () => setView(true) }, ic('rows', 's'))),
    ic('tilesm', 's'),
    h('input', { type: 'range', class: 'sizer', min: 140, max: 420, value: S.tileW, title: 'Thumbnail size', 'aria-label': 'Thumbnail size', oninput: (e) => { S.tileW = Number(e.target.value); localStorage.setItem('wall.tileW', String(S.tileW)); document.getElementById('rows')?.style.setProperty('--tile-w', `${S.tileW}px`); } }),
    ic('tilelg', 's'));
}

/** Does the wall still look the way this scene sets it? */
function sceneMatches(k) {
  for (const l of layersOf()) {
    if (!(l.id in k.set)) continue;
    const v = k.set[l.id];
    const on = liveEntries(l.id).map((e) => e.cueId);
    if (v === null) { if (on.length) return false; continue; }
    if (typeof v === 'string') { if (on.at(-1) !== v) return false; continue; }
    if (!v.on.every((id) => on.includes(id))) return false;
    if (v.only && on.some((id) => !v.on.includes(id))) return false;
  }
  return true;
}
const sceneIsLive = (k) => Boolean(S.live && k.kind !== 'header' && S.live.scene?.id === k.id && sceneMatches(k));
function nextSceneId() {
  const list = playable();
  if (!list.length) return null;
  const i = list.findIndex((k) => k.id === S.live.scene?.id);
  return list[i + 1]?.id || (i < 0 ? list[0].id : null);
}

// ---- sidebar: ProPresenter's Library (the shows) on top, the Playlist (this service, in order) below, a filter at the bottom
function sidebar() {
  return h('aside', { class: 'side' },
    h('div', { class: 'sidepane shows' },
      h('div', { class: 'sh' }, h('span', {}, 'Shows'), h('button', { title: 'New show, new folder, duplicate', 'aria-label': 'New show or folder', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); const m = h('div', { class: 'menu', style: { left: `${r.left}px`, top: `${r.bottom + 4}px` } }, newMenuButtons()); closeMenu(); document.body.append(m); } }, ic('plus', 's'))),
      h('div', { id: 'sideShows' })),
    h('div', { class: 'sidepane plist' },
      h('div', { class: 'sh' }, h('span', { id: 'plCount' }, '')),
      h('div', { id: 'sideItems' })),
    h('label', { class: 'sidefilter' }, ic('search', 's'),
      h('input', { placeholder: 'Filter', value: S.sideQ, 'aria-label': 'Filter shows and scenes', oninput: (e) => { S.sideQ = e.target.value; renderSideItems(); renderSideShows(); } })));
}
/** Section rows are full-width colour bars, scenes are indented rows with their number. A click only selects and scrolls the grid to it; firing stays in the grid. */
function renderSideItems() {
  const box = document.getElementById('sideItems');
  if (!box) return;
  const q = S.sideQ.trim().toLowerCase();
  const hit = (name) => !q || name.toLowerCase().includes(q);
  const groups = []; // { sec: header scene or null, rows: [{ k, num }] }
  let cur = null, num = 0, n = 0;
  for (const k of S.show.scenes || []) {
    n++;
    if (k.kind === 'header') { cur = { sec: k, rows: [] }; groups.push(cur); continue; }
    if (!cur) { cur = { sec: null, rows: [] }; groups.push(cur); }
    cur.rows.push({ k, num: ++num });
  }
  const items = [];
  for (const g of groups) {
    const secHit = g.sec ? hit(g.sec.name) : false;
    const rows = g.rows.filter((r) => secHit || hit(r.k.name));
    if (g.sec && (secHit || rows.length)) items.push(h('button', { class: `pl-sec${S.sbSel === g.sec.id ? ' sel' : ''}`, 'data-sbsec': g.sec.id, style: { '--hc': g.sec.color || 'var(--c-scene)' }, title: `Go to ${g.sec.name}`, onclick: () => selectInList(g.sec.id, true) }, h('span', { class: 'nm' }, g.sec.name)));
    for (const { k, num: nn } of rows) items.push(h('button', { class: `pl-row${S.sbSel === k.id ? ' sel' : ''}`, 'data-sbscene': k.id, title: `${k.name}: click to find it in the grid`, onclick: () => selectInList(k.id, false) }, h('span', { class: 'pn' }, nn), h('span', { class: 'nm' }, k.name)));
  }
  box.replaceChildren(...(items.length ? items : [h('div', { class: 'empty-note' }, q ? 'Nothing matches' : 'No scenes yet')]));
  const c = document.getElementById('plCount');
  if (c) c.textContent = `${n} item${n === 1 ? '' : 's'}`;
  renderLive();
}
function selectInList(id, isSection) {
  S.sbSel = id;
  for (const b of document.querySelectorAll('.pl-row, .pl-sec')) b.classList.toggle('sel', b.dataset.sbscene === id || b.dataset.sbsec === id);
  if (isSection) { jumpTo(`row-${id}`); return; }
  const el = document.querySelector(`#rows .cue[data-scene="${CSS.escape(id)}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.add('flash-me');
  setTimeout(() => el.classList.remove('flash-me'), 2200);
}
const saveFolderOpen = () => { try { localStorage.setItem('wavs.folderOpen', JSON.stringify(S.folderOpen)); } catch { /* private mode */ } };
function showItem(s) {
  const cur = s.slug === S.showCur;
  const b = h('button', { class: `si show${cur ? ' cur' : ''}${s.folder ? ' infolder' : ''}`, draggable: true, title: cur ? 'This show is open. Right-click for more.' : `Open ${s.name}. Right-click for more, drag onto a folder to move.`, onclick: () => { if (!cur) openShow(s); } },
    h('span', { class: 'nm' }, s.name), cur ? h('span', { class: 'n' }, 'open') : null);
  b.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/show', s.slug); e.dataTransfer.effectAllowed = 'move'; });
  b.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const dests = [...(S.folders || [])].filter((f) => f !== s.folder).map((f) => ({ label: f, icon: 'folder', onclick: () => moveShow(s.slug, f) }));
    popMenu(e.clientX, e.clientY, [
      { label: 'Open', disabled: cur, onclick: () => openShow(s) },
      { label: 'Move to folder', sub: [...dests, ...(s.folder ? [{ label: 'No folder', onclick: () => moveShow(s.slug, '') }] : []), 'hr',
        { label: 'New folder…', icon: 'plus', onclick: async () => { const f = (await askText({ title: 'New folder', label: `The show "${s.name}" moves into it.`, value: 'Folder', okLabel: 'Create and move' }))?.trim(); if (!f) return; try { await api('/api/folders', { method: 'POST', body: JSON.stringify({ name: f }) }); S.folderOpen[f] = true; saveFolderOpen(); } catch (err) { toast(err.message, true); return; } moveShow(s.slug, f); } }] },
      { label: 'Duplicate…', onclick: () => newShow(true, s.folder, cur ? undefined : s) },
      'hr',
      { label: 'Delete…', danger: true, disabled: cur, title: cur ? 'The open show cannot be deleted' : '', onclick: () => deleteShow(s) },
    ]);
  });
  return b;
}
function folderHead(name, count) {
  const open = S.folderOpen[name] !== false;
  const hd = h('div', { class: `fold${open ? ' open' : ''}`, 'data-folder': name, title: 'Click to open or close. Right-click to delete an empty folder. Drop a show here to move it.' },
    h('button', { class: 'fold-main', onclick: () => { S.folderOpen[name] = !open; saveFolderOpen(); renderSideShows(); } }, ic('chevron', 's'), ic('folder', 's'), h('span', { class: 'nm' }, name), h('span', { class: 'n' }, count || '')),
    h('button', { class: 'fold-add', title: `New show in "${name}"`, 'aria-label': `New show in ${name}`, onclick: () => newShow(false, name) }, ic('plus', 's')));
  hd.addEventListener('contextmenu', (e) => { e.preventDefault(); popMenu(e.clientX, e.clientY, [{ label: 'New show in this folder…', icon: 'plus', onclick: () => newShow(false, name) }, 'hr', { label: 'Delete folder', danger: true, onclick: () => deleteFolder(name) }]); });
  hd.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/show')) { e.preventDefault(); hd.classList.add('drop'); } });
  hd.addEventListener('dragleave', () => hd.classList.remove('drop'));
  hd.addEventListener('drop', (e) => { hd.classList.remove('drop'); const slug = e.dataTransfer.getData('text/show'); if (!slug) return; e.preventDefault(); e.stopPropagation(); moveShow(slug, name); });
  return hd;
}
function renderSideShows() {
  const box = document.getElementById('sideShows');
  if (!box) return;
  if (!box.dataset.dnd) {
    box.dataset.dnd = '1';
    // Dropping on the empty part of the list takes a show out of its folder.
    box.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/show')) e.preventDefault(); });
    box.addEventListener('drop', (e) => { const slug = e.dataTransfer.getData('text/show'); if (slug) { e.preventDefault(); moveShow(slug, ''); } });
  }
  const sq = S.sideQ.trim().toLowerCase();
  const shows = (S.shows || []).filter((x) => !sq || x.name.toLowerCase().includes(sq));
  const names = [...new Set([...(sq ? [] : S.folders || []), ...shows.map((s) => s.folder).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
  const out = [];
  for (const f of names) {
    const inside = shows.filter((s) => s.folder === f);
    out.push(folderHead(f, inside.length));
    if (S.folderOpen[f] !== false) out.push(...inside.map(showItem));
  }
  out.push(...shows.filter((s) => !s.folder).map(showItem));
  box.replaceChildren(...out);
  renderStatus();
}
function jumpTo(elId) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (elId.startsWith('lane-') && !S.stripOpen) setStrip(true);
  const box = elId.startsWith('lane-') ? document.getElementById('lanes') : document.getElementById('rows');
  if (!box) return;
  box.scrollTo({ top: el.offsetTop - (elId.startsWith('lane-') ? 0 : 0), behavior: 'smooth' });
  if (elId.startsWith('lane-')) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 900); }
}

// ---- centre. Everything on the Live page's middle lives in renderLayers(): the service list, the lyrics bar and the layers strip.
function renderLayers() {
  const box = document.getElementById('rows');
  if (!box) return;
  box.replaceChildren(lyricsBlock(), serviceBlock());
  renderLanes();
  renderSideItems();
  renderBinItems();
  renderLive();
}

function rowHead(name, meta, ...acts) {
  return h('div', { class: 'rowhead' }, h('span', { class: 'tag' }), h('b', {}, name), h('span', { class: 'meta' }, meta), h('div', { class: 'acts' }, acts));
}

// ---- service list
function serviceBlock() {
  const list = S.show.scenes || [];
  const n = playable().length;
  const head = rowHead('Service', `${n} scene${n === 1 ? '' : 's'}`,
    h('button', { class: 'xbtn', title: 'Add an empty scene', onclick: addScene }, ic('plus', 's'), 'Scene'),
    h('button', { class: 'xbtn', title: 'Save what is on the wall right now as a scene', onclick: saveWallAsScene }, ic('plus', 's'), 'Save wall as scene'),
    h('button', { class: 'xbtn', title: 'Add a section heading', onclick: addSection }, ic('plus', 's'), 'Section'));
  const block = h('section', { class: 'rowblock r-scene', id: 'row-service' }, head);
  let grid = null, num = 0, secColor = '';
  list.forEach((k, i) => {
    if (k.kind === 'header') {
      secColor = k.color || '';
      let cnt = 0;
      for (let j = i + 1; j < list.length && list[j].kind !== 'header'; j++) cnt++;
      block.append(sectionBar(k, cnt));
      grid = null;
    } else {
      if (!grid) { grid = h('div', { class: 'grid' }); block.append(grid); }
      grid.append(sceneTile(k, ++num, secColor));
    }
  });
  if (!grid) { grid = h('div', { class: 'grid' }); block.append(grid); }
  const end = h('button', { class: 'addcue', onclick: addScene, title: 'Add a scene, or drop one here to move it to the end' }, ic('plus'), n ? 'Add a scene' : 'Add your first scene', h('span', { class: 'dz-end' }, 'New scene at the end'), h('span', { style: { color: 'var(--faint)', fontSize: '11px' } }, 'or save the wall as one'));
  end.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/scene')) e.preventDefault(); });
  end.addEventListener('drop', (e) => { const id = e.dataTransfer.getData('text/scene'); if (id) { e.preventDefault(); moveScene(id, null, 'before'); } });
  wireMediaDrop(end, () => ({ at: null, where: 'before' }), () => 'end');
  grid.append(end);
  return block;
}
function moveScene(id, targetId, where) {
  edit((s) => {
    const a = s.scenes;
    const i = a.findIndex((x) => x.id === id);
    if (i < 0 || id === targetId) return;
    const [m] = a.splice(i, 1);
    insertSceneAt(s, m, targetId, where);
  }, { render: 'layers' });
}
/** Put a scene (or section) in the service list: before/after the target, or at the end when there is no target. */
function insertSceneAt(s, k, targetId, where) {
  const a = s.scenes;
  const j = targetId ? a.findIndex((x) => x.id === targetId) : -1;
  if (j < 0) a.push(k); else a.splice(where === 'after' ? j + 1 : j, 0, k);
}
function newSceneObj(extra = {}) {
  return { id: uid('s_'), kind: 'scene', name: `Scene ${playable().length + 1}`, color: '', set: {}, lyrics: 'keep', notes: '', ...extra };
}
function addScene() {
  const k = newSceneObj();
  edit((s) => { s.scenes = [...(s.scenes || []), k]; }, { render: 'none' });
  S.draftScene = { id: k.id, name: k.name };
  openSceneInspector(k.id, { focus: true });
  requestAnimationFrame(() => document.querySelector(`.cue[data-scene="${k.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}
/** A scene made with + Scene that was never given anything is removed when its editor closes: no empty "Scene 7" left in the service. */
function dropEmptyDraft() {
  const d = S.draftScene;
  if (!d) return;
  S.draftScene = null;
  const k = (S.show.scenes || []).find((x) => x.id === d.id);
  if (k && k.name === d.name && !Object.keys(k.set || {}).length && !k.notes && k.lyrics === 'keep' && !k.color) {
    S.show.scenes = S.show.scenes.filter((x) => x.id !== d.id);
    S.pendingSave = true; clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, 250);
  }
}
function duplicateScene(id) {
  const k = (S.show.scenes || []).find((x) => x.id === id);
  if (!k || k.kind === 'header') return;
  const n = { ...clone(k), id: uid('s_'), name: `${k.name} copy` };
  edit((s) => { const i = s.scenes.findIndex((x) => x.id === id); s.scenes.splice(i + 1, 0, n); }, { render: 'none' });
  openSceneInspector(n.id, { focus: true });
  requestAnimationFrame(() => document.querySelector(`.cue[data-scene="${n.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}
async function deleteScene(id) {
  const k = (S.show.scenes || []).find((x) => x.id === id);
  if (!k) return;
  const isHeader = k.kind === 'header';
  if (!(await askConfirm({ title: `Delete "${k.name}"?`, label: isHeader ? 'The scenes in it stay.' : 'The cues stay.', okLabel: isHeader ? 'Delete section' : 'Delete scene', danger: true, safe: true }))) return;
  edit((s) => { s.scenes = (s.scenes || []).filter((x) => x.id !== id); }, { render: 'none' });
  if (S.selScene === id) closeInspector(); else renderPage();
}
/** Right-click menu on a scene or section tile . */
function sceneMenu(e, k) {
  e.preventDefault();
  const header = k.kind === 'header';
  popMenu(e.clientX, e.clientY, [
    ...(header ? [] : [{ label: 'Fire this scene', icon: 'play', onclick: () => send('scene', k.id) }]),
    { label: header ? 'Edit section…' : 'Edit scene…', icon: 'sliders', onclick: () => openSceneInspector(k.id) },
    ...(header ? [] : [{ label: 'Duplicate scene', icon: 'copy', onclick: () => duplicateScene(k.id) }]),
    'hr',
    { label: header ? 'Delete section…' : 'Delete scene…', icon: 'trash', danger: true, onclick: () => deleteScene(k.id) }]);
}
async function addSection() {
  const name = await askText({ title: 'New section', label: 'A section is a heading in the service list, like "Worship".', value: 'Section', okLabel: 'Add section' });
  if (name === null) return;
  edit((s) => { s.scenes = [...(s.scenes || []), { id: uid('s_'), kind: 'header', name: name.trim() || 'Section', color: '' }]; }, { render: 'layers' });
}
async function saveWallAsScene() {
  const n = playable().length + 1;
  const name = await askText({ title: 'Save wall as scene', label: 'Saves what is on the wall right now as a new scene.', value: `Scene ${n}`, okLabel: 'Save scene' });
  if (name === null) return;
  await flushSave();
  try { const k = await cmd('saveScene', name.trim() || `Scene ${n}`); toast(`Saved scene "${k?.name || name}"`); } catch { /* toasted */ }
}
function sectionBar(k, cnt) {
  const bar = h('div', { class: `svchead${S.selScene === k.id ? ' sel' : ''}`, id: `row-${k.id}`, 'data-scene': k.id, draggable: true, style: { '--hc': k.color || 'var(--c-scene)' }, title: 'Drag to move this section. Gear or right-click to edit.' },
    h('b', {}, k.name), h('span', { class: 'meta' }, `${cnt} scene${cnt === 1 ? '' : 's'}`),
    h('span', { class: 'dz-sec' }, 'New scene here'), h('div', { class: 'acts' }, h('button', { class: 'gear', title: 'Edit section', 'aria-label': `Edit section ${k.name}`, onclick: (e) => { e.stopPropagation(); openSceneInspector(k.id); } }, ic('settings'))));
  bar.addEventListener('contextmenu', (e) => sceneMenu(e, k));
  bar.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/scene', k.id); e.dataTransfer.setData('text/header', '1'); });
  bar.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/scene')) e.preventDefault(); });
  bar.addEventListener('drop', (e) => {
    const id = e.dataTransfer.getData('text/scene');
    if (!id) return;
    e.preventDefault();
    moveScene(id, k.id, e.dataTransfer.types.includes('text/header') ? 'before' : 'after');
  });
  wireMediaDrop(bar, () => ({ at: k.id, where: 'after' }), () => 'after');
  return bar;
}
function sceneCues(k) {
  const out = [];
  for (const l of [...layersOf()].reverse()) {
    const v = k.set[l.id];
    const ids = typeof v === 'string' ? [v] : v && v.on ? v.on : [];
    for (const id of ids) { const c = cueById(id); if (c) out.push(c); }
  }
  return out;
}
/** One cue drawn where it really lands on the wall (its screen and box), so what the scene leaves empty stays a checkerboard. */
function compLayer(c) {
  const { canvas, screens } = S.show;
  const b = c.box || { x: 0, y: 0, w: 1, h: 1 };
  const rects = c.target === 'all' ? (screens.length ? screens : [rectOf('span')]) : [rectOf(c.target)];
  const m = c.kind === 'media' ? mediaById(c.mediaId) : null;
  return rects.map((r) => {
    const pos = { left: `${((r.x + b.x * r.w) / canvas.w) * 100}%`, top: `${((r.y + b.y * r.h) / canvas.h) * 100}%`, width: `${((b.w * r.w) / canvas.w) * 100}%`, height: `${((b.h * r.h) / canvas.h) * 100}%` };
    const el = h('div', { class: `cl fit-${c.fit || 'cover'}`, style: pos, title: c.name });
    if (c.kind === 'color') el.style.background = c.color2 ? `linear-gradient(135deg, ${c.color}, ${c.color2})` : c.color;
    else if (c.kind === 'camera') { el.classList.add('cam'); el.append(ic('camera', 'l')); }
    else if (c.kind === 'text') el.append(h('div', { class: 'txt', style: { color: c.textStyle?.color || '#fff' } }, c.text || 'Text'));
    else if (m?.kind === 'image') el.append(h('img', { src: mediaSrc(m), loading: 'lazy', draggable: false }));
    else if (m?.kind === 'video') { el.dataset.vthumb = m.file; fillVThumb(el, m); }
    else if (m?.kind === 'audio') { el.classList.add('aud'); el.append(ic('music', 'l')); }
    return el;
  });
}
function sceneMix(k) {
  const cues = sceneCues(k);
  const comp = h('div', { class: 'comp' }, cues.map(compLayer));
  if (!cues.length) comp.append(h('div', { class: 'mix-empty' }, ic('x', 'l'), Object.keys(k.set).length ? 'Clears layers' : 'Empty scene'));
  return comp;
}
/** Longest clip (seconds) a scene starts, when the media's length is known: play-once videos only, a loop has no length. */
function sceneClipLen(k) {
  let best = 0;
  for (const c of sceneCues(k)) {
    const m = c.kind === 'media' ? mediaById(c.mediaId) : null;
    if (m?.kind !== 'video' && m?.kind !== 'audio') continue;
    if (c.loop || c.end === 'loop') continue;
    const d = MEDIA.get(m.file)?.dur;
    if (d === undefined && m.kind === 'video') queueThumb(m);
    if (d && d > best) best = d;
  }
  return best;
}
const sceneLenText = (k) => { const d = sceneClipLen(k); return d ? fmtTime(d) : ''; };
function updateSceneBadges() { for (const el of document.querySelectorAll('[data-sdur]')) { const k = scene_(el.dataset.sdur); el.textContent = k ? sceneLenText(k) : ''; } }
/** Small numbered chips: which layers this scene changes (a hollow chip = it clears that layer). */
function layerChips(k) {
  const chips = [];
  layersOf().forEach((l, i) => {
    if (!(l.id in (k.set || {}))) return;
    const clears = k.set[l.id] === null;
    chips.push(h('span', { class: `lchip${clears ? ' clr' : ''}`, style: { '--lc': lcol(l.id) }, title: `${l.name}: ${clears ? 'cleared' : 'changed'}` }, i + 1));
  });
  return chips.length ? h('span', { class: 'lchips', title: 'Layers this scene changes (hollow = cleared)' }, chips) : null;
}
function sceneTile(k, num, secColor = '') {
  const th = h('div', { class: 'th' }, sceneMix(k),
    h('span', { class: 'dz' }, h('i', { class: 'dz-b' }, '+ New scene'), h('i', { class: 'dz-i' }, 'Add to this scene'), h('i', { class: 'dz-a' }, '+ New scene')),
    layerChips(k),
    h('span', { class: 'dur', 'data-sdur': k.id }, sceneLenText(k)));
  const lyr = k.lyrics !== 'keep' ? h('span', { class: `lyr ${k.lyrics}`, 'data-lyr': k.lyrics, title: k.lyrics === 'on' ? 'This scene turns the lyrics on' : 'This scene turns the lyrics off' }, ic('type', 's')) : null;
  const card = h('div', { class: `cue scene${S.selScene === k.id ? ' sel' : ''}`, 'data-scene': k.id, draggable: true, title: `${k.name}${k.notes ? `\n${k.notes}` : ''}\nClick to put this scene on the wall`, style: { '--lb': k.color || secColor || 'var(--lb-scene)' } },
    th,
    h('span', { class: 'liveflag' }, 'LIVE'), h('span', { class: 'failflag' }, 'FAILED'), h('span', { class: 'errmark' }),
    h('div', { class: 'lb' }, h('span', { class: 'num' }, num), h('span', { class: 'nm' }, k.name), lyr, h('span', { class: 'nextflag' }, 'NEXT'),
      h('button', { class: 'gear', title: 'Edit scene', 'aria-label': `Edit scene ${k.name}`, onclick: (e) => { e.stopPropagation(); openSceneInspector(k.id); } }, ic('sliders', 's'))));
  card.addEventListener('click', onceClick(() => send('scene', k.id)));
  card.addEventListener('dblclick', (e) => e.preventDefault());
  card.addEventListener('contextmenu', (e) => sceneMenu(e, k));
  card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/scene', k.id); card.classList.add('dragging'); });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/scene')) e.preventDefault(); });
  card.addEventListener('drop', (e) => { const id = e.dataTransfer.getData('text/scene'); if (!id) return; e.preventDefault(); e.stopPropagation(); moveScene(id, k.id, 'before'); });
  // Media from the library or Finder: left third = new scene before, right third = new scene after, middle = add to this scene.
  wireMediaDrop(card, (rel) => (rel < 0.3 ? { at: k.id, where: 'before' } : rel > 0.7 ? { at: k.id, where: 'after' } : { scene: k.id }), (rel) => (rel < 0.3 ? 'before' : rel > 0.7 ? 'after' : 'into'));
  return card;
}

// Space / right arrow: next scene; left arrow: the last one. Never while typing.
document.addEventListener('keydown', (e) => {
  if (S.page !== 'live' || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.modal-bg')) return;
  const t = e.target;
  if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
  if (e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); if (!e.repeat) send('go', 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); if (!e.repeat) send('go', -1); }
});
// A clicked button should not keep the keyboard (Space would press it again instead of going to the next scene).
document.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && !b.closest('.menu')) b.blur(); });

// ---- lyrics
function lyricsBlock() {
  const ly = S.show.lyrics;
  const on = S.live.lyrics.on;
  const meta = ly.source === 'off' ? 'turned off in Lyrics' : ly.source === 'capture' ? 'from capture card' : `from ProPresenter · ${targetName(ly.target)}`;
  const head = rowHead('Lyrics', meta,
    h('label', { class: 'sl' }, 'Opacity', h('input', { class: 'opac', type: 'range', min: 0, max: 100, value: Math.round(ly.opacity * 100), title: 'Lyrics opacity', oninput: (e) => edit((s) => { s.lyrics.opacity = Number(e.target.value) / 100; }, { render: 'none' }) })),
    h('button', { class: 'chip', onclick: () => go('lyrics') }, 'Style…'),
    ly.source === 'off' ? null : h('button', { class: 'xbtn', id: 'btnLyrics', title: 'Show or hide the lyrics on the wall', onclick: () => send('lyrics', 'toggle') }, on ? 'Hide lyrics' : 'Show lyrics'));
  const line = h('div', { class: 'lyrline', id: 'lyrLine' }, h('span', { class: 'grp', id: 'lyrGroup' }), h('span', { class: 'txt', id: 'lyricNow' }));
  return h('section', { class: 'rowblock r-lyrics', id: 'row-lyrics' }, head, line);
}
/** Can lyrics reach the wall at all right now? (A source is set and it is working.) */
const lyricsAvailable = () => S.show.lyrics.source === 'capture' || (S.show.lyrics.source === 'network' && S.live.pp.state === 'online');
const lyricsBad = () => Boolean(S.live.lyrics.on && S.show.lyrics.source === 'network' && S.live.pp.state !== 'online');
const lyricsBadText = () => 'LYRICS NOT SHOWING — ProPresenter not connected';
/** Lyrics count as on the wall only when there is something to show. */
const lyricsShowing = () => Boolean(S.live.lyrics.on && (S.show.lyrics.source === 'capture' || (S.show.lyrics.source === 'network' && S.live.pp.state === 'online' && S.live.lyrics.text)));
function lyricLabel() {
  const L = S.live.lyrics;
  if (S.show.lyrics.source === 'capture') return 'Showing the capture card input.';
  if (S.show.lyrics.source === 'off') return 'Lyrics are turned off.';
  if (S.live.pp.state !== 'online') return S.live.pp.error || 'Waiting for ProPresenter…';
  return L.text || '(blank slide)';
}

// ---- layers strip: fire anything by hand onto a layer, set its opacity. Status lives in the sidebar (LIVE badges), Clear in the right panel.
const targetShort = (t) => (t === 'all' ? 'All' : t === 'span' ? 'Span' : (S.show.screens.find((s) => s.id === t)?.name || '').split(' ')[0]);
S.stripOpen = localStorage.getItem('wall.strip') ? localStorage.getItem('wall.strip') === '1' : innerHeight >= 1200;
S.binOpen = localStorage.getItem('wall.bin') ? localStorage.getItem('wall.bin') === '1' : innerHeight >= 900;
function setStrip(open) {
  S.stripOpen = open;
  localStorage.setItem('wall.strip', open ? '1' : '0');
  document.getElementById('layerStrip')?.classList.toggle('closed', !open);
}
function layersStrip() {
  return h('div', { class: `layerstrip${S.stripOpen ? '' : ' closed'}`, id: 'layerStrip' },
    h('button', { class: 'striphead', onclick: () => setStrip(!S.stripOpen), title: 'Show or hide the layers' }, ic('chevron', 's'), h('b', {}, 'Layers'), h('span', { class: 'meta' }, 'fire a cue onto a layer by hand · top layer first')),
    h('div', { class: 'lanes', id: 'lanes' }));
}
function renderLanes() {
  const box = document.getElementById('lanes');
  if (!box) return;
  box.replaceChildren(...layersOf().map((l, i) => laneBlock(l, i)));
}
function laneBlock(l, idx) {
  const cues = S.show.cues.filter((c) => c.layer === l.id);
  const lane = h('div', { class: 'lane', id: `lane-${l.id}`, 'data-lane': l.id, style: { '--lc': lcol(l.id) } },
    h('div', { class: 'lane-head' },
      h('div', { class: 'lane-title' }, h('span', { class: 'lnum' }, idx + 1), h('b', {}, l.name), h('span', { class: 'lmode', title: l.mode === 'stack' ? 'Several things at once; click a cue to switch it on or off' : 'One thing at a time' }, l.mode === 'stack' ? 'Stack' : 'One at a time')),
      h('div', { class: 'lane-acts' },
        h('label', { class: 'sl' }, 'Opacity', h('input', { class: 'opac', type: 'range', min: 0, max: 100, value: Math.round(l.opacity * 100), title: `${l.name} opacity`, oninput: (e) => edit((s) => { const x = s.layers.find((y) => y.id === l.id); if (x) x.opacity = Number(e.target.value) / 100; }, { render: 'none' }) })))),
    h('div', { class: 'lane-cues' }, cues.map((c, i) => cueTile(c, i, { mini: true })),
      h('button', { class: 'addcue mini', title: 'Add a cue to this layer, or drop media here', onclick: () => addCueDialog(l.id) }, ic('plus', 's'), 'Add')));
  lane.addEventListener('dragover', (e) => { if (canDrop(e.dataTransfer)) { e.preventDefault(); lane.classList.add('drop'); } });
  lane.addEventListener('dragleave', (e) => { if (!lane.contains(e.relatedTarget)) lane.classList.remove('drop'); });
  lane.addEventListener('drop', (e) => { lane.classList.remove('drop'); dropOnLayer(l.id, e); });
  return lane;
}

/** What is being dragged: Finder files, a library tile, a tile of this show's media, a camera or a color/text tile. Read it before any await. */
function dropPayload(dt) {
  const p = { files: [...dt.files], lib: dt.getData('text/lib'), mediaId: dt.getData('text/media'), fresh: dt.getData('text/new'), cam: dt.getData('text/cam') };
  return p.files.length || p.lib || p.mediaId || p.fresh || p.cam ? p : null;
}
const canDrop = (dt) => ['Files', 'text/lib', 'text/media', 'text/new', 'text/cam'].some((t) => dt.types.includes(t));
/** Turn a drop into cue settings (uploading, or adding the library file to this show first). Resolves to a list. */
async function resolveDrop(p) {
  if (p.files.length) return (await uploadFiles(p.files)).map((m) => ({ kind: 'media', mediaId: m.id, name: m.name }));
  if (p.lib) { const m = await libMedia(p.lib); return m ? [{ kind: 'media', mediaId: m.id, name: m.name }] : []; }
  if (p.cam) { const d = JSON.parse(p.cam); return [{ kind: 'camera', name: d.label || 'Camera', deviceId: d.id || null, deviceLabel: d.label || '' }]; }
  if (p.mediaId) { const m = mediaById(p.mediaId); return m ? [{ kind: 'media', mediaId: m.id, name: m.name }] : []; }
  if (p.fresh === 'text') return [{ kind: 'text', name: 'Title', text: 'Welcome' }];
  return [p.fresh === 'black' ? { kind: 'color', name: 'Black', color: '#000000' } : p.fresh === 'gradient' ? { kind: 'color', name: 'Gradient', color: '#1e3a8a', color2: '#7c3aed' } : { kind: 'color', name: 'Color', color: '#1e3a8a' }];
}
/** Files from Finder, or a tile from the media bin, dropped on a layer: make cues that live on it. */
async function dropOnLayer(layerId, e) {
  const p = dropPayload(e.dataTransfer);
  if (!p) return;
  e.preventDefault();
  const extras = await resolveDrop(p);
  if (extras.length) edit((s) => { for (const x of extras) s.cues.push(newCue(layerId, x)); }, { render: 'layers' });
}

// ---- dropping media on the service list
let dragTimer;
document.addEventListener('dragover', (e) => { if (S.page === 'live' && canDrop(e.dataTransfer)) { document.body.classList.add('dragging-media'); clearTimeout(dragTimer); dragTimer = setTimeout(() => document.body.classList.remove('dragging-media'), 900); } }, true);
const clearIns = () => { for (const el of document.querySelectorAll('.ins-b, .ins-a, .into')) el.classList.remove('ins-b', 'ins-a', 'into'); };
const endDragMedia = () => { document.body.classList.remove('dragging-media'); clearIns(); };
document.addEventListener('dragend', endDragMedia, true);
document.addEventListener('drop', endDragMedia, true);
/**
 * Make `el` accept media. `where(rel)` says what a drop at that horizontal position means: { scene } (add to that scene)
 * or { at, where } (new scene there); `mark(rel)` names the cue to show: 'before' | 'after' | 'into' | 'end'.
 */
function wireMediaDrop(el, where, mark) {
  const rel = (e) => { const r = el.getBoundingClientRect(); return r.width ? (e.clientX - r.left) / r.width : 0.5; };
  el.addEventListener('dragover', (e) => {
    if (!canDrop(e.dataTransfer)) return;
    e.preventDefault();
    clearIns();
    const m = mark(rel(e));
    el.classList.add(m === 'before' ? 'ins-b' : m === 'into' ? 'into' : 'ins-a');
  });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('ins-b', 'ins-a', 'into'); });
  el.addEventListener('drop', (e) => {
    const p = dropPayload(e.dataTransfer);
    if (!p) return;
    e.preventDefault();
    e.stopPropagation();
    dropMediaOnService(p, where(rel(e)), e.clientX, e.clientY);
  });
}
async function dropMediaOnService(p, target, x, y) {
  const extras = await resolveDrop(p);
  if (!extras.length) return;
  const first = extras[0];
  const kind = first.kind === 'media' ? mediaById(first.mediaId)?.kind || 'video' : first.kind;
  const layerId = await pickLayer(x, y, kind, first.name, first.kind === 'media' ? mediaById(first.mediaId)?.file : '');
  if (!layerId) return;
  const L = layerById(layerId);
  const cues = extras.map((x2) => newCue(layerId, x2));
  const ids = cues.map((c) => c.id);
  const put = (set) => {
    if (L.mode === 'stack') {
      const cur = set[layerId];
      const have = typeof cur === 'string' ? { on: [cur] } : cur && typeof cur === 'object' && !Array.isArray(cur) ? cur : { on: [] };
      set[layerId] = { ...have, on: [...(have.on || []), ...ids] };
    } else set[layerId] = ids[0];
  };
  let scene = null;
  edit((s) => {
    s.cues.push(...cues);
    if (target.scene) {
      scene = s.scenes.find((k) => k.id === target.scene);
      if (scene) { scene.set = { ...(scene.set || {}) }; put(scene.set); }
    } else {
      scene = newSceneObj({ name: first.name || 'New scene', set: {} });
      put(scene.set);
      insertSceneAt(s, scene, target.at, target.where);
    }
  }, { render: 'layers' });
  if (scene) {
    requestAnimationFrame(() => document.getElementById(`row-${scene.id}`)?.scrollIntoView({ block: 'nearest' }));
    toast(target.scene ? `Added "${first.name}" to "${scene.name}" on ${L.name}` : `New scene "${scene.name}" on ${L.name}`);
  }
}
const lastLayer = () => { try { return JSON.parse(localStorage.getItem('wavs.lastLayer') || '{}'); } catch { return {}; } };
/** A small popover at the drop point: which layer should this go on? Resolves to a layer id, or null (Escape / click away). */
/** Which layer a dropped file most likely belongs on, by kind: video -> a layer named for video, else the bottom layer; PNG (logos, lower thirds) -> the top "several at once" layer; JPG -> the background; audio -> the video layer. */
function suggestLayer(kind, file) {
  const layers = layersOf();
  const named = (re) => layers.findIndex((l) => re.test(l.name));
  const bottom = layers.length - 1;
  const ext = String(file || '').split('.').pop().toLowerCase();
  const pick = (i, fallback) => (i >= 0 ? i : fallback);
  if (kind === 'video') return pick(named(/video|movie|clip/i), bottom);
  if (kind === 'audio') return pick(named(/video|audio|sound/i), pick(layers.findIndex((l) => l.mode === 'single'), bottom));
  if (kind === 'image' && ext === 'png') return pick(layers.findIndex((l) => l.mode === 'stack'), 0);
  if (kind === 'image') return pick(named(/back|bg/i), bottom);
  return bottom;
}
const layerKey = (kind, file) => (kind === 'image' ? `image-${String(file || '').toLowerCase().endsWith('.png') ? 'png' : 'jpg'}` : kind);
function pickLayer(x, y, kind, name, file) {
  return new Promise((resolve) => {
    closeMenu();
    const layers = layersOf();
    const key = layerKey(kind, file);
    const last = lastLayer()[key];
    const sug = suggestLayer(kind, file);
    let cur = layers.findIndex((l) => l.id === last);
    if (cur < 0) cur = sug;
    let done = false;
    const finish = (id) => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey, true);
      bg.remove();
      if (id) { const m = lastLayer(); m[key] = id; try { localStorage.setItem('wavs.lastLayer', JSON.stringify(m)); } catch { /* ignore */ } }
      resolve(id);
    };
    const btns = layers.map((l, i) => h('button', { class: i === cur ? 'def' : '', 'data-layer': l.id, onclick: () => finish(l.id) },
      h('span', { class: 'lnum', style: { background: lcol(l.id) } }, i + 1), h('b', {}, l.name), h('span', { class: 'n' }, l.mode === 'stack' ? 'Stack' : 'One at a time'), i === sug && cur === sug ? h('span', { class: 'sugg' }, 'suggested') : null));
    const mark = () => btns.forEach((b, i) => b.classList.toggle('def', i === cur));
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(null); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); finish(layers[cur].id); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + layers.length) % layers.length; mark(); btns[cur].focus(); }
      else if (/^[1-9]$/.test(e.key) && layers[Number(e.key) - 1]) { e.preventDefault(); e.stopImmediatePropagation(); finish(layers[Number(e.key) - 1].id); }
      else if (e.key !== 'Tab') e.stopImmediatePropagation();
    };
    document.addEventListener('keydown', onKey, true);
    const pop = h('div', { class: 'lpick', role: 'dialog', 'aria-label': 'Choose a layer', style: { left: `${x}px`, top: `${y}px` } },
      h('div', { class: 'lp-h' }, `Which layer for “${name || 'this'}”?`), btns, h('div', { class: 'lp-f' }, 'Enter = highlighted · Esc = cancel'));
    const bg = h('div', { class: 'modal-bg lpick-bg', onclick: (e) => { if (e.target === bg) finish(null); } }, pop);
    document.body.append(bg);
    const r = pop.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(x - 20, innerWidth - r.width - 8))}px`;
    pop.style.top = `${Math.max(8, Math.min(y - 20, innerHeight - r.height - 8))}px`;
    btns[cur].focus();
  });
}

// ---- thumbnails: one frame per video, grabbed once and kept as a small picture (no videos left running)
const MEDIA = new Map(); // media FILE name -> { thumb, dur, failed } (by file, so library files that are not in this show get thumbnails too)
const thumbQueue = [];
let thumbBusy = false;
const mediaSrc = (m) => `/media/${encodeURIComponent(m.file)}`;
function queueThumb(m) {
  if (MEDIA.has(m.file)) return;
  MEDIA.set(m.file, { pending: true });
  thumbQueue.push(m);
  pumpThumbs();
}
async function pumpThumbs() {
  if (thumbBusy) return;
  thumbBusy = true;
  while (thumbQueue.length) await grabFrame(thumbQueue.shift());
  thumbBusy = false;
}
function grabFrame(m) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'metadata'; v.playsInline = true;
    let done = false;
    const fin = (thumb) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const dur = Number.isFinite(v.duration) ? v.duration : 0;
      v.onloadedmetadata = v.onseeked = v.onerror = null;
      v.removeAttribute('src');
      v.load();
      MEDIA.set(m.file, { thumb, dur, failed: !thumb });
      paintMedia(m);
      resolve();
    };
    const timer = setTimeout(() => fin(null), 8000);
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 320;
        c.height = Math.round(320 * ((v.videoHeight / v.videoWidth) || 9 / 16));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        fin(c.toDataURL('image/jpeg', 0.7));
      } catch { fin(null); }
    };
    v.onerror = () => fin(null);
    v.src = mediaSrc(m);
  });
}
function fillVThumb(th, m) {
  const r = MEDIA.get(m.file);
  if (r?.thumb) th.replaceChildren(h('img', { src: r.thumb, draggable: false }));
  else { th.replaceChildren(ic('video', 'l')); if (!r) queueThumb(m); }
}
function paintMedia(m) {
  const sel = CSS.escape(m.file);
  for (const th of document.querySelectorAll(`[data-vthumb="${sel}"]`)) fillVThumb(th, m);
  const dur = MEDIA.get(m.file)?.dur;
  for (const d of document.querySelectorAll(`[data-vdur="${sel}"]`)) { d.dataset.static = dur ? fmtTime(dur) : ''; d.textContent = d.dataset.static; }
  updateSceneBadges();
}
const durText = (m) => { const d = MEDIA.get(m.file)?.dur; return d ? fmtTime(d) : ''; };
function mediaTh(m) {
  const th = h('div', { class: `th${m.kind === 'image' ? ' checker' : ''}` });
  if (m.kind === 'image') th.append(h('img', { src: mediaSrc(m), loading: 'lazy', draggable: false }));
  else if (m.kind === 'video') { th.dataset.vthumb = m.file; fillVThumb(th, m); }
  else th.append(ic('music', 'l'));
  return th;
}
function cueThumb(c) {
  if (c.kind === 'color') return h('div', { class: 'th', style: { background: c.color2 ? `linear-gradient(135deg, ${c.color}, ${c.color2})` : c.color } });
  if (c.kind === 'camera') return h('div', { class: 'th' }, h('div', { class: 'cam' }, ic('camera', 'l'), c.deviceLabel || 'Default camera'));
  if (c.kind === 'text') return h('div', { class: 'th checker' }, h('div', { class: 'txt', style: { color: c.textStyle?.color || '#fff' } }, c.text || 'Text'));
  const m = mediaById(c.mediaId);
  if (!m) return h('div', { class: 'th' }, h('div', { class: 'ph' }, 'Missing media'));
  return mediaTh(m);
}

function cueTile(c, idx, { mini = false } = {}) {
  const m = c.kind === 'media' ? mediaById(c.mediaId) : null;
  const isVideo = m?.kind === 'video';
  const ico = h('span', { class: 'ico' });
  if (m && (m.kind === 'audio' || (isVideo && c.audio))) ico.append(ic('volume', 's'));
  if (isVideo && (c.loop || c.end === 'loop')) ico.append(ic('repeat', 's'));
  const tgt = c.target !== layerById(c.layer)?.defaults.target ? targetShort(c.target) : '';
  const dur = h('span', { class: 'dur', 'data-cue-dur': c.id, 'data-vdur': isVideo ? m.file : null }, isVideo ? durText(m) : '');
  dur.dataset.static = dur.textContent;
  const card = h('div', { class: `cue${mini ? ' mini' : ''}${S.sel === c.id ? ' sel' : ''}`, 'data-cue': c.id, 'data-layer': c.layer, draggable: true, title: `${c.name}: click to put it on the wall`, style: { '--lb': `color-mix(in srgb, ${lcol(c.layer)} 70%, #000)` } },
    cueThumb(c), mini ? null : ico, tgt && !mini ? h('span', { class: 'tgt' }, tgt) : null, dur,
    h('span', { class: 'liveflag' }, 'LIVE'), h('span', { class: 'failflag' }, 'FAILED'), h('span', { class: 'errmark' }), h('div', { class: 'prog' }, h('i')),
    h('div', { class: 'lb' }, h('span', { class: 'num' }, idx + 1), h('span', { class: 'nm' }, c.name),
      h('button', { class: 'gear', title: 'Settings for this cue', onclick: (e) => { e.stopPropagation(); openInspector(c.id); } }, ic('sliders', 's'))));
  card.addEventListener('click', onceClick(() => send('fire', c.id)));
  card.addEventListener('dblclick', (e) => e.preventDefault());
  card.addEventListener('contextmenu', (e) => { e.preventDefault(); openInspector(c.id); });
  // Drag to reorder within a layer.
  card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/cue', c.id); card.classList.add('dragging'); });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/cue')) e.preventDefault(); });
  card.addEventListener('drop', (e) => {
    const id = e.dataTransfer.getData('text/cue');
    if (!id || id === c.id) return;
    e.preventDefault();
    e.stopPropagation();
    edit((s) => {
      const moving = s.cues.find((x) => x.id === id);
      if (!moving || moving.layer !== c.layer) return;
      s.cues = s.cues.filter((x) => x.id !== id);
      s.cues.splice(s.cues.findIndex((x) => x.id === c.id), 0, moving);
    }, { render: 'layers' });
  });
  return card;
}

const pausedOthers = () => layersOf().some((l) => layerPaused(l.id));
// ---- right panel: preview with its clear strip on the right edge, screens line, transport, tabs, Panic
const TR = {};
function rightPanel() {
  const L = S.live;
  // PP-style transport: file name, thin progress bar, elapsed left / remaining right, then the buttons
  TR.root = h('div', { class: 'transport idle' },
    TR.name = h('div', { class: 'trname' }, 'No video playing'),
    h('div', { class: 'bar' }, TR.bar = h('i')),
    h('div', { class: 'tr1' }, TR.el = h('span', { class: 'trl' }, '--:--'), TR.pl = h('span', { class: 'paused-label', hidden: true }, ic('pause', 's'), 'Paused'), TR.rem = h('span', { class: 'rem trr' }, '--:--')),
    h('div', { class: 'trbtns' },
      TR.restart = h('button', { title: 'Play this clip again from the start', 'aria-label': 'Restart', onclick: () => { const t = timedClip(); if (t) send('fire', t.cue.id, { layer: t.layer }); } }, ic('rotate', 'l')),
      TR.pp = h('button', { class: 'ppbtn', title: 'Pause or play this clip', 'aria-label': 'Pause', onclick: () => { const t = timedClip(); if (pausedOthers() && !(t && layerPaused(t.layer))) send('play'); else if (t) send('playpause', t.layer); } }, ic('pause', 'l')),
      TR.next = h('button', { title: 'Skip to the next cue on this layer', 'aria-label': 'Skip', onclick: () => { const t = timedClip(); if (t) send('next', t.layer, 1); } }, ic('skip', 'l'))));
  const clears = [{ id: 'lyrics', name: 'Lyrics', icon: 'type', n: '' }, ...layersOf().map((l, i) => ({ id: l.id, name: l.name, icon: layerIcon(l), n: i + 1 }))];
  const strip = h('div', { class: 'clearstrip' },
    clears.map((c) => h('button', { class: 'cs', 'data-clear': c.id, title: `Clear ${c.name}`, 'aria-label': `Clear ${c.name}`, onclick: () => send('clear', c.id) }, ic(c.icon), c.n ? h('i', { class: 'csn' }, c.n) : null)),
    h('span', { class: 'grow' }),
    h('button', { class: 'xall', id: 'btnClearAll', title: 'Clear everything: takes every layer and the lyrics off the wall', 'aria-label': 'Clear all', onclick: clearEverything }, ic('x')));
  const scr = S.show.screens;
  const screens = h('div', { class: 'scrline' }, ic('screens', 's'),
    h('span', { class: 'scrname', title: scr.map((x) => `${x.name} ${x.w}×${x.h}`).join('\n') }, scr.length ? scr.map((x) => x.name).join(' · ') : 'Whole canvas'),
    h('span', { class: 'grow' }),
    h('button', { class: `chip${S.outlines ? ' on' : ''}`, id: 'btnOutlines', title: 'Draw the screen outlines on the preview', onclick: (e) => { S.outlines = !S.outlines; e.currentTarget.classList.toggle('on', S.outlines); drawOverlay(); } }, 'Outlines'),
    h('button', { class: 'chip', title: 'Edit screens', onclick: () => go('screens') }, 'Screens…'));
  const tab = (id, label) => h('button', { class: S.rtab === id ? 'on' : '', 'data-rtab': id, onclick: () => { S.rtab = id; for (const b of document.querySelectorAll('.rtabs button')) b.classList.toggle('on', b.dataset.rtab === id); document.getElementById('rtWall').hidden = id !== 'wall'; document.getElementById('rtLayers').hidden = id !== 'layers'; updateRight(); } }, label);
  const wall = h('div', { class: 'rtpane', id: 'rtWall', hidden: S.rtab !== 'wall' },
    h('div', { class: 'master' }, h('span', {}, 'Wall brightness'),
      h('input', { type: 'range', id: 'masterRange', min: 0, max: 100, value: Math.round(L.master * 100), oninput: (e) => { send('master', Number(e.target.value) / 100); document.getElementById('masterVal').textContent = `${e.target.value}%`; } }),
      h('span', { class: 'v', id: 'masterVal' }, `${Math.round(L.master * 100)}%`)));
  const layers = h('div', { class: 'rtpane', id: 'rtLayers', hidden: S.rtab !== 'layers' });
  return h('aside', { class: 'right' },
    h('div', { class: 'pv' }, h('div', { class: 'pvrow' }, previewBlock('On the wall'), strip), screens, TR.root),
    h('div', { class: 'rtabs' }, tab('wall', 'Wall'), tab('layers', 'Layers')), wall, layers,
    h('span', { class: 'grow' }),
    panicButton());
}
/** Layers tab: what is on each layer right now, and a Clear for it. */
function renderLayerDetails() {
  const box = document.getElementById('rtLayers');
  if (!box || box.hidden) return;
  box.replaceChildren(...layersOf().map((l, i) => {
    const names = liveEntries(l.id).map((e) => cueById(e.cueId)?.name).filter(Boolean);
    return h('div', { class: `ld${names.length ? ' on' : ''}`, style: { '--lc': lcol(l.id) } },
      h('span', { class: 'lnum' }, i + 1), h('b', {}, l.name),
      h('span', { class: 'ldwhat' }, names.length ? names.join(', ') : 'empty'),
      layerHasClip(l.id) ? h('button', { class: `xbtn ppl${layerPaused(l.id) ? ' on' : ''}`, title: layerPaused(l.id) ? `Play ${l.name}` : `Pause ${l.name}`, 'aria-label': layerPaused(l.id) ? `Play ${l.name}` : `Pause ${l.name}`, onclick: () => send('playpause', l.id) }, ic(layerPaused(l.id) ? 'play' : 'pause', 's')) : h('span', { class: 'ppl-gap' }),
      h('button', { class: 'xbtn', disabled: !names.length || null, onclick: () => send('clear', l.id) }, 'Clear'));
  }));
}
/** True when something is moving on the wall: a video or audio clip on any layer, or a live camera. */
function wallIsMoving() {
  return layersOf().some((l) => liveEntries(l.id).some((e) => {
    const c = cueById(e.cueId);
    if (!c) return false;
    if (c.kind === 'camera') return true;
    const m = c.kind === 'media' ? mediaById(c.mediaId) : null;
    return Boolean(m && (m.kind === 'video' || m.kind === 'audio'));
  }));
}
/** One click on a still or empty wall; asks first when a video or camera would be cut. Cancel is the default. */
async function clearEverything() {
  if (wallIsMoving() && !(await askConfirm({ title: 'Clear everything?', label: 'A video or camera is on the wall right now. It will be cut.', okLabel: 'Clear everything', danger: true, safe: true }))) return;
  send('clear', 'all');
}
/** Panic: press and hold ½ s (mouse, touch or Space/Enter). The fill shows progress; letting go early does nothing. */
const PANIC_HOLD_MS = 500;
function panicButton() {
  const fill = h('i', { class: 'pfill' });
  const hint = h('span', { class: 'phint' }, 'Hold');
  const b = h('button', { class: 'panic', id: 'btnPanic', title: 'Panic: hold for a moment to take everything off the wall, turn Blackout and Test off. Lyrics are not touched.' }, fill, ic('rotate'), h('span', { class: 'plabel' }, 'Panic reset'), hint);
  let timer = null;
  const stop = () => { clearTimeout(timer); timer = null; b.classList.remove('holding'); };
  const start = () => {
    if (timer) return;
    b.classList.add('holding');
    timer = setTimeout(() => { stop(); b.classList.add('fired'); setTimeout(() => b.classList.remove('fired'), 900); send('panic'); }, PANIC_HOLD_MS);
  };
  b.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); start(); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); e.stopPropagation(); start(); } });
  b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') stop(); });
  b.addEventListener('blur', stop);
  return b;
}
/** The clip the output is timing right now, if it is still on the wall. */
function timedClip() {
  const t = S.time;
  if (!t) return null;
  const e = liveEntries(t.layer).find((x) => x.seq === t.seq);
  const cue = e && cueById(t.cueId);
  // d = 0 means the length is not known (the output could not read it): still show the clip, with "--:--" left.
  return cue ? { t, cue, layer: t.layer, known: t.d > 0 } : null;
}
function updateRight() {
  const L = S.live;
  for (const b of document.querySelectorAll('.cs[data-clear]')) {
    const id = b.dataset.clear;
    b.classList.toggle('active', id === 'lyrics' ? lyricsShowing() : liveEntries(id).length > 0);
  }
  const mr = document.getElementById('masterRange');
  if (mr && document.activeElement !== mr) { mr.value = Math.round(L.master * 100); document.getElementById('masterVal').textContent = `${mr.value}%`; }
  const ws_ = wallState();
  document.body.dataset.wall = ws_;
  for (const p of document.querySelectorAll('[data-pvstate]')) {
    p.className = `pill-live ${ws_}`;
    p.textContent = { none: 'NO OUTPUT', blk: 'BLACKOUT', test: 'TEST PATTERN', live: 'LIVE' }[ws_];
  }
  for (const m of document.querySelectorAll('[data-pvmsg]')) m.textContent = ws_ === 'none' ? 'NOT REACHING THE WALL\nNo output window is open' : ws_ === 'blk' ? 'BLACKOUT\nThe wall is black' : '';
  renderLayerDetails();
  updateTransport();
}
const fmtClock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
function updateTransport() {
  if (!TR.root?.isConnected) return;
  const tc = timedClip();
  const nPaused = layersOf().filter((l) => layerPaused(l.id)).length;
  const allMode = nPaused > 0 && !(tc && layerPaused(tc.layer));
  TR.root.classList.toggle('idle', !tc && !allMode);
  TR.name.textContent = tc ? `${layerById(tc.layer)?.name || tc.layer} · ${tc.cue.name}` : 'No video playing';
  TR.el.textContent = tc ? fmtClock(tc.t.t) : '--:--';
  const left = tc?.known ? tc.t.d - tc.t.t : null;
  TR.rem.textContent = !tc ? '--:--' : left === null ? '--:--' : `−${fmtTime(left)}`;
  TR.rem.classList.toggle('low', left !== null && left <= 10);
  TR.bar.style.width = tc?.known ? `${Math.min(100, (tc.t.t / tc.t.d) * 100)}%` : '0';
  TR.bar.parentElement.classList.toggle('unknown', Boolean(tc) && !tc.known);
  TR.restart.disabled = !tc || Boolean(tc.cue.loop);
  const paused = allMode || (Boolean(tc) && layerPaused(tc.layer));
  TR.root.classList.toggle('paused', paused);
  TR.pp.disabled = !tc && !allMode;
  TR.pp.replaceChildren(ic(paused ? 'play' : 'pause', 'l'));
  TR.pp.title = paused ? 'Play: carry on from where it stopped' : 'Pause: freeze this clip on the wall';
  TR.pp.setAttribute('aria-label', paused ? 'Play' : 'Pause');
  TR.pp.classList.toggle('on', paused);
  TR.pl.hidden = !paused;
  TR.pl.replaceChildren(ic('pause', 's'), allMode ? `${nPaused} layer${nPaused === 1 ? '' : 's'} paused` : 'Paused');
  if (allMode) { TR.pp.title = 'Play: carry on every paused layer'; TR.pp.setAttribute('aria-label', 'Play all paused layers'); if (!tc) TR.name.textContent = `${nPaused} layer${nPaused === 1 ? '' : 's'} paused`; }
  TR.next.disabled = !tc;
}

/** Cheap updates when only what's live changes. */
function renderLive() {
  if (!S.live || !S.show) return;
  const L = S.live;
  const lp = document.querySelector('.livepage');
  if (lp && !lp.querySelector('.restored-banner')) { const rb = restoredBanner(); if (rb) lp.prepend(rb); }
  const failId = L.mediaError?.cueId || null;
  for (const card of document.querySelectorAll('.cue[data-cue]')) {
    card.classList.toggle('live', isOnLayer(card.dataset.layer, card.dataset.cue));
    card.classList.toggle('paused', liveEntries(card.dataset.layer).some((e) => e.cueId === card.dataset.cue && isPausedEntry(e)));
    card.classList.toggle('failed', Boolean(failId && card.dataset.cue === failId));
  }
  const nextId = nextSceneId();
  const lyrBad = lyricsBad(), lyrOk = lyricsAvailable();
  for (const card of document.querySelectorAll('.cue[data-scene]')) {
    const k = (S.show.scenes || []).find((x) => x.id === card.dataset.scene);
    const v = Boolean(k && sceneIsLive(k));
    card.classList.toggle('live', v);
    card.classList.toggle('paused', Boolean(v && k && sceneCues(k).some((c) => liveEntries(c.layer).some((e) => e.cueId === c.id && isPausedEntry(e)))));
    card.classList.toggle('fired', Boolean(k && !v && L.scene?.id === k.id));
    card.classList.toggle('next', Boolean(k && k.id === nextId));
    card.classList.toggle('failed', Boolean(k && failId && L.scene?.id === k.id && sceneCues(k).some((c) => c.id === failId)));
    const lp = card.querySelector('.lyr[data-lyr="on"]');
    if (lp) { lp.classList.toggle('bad', !lyrOk); lp.title = lyrOk ? 'This scene turns the lyrics on' : 'This scene turns lyrics on, but no lyrics source is working'; }
  }
  if (L.scene?.at !== S.scrolledAt) { S.scrolledAt = L.scene?.at; if (S.page === 'live') requestAnimationFrame(showLiveAndNext); }
  const text = L.lyrics.text && S.show.lyrics.source === 'network' && L.pp.state === 'online';
  const ln = document.getElementById('lyricNow');
  if (ln) { ln.textContent = lyrBad ? lyricsBadText() : lyricLabel(); ln.classList.toggle('empty', !text && !lyrBad); }
  const lg = document.getElementById('lyrGroup');
  if (lg) lg.textContent = L.lyrics.on && L.lyrics.group ? L.lyrics.group : '';
  document.getElementById('lyrLine')?.classList.toggle('on', Boolean(L.lyrics.on && text));
  document.getElementById('lyrLine')?.classList.toggle('bad', lyrBad);
  const bl = document.getElementById('btnLyrics');
  if (bl) bl.textContent = L.lyrics.on ? 'Hide lyrics' : 'Show lyrics';
  for (const row of document.querySelectorAll('.pl-row[data-sbscene]')) {
    const k = scene_(row.dataset.sbscene);
    row.classList.toggle('live', Boolean(k && sceneIsLive(k)));
    row.classList.toggle('next', Boolean(k && k.id === nextId));
  }
  updateRight();
  renderTime();
  markProblems();
}
/** After a scene is fired, keep the LIVE scene and the NEXT one in view in the service list. */
function showLiveAndNext() {
  const box = document.getElementById('rows');
  if (!box) return;
  const inView = (el) => { const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom; };
  const live = box.querySelector('.cue.scene.live') || box.querySelector('.cue.scene.fired');
  const next = box.querySelector('.cue.scene.next');
  if (next && !inView(next)) next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (live && !inView(live)) live.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function renderTime() {
  const tc = timedClip();
  for (const card of document.querySelectorAll('.cue[data-cue]')) {
    const on = Boolean(tc && tc.cue.id === card.dataset.cue && tc.layer === card.dataset.layer);
    card.classList.toggle('playing', on);
    const bar = card.querySelector('.prog i');
    if (bar) bar.style.width = on && tc.known ? `${Math.min(100, (tc.t.t / tc.t.d) * 100)}%` : '0';
    const d = card.querySelector('.dur');
    if (d) { d.textContent = on ? (tc.known ? `−${fmtTime(tc.t.d - tc.t.t)}` : '--:--') : d.dataset.static || ''; d.classList.toggle('low', on && tc.known && tc.t.d - tc.t.t <= 10); }
  }
  updateTransport();
}

// ---- media bin, like ProPresenter's: a short list on the left (All media, This show, Cameras, Colors & text), the thumbnails on the right, size slider and filter along the bottom
const BIN_LIST = [['all', 'All media', 'folder'], ['show', 'This show', 'play'], ['cams', 'Cameras', 'camera'], ['colors', 'Colors & text', 'palette']];
const binSel = () => (S.binTab === 'media' ? S.libFilter : S.binTab);
function bin() {
  const list = h('div', { class: 'binlist' }, BIN_LIST.map(([id, label, i]) => h('button', { class: binSel() === id ? 'on' : '', 'data-bsel': id, title: id === 'all' ? 'Every file in the media library' : id === 'show' ? 'Only the files this show uses' : label,
    onclick: () => { if (id === 'cams' || id === 'colors') S.binTab = id; else { S.binTab = 'media'; S.libFilter = id; loadLibrary(); } for (const b of list.children) b.classList.toggle('on', b.dataset.bsel === id); renderBinItems(); } }, ic(i, 's'), h('span', {}, label))));
  const search = h('label', { class: 'search', id: 'binSearch' }, ic('search', 's'), h('input', { placeholder: 'Filter', 'aria-label': 'Filter media', value: S.binQ, oninput: (e) => { S.binQ = e.target.value; renderBinItems(); } }));
  const items = h('div', { class: 'binitems', id: 'binItems' });
  items.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); items.classList.add('drop'); } });
  items.addEventListener('dragleave', () => items.classList.remove('drop'));
  items.addEventListener('drop', async (e) => { items.classList.remove('drop'); if (!e.dataTransfer.files.length) return; e.preventDefault(); await uploadFiles([...e.dataTransfer.files]); renderBinItems(); });
  const toggle = () => { S.binOpen = !S.binOpen; localStorage.setItem('wall.bin', S.binOpen ? '1' : '0'); document.getElementById('bin').classList.toggle('closed', !S.binOpen); };
  const split = h('div', { class: 'binsplit', title: 'Drag up or down to resize the media bin' },
    h('button', { class: 'binfold', title: 'Show or hide the media bin', 'aria-label': 'Show or hide the media bin', onclick: toggle }, ic('chevron', 's')),
    h('b', {}, 'Media'), h('span', { class: 'drophint', id: 'binHint' }));
  split.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || !S.binOpen) return;
    e.preventDefault();
    const box = document.getElementById('bin');
    const y0 = e.clientY, h0 = box.getBoundingClientRect().height;
    split.setPointerCapture(e.pointerId);
    const move = (ev) => { S.binH = Math.round(Math.max(120, Math.min(innerHeight * 0.6, h0 + (y0 - ev.clientY)))); box.style.setProperty('--bin-h', `${S.binH}px`); };
    const up = () => { split.removeEventListener('pointermove', move); split.removeEventListener('pointerup', up); localStorage.setItem('wall.binH', String(S.binH)); };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
  });
  const foot = h('div', { class: 'binfoot' }, h('span', { class: 'grow' }), ic('tilesm', 's'),
    h('input', { type: 'range', class: 'sizer', min: 70, max: 220, value: S.binW, title: 'Thumbnail size', 'aria-label': 'Media thumbnail size', oninput: (e) => { S.binW = Number(e.target.value); localStorage.setItem('wall.binTile', String(S.binW)); document.getElementById('bin')?.style.setProperty('--mi-w', `${S.binW}px`); } }),
    ic('tilelg', 's'), search);
  return h('div', { class: `bin${S.binOpen ? '' : ' closed'}`, id: 'bin', style: { '--bin-h': `${S.binH}px`, '--mi-w': `${S.binW}px` } }, split, h('div', { class: 'binbody' }, list, h('div', { class: 'binmain' }, items, foot)));
}
function binTile(th, name, drag) {
  const t = h('div', { class: 'mi', title: name, draggable: true }, th, h('div', { class: 'nm' }, name));
  t.addEventListener('dragstart', (e) => { for (const [k, v] of Object.entries(drag)) e.dataTransfer.setData(k, v); });
  return t;
}
function renderBinItems() {
  const box = document.getElementById('binItems');
  if (!box) return;
  const hint = document.getElementById('binHint');
  document.getElementById('binSearch').style.visibility = S.binTab === 'media' ? '' : 'hidden';
  if (S.binTab === 'cams') {
    hint.textContent = 'Drag onto a layer to make a cue';
    const list = S.live.devices?.video || [];
    box.replaceChildren(
      binTile(h('div', { class: 'th' }, ic('camera', 'l')), 'Default camera', { 'text/cam': JSON.stringify({ id: '', label: 'Default camera' }) }),
      ...list.map((d) => binTile(h('div', { class: 'th' }, ic('camera', 'l')), d.label, { 'text/cam': JSON.stringify({ id: d.id, label: d.label }) })),
      h('div', { class: 'mi add', title: 'Look for capture devices on the output computer', onclick: () => api('/api/devices/scan', { method: 'POST' }).then(() => toast('Looking for devices on the output computer…')) }, h('div', { class: 'th' }, ic('search', 'l')), h('div', { class: 'nm' }, 'Find devices')));
    return;
  }
  if (S.binTab === 'colors') {
    hint.textContent = 'Drag onto a layer to make a cue';
    const sw = (style, content) => h('div', { class: 'th', style }, content);
    box.replaceChildren(
      binTile(sw({ background: '#1e3a8a' }), 'Color', { 'text/new': 'color' }),
      binTile(sw({ background: 'linear-gradient(135deg, #1e3a8a, #7c3aed)' }), 'Gradient', { 'text/new': 'gradient' }),
      binTile(sw({ background: '#000' }), 'Black', { 'text/new': 'black' }),
      binTile(h('div', { class: 'th checker', style: { color: '#fff', fontWeight: 800 } }, 'Text'), 'Text (Graphics)', { 'text/new': 'text' }));
    return;
  }
  hint.textContent = 'Drag onto a layer or scene';
  const q = (S.binQ || '').trim().toLowerCase();
  const list = libItems().filter((m) => (S.libFilter === 'all' || m.inShow) && (!q || m.name.toLowerCase().includes(q)));
  const input = h('input', { type: 'file', multiple: true, accept: 'video/*,image/*,audio/*,.mov,.mp4,.m4v,.webm', style: { display: 'none' }, onchange: async (e) => { await uploadFiles([...e.target.files]); renderBinItems(); } });
  box.replaceChildren(...list.map(libTile),
    h('div', { class: 'mi add', title: 'Add videos, pictures or sound files (or drop them here)', onclick: () => input.click() }, h('div', { class: 'th' }, ic('upload', 'l')), h('div', { class: 'nm' }, 'Add files…'), input),
    ...(!list.length ? [h('span', { class: 'bin-empty' }, q ? 'No media matches' : S.libFilter === 'show' ? 'Nothing in this show yet. Choose All media to see every file.' : 'No media yet. Add files, or drop them here.')] : []));
}

// ---- media library: every file in the data folder, whatever show is open
/** The library as tiles know it: the server list, plus anything this show has that the list has not caught up with yet. */
function libItems() {
  const out = new Map();
  for (const f of S.lib || []) out.set(f.file, f);
  for (const m of S.show.media) if (!out.has(m.file)) out.set(m.file, { file: m.file, name: m.name, kind: m.kind, size: m.size, shows: [], modified: Date.now() });
  return [...out.values()].map((f) => {
    const mine = S.show.media.find((m) => m.file === f.file);
    return { ...f, name: mine?.name || f.name, inShow: mine?.id || null };
  });
}
async function loadLibrary() {
  try { S.lib = (await api('/api/library')).media; } catch { return; }
  renderBinItems();
}
let libTimer;
const loadLibrarySoon = () => { clearTimeout(libTimer); libTimer = setTimeout(loadLibrary, 400); };
/** Refresh the library when the open show or its media list changed (not on every edit). */
function libCheck(m) {
  const sig = `${m.slug}|${(m.show.media || []).map((x) => x.id + x.file).join(',')}`;
  if (sig !== S.libSig) { S.libSig = sig; loadLibrarySoon(); }
}
/** The show's media record for a library file, adding the file to this show first when needed. */
async function libMedia(file) {
  const have = S.show.media.find((m) => m.file === file);
  if (have) return have;
  try {
    await flushSave();
    const r = await api('/api/library/add', { method: 'POST', body: JSON.stringify({ file }) });
    if (!S.show.media.some((x) => x.id === r.media.id)) S.show.media.push(r.media);
    loadLibrarySoon();
    return r.media;
  } catch (err) { toast(`Could not add that file: ${err.message}`, true); return null; }
}
function libTile(it) {
  const th = mediaTh(it);
  if (it.kind === 'video') { const d = h('span', { class: 'dur', 'data-vdur': it.file }, durText(it)); d.dataset.static = d.textContent; th.append(d); }
  if (it.inShow) th.append(h('span', { class: 'inshow', title: 'In this show' }));
  const t = h('div', { class: `mi lib${it.inShow ? ' in' : ''}`, 'data-file': it.file, title: `${it.name}${it.inShow ? ' (in this show)' : ''}\nDrag onto a layer or a scene. Right-click for more.`, draggable: true }, th, h('div', { class: 'nm' }, it.name));
  t.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/lib', it.file); if (it.inShow) e.dataTransfer.setData('text/media', it.inShow); e.dataTransfer.effectAllowed = 'copy'; });
  t.addEventListener('contextmenu', (e) => { e.preventDefault(); libMenu(e.clientX, e.clientY, it); });
  return t;
}
function libMenu(x, y, it) {
  popMenu(x, y, [
    { label: 'Add to this show', icon: 'plus', disabled: Boolean(it.inShow), title: it.inShow ? 'Already in this show' : '', onclick: async () => { if (await libMedia(it.file)) { toast(`Added "${it.name}" to this show`); renderBinItems(); } } },
    { label: 'Remove from this show', disabled: !it.inShow, title: it.inShow ? '' : 'Not in this show', onclick: () => removeFromShow(it) },
    'hr',
    { label: 'Delete file…', danger: true, onclick: () => deleteLibraryFile(it) }]);
}
async function removeFromShow(it) {
  const m = S.show.media.find((x) => x.file === it.file);
  if (!m) return;
  const n = S.show.cues.filter((c) => c.mediaId === m.id).length;
  if (mediaOnWall(m.id)) { await askConfirm({ title: `"${m.name}" is on the wall now`, label: LIVE_DEL, okLabel: 'OK', safe: true }); return; }
  const ok = await askConfirm({ title: `Remove "${m.name}" from this show?`, label: n ? `${n} cue${n === 1 ? ' uses' : 's use'} it and will show "Missing media". The file stays in the library.` : 'The file stays in the library and other shows keep it.', okLabel: 'Remove from show', danger: n > 0, safe: n > 0 });
  if (!ok) return;
  try { await flushSave(); await api(`/api/media/${m.id}`, { method: 'DELETE' }); S.show.media = S.show.media.filter((x) => x.id !== m.id); toast(`Removed "${m.name}" from this show`); } catch (err) { await askConfirm({ title: 'Cannot remove that media', label: err.message, okLabel: 'OK', safe: true }); }
  await loadLibrary();
  renderLayers();
}
async function deleteLibraryFile(it) {
  const lm = S.show.media.find((x) => x.file === it.file);
  if (lm && mediaOnWall(lm.id)) { await askConfirm({ title: `"${it.name}" is on the wall now`, label: 'On the wall now: it cannot be deleted. Clear it first, then delete the file.', okLabel: 'OK', safe: true }); return; }
  if (!(await askConfirm({ title: `Delete the file "${it.name}"?`, label: 'The file is deleted from the computer and cannot be brought back. Check that no show you still need uses it: it is refused while it is on the wall.', okLabel: 'Delete file', danger: true, safe: true }))) return;
  try { await flushSave(); await api(`/api/library/${encodeURIComponent(it.file)}`, { method: 'DELETE' }); toast(`Deleted "${it.name}"`); }
  catch (err) { await askConfirm({ title: 'Cannot delete that file', label: err.message, okLabel: 'OK', safe: true }); }
  loadLibrary();
}

// ------------------------------------------------------------------ adding cues
function newCue(layerId, extra = {}) {
  const L = layerById(layerId) || layersOf().at(-1);
  const firstScreen = S.show.screens.find((s) => s.id === 'main')?.id || S.show.screens[0]?.id;
  const d = { ...L.defaults };
  if (!['all', 'span'].includes(d.target) && !S.show.screens.some((s) => s.id === d.target)) d.target = firstScreen;
  const m = extra.mediaId ? mediaById(extra.mediaId) : null;
  // A still picture would never "end"; hold it until cleared.
  if (m?.kind === 'image' && d.end === 'clear') d.end = 'hold';
  const small = L.mode === 'stack';
  const box = small && extra.kind !== 'text' ? { x: 0.3, y: 0.2, w: 0.4, h: 0.6 } : small ? { x: 0.1, y: 0.3, w: 0.8, h: 0.4 } : { x: 0, y: 0, w: 1, h: 1 };
  return {
    id: uid('c_'), name: 'New cue', layer: L.id, kind: 'media', mediaId: null, color: '#1e3a8a', color2: '', deviceId: null, deviceLabel: '', text: '',
    textStyle: { ...S.show.lyrics.style, autoFit: true }, volume: 1, fade: null, box, fx: { ...DEFAULT_FX }, ...d, ...extra,
  };
}

function addCueDialog(layer) {
  const L = layerById(layer);
  const close = () => bg.remove();
  const create = (extra) => {
    const c = newCue(layer, extra);
    edit((s) => { s.cues.push(c); }, { render: 'none' });
    close();
    openInspector(c.id);
  };
  const kinds = h('div', { class: 'pick-kinds' });
  {
    kinds.append(h('button', { onclick: () => create({ kind: 'camera', name: 'Camera' }) }, h('b', {}, ic('camera'), 'Capture device'), h('span', {}, 'ATEM output through a USB capture device')));
  }
  kinds.append(h('button', { onclick: () => create({ kind: 'color', name: 'Color', color: '#1e3a8a', color2: '' }) }, h('b', {}, ic('palette'), 'Color / gradient'), h('span', {}, 'A solid color or a two-color blend')));
  kinds.append(h('button', { onclick: () => create({ kind: 'text', name: 'Title', text: 'Welcome' }) }, h('b', {}, ic('type'), 'Text'), h('span', {}, 'A title, verse or announcement you type here')));
  const grid = h('div', { class: 'media-grid' });
  const wanted = ['video', 'image', 'audio'];
  const list = S.show.media.filter((m) => wanted.includes(m.kind));
  for (const m of list) grid.append(mediaTile(m, () => create({ kind: 'media', mediaId: m.id, name: m.name })));
  const input = h('input', { type: 'file', multiple: true, accept: 'video/*,image/*,audio/*,.mov,.mp4,.m4v,.webm', style: { display: 'none' }, onchange: async (e) => {
    const up = await uploadFiles([...e.target.files]);
    if (!up.length) return;
    edit((s) => { for (const m of up) s.cues.push(newCue(layer, { kind: 'media', mediaId: m.id, name: m.name })); }, { render: 'layers' });
    close();
  } });
  const bg = h('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) close(); } },
    h('div', { class: 'modal' },
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, `Add to ${L.name}`), h('button', { class: 'btn', onclick: close }, 'Cancel')),
      kinds,
      h('h3', {}, 'From your media'),
      h('div', { class: 'row', style: { marginBottom: '10px' } }, h('button', { class: 'btn primary', onclick: () => input.click() }, 'Add files…'), input, h('span', { class: 'hint' }, 'Videos: H.264 or HEVC .mp4/.mov, or .webm (with transparency). Pictures: PNG (with transparency) or JPG.')),
      list.length ? grid : h('div', { class: 'empty-note' }, 'No media yet. Upload some, or drag files from Finder onto a layer on the Live page.'),
    ));
  document.body.append(bg);
}

function mediaTile(m, onpick) {
  const th = mediaTh(m);
  if (m.kind === 'video') { const d = h('span', { class: 'dur', 'data-vdur': m.file }, durText(m)); d.dataset.static = d.textContent; th.append(d); }
  return h('div', { class: `media-item${onpick ? ' pickable' : ''}`, onclick: onpick },
    th,
    h('div', { class: 'meta' }, h('b', {}, m.name), h('span', { class: 'hint', style: { margin: 0 } }, `${m.kind} · ${fmtSize(m.size)}`)));
}

/** Upload files one at a time with a progress toast. Returns the new media entries. */
async function uploadFiles(files) {
  const out = [];
  for (const [i, f] of files.entries()) {
    try {
      const m = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `/api/media?name=${encodeURIComponent(f.name)}`);
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) toast(`Adding ${f.name} (${i + 1}/${files.length}): ${Math.round((e.loaded / e.total) * 100)}%`); };
        xhr.onload = () => { let j = {}; try { j = JSON.parse(xhr.responseText); } catch { /* */ } if (xhr.status < 300 && j.ok) resolve(j.media); else reject(new Error(j.error || `Upload failed (${xhr.status})`)); };
        xhr.onerror = () => reject(new Error('Upload failed'));
        xhr.send(f);
      });
      out.push(m);
      if (!S.show.media.some((x) => x.id === m.id)) S.show.media.push(m);
    } catch (err) { toast(`${f.name}: ${err.message}`, true); }
  }
  if (out.length) { toast(`Added ${out.length} file${out.length > 1 ? 's' : ''}`); loadLibrarySoon(); }
  return out;
}

// ------------------------------------------------------------------ inspector
function openInspector(id) {
  S.sel = id;
  S.selScene = null;
  renderPage();
}
function openSceneInspector(id, { focus = false } = {}) {
  if (S.draftScene && S.draftScene.id !== id) dropEmptyDraft();
  S.selScene = id;
  S.sel = null;
  renderPage();
  if (focus) requestAnimationFrame(() => { const i = document.querySelector('#drawer input:not([type])'); i?.focus(); i?.select(); });
}
function closeInspector() {
  S.sel = null;
  S.selScene = null;
  dropEmptyDraft();
  renderPage();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (S.sel || S.selScene) && !document.querySelector('.modal-bg')) closeInspector();
  if (e.key === 'Escape') document.querySelector('.modal-bg')?.remove();
});

function inspector() {
  const d = h('div', { class: `drawer${S.sel || S.selScene ? ' open' : ''}`, id: 'drawer' });
  if (S.selScene) return sceneInspector(d);
  const c = S.sel && cueById(S.sel);
  if (!c) return d;
  const set = (fn, render = 'layers') => edit(() => fn(c), { render });
  const media = c.kind === 'media' ? mediaById(c.mediaId) : null;
  const isVideo = media && (media.kind === 'video' || media.kind === 'audio');
  const screens = S.show.screens;

  const seg = (options, value, onpick) => h('div', { class: 'seg' }, options.map(([v, label]) => h('button', { class: v === value ? 'on' : '', onclick: () => onpick(v) }, label)));
  const slider = (label, key, min, max, step, fmt = (v) => v) => h('div', { class: 'slider' }, h('span', {}, label),
    h('input', { type: 'range', min, max, step, value: c.fx[key], oninput: (e) => { set(() => { c.fx[key] = Number(e.target.value); }, 'none'); e.target.nextSibling.textContent = fmt(Number(e.target.value)); } }),
    h('span', {}, fmt(c.fx[key])));

  d.append(
    h('button', { class: 'btn small close', onclick: closeInspector }, 'Done'),
    h('h2', {}, 'Cue settings'),
    h('p', { class: 'hint' }, `${layerById(c.layer)?.name || ''} · changes apply right away`),
    h('label', { class: 'field' }, 'Name', h('input', { value: c.name, oninput: (e) => set(() => { c.name = e.target.value || 'Untitled'; }) })),
  );

  // What
  const what = h('div', { class: 'section' }, h('h3', {}, 'What'));
  if (c.kind === 'media') {
    const wanted = ['video', 'image', 'audio'];
    what.append(h('select', { style: { width: '100%' }, onchange: (e) => set(() => { c.mediaId = e.target.value; }, 'page') },
      h('option', { value: '' }, '— choose media —'),
      S.show.media.filter((m) => wanted.includes(m.kind)).map((m) => h('option', { value: m.id, selected: m.id === c.mediaId }, `${m.name} (${m.kind})`))));
  } else if (c.kind === 'color') {
    what.append(h('div', { class: 'row' },
      h('input', { type: 'color', value: c.color.startsWith('#') ? c.color.slice(0, 7) : '#000000', oninput: (e) => set(() => { c.color = e.target.value; }) }),
      h('span', { class: 'hint', style: { margin: 0 } }, 'to'),
      h('input', { type: 'color', value: c.color2 || c.color, oninput: (e) => set(() => { c.color2 = e.target.value; }) }),
      c.color2 ? h('button', { class: 'btn small', onclick: () => set(() => { c.color2 = ''; }, 'page') }, 'Solid') : h('span', { class: 'hint', style: { margin: 0 } }, 'pick a second color for a gradient')));
  } else if (c.kind === 'camera') {
    what.append(devicePicker(c.deviceId, (id, label) => set(() => { c.deviceId = id; c.deviceLabel = label; }, 'page')));
  } else if (c.kind === 'text') {
    what.append(h('textarea', { rows: 3, oninput: (e) => set(() => { c.text = e.target.value; }) }, c.text));
    what.append(textStyleEditor(c.textStyle, (fn) => set(() => fn(c.textStyle), 'none')));
  }
  d.append(what);

  // Where
  const where = h('div', { class: 'section' }, h('h3', {}, 'Where'),
    seg([['all', 'All screens'], ...screens.map((s) => [s.id, s.name]), ['span', 'Whole canvas']], c.target, (v) => set(() => { c.target = v; }, 'page')),
    h('p', { class: 'hint' }, c.target === 'all' ? 'Each screen gets its own copy, fitted to its shape.' : c.target === 'span' ? 'One picture stretched across the whole LED canvas (for content made at the canvas size).' : 'Only on this screen.'));
  if (c.kind !== 'color' && c.kind !== 'text') where.append(h('div', { class: 'row' }, h('span', { class: 'hint', style: { margin: 0 } }, 'Fit'), seg([['cover', 'Fill (crop)'], ['contain', 'Fit (whole)'], ['stretch', 'Stretch']], c.fit, (v) => set(() => { c.fit = v; }, 'page'))));
  where.append(h('div', { class: 'row', style: { marginTop: '10px' } }, h('span', { class: 'hint', style: { margin: 0 } }, 'Position & size (% of the screen). Drag the box on the preview.')),
    h('div', { class: 'grid4', id: 'boxFields' }), h('div', { class: 'row', style: { marginTop: '6px' } },
      h('button', { class: 'btn small', onclick: () => set(() => { c.box = { x: 0, y: 0, w: 1, h: 1 }; }, 'page') }, 'Full screen'),
      h('button', { class: 'btn small', onclick: () => set(() => { c.box = { ...c.box, x: (1 - c.box.w) / 2, y: (1 - c.box.h) / 2 }; }, 'page') }, 'Centre'),
      h('button', { class: 'btn small', onclick: () => set(() => { c.box = { x: 0.05, y: 0.62, w: 0.5, h: 0.3 }; }, 'page') }, 'Lower third')));
  d.append(where);
  queueMicrotask(() => renderBoxFields(c));

  // Playback
  if (isVideo) {
    d.append(h('div', { class: 'section' }, h('h3', {}, 'Playback'),
      h('div', { class: 'row' }, h('span', { class: 'hint', style: { margin: 0 } }, 'When it ends'),
        seg([['loop', 'Loop'], ['clear', 'Fade out'], ['hold', 'Hold last frame'], ['next', 'Play next']], c.loop ? 'loop' : c.end, (v) => set(() => { c.end = v; c.loop = v === 'loop'; }, 'page'))),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: c.audio, onchange: (e) => set(() => { c.audio = e.target.checked; }, 'page') }), 'Play sound'),
        h('label', { class: 'sl' }, 'Volume', h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: c.volume, disabled: !c.audio, title: 'Volume', oninput: (e) => set(() => { c.volume = Number(e.target.value); }, 'none') }))),
      slider('Speed', 'speed', 0.25, 2, 0.05, (v) => `${v.toFixed(2)}×`)));
  }

  // Fade
  d.append(h('div', { class: 'section' }, h('h3', {}, 'Fade'),
    h('div', { class: 'row' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: c.fade === null, onchange: (e) => set(() => { c.fade = e.target.checked ? null : layerById(c.layer).fade; }, 'page') }), `Use the layer's fade (${layerById(c.layer)?.fade}s)`),
      c.fade !== null ? h('input', { type: 'number', min: 0, max: 30, step: 0.1, value: c.fade, onchange: (e) => set(() => { c.fade = Math.max(0, Number(e.target.value) || 0); }) }) : null)));

  // Effects
  d.append(h('div', { class: 'section' }, h('h3', {}, 'Effects'),
    slider('Opacity', 'opacity', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`),
    slider('Brightness', 'brightness', 0, 2, 0.01, (v) => `${Math.round(v * 100)}%`),
    slider('Contrast', 'contrast', 0, 2, 0.01, (v) => `${Math.round(v * 100)}%`),
    slider('Saturation', 'saturate', 0, 2, 0.01, (v) => `${Math.round(v * 100)}%`),
    slider('Hue shift', 'hue', -180, 180, 1, (v) => `${v}°`),
    slider('Blur', 'blur', 0, 40, 0.5, (v) => `${v}px`),
    h('div', { class: 'row', style: { marginTop: '6px' } },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: c.fx.mirror, onchange: (e) => set(() => { c.fx.mirror = e.target.checked; }) }), 'Mirror'),
      h('button', { class: 'btn small', onclick: () => set(() => { c.fx = { ...DEFAULT_FX, speed: c.fx.speed }; }, 'page') }, 'Reset effects'))));

  // Manage
  d.append(h('div', { class: 'section' }, h('h3', {}, 'Cue'),
    h('div', { class: 'row' },
      h('select', { title: 'The layer this cue lives on', onchange: (e) => set(() => { c.layer = e.target.value; Object.assign(c, { ...layerById(c.layer).defaults, target: c.target }); }, 'page') },
        layersOf().map((l) => h('option', { value: l.id, selected: l.id === c.layer }, `Layer: ${l.name}`))),
      h('button', { class: 'btn', onclick: () => { const n = { ...clone(c), id: uid('c_'), name: `${c.name} copy` }; edit((s) => { s.cues.splice(s.cues.indexOf(c) + 1, 0, n); }, { render: 'none' }); openInspector(n.id); } }, ic('copy', 's'), 'Duplicate'),
      h('button', { class: 'btn danger', onclick: async () => { if (await askConfirm({ title: `Delete "${c.name}"?`, label: `${Object.keys(S.live?.layers || {}).some((l) => isOnLayer(l, c.id)) ? 'On the wall now: it will disappear from the wall. ' : ''}The cue is removed from every scene too. Its media file stays.`, okLabel: 'Delete cue', danger: true, safe: true })) { edit((s) => { s.cues = s.cues.filter((x) => x.id !== c.id); for (const k of s.scenes || []) { if (!k.set) continue; for (const [lid, v] of Object.entries(k.set)) { if (v === c.id) delete k.set[lid]; else if (v && v.on) v.on = v.on.filter((i) => i !== c.id); } } }, { render: 'none' }); closeInspector(); } } }, ic('trash', 's'), 'Delete')),
    h('p', { class: 'hint', style: { marginTop: '10px' } }, 'Companion / OSC name: ', h('code', {}, c.name))));
  return d;
}

/** Scene / section editor: same drawer as the cue settings. */
function sceneInspector(d) {
  const k = (S.show.scenes || []).find((x) => x.id === S.selScene);
  if (!k) return d;
  const id = k.id;
  const upd = (fn, render = 'layers') => edit((s) => { const x = (s.scenes || []).find((y) => y.id === id); if (x) fn(x); }, { render });
  const seg = (options, value, onpick) => h('div', { class: 'seg' }, options.map(([v, label]) => h('button', { class: v === value ? 'on' : '', onclick: () => onpick(v) }, label)));
  const isHeader = k.kind === 'header';
  d.append(
    h('button', { class: 'btn small close', onclick: closeInspector }, 'Done'),
    h('h2', {}, isHeader ? 'Section settings' : 'Scene settings'),
    h('p', { class: 'hint' }, isHeader ? 'A heading in the service list.' : 'A scene puts several cues on the wall with one click.'),
    h('label', { class: 'field' }, 'Name', h('input', { value: k.name, oninput: (e) => upd((x) => { x.name = e.target.value || (isHeader ? 'Section' : 'Scene'); }) })),
    h('div', { class: 'row', style: { marginTop: '10px' } }, h('span', { class: 'hint', style: { margin: 0 } }, 'Color'),
      h('input', { type: 'color', value: k.color || '#8a6d3b', oninput: (e) => upd((x) => { x.color = e.target.value; }) }),
      k.color ? h('button', { class: 'btn small', onclick: () => { upd((x) => { x.color = ''; }); renderPage(); } }, 'Default') : null));
  if (!isHeader) {
    d.append(h('label', { class: 'field', style: { marginTop: '10px' } }, 'Notes (shown on hover)', h('textarea', { rows: 2, oninput: (e) => upd((x) => { x.notes = e.target.value; }, 'none') }, k.notes || '')));
    const lines = layersOf().map((l) => {
      const v = k.set[l.id];
      const state = !(l.id in k.set) ? 'keep' : v === null ? 'clear' : 'pick';
      const homeCues = S.show.cues.filter((c) => c.layer === l.id);
      const others = S.show.cues.filter((c) => c.layer !== l.id);
      const box = h('div', { class: 'lyr-line' });
      const head = h('div', { class: 'row' }, h('span', { class: 'sw', style: { background: lcol(l.id), width: '8px', height: '8px', borderRadius: '2px' } }), h('b', {}, l.name), h('span', { class: 'hint', style: { margin: 0 } }, l.mode === 'stack' ? 'Stack (several at once)' : 'One at a time'));
      const setMode = (m) => {
        upd((x) => {
          if (m === 'keep') delete x.set[l.id];
          else if (m === 'clear') x.set[l.id] = null;
          else if (l.mode === 'stack') x.set[l.id] = { on: [], only: true };
          else x.set[l.id] = homeCues[0]?.id ?? S.show.cues[0]?.id ?? null;
        });
        renderPage();
      };
      const modes = [['keep', 'Leave as is'], ['clear', 'Clear'], ['pick', l.mode === 'stack' ? 'Pick cues' : 'Pick a cue']];
      if (state === 'pick' && l.mode !== 'stack') {
        const opt = (c) => h('option', { value: c.id, selected: c.id === v }, c.name);
        box.append(h('select', { style: { width: '100%', marginTop: '4px' }, onchange: (e) => upd((x) => { x.set[l.id] = e.target.value; }) },
          homeCues.map(opt), others.length ? h('optgroup', { label: 'From other layers' }, others.map(opt)) : null));
      } else if (state === 'pick') {
        const on = v.on || [];
        const item = (c) => h('label', {}, h('input', { type: 'checkbox', checked: on.includes(c.id), onchange: (e) => upd((x) => { const cur = x.set[l.id]?.on || []; x.set[l.id] = { on: e.target.checked ? [...cur.filter((i) => i !== c.id), c.id] : cur.filter((i) => i !== c.id), only: x.set[l.id]?.only ?? true }; }) }), c.name);
        box.append(h('div', { class: 'chk-list', style: { marginTop: '4px' } }, homeCues.map(item), !homeCues.length ? h('div', { class: 'hint' }, 'No cues on this layer yet.') : null,
          others.length ? h('details', {}, h('summary', { class: 'hint' }, 'From other layers'), others.map(item)) : null),
          h('label', { class: 'check', style: { marginTop: '4px' } }, h('input', { type: 'checkbox', checked: v.only !== false, onchange: (e) => upd((x) => { x.set[l.id] = { on: x.set[l.id]?.on || [], only: e.target.checked }; }) }), 'Turn off the others on this layer'));
      }
      return h('div', { style: { marginBottom: '10px' } }, head, seg(modes, state, setMode), box);
    });
    d.append(h('div', { class: 'section' }, h('h3', {}, 'Layers (top first)'), lines),
      h('div', { class: 'section' }, h('h3', {}, 'Lyrics'),
        seg([['on', 'On'], ['off', 'Off'], ['keep', 'Leave as is']], k.lyrics, (v) => { upd((x) => { x.lyrics = v; }); renderPage(); })));
  }
  d.append(h('div', { class: 'section' }, h('h3', {}, isHeader ? 'Section' : 'Scene'),
    h('div', { class: 'row' },
      isHeader ? null : h('button', { class: 'btn primary', onclick: () => send('scene', id) }, ic('play', 's'), 'Fire this scene'),
      isHeader ? null : h('button', { class: 'btn', onclick: () => duplicateScene(id) }, ic('copy', 's'), 'Duplicate scene'),
      h('button', { class: 'btn danger', onclick: () => deleteScene(id) }, ic('trash', 's'), isHeader ? 'Delete section' : 'Delete scene')),
    isHeader ? null : h('p', { class: 'hint', style: { marginTop: '10px' } }, 'Companion / OSC name: ', h('code', {}, k.name))));
  return d;
}

function renderBoxFields(c) {
  const f = document.getElementById('boxFields');
  if (!f) return;
  const r = rectOf(c.target === 'all' ? S.show.screens[0]?.id : c.target);
  if (f.childElementCount) {
    for (const inp of f.querySelectorAll('input')) if (document.activeElement !== inp) inp.value = Math.round(c.box[inp.dataset.k] * 1000) / 10;
    return;
  }
  for (const [k, label] of [['x', 'Left'], ['y', 'Top'], ['w', 'Width'], ['h', 'Height']]) {
    f.append(h('label', { class: 'field' }, `${label} %`, h('input', { type: 'number', step: 0.5, 'data-k': k, value: Math.round(c.box[k] * 1000) / 10, title: `${Math.round(c.box[k] * (k === 'x' || k === 'w' ? r.w : r.h))} px`, oninput: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) edit(() => { c.box = { ...c.box, [k]: v / 100 }; }, { render: 'none' }); drawOverlay(); } })));
  }
}

function textStyleEditor(st, change) {
  const c = (fn) => change(fn);
  const wrap = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' } },
    h('div', { class: 'row' },
      h('select', { onchange: (e) => c((s) => { s.font = e.target.value; }) }, [...new Set([st.font, ...FONTS])].map((f) => h('option', { selected: f === st.font }, f))),
      h('select', { onchange: (e) => c((s) => { s.weight = e.target.value; }) }, [['400', 'Regular'], ['600', 'Semibold'], ['700', 'Bold'], ['800', 'Heavy'], ['900', 'Black']].map(([v, l]) => h('option', { value: v, selected: v === st.weight }, l))),
      h('input', { type: 'color', value: st.color, title: 'Text color', oninput: (e) => c((s) => { s.color = e.target.value; }) })),
    h('div', { class: 'slider' }, h('span', {}, 'Size'), h('input', { type: 'range', min: 12, max: 300, value: st.size, oninput: (e) => { c((s) => { s.size = Number(e.target.value); }); e.target.nextSibling.textContent = `${e.target.value}px`; } }), h('span', {}, `${st.size}px`)),
    h('div', { class: 'slider' }, h('span', {}, 'Line spacing'), h('input', { type: 'range', min: 0.8, max: 2, step: 0.05, value: st.lineHeight, oninput: (e) => { c((s) => { s.lineHeight = Number(e.target.value); }); e.target.nextSibling.textContent = e.target.value; } }), h('span', {}, st.lineHeight)),
    h('div', { class: 'slider' }, h('span', {}, 'Shadow'), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.shadow, oninput: (e) => { c((s) => { s.shadow = Number(e.target.value); }); e.target.nextSibling.textContent = `${Math.round(e.target.value * 100)}%`; } }), h('span', {}, `${Math.round(st.shadow * 100)}%`)),
    h('div', { class: 'slider' }, h('span', {}, 'Outline'), h('input', { type: 'range', min: 0, max: 12, step: 0.5, value: st.outline, oninput: (e) => { c((s) => { s.outline = Number(e.target.value); }); e.target.nextSibling.textContent = `${e.target.value}px`; } }), h('span', {}, `${st.outline}px`)),
    h('div', { class: 'row' },
      segSmall([['left', ic('alignl', 's')], ['center', ic('alignc', 's')], ['right', ic('alignr', 's')]], st.align, (v) => c((s) => { s.align = v; }), 'Align'),
      segSmall([['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], st.valign, (v) => c((s) => { s.valign = v; }), 'Vertical')),
    h('div', { class: 'row' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.uppercase, onchange: (e) => c((s) => { s.uppercase = e.target.checked; }) }), 'ALL CAPS'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.italic, onchange: (e) => c((s) => { s.italic = e.target.checked; }) }), 'Italic'),
      h('label', { class: 'check', title: 'Make long slides smaller so they always fit the box' }, h('input', { type: 'checkbox', checked: st.autoFit, onchange: (e) => c((s) => { s.autoFit = e.target.checked; }) }), 'Shrink to fit')),
    h('div', { class: 'row' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.bg, onchange: (e) => c((s) => { s.bg = e.target.checked; }) }), 'Background bar'),
      h('input', { type: 'color', value: st.bgColor, oninput: (e) => c((s) => { s.bgColor = e.target.value; }) }),
      h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.bgOpacity, title: 'Bar opacity', 'aria-label': 'Bar opacity', oninput: (e) => c((s) => { s.bgOpacity = Number(e.target.value); }) })),
  );
  return wrap;
}
function segSmall(options, value, onpick, title) {
  const seg = h('div', { class: 'seg', title });
  for (const [v, label] of options) {
    const b = h('button', { class: v === value ? 'on' : '', onclick: () => { for (const x of seg.children) x.classList.remove('on'); b.classList.add('on'); onpick(v); } }, label);
    seg.append(b);
  }
  return seg;
}

/** Capture devices are listed by the output window (they're on the Mac that drives the wall). */
function devicePicker(value, onpick) {
  const box = h('div', { 'data-devices': '1', 'data-value': value || '' });
  box._onpick = onpick;
  fillDevicePicker(box);
  return box;
}
function fillDevicePicker(box) {
  const list = S.live.devices.video || [];
  const value = box.dataset.value;
  box.replaceChildren(
    h('div', { class: 'row' },
      h('select', { class: 'grow', onchange: (e) => { const d = list.find((x) => x.id === e.target.value); box.dataset.value = e.target.value; box._onpick(e.target.value || null, d?.label || ''); } },
        h('option', { value: '' }, list.length ? 'Default camera' : 'No devices found yet'),
        list.map((d) => h('option', { value: d.id, selected: d.id === value }, d.label))),
      h('button', { class: 'btn small', onclick: () => api('/api/devices/scan', { method: 'POST' }).then(() => toast('Looking for devices on the output computer…')) }, 'Find devices')),
    h('p', { class: 'hint' }, S.live.outputs ? 'Plug the capture device into the Mac Studio, then press Find devices. macOS may ask to allow camera access the first time.' : 'Open the output window first: devices are found on the computer that drives the wall.'));
}
function refreshDevicePickers() { for (const b of document.querySelectorAll('[data-devices]')) fillDevicePicker(b); }

// ================================================================== SCREENS
function pageScreens() {
  const page = h('div', { class: 'page' });
  const sh = S.show;
  page.append(
    h('div', { class: 'row', style: { marginBottom: '10px' } },
      h('div', { class: 'grow' }, h('h2', {}, 'Screens'), h('p', { class: 'hint' }, 'Draw where each LED screen sits on the output. Use the same numbers as your Novastar mapping. The output starts at the top-left pixel of the display.')),
      h('button', { class: `btn${S.live.test ? ' on' : ''}`, onclick: () => cmd('test', 'toggle').then(() => renderPage()) }, S.live.test ? 'Test pattern ON' : 'Show test pattern')),
    h('div', { class: 'two-col' },
      h('div', {},
        screenEditor(),
        h('div', { class: 'card', style: { marginTop: '12px' } },
          h('div', { class: 'row' },
            h('b', {}, 'Output canvas'),
            h('label', { class: 'field' }, 'Width', h('input', { type: 'number', value: sh.canvas.w, onchange: (e) => edit((s) => { s.canvas.w = Math.max(16, Math.round(Number(e.target.value) || 16)); }) })),
            h('label', { class: 'field' }, 'Height', h('input', { type: 'number', value: sh.canvas.h, onchange: (e) => edit((s) => { s.canvas.h = Math.max(16, Math.round(Number(e.target.value) || 16)); }) })),
            h('button', { class: 'btn', onclick: () => edit((s) => { s.canvas.w = Math.max(...s.screens.map((x) => x.x + x.w)); s.canvas.h = Math.max(...s.screens.map((x) => x.y + x.h)); }) }, 'Fit to screens'),
            h('span', { class: 'grow' }),
            h('button', { class: 'btn', onclick: async () => { if (await askConfirm({ title: 'Replace the screens?', label: 'Sets the main wall (1536×512) and two 3x1 banners (128×384).', okLabel: 'Replace screens' })) edit((s) => { s.canvas = { w: 1792, h: 512 }; s.screens = defaultScreens(); }); } }, 'Wall + 2 banners preset')),
          h('p', { class: 'hint', style: { marginTop: '8px' } }, 'Tip: set the Mac display that feeds the VX400 to at least this size (e.g. 1920×1080). Anything outside the screens stays black.'))),
      h('div', { class: 'screen-list' },
        sh.screens.map((sc) => screenCard(sc)),
        h('button', { class: 'btn', onclick: () => edit((s) => { const id = uid('s'); s.screens.push({ id, name: `Screen ${s.screens.length + 1}`, x: 0, y: 0, w: 256, h: 256, color: ['#ef4444', '#a855f7', '#ec4899', '#14b8a6'][s.screens.length % 4] }); S.selScreen = id; }) }, ic('plus', 's'), 'Add screen'))),
  );
  return page;
}
function defaultScreens() {
  return [
    { id: 'left', name: 'Left banner', x: 0, y: 64, w: 128, h: 384, color: '#f59e0b' },
    { id: 'main', name: 'Main wall', x: 128, y: 0, w: 1536, h: 512, color: '#3b82f6' },
    { id: 'right', name: 'Right banner', x: 1664, y: 64, w: 128, h: 384, color: '#10b981' },
  ];
}
function screenCard(sc) {
  const num = (k, label) => h('label', {}, label, h('input', { type: 'number', value: sc[k], 'data-sc': `${sc.id}.${k}`, onchange: (e) => edit(() => { sc[k] = Math.round(Number(e.target.value) || 0); if (k === 'w' || k === 'h') sc[k] = Math.max(8, sc[k]); }) }));
  const card = h('div', { class: `screen-card${S.selScreen === sc.id ? ' sel' : ''}`, onclick: () => { if (S.selScreen !== sc.id) { S.selScreen = sc.id; renderPage(); } } },
    h('div', { class: 'row' },
      h('input', { type: 'color', value: sc.color, oninput: (e) => edit(() => { sc.color = e.target.value; }, { render: 'none' }) }),
      h('input', { class: 'grow', value: sc.name, onchange: (e) => edit(() => { sc.name = e.target.value || sc.id; }) }),
      h('button', { class: 'btn small danger', onclick: async (e) => { e.stopPropagation(); if (S.show.screens.length > 1 && await askConfirm({ title: `Remove ${sc.name}?`, label: 'Cues on it move to All screens.', okLabel: 'Remove screen', danger: true })) edit((s) => { s.screens = s.screens.filter((x) => x.id !== sc.id); for (const c of s.cues) if (c.target === sc.id) c.target = 'all'; if (s.lyrics.target === sc.id) s.lyrics.target = s.screens[0].id; }); } }, ic('x', 's'))),
    h('div', { class: 'nums' }, num('x', 'X'), num('y', 'Y'), num('w', 'Width'), num('h', 'Height')));
  card.style.setProperty('--sc', sc.color);
  return card;
}
function screenEditor() {
  const ed = h('div', { class: 'screen-editor' });
  const draw = () => {
    const W = ed.clientWidth || 800;
    const { canvas, screens } = S.show;
    const pad = 20;
    const s = Math.min((W - pad * 2) / canvas.w, 420 / canvas.h);
    ed.style.height = `${canvas.h * s + pad * 2}px`;
    ed.textContent = '';
    ed.append(h('div', { class: 'cv', style: { left: `${pad}px`, top: `${pad}px`, width: `${canvas.w * s}px`, height: `${canvas.h * s}px` } }));
    for (const sc of screens) {
      const b = h('div', { class: `sbox${S.selScreen === sc.id ? ' sel' : ''}`, style: { left: `${pad + sc.x * s}px`, top: `${pad + sc.y * s}px`, width: `${sc.w * s}px`, height: `${sc.h * s}px`, borderColor: sc.color, background: `${sc.color}33`, color: '#fff' } },
        h('div', {}, sc.name, h('br'), h('span', { style: { fontWeight: 400, opacity: 0.8 } }, `${sc.w}×${sc.h}`)), h('div', { class: 'rs' }));
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        S.selScreen = sc.id;
        for (const x of ed.querySelectorAll('.sbox')) x.classList.remove('sel');
        b.classList.add('sel');
        const resize = e.target.classList.contains('rs');
        const start = { x: e.clientX, y: e.clientY, sc: { ...sc } };
        b.setPointerCapture(e.pointerId);
        const move = (ev) => {
          const dx = Math.round((ev.clientX - start.x) / s);
          const dy = Math.round((ev.clientY - start.y) / s);
          const snapTo = (v, list) => { for (const t of list) if (Math.abs(v - t) <= 6 / s) return t; return v; };
          const others = S.show.screens.filter((o) => o.id !== sc.id);
          const xs = [0, canvas.w, ...others.flatMap((o) => [o.x, o.x + o.w])];
          const ys = [0, canvas.h, ...others.flatMap((o) => [o.y, o.y + o.h, o.y + o.h / 2])];
          edit(() => {
            if (resize) {
              sc.w = Math.max(8, snapTo(start.sc.x + start.sc.w + dx, xs) - sc.x);
              sc.h = Math.max(8, snapTo(start.sc.y + start.sc.h + dy, ys) - sc.y);
            } else {
              let nx = start.sc.x + dx, ny = start.sc.y + dy;
              if (!ev.altKey) {
                const sx = snapTo(nx, xs); const sx2 = snapTo(nx + sc.w, xs) - sc.w;
                nx = sx !== nx ? sx : sx2;
                const sy = snapTo(ny, ys); const sy2 = snapTo(ny + sc.h, ys) - sc.h; const syc = snapTo(ny + sc.h / 2, ys) - sc.h / 2;
                ny = sy !== ny ? sy : sy2 !== ny ? sy2 : syc;
              }
              sc.x = Math.round(nx); sc.y = Math.round(ny);
            }
          }, { render: 'none' });
          Object.assign(b.style, { left: `${pad + sc.x * s}px`, top: `${pad + sc.y * s}px`, width: `${sc.w * s}px`, height: `${sc.h * s}px` });
          b.firstChild.lastChild.textContent = `${sc.w}×${sc.h}`;
          for (const k of ['x', 'y', 'w', 'h']) { const inp = document.querySelector(`[data-sc="${sc.id}.${k}"]`); if (inp) inp.value = sc[k]; }
        };
        const up = () => { b.removeEventListener('pointermove', move); b.removeEventListener('pointerup', up); renderPage(); };
        b.addEventListener('pointermove', move);
        b.addEventListener('pointerup', up);
      });
      ed.append(b);
    }
  };
  requestAnimationFrame(draw);
  new ResizeObserver(() => { if (!ed.querySelector('.sbox[style*="pointer"]')) draw(); }).observe(ed);
  return ed;
}

// ================================================================== LYRICS
function pageLyrics() {
  const ly = S.show.lyrics;
  const page = h('div', { class: 'page' });
  const set = (fn, render = 'none') => edit((s) => fn(s.lyrics), { render });
  const pp = S.live.pp;
  const source = h('div', { class: 'card' },
    h('h3', { style: { marginTop: 0 } }, 'Where lyrics come from'),
    h('div', { class: 'seg' }, [['network', 'ProPresenter (network)'], ['capture', 'Capture card'], ['off', 'Off']].map(([v, l]) => h('button', { class: ly.source === v ? 'on' : '', onclick: () => set((x) => { x.source = v; }, 'page') }, l))),
  );
  if (ly.source === 'network') {
    source.append(
      h('p', { class: 'hint', style: { marginTop: '10px' } }, 'In ProPresenter: Settings → Network → Enable Network, then enter its IP address and port here.'),
      h('div', { class: 'row' },
        h('label', { class: 'field' }, 'ProPresenter computer (IP or name)', h('input', { value: ly.pp.host, placeholder: '192.168.1.20', onchange: (e) => set((x) => { x.pp.host = e.target.value.trim(); }) })),
        h('label', { class: 'field' }, 'Port', h('input', { type: 'number', value: ly.pp.port, onchange: (e) => set((x) => { x.pp.port = Number(e.target.value) || 1025; }) })),
        h('span', { class: `pill ${pp.state === 'online' ? 'ok' : pp.state === 'off' ? '' : 'bad'}`, style: { alignSelf: 'flex-end', marginBottom: '6px' } }, pp.state === 'online' ? 'Connected' : pp.state === 'connecting' ? 'Connecting…' : pp.state === 'off' ? 'Off' : (pp.error || 'Not connected'))),
      h('p', { class: 'hint' }, 'Same Mac: use 127.0.0.1.'));
  } else if (ly.source === 'capture') {
    source.append(
      h('p', { class: 'hint', style: { marginTop: '10px' } }, 'ProPresenter sends a lyrics output (white text on black) into a capture device on this Mac. "Screen" blending makes the black disappear so the background shows through.'),
      devicePicker(ly.captureDeviceId, (id, label) => set((x) => { x.captureDeviceId = id; x.captureDeviceLabel = label; }, 'page')),
      h('div', { class: 'row' }, h('span', { class: 'hint', style: { margin: 0 } }, 'Blend'),
        h('div', { class: 'seg' }, [['screen', 'Screen (black drops out)'], ['lighten', 'Lighten'], ['normal', 'Normal']].map(([v, l]) => h('button', { class: ly.captureBlend === v ? 'on' : '', onclick: () => set((x) => { x.captureBlend = v; }, 'page') }, l))),
        h('span', { class: 'hint', style: { margin: 0 } }, 'Fit'),
        h('div', { class: 'seg' }, [['contain', 'Fit'], ['cover', 'Fill'], ['stretch', 'Stretch']].map(([v, l]) => h('button', { class: ly.captureFit === v ? 'on' : '', onclick: () => set((x) => { x.captureFit = v; }, 'page') }, l)))));
  }

  const look = h('div', { class: 'card' },
    h('h3', { style: { marginTop: 0 } }, 'Where on the wall'),
    h('div', { class: 'seg' }, [...S.show.screens.map((s) => [s.id, s.name]), ['span', 'Whole canvas']].map(([v, l]) => h('button', { class: ly.target === v ? 'on' : '', onclick: () => set((x) => { x.target = v; }, 'page') }, l))),
    h('p', { class: 'hint', style: { marginTop: '8px' } }, 'Drag the box on the preview to move it, and the corner to resize. Hold Option to place freely.'),
    h('div', { class: 'grid4', id: 'lyBoxFields', style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' } }),
    h('div', { class: 'row', style: { marginTop: '8px' } },
      h('button', { class: 'btn small', onclick: () => set((x) => { x.box = { x: 0.05, y: 0.08, w: 0.9, h: 0.84 }; }, 'page') }, 'Full'),
      h('button', { class: 'btn small', onclick: () => set((x) => { x.box = { x: 0.05, y: 0.62, w: 0.9, h: 0.34 }; }, 'page') }, 'Bottom'),
      h('button', { class: 'btn small', onclick: () => set((x) => { x.box = { x: 0.05, y: 0.04, w: 0.9, h: 0.34 }; }, 'page') }, 'Top')),
    ly.source === 'network' ? [
      h('h3', {}, 'Style'),
      textStyleEditor(ly.style, (fn) => set((x) => fn(x.style))),
      h('div', { class: 'slider', style: { marginTop: '8px' } }, h('span', {}, 'Fade between slides'),
        h('input', { type: 'range', min: 0, max: 1.5, step: 0.05, value: ly.fade, oninput: (e) => { set((x) => { x.fade = Number(e.target.value); }); e.target.nextSibling.textContent = `${e.target.value}s`; } }), h('span', {}, `${ly.fade}s`)),
    ] : null);

  page.append(
    h('div', { class: 'row', style: { marginBottom: '10px' } }, h('div', { class: 'grow' }, h('h2', {}, 'Lyrics'), h('p', { class: 'hint' }, 'Words from ProPresenter, shown on the wall.')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: S.sample, onchange: (e) => { S.sample = e.target.checked; preview.setLive(withSampleLive(S.live)); } }), 'Sample text in the preview'),
      ly.source === 'off' ? h('span', { class: 'pill' }, 'Lyrics are turned off: choose where they come from below')
        : h('button', { class: `btn lyr${S.live.lyrics.on ? ' on' : ''}`, onclick: () => cmd('lyrics', 'toggle').then(() => renderPage()) }, S.live.lyrics.on ? 'Lyrics are showing: press to hide' : 'Lyrics are hidden: press to show')),
    h('div', { style: { maxWidth: '760px' } }, previewBlock('On the wall')),
    h('div', { class: 'two-col', style: { marginTop: '14px', gridTemplateColumns: '1fr 1fr' } }, source, look));
  queueMicrotask(renderLyricsBoxFields);
  return page;
}
function renderLyricsBoxFields() {
  const f = document.getElementById('lyBoxFields');
  if (!f) return;
  const ly = S.show.lyrics;
  if (f.childElementCount) {
    for (const inp of f.querySelectorAll('input')) if (document.activeElement !== inp) inp.value = Math.round(ly.box[inp.dataset.k] * 1000) / 10;
    return;
  }
  for (const [k, label] of [['x', 'Left'], ['y', 'Top'], ['w', 'Width'], ['h', 'Height']]) {
    f.append(h('label', { class: 'field' }, `${label} %`, h('input', { type: 'number', step: 0.5, 'data-k': k, style: { width: '100%' }, value: Math.round(ly.box[k] * 1000) / 10, oninput: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) edit((s) => { s.lyrics.box = { ...s.lyrics.box, [k]: v / 100 }; }, { render: 'none' }); drawOverlay(); } })));
  }
}

// ================================================================== TRIGGERS
function pageTriggers() {
  const sh = S.show;
  const page = h('div', { class: 'page' });
  const L = S.live.lyrics;
  const cueOptions = (sel) => layersOf().map((l) => h('optgroup', { label: l.name }, sh.cues.filter((c) => c.layer === l.id).map((c) => h('option', { value: c.id, selected: c.id === sel }, c.name))));
  const rows = sh.triggers.map((t) => h('tr', { class: t.enabled ? '' : 'off' },
    h('td', {}, h('input', { type: 'checkbox', checked: t.enabled, title: 'On/off', onchange: (e) => edit(() => { t.enabled = e.target.checked; }) })),
    h('td', {}, 'When the ', h('select', { onchange: (e) => edit(() => { t.field = e.target.value; }, { render: 'none' }) }, [['group', 'slide group'], ['presentation', 'song / presentation'], ['text', 'slide text']].map(([v, l]) => h('option', { value: v, selected: t.field === v }, l)))),
    h('td', {}, h('select', { onchange: (e) => edit(() => { t.match = e.target.value; }, { render: 'none' }) }, [['contains', 'contains'], ['is', 'is exactly'], ['starts', 'starts with']].map(([v, l]) => h('option', { value: v, selected: t.match === v }, l)))),
    h('td', {}, h('input', { value: t.value, placeholder: 'Chorus', oninput: (e) => edit(() => { t.value = e.target.value; }, { render: 'none' }) })),
    h('td', {}, h('select', { onchange: (e) => edit(() => { t.action = e.target.value; }) }, [['fire', 'fire cue'], ['clear', 'clear layer'], ['scene', 'fire scene']].map(([v, l]) => h('option', { value: v, selected: t.action === v }, l)))),
    h('td', {}, t.action === 'scene'
      ? h('select', { onchange: (e) => edit(() => { t.sceneId = e.target.value || null; }, { render: 'none' }) }, h('option', { value: '' }, '— pick a scene —'), (sh.scenes || []).filter((k) => k.kind !== 'header').map((k) => h('option', { value: k.id, selected: k.id === t.sceneId }, k.name)))
      : t.action === 'clear'
      ? h('select', { onchange: (e) => edit(() => { t.layer = e.target.value; }, { render: 'none' }) }, [...layersOf().map((l) => [l.id, l.name]), ['lyrics', 'Lyrics'], ['all', 'Everything']].map(([v, l]) => h('option', { value: v, selected: t.layer === v }, l)))
      : h('select', { onchange: (e) => edit(() => { t.cueId = e.target.value; }, { render: 'none' }) }, h('option', { value: '' }, '— pick a cue —'), cueOptions(t.cueId))),
    h('td', {}, h('button', { class: 'more', title: 'More', 'aria-label': 'More for this rule', onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); popMenu(r.left - 140, r.bottom + 4, [{ label: 'Delete rule', icon: 'trash', danger: true, onclick: () => edit((s) => { s.triggers = s.triggers.filter((x) => x.id !== t.id); }) }]); } }, ic('more', 's')))));
  page.append(
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h2', {}, 'Triggers'),
      h('p', { class: 'hint' }, 'Fire wall cues or scenes automatically when ProPresenter reaches a slide group, a song, or some slide text. Group and song rules fire once when you arrive, not on every slide.')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: sh.settings.followPP, onchange: (e) => edit((s) => { s.settings.followPP = e.target.checked; }) }), h('b', {}, 'Follow ProPresenter'))),
    h('div', { class: 'card', style: { margin: '10px 0' } },
      h('div', { class: 'row' }, h('span', { class: 'hint', style: { margin: 0 } }, 'Right now:'),
        h('span', {}, 'Song ', h('b', {}, L.presentation || '—')), h('span', {}, 'Group ', h('b', {}, L.group || '—')),
        h('span', { class: `pill ${S.live.pp.state === 'online' ? 'ok' : 'bad'}` }, S.live.pp.state === 'online' ? 'ProPresenter connected' : 'ProPresenter not connected'))),
    sh.triggers.length ? h('table', { class: 'list' }, h('tr', {}, h('th', {}, 'On'), h('th', {}, 'If'), h('th', {}), h('th', {}, 'Value'), h('th', {}, 'Then'), h('th', {}), h('th', {})), rows) : h('div', { class: 'empty-note' }, 'No rules yet. Example: when the slide group contains "Chorus", take the background "Chorus loop".'),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: () => edit((s) => { s.triggers.push({ id: uid('t_'), enabled: true, field: 'group', match: 'contains', value: L.group || '', action: 'fire', cueId: null, sceneId: null, layer: 'bg' }); }) }, ic('plus', 's'), 'Add rule'),
      L.presentation ? h('button', { class: 'btn', onclick: () => edit((s) => { s.triggers.push({ id: uid('t_'), enabled: true, field: 'presentation', match: 'is', value: L.presentation, action: 'fire', cueId: null, layer: 'bg' }); }) }, ic('plus', 's'), `Rule for "${L.presentation}"`) : null),
  );
  return page;
}

// ================================================================== MEDIA
function pageMedia() {
  const page = h('div', { class: 'page' });
  const input = h('input', { type: 'file', multiple: true, accept: 'video/*,image/*,audio/*,.mov,.mp4,.m4v,.webm', style: { display: 'none' }, onchange: async (e) => { await uploadFiles([...e.target.files]); renderPage(); } });
  const zone = h('div', { class: 'dropzone' }, 'Drop videos, pictures and sound files here, or ', h('button', { class: 'btn primary', onclick: () => input.click() }, 'Add files…'), input,
    h('div', { class: 'hint', style: { marginTop: '8px' } }, 'H.264 or HEVC .mp4/.mov at canvas size or 1080p. HEVC with alpha (.mov) and .webm keep transparency. ProRes and HAP are not supported.'));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', async (e) => { e.preventDefault(); zone.classList.remove('over'); await uploadFiles([...e.dataTransfer.files]); renderPage(); });
  const used = (m) => S.show.cues.filter((c) => c.mediaId === m.id).length;
  const removeMedia = async (m) => {
    if (mediaOnWall(m.id)) { await askConfirm({ title: `"${m.name}" is on the wall now`, label: LIVE_DEL, okLabel: 'OK', safe: true }); return; }
    if (!(await askConfirm({ title: `Remove ${m.name} from this show?`, label: used(m) ? `${used(m)} cue(s) use it and will stop working. The file stays in the library.` : 'It is taken out of this show. The file stays in the library.', okLabel: 'Remove from show', danger: true }))) return;
    await flushSave();
    await api(`/api/media/${m.id}`, { method: 'DELETE' }).catch((err) => askConfirm({ title: 'Cannot remove that media', label: err.message, okLabel: 'OK', safe: true }));
  };
  const grid = h('div', { class: 'media-grid' }, S.show.media.map((m) => {
    const tile = mediaTile(m);
    const more = h('button', { class: 'more', title: 'More', 'aria-label': `More for ${m.name}`, onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); popMenu(r.left - 160, r.bottom + 4, [
      ...layersOf().map((l) => ({ label: `Add to ${l.name}`, icon: 'plus', onclick: () => { edit((s) => { s.cues.push(newCue(l.id, { kind: 'media', mediaId: m.id, name: m.name })); }); toast(`Added to ${l.name}`); } })),
      'hr', { label: 'Remove from this show…', icon: 'trash', danger: true, onclick: () => removeMedia(m) }]); } }, ic('more', 's'));
    tile.querySelector('.meta').replaceChildren(
      h('div', { class: 'row' }, h('input', { class: 'grow', value: m.name, 'aria-label': 'Name', onchange: (e) => edit(() => { m.name = e.target.value || m.name; }, { render: 'none' }) }), more),
      h('span', { class: 'hint', style: { margin: 0 } }, `${m.kind} · ${fmtSize(m.size)} · used ${used(m)}×`));
    return tile;
  }));
  page.append(h('h2', {}, 'Media'), zone, S.show.media.length ? grid : h('div', { class: 'empty-note' }, 'Nothing here yet.'));
  return page;
}

// ================================================================== SETTINGS
/** Layers: add, remove, rename, reorder, one-at-a-time or several-at-once, default fade. Top first. */
function layersCard() {
  const L = layersOf();
  const upd = (fn, render = 'page') => edit((s) => fn(s), { render });
  const byId = (s, id) => s.layers.find((x) => x.id === id);
  const rows = L.map((l, i) => h('div', { class: 'layer-set' },
    h('span', { class: 'lnum', style: { '--lc': lcol(l.id), background: lcol(l.id) } }, i + 1),
    h('input', { value: l.name, maxlength: 40, onchange: (e) => upd((s) => { byId(s, l.id).name = e.target.value.trim() || `Layer ${i + 1}`; }) }),
    h('div', { class: 'seg' }, [['single', 'One at a time'], ['stack', 'Several at once']].map(([v, label]) => h('button', { class: l.mode === v ? 'on' : '', onclick: () => upd((s) => { byId(s, l.id).mode = v; }) }, label))),
    h('label', { class: 'chip', title: 'Default fade in seconds' }, 'Fade', h('input', { type: 'number', min: 0, max: 30, step: 0.1, value: l.fade, onchange: (e) => upd((s) => { byId(s, l.id).fade = Math.max(0, Number(e.target.value) || 0); }, 'none') }), 's'),
    h('div', { class: 'mv' },
      h('button', { class: 'btn small', title: 'Move up (drawn over the layers below)', disabled: i === 0, onclick: () => upd((s) => { const a = s.layers; [a[i - 1], a[i]] = [a[i], a[i - 1]]; }) }, '↑'),
      h('button', { class: 'btn small', title: 'Move down', disabled: i === L.length - 1, onclick: () => upd((s) => { const a = s.layers; [a[i + 1], a[i]] = [a[i], a[i + 1]]; }) }, '↓'),
      h('button', { class: 'btn small danger', title: 'Remove this layer', disabled: L.length <= 1, onclick: async () => {
        const n = S.show.cues.filter((c) => c.layer === l.id).length;
        if (!(await askConfirm({ title: `Remove "${l.name}"?`, label: n ? `Its ${n} cue${n > 1 ? 's' : ''} move to the bottom layer.` : 'The layer is empty.', okLabel: 'Remove layer', danger: true }))) return;
        upd((s) => {
          s.layers = s.layers.filter((x) => x.id !== l.id);
          const bottom = s.layers.at(-1).id;
          for (const c of s.cues) if (c.layer === l.id) c.layer = bottom;
          for (const k of s.scenes || []) if (k.set) delete k.set[l.id];
          for (const t of s.triggers || []) if (t.layer === l.id) t.layer = bottom;
        });
      } }, ic('x', 's')))));
  return h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', { style: { marginTop: 0 } }, 'Layers'),
    h('p', { class: 'hint' }, 'Top layer is drawn over the ones below. "Several at once" layers are on/off switches (logos, lower thirds).'),
    rows,
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn', disabled: L.length >= 12, onclick: () => upd((s) => {
        let n = s.layers.length + 1;
        while (s.layers.some((x) => x.id === `l${n}`)) n++;
        s.layers.push({ id: `l${n}`, name: `Layer ${s.layers.length + 1}`, mode: 'single', fade: 1, opacity: 1, defaults: { target: 'all', fit: 'cover', loop: true, audio: false, end: 'loop' } });
      }) }, ic('plus', 's'), 'Add layer'),
      h('span', { class: 'hint', style: { margin: 0 } }, `${L.length} of 12`)));
}

function pageSettings() {
  const page = h('div', { class: 'page' });
  const st = S.show.settings;
  const o = st.output;
  const info = S.info || {};
  const ip = info.ips?.[0] || location.hostname;
  const base = `http://${ip}:${info.port || location.port}`;

  const out = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Output to the LED processor'));
  if (info.electron) {
    out.append(
      h('div', { class: 'row' },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o.enabled, onchange: async (e) => { const v = e.target.checked; if (!v && !(await askConfirm({ title: 'Turn the output off?', label: 'The wall window closes and the LED wall will show the Mac desktop. Only do this if you are sure.', okLabel: 'Turn output off', danger: true, safe: true }))) { e.target.checked = true; return; } edit((s) => { s.settings.output.enabled = v; }); } }), 'Output on'),
        h('select', { id: 'displaySel', onchange: async (e) => { const v = e.target.value || null; if (!(await askConfirm({ title: 'Move the output to another display?', label: 'The wall window moves at once. If you pick the wrong display, the LED wall goes dark or shows the wrong screen.', okLabel: 'Move output', danger: true, safe: true }))) { loadDisplays(); return; } edit((s) => { s.settings.output.displayId = v; }); } }, h('option', {}, 'Loading displays…')),
        h('button', { class: 'btn', title: 'Puts a big number over the whole wall for a few seconds', onclick: () => api('/api/output/identify', { method: 'POST' }) }, 'Identify (covers the wall for a few seconds)'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o.windowed, onchange: (e) => edit((s) => { s.settings.output.windowed = e.target.checked; }) }), 'In a window (for testing)')),
      h('p', { class: 'hint' }, 'Pick the display that goes to the Novastar VX400.'));
    queueMicrotask(loadDisplays);
  } else {
    out.append(h('p', { class: 'hint' }, 'Open this on the computer connected to the LED processor and make it fullscreen:'), copyRow(`${location.origin}/output?main=1`));
  }
  out.append(h('div', { class: 'row', style: { marginTop: '8px' } },
    h('button', { class: 'btn', onclick: async () => { if (!(await askConfirm({ title: 'Reload the output?', label: 'The wall goes blank for a moment while it reloads, then comes back as it was.', okLabel: 'Reload output', danger: true, safe: true }))) return; api('/api/output/reload', { method: 'POST' }).then(() => toast('Output reloaded')); } }, 'Reload output')));

  const audioList = S.live.devices.audioout || [];
  const audio = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Sound from video clips'),
    h('div', { class: 'row' },
      h('select', { onchange: (e) => { const d = audioList.find((x) => x.id === e.target.value); edit((s) => { s.settings.audioSinkId = e.target.value; s.settings.audioSinkLabel = d?.label || ''; }); } },
        h('option', { value: '' }, 'System default output'),
        audioList.map((d) => h('option', { value: d.id, selected: d.id === st.audioSinkId }, d.label))),
      h('button', { class: 'btn small', onclick: () => api('/api/devices/scan', { method: 'POST' }) }, 'Refresh')),
    h('p', { class: 'hint' }, 'The output that goes to the sound desk.'));

  const shows = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Shows'), h('div', { id: 'showList' }, 'Loading…'),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn', onclick: () => newShow(false) }, 'New show'),
      h('button', { class: 'btn', onclick: () => newShow(true) }, 'Duplicate this show'),
      h('a', { class: 'btn', href: '/api/show/export', download: '' }, 'Export file'),
      h('label', { class: 'field grow' }, 'Show name', h('input', { value: S.show.name, onchange: (e) => edit((s) => { s.name = e.target.value || 'My show'; }) }))));
  queueMicrotask(loadShows);

  // Engineer things: collapsed.
  const offsets = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Output offset'),
    h('div', { class: 'row' },
      h('label', { class: 'field' }, 'Offset X (px)', h('input', { type: 'number', value: o.offsetX, onchange: (e) => edit((s) => { s.settings.output.offsetX = Math.round(Number(e.target.value) || 0); }) })),
      h('label', { class: 'field' }, 'Offset Y (px)', h('input', { type: 'number', value: o.offsetY, onchange: (e) => edit((s) => { s.settings.output.offsetY = Math.round(Number(e.target.value) || 0); }) }))));
  const companion = h('div', { class: 'card', style: { gridColumn: '1 / -1' } }, h('h3', { style: { marginTop: 0 } }, 'Bitfocus Companion / Stream Deck'),
    h('p', { class: 'hint' }, `HTTP: a GET per button. OSC: UDP to ${ip} port ${info.oscPort || 7000}. NAME is a cue or scene name (or its number).`),
    h('b', {}, 'HTTP (GET)'),
    copyRow(`${base}/api/fire/NAME`, 'Take a cue / toggle a graphic'),
    copyRow(`${base}/api/scene/NAME`, 'Fire a scene (/api/fire/NAME works too)'),
    copyRow(`${base}/api/next`, 'Next scene in the service (…/api/prev for the last one)'),
    copyRow(`${base}/api/clear/1`, 'Clear a layer (name or number, or lyrics)'),
    copyRow(`${base}/api/clear`, 'Clear everything'),
    copyRow(`${base}/api/next/1`, 'Next cue on a layer (name or number; prev too)'),
    copyRow(`${base}/api/blackout`, 'Blackout toggle (…/blackout/on, …/off)'),
    copyRow(`${base}/api/lyrics`, 'Lyrics toggle (…/lyrics/on, …/off)'),
    copyRow(`${base}/api/master/80`, 'Wall brightness %'),
    h('b', { style: { display: 'block', marginTop: '10px' } }, `OSC (UDP ${info.oscPort || 7000})`),
    copyRow('/wall/fire "NAME"', 'Take a cue (string or number argument)'),
    copyRow('/wall/scene "NAME"', 'Fire a scene'),
    copyRow('/wall/go next', 'Next scene in the service (prev for the last)'),
    copyRow('/wall/clear "1"', 'Clear a layer (no argument = everything)'),
    copyRow('/wall/next "1"', 'Next cue on a layer (no argument: next scene)'),
    copyRow('/wall/blackout 1', '1 on, 0 off, no argument toggles'),
    copyRow('/wall/lyrics 0', 'Lyrics on/off'),
    copyRow('/wall/master 0.8', 'Wall brightness 0-1'));
  const remote = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Control from another computer or tablet'),
    (info.ips || []).map((a) => copyRow(`http://${a}:${info.port}/control`)),
    h('p', { class: 'hint' }, `Data folder: ${info.dataDir || ''}`));
  const adv = h('details', { class: 'adv', open: S.advOpen }, h('summary', {}, ic('settings', 's'), 'Advanced'), h('div', { class: 'adv-body' }, offsets, remote, companion));
  adv.addEventListener('toggle', () => { S.advOpen = adv.open; });

  page.append(h('h2', {}, 'Settings'), h('div', { class: 'stack' }, out, audio, shows, layersCard(), adv));
  return page;
}
function copyRow(text, label) {
  return h('div', { class: 'copyrow' }, h('code', {}, text), label ? h('span', { class: 'hint grow', style: { margin: 0, textAlign: 'right' } }, label) : null,
    h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => toast(text)); } }, 'Copy'));
}
async function loadDisplays() {
  const sel = document.getElementById('displaySel');
  if (!sel) return;
  const { displays } = await api('/api/displays').catch(() => ({ displays: [] }));
  const cur = S.show.settings.output.displayId;
  sel.replaceChildren(h('option', { value: '' }, 'Automatic (the non-main display)'), displays.map((d) => h('option', { value: d.id, selected: String(d.id) === String(cur) }, `${d.label}: ${d.size.width}×${d.size.height}${d.scaleFactor !== 1 ? ` (${d.pixels.width}×${d.pixels.height} px)` : ''}${d.primary ? ' · main' : ''}`)));
}
async function loadShows() {
  const box = document.getElementById('showList');
  if (!box) return;
  const { shows, current } = await api('/api/shows');
  box.replaceChildren(h('table', { class: 'list' }, shows.map((s) => h('tr', {},
    h('td', {}, h('b', {}, s.name), s.slug === current ? h('span', { class: 'pill ok', style: { marginLeft: '6px' } }, 'open') : null),
    h('td', { class: 'hint' }, `${s.cues} cues · ${new Date(s.modified).toLocaleString()}`),
    h('td', { style: { textAlign: 'right' } }, s.slug !== current ? [
      h('button', { class: 'btn small', onclick: () => openShow(s) }, 'Open'), ' ',
      h('button', { class: 'more', title: 'More', 'aria-label': `More for ${s.name}`, onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); popMenu(r.left - 140, r.bottom + 4, [{ label: 'Delete show…', icon: 'trash', danger: true, onclick: () => deleteShow(s) }]); } }, ic('more', 's')),
    ] : null)))));
}
async function newShow(copy, folder, from) {
  const base = from ? from.name : S.show.name;
  // Duplicating another show from the list only saves a copy. Anything else opens the new show and clears the wall.
  const busy = !from && wallHasContent();
  if (busy && !(await askConfirm({ title: copy ? 'Duplicate and open the copy?' : 'Create and open a new show?', label: 'The new show opens right away and the wall will be CLEARED. Cancel keeps this show and the wall as they are.', okLabel: 'Continue', safe: true }))) return;
  const name = (await askText({ title: copy ? `Duplicate "${base}"` : 'New show', label: copy ? 'Name for the copy:' : 'Name for the new show:', value: copy ? `${base} copy` : 'Sunday', okLabel: copy ? 'Duplicate' : 'Create show' }))?.trim();
  if (!name) return;
  await flushSave();
  const body = { name, copy: Boolean(copy) };
  if (from) body.from = from.slug;
  if (folder !== undefined) body.folder = folder;
  try {
    const r = await api('/api/shows', { method: 'POST', body: JSON.stringify(body) });
    if (r && r.opened === false) toast(`Saved a copy: ${name}`);
  } catch (err) { toast(err.message, true); }
  loadShowsList();
}

connect();
