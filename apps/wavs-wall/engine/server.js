/**
 * WAVS Wall engine: owns the show and what's live, serves the control and output pages,
 * and takes commands from the control page, Bitfocus Companion (HTTP or OSC) and ProPresenter triggers.
 *
 * Runs inside the Mac app (electron/main.mjs) or on its own with `npm run browser`.
 */
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { LAYERS, LAYER_IDS, defaultShow, layerAlias, mediaKind, newId, normalizeShow, resolveCue, resolveScene, normalizeScene, LAYERS as L } from './show.js';
import { LyricsFeed } from './propresenter.js';
import { startOscServer } from './osc.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.join(HERE, '..', 'ui');

export function defaultDataDir() {
  return process.env.WAVS_WALL_DATA || path.join(os.homedir(), 'Documents', 'WAVS Wall');
}

/**
 * This computer's IPv4 addresses, best first: wired/Wi-Fi LAN addresses before others, and
 * link-local (169.254.x.x, e.g. Thunderbolt Bridge) last, so Companion gets an address that works.
 */
export function lanAddresses(ifaces = os.networkInterfaces()) {
  const list = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    for (const a of addrs || []) {
      if (!a || (a.family !== 'IPv4' && a.family !== 4) || a.internal) continue;
      let score = 0;
      if (a.address.startsWith('169.254.')) score += 100;
      if (/^(bridge|utun|awdl|llw|vmnet|vboxnet|docker|veth|tailscale|zt)/i.test(name)) score += 50;
      if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) score += 10;
      if (/^en0$/.test(name)) score -= 1;
      list.push({ address: a.address, score });
    }
  }
  return list.sort((x, y) => x.score - y.score).map((x) => x.address);
}

