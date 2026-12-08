/**
 * WAVS Wall control page: run the show (Live), set up screens, lyrics, ProPresenter cues, media and settings.
 * Works in the Mac app's main window and in any browser on the network.
 */
import { Renderer } from './renderer.js';

// ------------------------------------------------------------------ constants
const LAYERS = [
  { id: 'bg', name: 'Backgrounds', hint: 'Loops behind everything', icon: '🌌' },
  { id: 'camera', name: 'Camera', hint: 'ATEM / capture device', icon: '📷' },
  { id: 'video', name: 'Videos', hint: 'Clips that play once, with sound', icon: '🎬' },
  { id: 'graphics', name: 'Graphics', hint: 'On/off. Place them anywhere.', icon: '✨' },
];
const LAYER_DEFAULTS = {
  bg: { target: 'all', fit: 'cover', loop: true, audio: false, end: 'loop' },
  camera: { target: 'main', fit: 'cover', loop: true, audio: false, end: 'loop' },
  video: { target: 'main', fit: 'cover', loop: false, audio: true, end: 'clear' },
  graphics: { target: 'main', fit: 'contain', loop: true, audio: false, end: 'loop' },
};
const FONTS = ['Helvetica Neue', 'Arial', 'Avenir Next', 'Futura', 'Gill Sans', 'Montserrat', 'Inter', 'Georgia', 'Times New Roman', 'Impact', 'Arial Black', 'Gotham', 'Proxima Nova', 'Bebas Neue'];
const DEFAULT_FX = { blur: 0, brightness: 1, contrast: 1, saturate: 1, hue: 0, speed: 1, mirror: false, opacity: 1 };

// ------------------------------------------------------------------ state
const S = {
  show: null, live: null, rev: 0, slug: '', info: null, time: null,
  page: (location.hash.slice(1) || 'live'),
  sel: null, // cue id open in the inspector
  selScreen: null,
  displays: [],
  previewOn: localStorage.getItem('wall.preview') !== '0',
  sample: false,
  clientId: Math.random().toString(36).slice(2),
  pendingSave: false,
};
let ws;
const $main = document.getElementById('main');

// ------------------------------------------------------------------ tiny DOM helper
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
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
      renderStatus();
    } else if (m.type === 'show') {
      S.rev = m.rev;
      S.slug = m.slug;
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
      // Don't redraw under someone typing.
      if (focused && /INPUT|TEXTAREA|SELECT/.test(focused.tagName) && $main.contains(focused)) renderLayers();
      else renderPage();
      renderStatus();
    } else if (m.type === 'live') {
      const devChanged = JSON.stringify(m.live.devices) !== JSON.stringify(S.live?.devices);
      S.live = m.live;
      preview?.setLive(withSampleLive(S.live));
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
  new ResizeObserver(() => fitPreview()).observe(previewHost);
}
function fitPreview() {
  if (!previewHost?.parentElement) return;
  const w = previewHost.parentElement.clientWidth;
  const s = w / S.show.canvas.w;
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
function previewBlock(label = 'ON THE WALL') {
  const wrap = h('div', { class: 'preview-wrap' });
  if (!S.previewOn) {
    wrap.append(h('div', { class: 'preview-off', style: { aspectRatio: `${S.show.canvas.w} / ${S.show.canvas.h}` } }, 'Preview is off (saves this computer some work). ', h('button', { class: 'btn small', onclick: () => { S.previewOn = true; localStorage.setItem('wall.preview', '1'); renderPage(); } }, 'Turn on')));
    return wrap;
  }
  wrap.append(h('div', { class: 'preview-label' }, label), previewHost, h('div', { class: 'overlay', id: 'overlay' }));
  requestAnimationFrame(fitPreview);
  return wrap;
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
  const s = Number(previewHost.dataset.scale) || 1;
  ov.textContent = '';
  for (const sc of S.show.screens) {
    ov.append(h('div', { class: 'scr', style: { left: `${sc.x * s}px`, top: `${sc.y * s}px`, width: `${sc.w * s}px`, height: `${sc.h * s}px` } }, h('span', {}, sc.name)));
  }
  const t = editTarget();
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

// ------------------------------------------------------------------ status bar
function renderStatus(offline = false) {
  const st = document.getElementById('status');
  document.getElementById('showName').textContent = S.show ? `· ${S.show.name}` : '';
  if (!S.live) return;
  const pp = S.live.pp;
  const ppDot = S.show.lyrics.source !== 'network' ? '' : pp.state === 'online' ? 'ok' : pp.state === 'connecting' ? 'warn' : 'bad';
  st.replaceChildren(
    offline ? h('span', {}, h('i', { class: 'dot bad' }), 'Disconnected') : h('span', { title: 'Server' }, h('i', { class: 'dot ok' }), 'Engine'),
    h('span', { title: S.live.outputs ? 'The output window is connected' : 'No output window is open' }, h('i', { class: `dot ${S.live.outputs ? 'ok' : 'bad'}` }), S.live.outputs ? 'Output' : 'No output'),
    S.show.lyrics.source === 'network' ? h('span', { title: pp.error || pp.state }, h('i', { class: `dot ${ppDot}` }), 'ProPresenter') : null,
  );
}

// ------------------------------------------------------------------ pages
document.getElementById('nav').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-page]');
  if (!b) return;
  go(b.dataset.page);
});
function go(page) {
  S.page = page;
  location.hash = page;
  if (page !== 'live') S.sel = null;
  renderPage();
}
window.addEventListener('hashchange', () => { const p = location.hash.slice(1); if (p && p !== S.page) go(p); });

function renderPage() {
  if (!S.show) return;
  for (const b of document.querySelectorAll('#nav button')) b.classList.toggle('on', b.dataset.page === S.page);
  const scroll = $main.scrollTop;
  const pages = { live: pageLive, screens: pageScreens, lyrics: pageLyrics, triggers: pageTriggers, media: pageMedia, settings: pageSettings };
  $main.replaceChildren((pages[S.page] || pageLive)());
  document.body.classList.toggle('with-drawer', S.page === 'live' && Boolean(S.sel));
  $main.scrollTop = scroll;
  renderLive();
  renderStatus();
}

// ================================================================== LIVE
function pageLive() {
  const page = h('div', { class: 'page' });
  const master = h('div', { class: 'master', id: 'masterCol' });
  page.append(h('div', { class: 'live-top' }, previewBlock(), master), h('div', { class: 'layers', id: 'layers' }));
  page.append(inspector());
  queueMicrotask(() => { renderMaster(); renderLayers(); });
  return page;
}

function renderMaster() {
  const col = document.getElementById('masterCol');
  if (!col) return;
  const L = S.live;
  col.replaceChildren(
    h('button', { class: `btn big blackout${L.blackout ? ' on' : ''}`, id: 'btnBlackout', onclick: () => cmd('blackout', 'toggle') }, L.blackout ? 'BLACKOUT ON' : 'Blackout'),
    h('button', { class: 'btn', onclick: () => cmd('clear', 'all') }, 'Clear everything'),
    h('button', { class: `btn${L.test ? ' on' : ''}`, onclick: () => cmd('test', 'toggle') }, L.test ? 'Test pattern ON' : 'Test pattern'),
    h('div', { class: 'card', style: { padding: '10px' } },
      h('div', { class: 'slider' }, h('span', {}, 'Wall brightness'),
        h('input', { type: 'range', min: 0, max: 100, value: Math.round(L.master * 100), oninput: (e) => { cmd('master', Number(e.target.value) / 100); e.target.nextSibling.textContent = `${e.target.value}%`; } }),
        h('span', {}, `${Math.round(L.master * 100)}%`))),
    h('label', { class: 'check hint' }, h('input', { type: 'checkbox', checked: S.previewOn, onchange: (e) => { S.previewOn = e.target.checked; localStorage.setItem('wall.preview', S.previewOn ? '1' : '0'); renderPage(); } }), 'Show preview'),
  );
}

function renderLayers() {
  const box = document.getElementById('layers');
  if (!box) return;
  const rows = [lyricsRow(), ...[...LAYERS].reverse().map(layerRow)];
  box.replaceChildren(...rows);
  renderLive();
}

function lyricsRow() {
  const ly = S.show.lyrics;
  const on = S.live.lyrics.on;
  const row = h('div', { class: 'layer-row', style: { '--lc': 'var(--l-lyrics)' } });
  row.style.setProperty('--lc', 'var(--l-lyrics)');
  const text = S.live.lyrics.text;
  row.append(
    h('div', { class: 'layer-head' },
      h('div', { class: 'name' }, '🎤 Lyrics', h('button', { class: `btn small lyr${on ? ' on' : ''}`, id: 'btnLyrics', onclick: () => cmd('lyrics', 'toggle') }, on ? 'On' : 'Off')),
      h('div', { class: 'what' }, ly.source === 'off' ? 'Turned off in Lyrics' : ly.source === 'capture' ? 'From capture card' : `ProPresenter · ${targetName(ly.target)}`),
      h('input', { type: 'range', min: 0, max: 100, value: Math.round(ly.opacity * 100), title: 'Lyrics opacity', oninput: (e) => edit((s) => { s.lyrics.opacity = Number(e.target.value) / 100; }, { render: 'none' }) })),
    h('div', { class: 'lyric-now' },
      h('div', { class: `text${text ? '' : ' empty'}`, id: 'lyricNow' }, lyricLabel()),
      h('button', { class: 'btn small', onclick: () => go('lyrics') }, 'Lyrics look…')),
  );
  return row;
}
function lyricLabel() {
  const L = S.live.lyrics;
  if (S.show.lyrics.source === 'capture') return 'Showing the capture card input.';
  if (S.show.lyrics.source === 'off') return 'Lyrics are off.';
  if (S.live.pp.state !== 'online') return S.live.pp.error || 'Waiting for ProPresenter…';
  return L.text || '(blank slide)';
}

function layerRow(layer) {
  const cues = S.show.cues.filter((c) => c.layer === layer.id);
  const row = h('div', { class: 'layer-row', 'data-layer': layer.id });
  row.style.setProperty('--lc', `var(--l-${layer.id})`);
  const ls = S.show.layers[layer.id];
  row.append(
    h('div', { class: 'layer-head' },
      h('div', { class: 'name' }, `${layer.icon} ${layer.name}`, h('button', { class: 'btn small', title: 'Fade this layer out', onclick: () => cmd('clear', layer.id) }, 'Clear')),
      h('div', { class: 'what', 'data-what': layer.id }, ''),
      h('input', { type: 'range', min: 0, max: 100, value: Math.round(ls.opacity * 100), title: `${layer.name} opacity`, oninput: (e) => edit((s) => { s.layers[layer.id].opacity = Number(e.target.value) / 100; }, { render: 'none' }) }),
      h('div', { class: 'mini' }, 'Fade', h('input', { type: 'number', min: 0, max: 30, step: 0.1, value: ls.fade, style: { width: '58px', padding: '2px 5px' }, onchange: (e) => edit((s) => { s.layers[layer.id].fade = Math.max(0, Number(e.target.value) || 0); }, { render: 'none' }) }), 's')),
    h('div', { class: 'cues' }, cues.map((c) => cueCard(c)), h('div', { class: 'cue add', onclick: () => addCueDialog(layer.id) }, h('b', {}, '+'), cues.length ? 'Add' : `Add ${layer.name.toLowerCase()}`, h('span', { class: 'hint', style: { margin: 0 } }, 'or drop files here'))),
  );
  // Drop files from Finder straight onto a row.
  row.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); row.classList.add('drop'); } });
  row.addEventListener('dragleave', () => row.classList.remove('drop'));
  row.addEventListener('drop', async (e) => {
    row.classList.remove('drop');
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    const uploaded = await uploadFiles([...e.dataTransfer.files]);
    if (uploaded.length) edit((s) => { for (const m of uploaded) s.cues.push(newCue(layer.id, { kind: 'media', mediaId: m.id, name: m.name })); }, { render: 'layers' });
  });
  return row;
}