export function createWall(opts = {}) {
  const dataDir = opts.dataDir || defaultDataDir();
  const showsDir = path.join(dataDir, 'shows');
  const mediaDir = path.join(dataDir, 'media');
  fs.mkdirSync(showsDir, { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });
  const log = opts.log || ((m) => console.log(`[wall] ${m}`));
  const events = new EventEmitter();

  // ---------- Show storage ----------
  const slugify = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'show';
  const showPath = (slug) => path.join(showsDir, `${slug}.json`);
  const currentFile = path.join(dataDir, 'current.json');

  let slug;
  let show;
  let rev = 0;
  try { slug = JSON.parse(fs.readFileSync(currentFile, 'utf8')).show; } catch { /* first run */ }
  if (!slug || !fs.existsSync(showPath(slug))) {
    const existing = fs.readdirSync(showsDir).filter((f) => f.endsWith('.json'));
    slug = existing.length ? existing[0].replace(/\.json$/, '') : 'my-show';
  }
  try { show = normalizeShow(JSON.parse(fs.readFileSync(showPath(slug), 'utf8'))); } catch { show = defaultShow('My show'); }
  writeSync();

  function writeSync() {
    fs.writeFileSync(showPath(slug) + '.tmp', JSON.stringify(show, null, 2));
    fs.renameSync(showPath(slug) + '.tmp', showPath(slug));
    fs.writeFileSync(currentFile, JSON.stringify({ show: slug }));
  }
  let saveTimer = null;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { writeSync(); } catch (err) { log(`Could not save show: ${err.message}`); } }, 300);
  }

  // ---------- Live state ----------
  const live = {
    layers: { bg: null, camera: null, video: null, graphics: [] },
    lyrics: { on: true, text: '', notes: '', presentation: null, group: null, index: null, at: 0 },
    blackout: false,
    test: false,
    master: show.settings.master,
    pp: { state: 'off', error: null },
    outputs: 0,
    controls: 0,
    time: null,
    devices: { video: [], audioout: [], at: 0 },
    displays: [],
    seq: 0,
    scene: null, // the last scene fired: { id, at }
  };

  // ---------- Network clients ----------
  const clients = new Set();
  function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
  function broadcast(msg, filter = () => true) { const s = JSON.stringify(msg); for (const c of clients) if (c.readyState === 1 && filter(c)) c.send(s); }
  let liveTimer = null;
  function liveChanged() {
    // Coalesce bursts (e.g. a trigger firing several things) into one message.
    if (liveTimer) return;
    liveTimer = setImmediate(() => { liveTimer = null; broadcast({ type: 'live', live }); saveLiveSoon(); });
  }

  // ---------- Recovery: remember what's on the wall, so a crash or restart brings it back ----------
  const liveFile = path.join(dataDir, 'live.json');
  let liveSaveTimer = null;
  function liveSnapshot() {
    return { slug, at: Date.now(), layers: live.layers, lyricsOn: live.lyrics.on, blackout: live.blackout, master: live.master };
  }
  function writeLiveSync() {
    fs.writeFileSync(liveFile + '.tmp', JSON.stringify(liveSnapshot()));
    fs.renameSync(liveFile + '.tmp', liveFile);
  }
  function saveLiveSoon() {
    if (liveSaveTimer) return;
    liveSaveTimer = setTimeout(() => { liveSaveTimer = null; try { writeLiveSync(); } catch (err) { log(`Could not save live state: ${err.message}`); } }, 300);
  }
  /**
   * Put back what was on the wall. Backgrounds, cameras, graphics, lyrics on/off, blackout and brightness
   * come back. A clip that plays once does not (restarting a walk-in video with sound mid-service is worse than
   * leaving it off), unless it loops. Old snapshots (over 12 hours) are ignored.
   */
  function restoreLive() {
    let snap;
    try { snap = JSON.parse(fs.readFileSync(liveFile, 'utf8')); } catch { return false; }
    if (!snap || snap.slug !== slug || !(Date.now() - snap.at < 12 * 3600_000)) return false;
    const ok = (l) => l && typeof l.cueId === 'string' && show.cues.some((c) => c.id === l.cueId);
    const take = (l) => { live.seq++; return { cueId: l.cueId, seq: live.seq, at: Date.now() }; };
    const L = snap.layers || {};
    for (const k of ['bg', 'camera']) if (ok(L[k])) live.layers[k] = take(L[k]);
    if (ok(L.video) && show.cues.find((c) => c.id === L.video.cueId)?.loop) live.layers.video = take(L.video);
    live.layers.graphics = (Array.isArray(L.graphics) ? L.graphics : []).filter(ok).map(take);
    if (typeof snap.lyricsOn === 'boolean') live.lyrics.on = snap.lyricsOn;
    if (typeof snap.blackout === 'boolean') live.blackout = snap.blackout;
    if (Number.isFinite(snap.master)) live.master = Math.min(1, Math.max(0, snap.master));
    live.restored = snap.at;
    log('Restored what was on the wall before the restart.');
    return true;
  }
  function showChanged(from = null) {
    rev++;
    saveSoon();
    broadcast({ type: 'show', show, rev, from, slug });
  }

  // ---------- Commands ----------
  const findCue = (id) => show.cues.find((c) => c.id === id);

  function take(layer, cue) {
    live.seq++;
    live.layers[layer] = { cueId: cue.id, seq: live.seq, at: Date.now() };
  }

  const commands = {
    fire(ref, { from } = {}) {
      const cue = typeof ref === 'object' && ref ? ref : resolveCue(show, ref);
      if (!cue) {
        // Companion's "fire/NAME" also works for a scene.
        const scene = typeof ref !== 'object' && resolveScene(show, ref);
        if (scene && !/^\d+$/.test(String(ref).trim())) return commands.scene(scene);
        throw new Error(`No cue called "${ref}"`);
      }
      const layer = cue.layer;
      if (layer === 'graphics') {
        const on = live.layers.graphics.some((g) => g.cueId === cue.id);
        if (on && from !== 'trigger') live.layers.graphics = live.layers.graphics.filter((g) => g.cueId !== cue.id);
        else if (!on) { live.seq++; live.layers.graphics.push({ cueId: cue.id, seq: live.seq, at: Date.now() }); }
      } else if (layer === 'camera') {
        const cur = live.layers.camera;
        if (cur?.cueId === cue.id && from !== 'trigger') live.layers.camera = null;
        else if (cur?.cueId !== cue.id) take(layer, cue);
      } else {
        const cur = live.layers[layer];
        // Re-firing a looping background does nothing; re-firing a clip restarts it.
        if (cur?.cueId === cue.id && cue.loop) return cue;
        take(layer, cue);
        if (layer === 'video') live.time = null;
      }
      liveChanged();
      return cue;
    },
    /**
     * Fire a scene: take the wall to that state in one step (one message to the output, so the fades start together).
     * Anything already showing that the scene wants stays as it is (a playing clip is not restarted).
     */
    scene(ref) {
      const scene = typeof ref === 'object' && ref ? ref : resolveScene(show, ref);
      if (!scene) throw new Error(`No scene called "${ref}"`);
      const cues = scene.cueIds.map(findCue).filter(Boolean);
      for (const l of ['bg', 'camera', 'video']) {
        const want = cues.filter((c) => c.layer === l).at(-1);
        if (want) { if (live.layers[l]?.cueId !== want.id) { take(l, want); if (l === 'video') live.time = null; } }
        else if (scene.clear.includes(l)) { live.layers[l] = null; if (l === 'video') live.time = null; }
      }
      const gfx = cues.filter((c) => c.layer === 'graphics');
      if (scene.clear.includes('graphics')) live.layers.graphics = live.layers.graphics.filter((g) => gfx.some((c) => c.id === g.cueId));
      for (const c of gfx) {
        if (!live.layers.graphics.some((g) => g.cueId === c.id)) { live.seq++; live.layers.graphics.push({ cueId: c.id, seq: live.seq, at: Date.now() }); }
      }
      if (scene.lyrics !== 'keep') live.lyrics.on = scene.lyrics === 'on';
      live.scene = { id: scene.id, at: Date.now() };
      liveChanged();
      return scene;
    },
    /** Save what's on the wall now as a new scene (it reproduces the wall exactly: empty layers get cleared). */
    saveScene(name) {
      const cueIds = [];
      for (const l of ['bg', 'camera', 'video']) if (live.layers[l]) cueIds.push(live.layers[l].cueId);
      for (const g of live.layers.graphics) cueIds.push(g.cueId);
      const n = (show.scenes?.length || 0) + 1;
      const scene = normalizeScene({
        name: (typeof name === 'string' && name.trim()) || `Scene ${n}`,
        cueIds,
        clear: ['bg', 'camera', 'video', 'graphics'],
        lyrics: live.lyrics.on ? 'on' : 'off',
      }, show.cues.map((c) => c.id));
      show.scenes = [...(show.scenes || []), scene];
      showChanged();
      return scene;
    },
    /** Turn a graphic on or off explicitly (Companion buttons). */
    graphic(ref, on) {
      const cue = resolveCue(show, ref);
      if (!cue || cue.layer !== 'graphics') throw new Error(`No graphic called "${ref}"`);
      const isOn = live.layers.graphics.some((g) => g.cueId === cue.id);
      const want = toggleVal(on, isOn); // 'on'/'off'/'true'/'false'/'1'/'0' from HTTP, booleans from OSC
      if (want !== isOn) commands.fire(cue);
      return want;
    },
    clear(layer = 'all') {
      const l = layer === 'all' ? 'all' : layerAlias(layer);
      if (!l) throw new Error(`No layer called "${layer}"`);
      if (l === 'all') {
        live.layers = { bg: null, camera: null, video: null, graphics: [] };
        live.time = null;
      } else if (l === 'lyrics') live.lyrics.on = false;
      else if (l === 'graphics') live.layers.graphics = [];
      else { live.layers[l] = null; if (l === 'video') live.time = null; }
      liveChanged();
    },
    next(layer, dir = 1) {
      const l = layerAlias(layer);
      if (!l || l === 'lyrics') throw new Error(`No layer called "${layer}"`);
      const list = show.cues.filter((c) => c.layer === l);
      if (!list.length) return null;
      const curId = l === 'graphics' ? live.layers.graphics.at(-1)?.cueId : live.layers[l]?.cueId;
      const i = list.findIndex((c) => c.id === curId);
      const n = list[(i + dir + list.length) % list.length];
      if (l === 'graphics') { live.layers.graphics = []; }
      return commands.fire(n);
    },
    blackout(v = 'toggle') { live.blackout = toggleVal(v, live.blackout); liveChanged(); return live.blackout; },
    lyrics(v = 'toggle') { live.lyrics.on = toggleVal(v, live.lyrics.on); liveChanged(); return live.lyrics.on; },
    test(v = 'toggle') { live.test = toggleVal(v, live.test); liveChanged(); return live.test; },
    master(v) {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new Error('master needs a number 0-1 (or 0-100)');
      live.master = Math.min(1, Math.max(0, n > 1 ? n / 100 : n));
      show.settings.master = live.master;
      saveSoon();
      liveChanged();
      return live.master;
    },
    opacity(layer, v) {
      const l = layerAlias(layer);
      if (!l || l === 'lyrics') { show.lyrics.opacity = clamp01(v); }
      else show.layers[l].opacity = clamp01(v);
      showChanged();
    },
    panic() {
      live.layers = { bg: null, camera: null, video: null, graphics: [] };
      live.blackout = false;
      live.test = false;
      live.time = null;
      liveChanged();
    },
  };
  const clamp01 = (v) => { let n = Number(v); if (!Number.isFinite(n)) n = 1; if (n > 1) n /= 100; return Math.min(1, Math.max(0, n)); };
  function toggleVal(v, cur) {
    if (v === 'toggle' || v === undefined || v === null || v === '') return !cur;
    if (typeof v === 'string') return ['1', 'on', 'true', 'yes'].includes(v.toLowerCase());
    return Boolean(v);
  }

  /** Run a command by name: used by the control page, HTTP, OSC and triggers. */
  function run(name, ...args) {
    const fn = commands[name];
    if (!fn) throw new Error(`Unknown command "${name}"`);
    return fn(...args);
  }

  // Remove stale live references when cues are deleted.
  function pruneLive() {
    for (const l of ['bg', 'camera', 'video']) if (live.layers[l] && !findCue(live.layers[l].cueId)) live.layers[l] = null;
    live.layers.graphics = live.layers.graphics.filter((g) => findCue(g.cueId));
  }

  // ---------- ProPresenter lyrics + triggers ----------
  const feed = opts.lyricsFeed || new LyricsFeed();
  let lastSlide = { group: null, presentation: null, text: '' };
  feed.on('status', (s) => { live.pp = s; liveChanged(); });
  feed.on('slide', (s) => {
    const prev = lastSlide;
    lastSlide = s;
    Object.assign(live.lyrics, { text: s.text, notes: s.notes, presentation: s.presentation, group: s.group, index: s.index, at: Date.now() });
    liveChanged();
    if (show.settings.followPP) runTriggers(prev, s);
  });

  function matches(t, value) {
    if (!value || !t.value) return false;
    const a = String(value).toLowerCase().trim();
    const b = t.value.toLowerCase().trim();
    if (t.match === 'is') return a === b;
    if (t.match === 'starts') return a.startsWith(b);
    return a.includes(b);
  }
  function runTriggers(prev, cur) {
    for (const t of show.triggers) {
      if (!t.enabled) continue;
      const now = cur[t.field];
      // Group and presentation triggers fire when you arrive (not on every slide inside the chorus).
      const changed = t.field === 'text' ? (cur.text !== prev.text || cur.index !== prev.index) : now !== prev[t.field];
      if (!changed || !matches(t, now)) continue;
      try {
        if (t.action === 'clear') commands.clear(t.layer);
        else if (t.action === 'scene') { if (t.sceneId) commands.scene(t.sceneId); }
        else if (t.cueId) commands.fire(t.cueId, { from: 'trigger' });
        const what = t.action === 'clear' ? `clear ${t.layer}` : t.action === 'scene' ? `scene ${show.scenes.find((k) => k.id === t.sceneId)?.name}` : findCue(t.cueId)?.name;
        log(`Trigger: ${t.field} "${now}" -> ${what}`);
      } catch (err) { log(`Trigger failed: ${err.message}`); }
    }
  }
  function applyLyricsSource() {
    if (show.lyrics.source === 'network' && show.lyrics.pp.host) feed.connect(show.lyrics.pp.host, show.lyrics.pp.port);
    else feed.connect(null);
  }
  if (opts.restore !== false) restoreLive();
  applyLyricsSource();

  // ---------- HTTP ----------
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '20mb' }));

  app.get('/', (req, res) => res.redirect('/control'));
  app.get('/control', (req, res) => res.sendFile(path.join(UI_DIR, 'control.html')));
  app.get('/output', (req, res) => res.sendFile(path.join(UI_DIR, 'output.html')));
  app.use('/ui', express.static(UI_DIR));
  app.use('/media', express.static(mediaDir, { acceptRanges: true, fallthrough: false }));

  app.get('/api/state', (req, res) => res.json({ show, live, rev, slug, info: info() }));
  app.get('/api/info', (req, res) => res.json(info()));

  app.put('/api/show', (req, res) => {
    const before = JSON.stringify(show.lyrics.pp) + show.lyrics.source;
    // Media is only added or removed through /api/media, so a page with an older list can't lose an upload.
    // Names can be edited, though.
    const names = new Map((Array.isArray(req.body.show?.media) ? req.body.show.media : []).map((m) => [m?.id, m?.name]));
    const media = show.media.map((m) => (typeof names.get(m.id) === 'string' && names.get(m.id).trim() ? { ...m, name: names.get(m.id) } : m));
    // A page that doesn't know about scenes (older build) keeps the server's scenes.
    const scenes = Array.isArray(req.body.show?.scenes) ? req.body.show.scenes : show.scenes;
    show = normalizeShow({ ...req.body.show, media, scenes });
    pruneLive();
    if (JSON.stringify(show.lyrics.pp) + show.lyrics.source !== before) applyLyricsSource();
    events.emit('settings', show.settings);
    showChanged(req.body.from || null);
    liveChanged();
    res.json({ ok: true, rev });
  });

  // Commands. GET works too, so a Companion "Generic HTTP" button can be a plain URL.
  const cmd = (fn) => (req, res) => {
    try {
      const out = fn(req);
      res.json({ ok: true, result: out && typeof out === 'object' && out.id ? { id: out.id, name: out.name } : out ?? null });
    } catch (err) {
      res.status(404).json({ ok: false, error: err.message });
    }
  };
  for (const method of ['get', 'post']) {
    app[method]('/api/fire/:ref', cmd((req) => run('fire', req.params.ref)));
    app[method]('/api/scene/:ref', cmd((req) => run('scene', req.params.ref)));
    app[method]('/api/graphic/:ref/:on', cmd((req) => run('graphic', req.params.ref, req.params.on)));
    app[method]('/api/clear', cmd(() => run('clear', 'all')));
    app[method]('/api/clear/:layer', cmd((req) => run('clear', req.params.layer)));
    app[method]('/api/next/:layer', cmd((req) => run('next', req.params.layer, 1)));
    app[method]('/api/prev/:layer', cmd((req) => run('next', req.params.layer, -1)));
    app[method]('/api/blackout', cmd(() => run('blackout', 'toggle')));
    app[method]('/api/blackout/:v', cmd((req) => run('blackout', req.params.v)));
    app[method]('/api/lyrics', cmd(() => run('lyrics', 'toggle')));
    app[method]('/api/lyrics/:v', cmd((req) => run('lyrics', req.params.v)));
    app[method]('/api/test', cmd(() => run('test', 'toggle')));
    app[method]('/api/test/:v', cmd((req) => run('test', req.params.v)));
    app[method]('/api/master/:v', cmd((req) => run('master', req.params.v)));
    app[method]('/api/panic', cmd(() => run('panic')));
  }

  // Media: upload (raw body, name in the query), delete.
  app.post('/api/media', async (req, res) => {
    const original = String(req.query.name || 'media').replace(/[/\\]/g, '_').slice(0, 180);
    const kind = mediaKind(original);
    if (!kind) return res.status(400).json({ ok: false, error: 'That file type is not supported. Use mp4/mov/webm video, png/jpg/gif/webp images, or mp3/wav audio.' });
    const ext = original.split('.').pop().toLowerCase();
    const base = original.slice(0, -(ext.length + 1)).replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'media';
    let file = `${base}.${ext}`;
    for (let i = 2; fs.existsSync(path.join(mediaDir, file)); i++) file = `${base} ${i}.${ext}`;
    const dest = path.join(mediaDir, file);
    try {
      await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(dest);
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });
      const size = (await fsp.stat(dest)).size;
      const m = { id: newId('m_'), name: base, file, kind, size };
      show.media.push(m);
      show = normalizeShow(show);
      showChanged();
      res.json({ ok: true, media: m });
    } catch (err) {
      fsp.unlink(dest).catch(() => {});
      res.status(500).json({ ok: false, error: err.message });
    }
  });
  app.delete('/api/media/:id', async (req, res) => {
    const m = show.media.find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ ok: false, error: 'Not found' });
    show.media = show.media.filter((x) => x.id !== m.id);
    const usedElsewhere = await mediaUsedByOtherShows(m.file);
    if (!usedElsewhere) await fsp.unlink(path.join(mediaDir, m.file)).catch(() => {});
    showChanged();
    res.json({ ok: true });
  });
  async function mediaUsedByOtherShows(file) {
    for (const f of await fsp.readdir(showsDir)) {
      if (!f.endsWith('.json') || f === `${slug}.json`) continue;
      try { if (JSON.parse(await fsp.readFile(path.join(showsDir, f), 'utf8')).media?.some((m) => m.file === file)) return true; } catch { /* skip */ }
    }
    return false;
  }

  // Shows: list, new, open, rename, delete.
  app.get('/api/shows', async (req, res) => {
    const list = [];
    for (const f of await fsp.readdir(showsDir)) {
      if (!f.endsWith('.json')) continue;
      try {
        const s = JSON.parse(await fsp.readFile(path.join(showsDir, f), 'utf8'));
        const st = await fsp.stat(path.join(showsDir, f));
        list.push({ slug: f.replace(/\.json$/, ''), name: s.name || f, modified: st.mtimeMs, cues: s.cues?.length || 0 });
      } catch { /* skip broken */ }
    }
    res.json({ current: slug, shows: list.sort((a, b) => b.modified - a.modified) });
  });
  app.post('/api/shows', (req, res) => {
    const name = String(req.body.name || 'New show').slice(0, 80);
    let s = slugify(name);
    for (let i = 2; fs.existsSync(showPath(s)); i++) s = `${slugify(name)}-${i}`;
    writeSync();
    const fresh = req.body.copy ? normalizeShow({ ...JSON.parse(JSON.stringify(show)), name }) : normalizeShow({ ...defaultShow(name), screens: show.screens, canvas: show.canvas, lyrics: show.lyrics, settings: show.settings });
    slug = s;
    show = fresh;
    live.layers = { bg: null, camera: null, video: null, graphics: [] };
    writeSync();
    applyLyricsSource();
    showChanged();
    liveChanged();
    res.json({ ok: true, slug });
  });
  app.post('/api/shows/open', (req, res) => {
    const s = String(req.body.slug || '');
    if (!/^[\w-]+$/.test(s) || !fs.existsSync(showPath(s))) return res.status(404).json({ ok: false, error: 'Show not found' });
    writeSync();
    try { show = normalizeShow(JSON.parse(fs.readFileSync(showPath(s), 'utf8'))); } catch (err) { return res.status(500).json({ ok: false, error: `Could not read that show: ${err.message}` }); }
    slug = s;
    live.layers = { bg: null, camera: null, video: null, graphics: [] };
    writeSync();
    applyLyricsSource();
    events.emit('settings', show.settings);
    showChanged();
    liveChanged();
    res.json({ ok: true });
  });
  app.delete('/api/shows/:slug', async (req, res) => {
    const s = req.params.slug;
    if (s === slug) return res.status(400).json({ ok: false, error: 'Open another show before deleting this one.' });
    if (!/^[\w-]+$/.test(s)) return res.status(400).json({ ok: false });
    await fsp.unlink(showPath(s)).catch(() => {});
    res.json({ ok: true });
  });

  // Export / import a show file (media files stay in the media folder).
  app.get('/api/show/export', (req, res) => {
    res.set('Content-Disposition', `attachment; filename="${slug}.wavswall.json"`);
    res.json(show);
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ ok: false, error: err.message });
  });

  function info() {
    const ips = lanAddresses();
    return { port: server.address()?.port || opts.port, oscPort: opts.oscPort ?? 7000, ips, host: os.hostname(), dataDir, mediaDir, app: opts.appInfo || null, electron: Boolean(opts.electron) };
  }

  // ---------- WebSocket ----------
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2 * 1024 * 1024 });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://x');
    ws.role = url.searchParams.get('role') === 'output' ? 'output' : 'control';
    ws.isMain = url.searchParams.get('main') === '1';
    clients.add(ws);
    countClients();
    send(ws, { type: 'hello', show, live, rev, slug, info: info() });
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      try { onClientMessage(ws, m); } catch (err) { send(ws, { type: 'error', error: err.message, reqId: m.reqId }); }
    });
    ws.on('close', () => { clients.delete(ws); countClients(); });
  });
  function countClients() {
    live.outputs = [...clients].filter((c) => c.role === 'output').length;
    live.controls = [...clients].filter((c) => c.role === 'control').length;
    liveChanged();
  }

  function onClientMessage(ws, m) {
    if (m.type === 'cmd') {
      const result = run(m.name, ...(Array.isArray(m.args) ? m.args : []));
      send(ws, { type: 'ok', reqId: m.reqId, result: result && result.id ? result.id : result ?? null });
      return;
    }
    if (ws.role !== 'output') return;
    // Only the main output window reports what happened (time, clip ended, devices).
    if (m.type === 'time' && ws.isMain) {
      live.time = { cueId: m.cueId, seq: m.seq, t: Number(m.t) || 0, d: Number(m.d) || 0, at: Date.now() };
      broadcast({ type: 'time', time: live.time }, (c) => c.role === 'control');
    } else if (m.type === 'ended' && ws.isMain) {
      const cur = live.layers[m.layer];
      if (!cur || cur.seq !== m.seq) return;
      const cue = findCue(cur.cueId);
      if (!cue) return;
      if (cue.end === 'clear') { live.layers[m.layer] = null; if (m.layer === 'video') live.time = null; liveChanged(); }
      else if (cue.end === 'next') commands.next(m.layer, 1);
    } else if (m.type === 'devices') {
      const clean = (list) => (Array.isArray(list) ? list.slice(0, 50).map((d) => ({ id: String(d.id || '').slice(0, 300), label: String(d.label || '').slice(0, 200) })) : []);
      live.devices = { video: clean(m.video), audioout: clean(m.audioout), at: Date.now() };
      liveChanged();
    }
  }

  // Ask the output window to look for capture devices / audio outputs again.
  function scanDevices() { broadcast({ type: 'scan-devices' }, (c) => c.role === 'output'); }
  app.post('/api/devices/scan', (req, res) => { scanDevices(); res.json({ ok: true }); });

  // Electron supplies the list of displays and moves the output window.
  app.get('/api/displays', (req, res) => res.json({ displays: opts.getDisplays ? opts.getDisplays() : [] }));
  app.post('/api/output/identify', (req, res) => { events.emit('identify'); broadcast({ type: 'identify' }, (c) => c.role === 'output'); res.json({ ok: true }); });
  app.post('/api/output/reload', (req, res) => { broadcast({ type: 'reload' }, (c) => c.role === 'output'); events.emit('reload-output'); res.json({ ok: true }); });

  // ---------- OSC ----------
  let osc = null;
  function onOsc({ address, args }) {
    const parts = address.split('/').filter(Boolean);
    if (parts[0] === 'wall' || parts[0] === 'wavs') parts.shift();
    const [name, ...rest] = parts;
    const pathArg = rest.length ? decodeURIComponent(rest.join('/')) : undefined;
    const a0 = args[0];
    const flag = a0 === undefined || a0 === null ? 'toggle' : a0 === true || Number(a0) >= 1 || a0 === 'on' ? 'on' : 'off';
    switch ((name || '').toLowerCase()) {
      case 'fire': case 'cue': case 'go': run('fire', pathArg ?? a0); break;
      case 'scene': run('scene', pathArg ?? a0); break;
      case 'graphic': run('graphic', pathArg ?? a0, pathArg !== undefined ? (a0 === undefined ? 'toggle' : flag === 'on') : 'toggle'); break;
      case 'clear': run('clear', pathArg ?? a0 ?? 'all'); break;
      case 'next': run('next', pathArg ?? a0, 1); break;
      case 'prev': case 'previous': run('next', pathArg ?? a0, -1); break;
      case 'blackout': run('blackout', flag === 'toggle' ? 'toggle' : flag === 'on'); break;
      case 'lyrics': run('lyrics', flag === 'toggle' ? 'toggle' : flag === 'on'); break;
      case 'test': run('test', flag === 'toggle' ? 'toggle' : flag === 'on'); break;
      case 'master': run('master', a0 ?? pathArg); break;
      case 'panic': run('panic'); break;
      default: log(`OSC: don't know ${address}`);
    }
  }

  return {
    app, server, events, commands, run, feed,
    get show() { return show; },
    get live() { return live; },
    get dataDir() { return dataDir; },
    displaysChanged() { liveChanged(); broadcast({ type: 'displays' }, (c) => c.role === 'control'); },
    async start() {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(opts.port ?? 7300, opts.host ?? '0.0.0.0', resolve);
      });
      if (opts.oscPort !== false) osc = startOscServer(opts.oscPort ?? 7000, onOsc, log);
      log(`Control: http://localhost:${server.address().port}/control   Output: /output   OSC: udp ${opts.oscPort ?? 7000}`);
      return server.address().port;
    },
    async stop() {
      clearTimeout(saveTimer);
      clearTimeout(liveSaveTimer);
      try { writeSync(); } catch { /* ignore */ }
      try { writeLiveSync(); } catch { /* ignore */ }
      feed.stop();
      osc?.close();
      for (const c of clients) c.terminate();
      await new Promise((r) => server.close(r));
    },
    onOsc,
  };
}

export { LAYERS, LAYER_IDS, L };