function cueThumb(c) {
  if (c.kind === 'color') return h('div', { class: 'thumb', style: { background: c.color2 ? `linear-gradient(135deg, ${c.color}, ${c.color2})` : c.color } });
  if (c.kind === 'camera') return h('div', { class: 'thumb' }, '📷');
  if (c.kind === 'text') return h('div', { class: 'thumb', style: { background: '#111' } }, h('div', { class: 'txt' }, c.text || 'Text'));
  const m = mediaById(c.mediaId);
  if (!m) return h('div', { class: 'thumb', style: { color: '#f87171', fontSize: '12px' } }, 'Missing media');
  const src = `/media/${encodeURIComponent(m.file)}`;
  if (m.kind === 'image') return h('div', { class: 'thumb', style: { background: 'repeating-conic-gradient(#222 0 25%, #333 0 50%) 0 0 / 12px 12px' } }, h('img', { src, loading: 'lazy' }));
  if (m.kind === 'audio') return h('div', { class: 'thumb' }, '🔊');
  return h('div', { class: 'thumb' }, h('video', { src: `${src}#t=1`, preload: 'metadata', muted: true }));
}

function cueCard(c) {
  const tags = [];
  if (c.kind === 'media' && mediaById(c.mediaId)?.kind === 'video') {
    if (c.audio) tags.push('🔊');
    if (c.loop || c.end === 'loop') tags.push('↻');
  }
  if (c.target !== LAYER_DEFAULTS[c.layer].target) tags.push(c.target === 'all' ? 'All' : c.target === 'span' ? 'Span' : (S.show.screens.find((s) => s.id === c.target)?.name || '').split(' ')[0]);
  const card = h('div', { class: `cue${S.sel === c.id ? ' sel' : ''}`, 'data-cue': c.id, draggable: true, title: `${c.name}: click to put it on the wall` },
    h('div', { class: 'badge' }, 'LIVE'),
    h('div', { class: 'tags' }, tags.map((t) => h('span', {}, t))),
    cueThumb(c),
    h('div', { class: 'prog' }, h('i')),
    h('div', { class: 'remain' }),
    h('div', { class: 'label' }, h('span', { class: 'n' }, c.name), h('button', { class: 'edit', title: 'Edit', onclick: (e) => { e.stopPropagation(); openInspector(c.id); } }, '✎')),
  );
  card.addEventListener('click', () => cmd('fire', c.id));
  card.addEventListener('dblclick', (e) => { e.preventDefault(); openInspector(c.id); });
  // Drag to reorder within a row.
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

/** Cheap updates when only what's live changes. */
function renderLive() {
  if (!S.live || !S.show) return;
  const L = S.live;
  const liveIds = new Set([L.layers.bg?.cueId, L.layers.camera?.cueId, L.layers.video?.cueId, ...(L.layers.graphics || []).map((g) => g.cueId)].filter(Boolean));
  for (const card of document.querySelectorAll('.cue[data-cue]')) card.classList.toggle('live', liveIds.has(card.dataset.cue));
  for (const w of document.querySelectorAll('[data-what]')) {
    const l = w.dataset.what;
    const ids = l === 'graphics' ? (L.layers.graphics || []).map((g) => g.cueId) : L.layers[l] ? [L.layers[l].cueId] : [];
    const names = ids.map((id) => cueById(id)?.name).filter(Boolean);
    w.textContent = names.length ? `▶ ${names.join(', ')}` : 'Nothing showing';
    w.classList.toggle('live', names.length > 0);
  }
  const ln = document.getElementById('lyricNow');
  if (ln) { ln.textContent = lyricLabel(); ln.classList.toggle('empty', !(S.live.lyrics.text && S.show.lyrics.source === 'network' && S.live.pp.state === 'online')); }
  const bl = document.getElementById('btnLyrics');
  if (bl) { bl.classList.toggle('on', L.lyrics.on); bl.textContent = L.lyrics.on ? 'On' : 'Off'; }
  if (document.getElementById('masterCol') && !document.activeElement?.closest?.('#masterCol')) renderMaster();
  renderTime();
}
function renderTime() {
  for (const card of document.querySelectorAll('.cue[data-cue]')) {
    const t = S.time;
    const on = t && S.live.layers.video?.cueId === card.dataset.cue && S.live.layers.video?.seq === t.seq && t.d;
    const bar = card.querySelector('.prog i');
    const rem = card.querySelector('.remain');
    if (bar) bar.style.width = on ? `${Math.min(100, (t.t / t.d) * 100)}%` : '0';
    if (rem) rem.textContent = on ? `-${fmtTime(t.d - t.t)}` : '';
  }
}

// ------------------------------------------------------------------ adding cues
function newCue(layer, extra = {}) {
  const firstScreen = S.show.screens.find((s) => s.id === 'main')?.id || S.show.screens[0]?.id;
  const d = { ...LAYER_DEFAULTS[layer] };
  if (!['all', 'span'].includes(d.target) && !S.show.screens.some((s) => s.id === d.target)) d.target = firstScreen;
  const m = extra.mediaId ? mediaById(extra.mediaId) : null;
  // A still picture in the Videos row would never "end"; hold it until cleared.
  if (m?.kind === 'image' && layer === 'video') d.end = 'hold';
  const box = layer === 'graphics' && extra.kind !== 'text' ? { x: 0.3, y: 0.2, w: 0.4, h: 0.6 } : layer === 'graphics' ? { x: 0.1, y: 0.3, w: 0.8, h: 0.4 } : { x: 0, y: 0, w: 1, h: 1 };
  return {
    id: uid('c_'), name: 'New cue', layer, kind: 'media', mediaId: null, color: '#1e3a8a', color2: '', deviceId: null, deviceLabel: '', text: '',
    textStyle: { ...S.show.lyrics.style, autoFit: true }, volume: 1, fade: null, box, fx: { ...DEFAULT_FX }, ...d, ...extra,
  };
}

function addCueDialog(layer) {
  const L = LAYERS.find((l) => l.id === layer);
  const close = () => bg.remove();
  const create = (extra) => {
    const c = newCue(layer, extra);
    edit((s) => { s.cues.push(c); }, { render: 'none' });
    close();
    openInspector(c.id);
  };
  const kinds = h('div', { class: 'pick-kinds' });
  if (layer === 'camera') {
    kinds.append(h('button', { onclick: () => create({ kind: 'camera', name: 'Camera' }) }, h('b', {}, '📷 Capture device'), h('span', {}, 'ATEM output through a USB capture device')));
  }
  kinds.append(h('button', { onclick: () => create({ kind: 'color', name: 'Color', color: '#1e3a8a', color2: layer === 'bg' ? '#7c3aed' : '' }) }, h('b', {}, '🎨 Color / gradient'), h('span', {}, 'A solid colour or a two-colour blend')));
  if (layer === 'graphics') kinds.append(h('button', { onclick: () => create({ kind: 'text', name: 'Title', text: 'Welcome' }) }, h('b', {}, '🔤 Text'), h('span', {}, 'A title, verse or announcement you type here')));
  const grid = h('div', { class: 'media-grid' });
  const wanted = layer === 'graphics' ? ['image', 'video'] : layer === 'video' ? ['video', 'image', 'audio'] : ['video', 'image'];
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
      h('p', { class: 'hint' }, L.hint),
      kinds,
      h('h3', {}, 'From your media'),
      h('div', { class: 'row', style: { marginBottom: '10px' } }, h('button', { class: 'btn primary', onclick: () => input.click() }, 'Upload files…'), input, h('span', { class: 'hint' }, 'Videos: H.264 or HEVC .mp4/.mov, or .webm (with transparency). Pictures: PNG (with transparency) or JPG.')),
      list.length ? grid : h('div', { class: 'empty-note' }, 'No media yet. Upload some, or drag files from Finder onto a row on the Live page.'),
    ));
  document.body.append(bg);
}

function mediaTile(m, onpick) {
  const src = `/media/${encodeURIComponent(m.file)}`;
  return h('div', { class: `media-item${onpick ? ' pickable' : ''}`, onclick: onpick },
    h('div', { class: 'thumb' }, m.kind === 'image' ? h('img', { src, loading: 'lazy' }) : m.kind === 'video' ? h('video', { src: `${src}#t=1`, preload: 'metadata', muted: true }) : '🔊'),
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
  if (out.length) toast(`Added ${out.length} file${out.length > 1 ? 's' : ''}`);
  return out;
}

// ------------------------------------------------------------------ inspector
function openInspector(id) {
  S.sel = id;
  renderPage();
}
function closeInspector() {
  S.sel = null;
  renderPage();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.sel && !document.querySelector('.modal-bg')) closeInspector();
  if (e.key === 'Escape') document.querySelector('.modal-bg')?.remove();
});

function inspector() {
  const d = h('div', { class: `drawer${S.sel ? ' open' : ''}`, id: 'drawer' });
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
    h('h2', {}, 'Edit cue'),
    h('p', { class: 'hint' }, `${LAYERS.find((l) => l.id === c.layer).name} · click the card to put it on the wall`),
    h('label', { class: 'field' }, 'Name', h('input', { value: c.name, oninput: (e) => set(() => { c.name = e.target.value || 'Untitled'; }) })),
  );

  // What
  const what = h('div', { class: 'section' }, h('h3', {}, 'What'));
  if (c.kind === 'media') {
    const wanted = c.layer === 'graphics' ? ['image', 'video'] : ['video', 'image', 'audio'];
    what.append(h('select', { style: { width: '100%' }, onchange: (e) => set(() => { c.mediaId = e.target.value; }, 'page') },
      h('option', { value: '' }, '— choose media —'),
      S.show.media.filter((m) => wanted.includes(m.kind)).map((m) => h('option', { value: m.id, selected: m.id === c.mediaId }, `${m.name} (${m.kind})`))));
  } else if (c.kind === 'color') {
    what.append(h('div', { class: 'row' },
      h('input', { type: 'color', value: c.color.startsWith('#') ? c.color.slice(0, 7) : '#000000', oninput: (e) => set(() => { c.color = e.target.value; }) }),
      h('span', { class: 'hint', style: { margin: 0 } }, 'to'),
      h('input', { type: 'color', value: c.color2 || c.color, oninput: (e) => set(() => { c.color2 = e.target.value; }) }),
      c.color2 ? h('button', { class: 'btn small', onclick: () => set(() => { c.color2 = ''; }, 'page') }, 'Solid') : h('span', { class: 'hint', style: { margin: 0 } }, 'pick a second colour for a gradient')));
  } else if (c.kind === 'camera') {
    what.append(devicePicker(c.deviceId, (id, label) => set(() => { c.deviceId = id; c.deviceLabel = label; }, 'page')));
  } else if (c.kind === 'text') {
    what.append(h('textarea', { rows: 3, value: c.text, oninput: (e) => set(() => { c.text = e.target.value; }) }));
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
        h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: c.volume, disabled: !c.audio, title: 'Volume', oninput: (e) => set(() => { c.volume = Number(e.target.value); }, 'none') })),
      slider('Speed', 'speed', 0.25, 2, 0.05, (v) => `${v.toFixed(2)}×`)));
  }

  // Fade
  d.append(h('div', { class: 'section' }, h('h3', {}, 'Fade'),
    h('div', { class: 'row' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: c.fade === null, onchange: (e) => set(() => { c.fade = e.target.checked ? null : S.show.layers[c.layer].fade; }, 'page') }), `Use the row's fade (${S.show.layers[c.layer].fade}s)`),
      c.fade !== null ? h('input', { type: 'number', min: 0, max: 30, step: 0.1, value: c.fade, onchange: (e) => set(() => { c.fade = Math.max(0, Number(e.target.value) || 0); }) }) : null)));

  // Looks
  d.append(h('div', { class: 'section' }, h('h3', {}, 'Looks'),
    slider('Opacity', 'opacity', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`),
    slider('Brightness', 'brightness', 0, 2, 0.01, (v) => `${Math.round(v * 100)}%`),
    slider('Contrast', 'contrast', 0, 2, 0.01, (v) => `${Math.round(v * 100)}%`),
    slider('Colour', 'saturate', 0, 2, 0.01, (v) => `${Math.round(v * 100)}%`),
    slider('Hue shift', 'hue', -180, 180, 1, (v) => `${v}°`),
    slider('Blur', 'blur', 0, 40, 0.5, (v) => `${v}px`),
    h('div', { class: 'row', style: { marginTop: '6px' } },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: c.fx.mirror, onchange: (e) => set(() => { c.fx.mirror = e.target.checked; }) }), 'Mirror'),
      h('button', { class: 'btn small', onclick: () => set(() => { c.fx = { ...DEFAULT_FX, speed: c.fx.speed }; }, 'page') }, 'Reset looks'))));

  // Manage
  d.append(h('div', { class: 'section' }, h('h3', {}, 'Cue'),
    h('div', { class: 'row' },
      h('select', { onchange: (e) => set(() => { c.layer = e.target.value; Object.assign(c, { ...LAYER_DEFAULTS[c.layer], target: c.target }); }, 'page') },
        LAYERS.map((l) => h('option', { value: l.id, selected: l.id === c.layer }, `Row: ${l.name}`))),
      h('button', { class: 'btn', onclick: () => { const n = { ...clone(c), id: uid('c_'), name: `${c.name} copy` }; edit((s) => { s.cues.splice(s.cues.indexOf(c) + 1, 0, n); }, { render: 'none' }); openInspector(n.id); } }, 'Duplicate'),
      h('button', { class: 'btn danger', onclick: () => { if (confirm(`Delete "${c.name}"?`)) { edit((s) => { s.cues = s.cues.filter((x) => x.id !== c.id); }, { render: 'none' }); closeInspector(); } } }, 'Delete')),
    h('p', { class: 'hint', style: { marginTop: '10px' } }, 'Companion / OSC name: ', h('code', {}, c.name))));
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
      h('input', { type: 'color', value: st.color, title: 'Text colour', oninput: (e) => c((s) => { s.color = e.target.value; }) })),
    h('div', { class: 'slider' }, h('span', {}, 'Size'), h('input', { type: 'range', min: 12, max: 300, value: st.size, oninput: (e) => { c((s) => { s.size = Number(e.target.value); }); e.target.nextSibling.textContent = `${e.target.value}px`; } }), h('span', {}, `${st.size}px`)),
    h('div', { class: 'slider' }, h('span', {}, 'Line spacing'), h('input', { type: 'range', min: 0.8, max: 2, step: 0.05, value: st.lineHeight, oninput: (e) => { c((s) => { s.lineHeight = Number(e.target.value); }); e.target.nextSibling.textContent = e.target.value; } }), h('span', {}, st.lineHeight)),
    h('div', { class: 'slider' }, h('span', {}, 'Shadow'), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.shadow, oninput: (e) => { c((s) => { s.shadow = Number(e.target.value); }); e.target.nextSibling.textContent = `${Math.round(e.target.value * 100)}%`; } }), h('span', {}, `${Math.round(st.shadow * 100)}%`)),
    h('div', { class: 'slider' }, h('span', {}, 'Outline'), h('input', { type: 'range', min: 0, max: 12, step: 0.5, value: st.outline, oninput: (e) => { c((s) => { s.outline = Number(e.target.value); }); e.target.nextSibling.textContent = `${e.target.value}px`; } }), h('span', {}, `${st.outline}px`)),
    h('div', { class: 'row' },
      segSmall([['left', '⟸'], ['center', '≡'], ['right', '⟹']], st.align, (v) => c((s) => { s.align = v; }), 'Align'),
      segSmall([['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], st.valign, (v) => c((s) => { s.valign = v; }), 'Vertical')),
    h('div', { class: 'row' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.uppercase, onchange: (e) => c((s) => { s.uppercase = e.target.checked; }) }), 'ALL CAPS'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.italic, onchange: (e) => c((s) => { s.italic = e.target.checked; }) }), 'Italic'),
      h('label', { class: 'check', title: 'Make long slides smaller so they always fit the box' }, h('input', { type: 'checkbox', checked: st.autoFit, onchange: (e) => c((s) => { s.autoFit = e.target.checked; }) }), 'Shrink to fit')),
    h('div', { class: 'row' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.bg, onchange: (e) => c((s) => { s.bg = e.target.checked; }) }), 'Background bar'),
      h('input', { type: 'color', value: st.bgColor, oninput: (e) => c((s) => { s.bgColor = e.target.value; }) }),
      h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.bgOpacity, title: 'Bar opacity', oninput: (e) => c((s) => { s.bgOpacity = Number(e.target.value); }) })),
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
            h('button', { class: 'btn', onclick: () => { if (confirm('Replace the screens with the main wall (1536×512) and two 3x1 banners (128×384)?')) edit((s) => { s.canvas = { w: 1792, h: 512 }; s.screens = defaultScreens(); }); } }, 'Wall + 2 banners preset')),
          h('p', { class: 'hint', style: { marginTop: '8px' } }, 'Tip: set the Mac display that feeds the VX400 to at least this size (e.g. 1920×1080). Anything outside the screens stays black.'))),
      h('div', { class: 'screen-list' },
        sh.screens.map((sc) => screenCard(sc)),
        h('button', { class: 'btn', onclick: () => edit((s) => { const id = uid('s'); s.screens.push({ id, name: `Screen ${s.screens.length + 1}`, x: 0, y: 0, w: 256, h: 256, color: ['#ef4444', '#a855f7', '#ec4899', '#14b8a6'][s.screens.length % 4] }); S.selScreen = id; }) }, '+ Add screen'))),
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
      h('button', { class: 'btn small danger', onclick: (e) => { e.stopPropagation(); if (S.show.screens.length > 1 && confirm(`Remove ${sc.name}? Cues on it move to All screens.`)) edit((s) => { s.screens = s.screens.filter((x) => x.id !== sc.id); for (const c of s.cues) if (c.target === sc.id) c.target = 'all'; if (s.lyrics.target === sc.id) s.lyrics.target = s.screens[0].id; }); } }, '✕')),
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
      h('p', { class: 'hint', style: { marginTop: '10px' } }, 'In ProPresenter: Settings → Network → turn on "Enable Network" and note the IP address and port. WAVS Wall reads the slide text and draws it with the look below.'),
      h('div', { class: 'row' },
        h('label', { class: 'field' }, 'ProPresenter computer (IP or name)', h('input', { value: ly.pp.host, placeholder: '192.168.1.20', onchange: (e) => set((x) => { x.pp.host = e.target.value.trim(); }) })),
        h('label', { class: 'field' }, 'Port', h('input', { type: 'number', value: ly.pp.port, onchange: (e) => set((x) => { x.pp.port = Number(e.target.value) || 1025; }) })),
        h('span', { class: `pill ${pp.state === 'online' ? 'ok' : pp.state === 'off' ? '' : 'bad'}`, style: { alignSelf: 'flex-end', marginBottom: '6px' } }, pp.state === 'online' ? 'Connected' : pp.state === 'connecting' ? 'Connecting…' : pp.state === 'off' ? 'Off' : (pp.error || 'Not connected'))),
      h('p', { class: 'hint' }, 'Tip: if ProPresenter runs on this same Mac, use 127.0.0.1.'));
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
      h('h3', {}, 'Look'),
      textStyleEditor(ly.style, (fn) => set((x) => fn(x.style))),
      h('div', { class: 'slider', style: { marginTop: '8px' } }, h('span', {}, 'Fade between slides'),
        h('input', { type: 'range', min: 0, max: 1.5, step: 0.05, value: ly.fade, oninput: (e) => { set((x) => { x.fade = Number(e.target.value); }); e.target.nextSibling.textContent = `${e.target.value}s`; } }), h('span', {}, `${ly.fade}s`)),
    ] : null);

  page.append(
    h('div', { class: 'row', style: { marginBottom: '10px' } }, h('div', { class: 'grow' }, h('h2', {}, 'Lyrics')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: S.sample, onchange: (e) => { S.sample = e.target.checked; preview.setLive(withSampleLive(S.live)); } }), 'Sample text in the preview (when no slide is showing)'),
      h('button', { class: `btn lyr${S.live.lyrics.on ? ' on' : ''}`, onclick: () => cmd('lyrics', 'toggle').then(() => renderPage()) }, S.live.lyrics.on ? 'Lyrics on the wall: ON' : 'Lyrics on the wall: OFF')),
    previewBlock('ON THE WALL'),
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
  const cueOptions = (sel) => LAYERS.map((l) => h('optgroup', { label: l.name }, sh.cues.filter((c) => c.layer === l.id).map((c) => h('option', { value: c.id, selected: c.id === sel }, c.name))));
  const rows = sh.triggers.map((t) => h('tr', { class: t.enabled ? '' : 'off' },
    h('td', {}, h('input', { type: 'checkbox', checked: t.enabled, title: 'On/off', onchange: (e) => edit(() => { t.enabled = e.target.checked; }) })),
    h('td', {}, 'When the ', h('select', { onchange: (e) => edit(() => { t.field = e.target.value; }, { render: 'none' }) }, [['group', 'slide group'], ['presentation', 'song / presentation'], ['text', 'slide text']].map(([v, l]) => h('option', { value: v, selected: t.field === v }, l)))),
    h('td', {}, h('select', { onchange: (e) => edit(() => { t.match = e.target.value; }, { render: 'none' }) }, [['contains', 'contains'], ['is', 'is exactly'], ['starts', 'starts with']].map(([v, l]) => h('option', { value: v, selected: t.match === v }, l)))),
    h('td', {}, h('input', { value: t.value, placeholder: 'Chorus', oninput: (e) => edit(() => { t.value = e.target.value; }, { render: 'none' }) })),
    h('td', {}, h('select', { onchange: (e) => edit(() => { t.action = e.target.value; }) }, [['fire', 'take cue'], ['clear', 'clear row']].map(([v, l]) => h('option', { value: v, selected: t.action === v }, l)))),
    h('td', {}, t.action === 'clear'
      ? h('select', { onchange: (e) => edit(() => { t.layer = e.target.value; }, { render: 'none' }) }, [...LAYERS.map((l) => [l.id, l.name]), ['lyrics', 'Lyrics']].map(([v, l]) => h('option', { value: v, selected: t.layer === v }, l)))
      : h('select', { onchange: (e) => edit(() => { t.cueId = e.target.value; }, { render: 'none' }) }, h('option', { value: '' }, '— pick a cue —'), cueOptions(t.cueId))),
    h('td', {}, h('button', { class: 'btn small danger', onclick: () => edit((s) => { s.triggers = s.triggers.filter((x) => x.id !== t.id); }) }, '✕'))));
  page.append(
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h2', {}, 'ProPresenter cues'),
      h('p', { class: 'hint' }, 'Fire wall cues automatically when ProPresenter reaches a slide group, a song, or some slide text. Group and song rules fire once when you arrive, not on every slide.')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: sh.settings.followPP, onchange: (e) => edit((s) => { s.settings.followPP = e.target.checked; }) }), h('b', {}, 'Follow ProPresenter'))),
    h('div', { class: 'card', style: { margin: '10px 0' } },
      h('div', { class: 'row' }, h('span', { class: 'hint', style: { margin: 0 } }, 'Right now:'),
        h('span', {}, 'Song ', h('b', {}, L.presentation || '—')), h('span', {}, 'Group ', h('b', {}, L.group || '—')),
        h('span', { class: `pill ${S.live.pp.state === 'online' ? 'ok' : 'bad'}` }, S.live.pp.state === 'online' ? 'ProPresenter connected' : 'ProPresenter not connected'))),
    sh.triggers.length ? h('table', { class: 'list' }, h('tr', {}, h('th', {}, 'On'), h('th', {}, 'If'), h('th', {}), h('th', {}, 'Value'), h('th', {}, 'Then'), h('th', {}), h('th', {})), rows) : h('div', { class: 'empty-note' }, 'No rules yet. Example: when the slide group contains "Chorus", take the background "Chorus loop".'),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: () => edit((s) => { s.triggers.push({ id: uid('t_'), enabled: true, field: 'group', match: 'contains', value: L.group || '', action: 'fire', cueId: null, layer: 'bg' }); }) }, '+ Add rule'),
      L.presentation ? h('button', { class: 'btn', onclick: () => edit((s) => { s.triggers.push({ id: uid('t_'), enabled: true, field: 'presentation', match: 'is', value: L.presentation, action: 'fire', cueId: null, layer: 'bg' }); }) }, `+ Rule for "${L.presentation}"`) : null),
  );
  return page;
}

// ================================================================== MEDIA
function pageMedia() {
  const page = h('div', { class: 'page' });
  const input = h('input', { type: 'file', multiple: true, accept: 'video/*,image/*,audio/*,.mov,.mp4,.m4v,.webm', style: { display: 'none' }, onchange: async (e) => { await uploadFiles([...e.target.files]); renderPage(); } });
  const zone = h('div', { class: 'dropzone' }, 'Drop videos, pictures and sound files here, or ', h('button', { class: 'btn primary', onclick: () => input.click() }, 'choose files…'), input,
    h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Best: H.264 or HEVC .mp4/.mov at your canvas size (1792×512) or 1080p. HEVC with alpha (.mov) and .webm VP9 keep transparency. ProRes and HAP are not supported. Export to H.264/HEVC first.'));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', async (e) => { e.preventDefault(); zone.classList.remove('over'); await uploadFiles([...e.dataTransfer.files]); renderPage(); });
  const used = (m) => S.show.cues.filter((c) => c.mediaId === m.id).length;
  const grid = h('div', { class: 'media-grid' }, S.show.media.map((m) => {
    const tile = mediaTile(m);
    tile.querySelector('.meta').replaceChildren(
      h('input', { value: m.name, onchange: (e) => edit(() => { m.name = e.target.value || m.name; }, { render: 'none' }) }),
      h('span', { class: 'hint', style: { margin: 0 } }, `${m.kind} · ${fmtSize(m.size)} · used ${used(m)}×`),
      h('div', { class: 'row' },
        h('select', { style: { fontSize: '12px', padding: '3px' }, onchange: (e) => { if (!e.target.value) return; const layer = e.target.value; edit((s) => { s.cues.push(newCue(layer, { kind: 'media', mediaId: m.id, name: m.name })); }); toast(`Added to ${LAYERS.find((l) => l.id === layer).name}`); } },
          h('option', { value: '' }, 'Add to…'), LAYERS.filter((l) => l.id !== 'camera').map((l) => h('option', { value: l.id }, l.name))),
        h('button', { class: 'btn small danger', onclick: async () => {
          if (!confirm(`Remove ${m.name}?${used(m) ? ` ${used(m)} cue(s) use it.` : ''}`)) return;
          await flushSave();
          await api(`/api/media/${m.id}`, { method: 'DELETE' }).catch((err) => toast(err.message, true));
        } }, 'Remove')));
    return tile;
  }));
  page.append(h('h2', {}, 'Media'), h('p', { class: 'hint' }, `Files are kept in ${S.info?.mediaDir || 'the WAVS Wall media folder'}.`), zone, S.show.media.length ? grid : h('div', { class: 'empty-note' }, 'Nothing here yet.'));
  return page;
}

// ================================================================== SETTINGS
function pageSettings() {
  const page = h('div', { class: 'page' });
  const st = S.show.settings;
  const o = st.output;
  const info = S.info || {};
  const base = `http://${info.ips?.[0] || location.hostname}:${info.port || location.port}`;

  const out = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Output to the LED processor'));
  if (info.electron) {
    out.append(
      h('div', { class: 'row' },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o.enabled, onchange: (e) => edit((s) => { s.settings.output.enabled = e.target.checked; }) }), 'Output on'),
        h('select', { id: 'displaySel', onchange: (e) => edit((s) => { s.settings.output.displayId = e.target.value || null; }) }, h('option', {}, 'Loading displays…')),
        h('button', { class: 'btn', onclick: () => api('/api/output/identify', { method: 'POST' }) }, 'Identify'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o.windowed, onchange: (e) => edit((s) => { s.settings.output.windowed = e.target.checked; }) }), 'In a window (for testing)')),
      h('p', { class: 'hint' }, 'Pick the display that is plugged into the Novastar VX400. The wall is drawn from its top-left pixel, 1 canvas pixel = 1 display pixel.'));
    queueMicrotask(loadDisplays);
  } else {
    out.append(h('p', { class: 'hint' }, 'Running without the Mac app. Open this address on the computer connected to the LED processor, put the browser window on that display and make it fullscreen (Chrome: View → Enter Full Screen):'),
      copyRow(`${location.origin}/output`));
  }
  out.append(h('div', { class: 'row', style: { marginTop: '8px' } },
    h('label', { class: 'field' }, 'Offset X (px)', h('input', { type: 'number', value: o.offsetX, onchange: (e) => edit((s) => { s.settings.output.offsetX = Math.round(Number(e.target.value) || 0); }) })),
    h('label', { class: 'field' }, 'Offset Y (px)', h('input', { type: 'number', value: o.offsetY, onchange: (e) => edit((s) => { s.settings.output.offsetY = Math.round(Number(e.target.value) || 0); }) })),
    h('button', { class: 'btn', style: { alignSelf: 'flex-end' }, onclick: () => api('/api/output/reload', { method: 'POST' }).then(() => toast('Output reloaded')) }, 'Reload output')));

  const audioList = S.live.devices.audioout || [];
  const audio = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Sound from video clips'),
    h('div', { class: 'row' },
      h('select', { onchange: (e) => { const d = audioList.find((x) => x.id === e.target.value); edit((s) => { s.settings.audioSinkId = e.target.value; s.settings.audioSinkLabel = d?.label || ''; }); } },
        h('option', { value: '' }, 'System default output'),
        audioList.map((d) => h('option', { value: d.id, selected: d.id === st.audioSinkId }, d.label))),
      h('button', { class: 'btn small', onclick: () => api('/api/devices/scan', { method: 'POST' }) }, 'Refresh')),
    h('p', { class: 'hint' }, 'Choose the audio interface / Dante / HDMI output that goes to the sound desk.'));

  const shows = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Shows'), h('div', { id: 'showList' }, 'Loading…'),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn', onclick: () => newShow(false) }, 'New show'),
      h('button', { class: 'btn', onclick: () => newShow(true) }, 'Duplicate this show'),
      h('a', { class: 'btn', href: '/api/show/export', download: '' }, 'Export file'),
      h('label', { class: 'field grow' }, 'Show name', h('input', { value: S.show.name, onchange: (e) => edit((s) => { s.name = e.target.value || 'My show'; }) }))),
    h('p', { class: 'hint' }, 'A new show keeps your screens, lyrics look and settings, with empty rows.'));
  queueMicrotask(loadShows);

  const ip = info.ips?.[0] || location.hostname;
  const companion = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Bitfocus Companion / Stream Deck'),
    h('p', { class: 'hint' }, `Easiest: Companion's "Generic: HTTP" module, a GET request per button. Or the "Generic: OSC" module to ${ip} port ${info.oscPort || 7000}. Replace NAME with a cue's name (or its number, or e.g. bg/2 for the 2nd background).`),
    h('b', {}, 'HTTP (GET)'),
    copyRow(`${base}/api/fire/NAME`, 'Take a cue / toggle a graphic'),
    copyRow(`${base}/api/clear/bg`, 'Clear a row (bg, camera, video, graphics, lyrics)'),
    copyRow(`${base}/api/clear`, 'Clear everything'),
    copyRow(`${base}/api/next/bg`, 'Next cue in a row (prev too)'),
    copyRow(`${base}/api/blackout`, 'Blackout toggle (…/blackout/on, …/off)'),
    copyRow(`${base}/api/lyrics`, 'Lyrics toggle (…/lyrics/on, …/off)'),
    copyRow(`${base}/api/master/80`, 'Wall brightness %'),
    h('b', { style: { display: 'block', marginTop: '10px' } }, `OSC (UDP ${info.oscPort || 7000})`),
    copyRow('/wall/fire "NAME"', 'Take a cue (string or number argument)'),
    copyRow('/wall/clear "video"', 'Clear a row (no argument = everything)'),
    copyRow('/wall/next "bg"', 'Next cue in a row'),
    copyRow('/wall/blackout 1', '1 on, 0 off, no argument toggles'),
    copyRow('/wall/lyrics 0', 'Lyrics on/off'),
    copyRow('/wall/master 0.8', 'Wall brightness 0-1'));

  const remote = h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Control from another computer or tablet'),
    h('p', { class: 'hint' }, 'Anyone on the same network can open this page:'),
    (info.ips || []).map((a) => copyRow(`http://${a}:${info.port}/control`)),
    h('p', { class: 'hint' }, `Data folder: ${info.dataDir || ''}`));

  page.append(h('h2', {}, 'Settings'), h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '14px', marginTop: '10px' } }, out, audio, shows, remote, companion));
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
      h('button', { class: 'btn small', onclick: async () => { await flushSave(); await api('/api/shows/open', { method: 'POST', body: JSON.stringify({ slug: s.slug }) }); toast(`Opened ${s.name}`); } }, 'Open'), ' ',
      h('button', { class: 'btn small danger', onclick: async () => { if (confirm(`Delete the show "${s.name}"? Media files stay.`)) { await api(`/api/shows/${s.slug}`, { method: 'DELETE' }); loadShows(); } } }, 'Delete'),
    ] : null)))));
}
async function newShow(copy) {
  const name = prompt(copy ? 'Name for the copy:' : 'Name for the new show:', copy ? `${S.show.name} copy` : 'Sunday');
  if (!name) return;
  await flushSave();
  await api('/api/shows', { method: 'POST', body: JSON.stringify({ name, copy }) }).catch((err) => toast(err.message, true));
}

connect();
