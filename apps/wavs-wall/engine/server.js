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
import { LAYERS, defaultShow, mediaKind, newId, normalizeShow, resolveCue, resolveScene, resolveLayer, normalizeScene, playableScenes } from './show.js';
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

/**
 * True for a request a browser made on behalf of a page from another site. Browsers send Sec-Fetch-Site
 * (even for <img> loads, which carry no Origin) and Origin on fetch/WebSocket; Companion and curl send neither.
 */
export function crossSite(req) {
  const h = req.headers || {};
  const site = h['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return true;
  const origin = h.origin;
  if (!origin) return false;
  if (origin === 'null') return true;
  try { return new URL(origin).host !== h.host; } catch { return true; }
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
  const backupDir = path.join(dataDir, 'show-backups');
  const lastBackup = new Map();
  let showProblem = null;
  if (fs.existsSync(showPath(slug))) {
    try { show = normalizeShow(JSON.parse(fs.readFileSync(showPath(slug), 'utf8'))); } catch (err) {
      // Never write over a show we couldn't read: keep it aside and say so on the control page.
      const kept = `${slug}.json.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      try { fs.renameSync(showPath(slug), path.join(showsDir, kept)); } catch { /* keep going */ }
      showProblem = `The show file ${slug}.json couldn't be read (${err.message}). It was kept as ${kept} and an empty show was opened. Open a backup from the shows list, or ask for help.`;
      log(showProblem);
    }
  }
  if (!show) show = defaultShow('My show');
  writeSync();

  /** Write a file so a crash or power cut leaves the old or the new copy, never half of one. */
  function writeFileSafe(file, text) {
    const fd = fs.openSync(file + '.tmp', 'w');
    try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(file + '.tmp', file);
  }
  // Rolling backups: show-backups/<slug>-<time>.json, the newest 10 per show, at most one a minute.
  function backupShow() {
    try {
      if (!fs.existsSync(showPath(slug)) || Date.now() - (lastBackup.get(slug) || 0) < 60_000) return;
      lastBackup.set(slug, Date.now());
      fs.mkdirSync(backupDir, { recursive: true });
      fs.copyFileSync(showPath(slug), path.join(backupDir, `${slug}-${Date.now()}.json`));
      const mine = fs.readdirSync(backupDir).filter((f) => f.startsWith(`${slug}-`) && /^\d+\.json$/.test(f.slice(slug.length + 1))).sort();
      for (const f of mine.slice(0, -10)) fs.unlinkSync(path.join(backupDir, f));
    } catch (err) { log(`Could not back up the show: ${err.message}`); }
  }
  function writeSync() {
    backupShow();
    writeFileSafe(showPath(slug), JSON.stringify(show, null, 2));
    writeFileSafe(currentFile, JSON.stringify({ show: slug }));
  }
  let saveTimer = null;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 300);
  }
  /** Save now; tell the control page if saving fails (disk full, permissions) and when it works again. */
  function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    try {
      writeSync();
      if (live?.saveError) { live.saveError = null; liveChanged(); }
    } catch (err) {
      log(`Could not save show: ${err.message}`);
      if (live && live.saveError !== err.message) { live.saveError = `Saving failed: ${err.message}. Changes are kept in memory until saving works again. Check free disk space.`; liveChanged(); }
    }
  }

  // ---------- Live state ----------
  const live = {
    layers: {}, // per layer id: { cueId, seq, at } or null; a 'stack' layer holds a list. Filled by emptyLayers().
    lyrics: { on: true, text: '', notes: '', presentation: null, group: null, index: null, at: 0 },
    blackout: false,
    test: false,
    master: show.settings.master,
    pp: { state: 'off', error: null },
    outputs: 0,
    controls: 0,
    time: null, // the clip being timed: { layer, cueId, seq, t, d, at }
    devices: { video: [], audioout: [], at: 0 },
    displays: [],
    seq: 0,
    scene: null, // the last scene fired: { id, at }
    saveError: null, // string while saving the show fails
    mediaError: null, // { layer, cueId, error, at }: the output couldn't play that cue
    showProblem, // string: the show file couldn't be read at startup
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
    return { slug, at: Date.now(), layers: live.layers, lyricsOn: live.lyrics.on, blackout: live.blackout, master: live.master, scene: live.scene };
  }
  function writeLiveSync() {
    writeFileSafe(liveFile, JSON.stringify(liveSnapshot()));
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
    const ok = (e) => e && typeof e.cueId === 'string' && findCue(e.cueId);
    const again = (e) => { live.seq++; return { cueId: e.cueId, seq: live.seq, at: Date.now() }; };
    const L = snap.layers || {};
    for (const l of show.layers) {
      const v = L[l.id];
      if (l.mode === 'stack') live.layers[l.id] = (Array.isArray(v) ? v : v ? [v] : []).filter(ok).filter((e) => !playsOnce(findCue(e.cueId))).map(again);
      else {
        const e = Array.isArray(v) ? v.at(-1) : v;
        if (ok(e) && !playsOnce(findCue(e.cueId))) live.layers[l.id] = again(e);
      }
    }
    if (typeof snap.lyricsOn === 'boolean') live.lyrics.on = snap.lyricsOn;
    if (typeof snap.blackout === 'boolean') live.blackout = snap.blackout;
    if (Number.isFinite(snap.master)) live.master = Math.min(1, Math.max(0, snap.master));
    if (snap.scene && typeof snap.scene.id === 'string') live.scene = snap.scene;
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
  const layerById = (id) => show.layers.find((l) => l.id === id);
  /** A clip that plays once (with sound, usually): not brought back after a restart, restarts when fired again. */
  function playsOnce(cue) {
    if (!cue || cue.loop || cue.kind === 'camera') return false;
    const m = cue.kind === 'media' ? show.media.find((x) => x.id === cue.mediaId) : null;
    return !(m && m.kind === 'image');
  }
  function emptyLayers() {
    live.mediaError = null; // a cleared wall has no playback problem left
    const o = {};
    for (const l of show.layers) o[l.id] = l.mode === 'stack' ? [] : null;
    return o;
  }
  live.layers = emptyLayers();
  function entry(cue) { live.seq++; return { cueId: cue.id, seq: live.seq, at: Date.now() }; }
  function stopTime(layerId) { if (live.time && live.time.layer === layerId) live.time = null; }
  /** A paused entry that is asked for again (cue re-fired, scene) plays on from where it was paused. */
  function resumeIfPaused(e) {
    if (!e || typeof e.paused !== 'number') return;
    const speed = findCue(e.cueId)?.fx?.speed || 1;
    const now = Date.now();
    e.at = now - (e.paused * 1000) / speed; delete e.paused;
    if (live.time && live.time.seq === e.seq) live.time.at = now;
  }
  /** Every live entry (single and stack layers). */
  function liveEntryList() { return Object.values(live.layers).flatMap((v) => (Array.isArray(v) ? v : v ? [v] : [])); }
  /** Media ids that are on the wall right now. */
  function liveMediaIds() {
    const ids = new Set();
    for (const e of liveEntryList()) { const c = findCue(e.cueId); if (c?.kind === 'media' && c.mediaId) ids.add(c.mediaId); }
    return ids;
  }
  function clearLayer(id) {
    const l = layerById(id);
    if (!l) return;
    if (live.mediaError?.layer === id) live.mediaError = null;
    live.layers[id] = l.mode === 'stack' ? [] : null;
    stopTime(id);
  }
  /** Which layer a command means: an explicit one (id, name, number) or the cue's own. */
  function layerFor(cue, layerRef) {
    if (layerRef === undefined || layerRef === null || layerRef === '') return cue.layer;
    const id = resolveLayer(show, layerRef);
    if (!id || id === 'lyrics' || id === 'all') throw new Error(`No layer called "${layerRef}"`);
    return id;
  }
  /** Put a cue on a layer. A stack layer adds it (or, if it's already on and toggle is set, takes it off). */
  function put(layerId, cue, { toggle = false } = {}) {
    const l = layerById(layerId);
    if (live.mediaError?.layer === layerId) live.mediaError = null;
    if (l.mode === 'stack') {
      const list = live.layers[layerId] || (live.layers[layerId] = []);
      const on = list.some((e) => e.cueId === cue.id);
      if (on && toggle) live.layers[layerId] = list.filter((e) => e.cueId !== cue.id);
      else if (!on) list.push(entry(cue));
      else resumeIfPaused(list.find((e) => e.cueId === cue.id));
      return;
    }
    const cur = live.layers[layerId];
    // Firing what's already showing: a loop, picture or camera stays as it is; a play-once clip restarts.
    if (cur?.cueId === cue.id && !playsOnce(cue)) { resumeIfPaused(cur); return; }
    live.layers[layerId] = entry(cue);
    stopTime(layerId);
  }

  const commands = {
    /** Fire a cue on its layer (or on another one: fire(ref, { layer })). On a stack layer it's an on/off switch. */
    fire(ref, { from, layer } = {}) {
      // An object must be one of this show's cues (a client can't put a made-up cue on the wall).
      const cue = typeof ref === 'object' && ref ? findCue(ref.id) : resolveCue(show, ref);
      if (!cue) {
        // Companion's "fire/NAME" also works for a scene.
        const scene = typeof ref !== 'object' && resolveScene(show, ref);
        if (scene && !/^\d+$/.test(String(ref).trim())) return commands.scene(scene);
        throw new Error(`No cue called "${ref}"`);
      }
      put(layerFor(cue, layer), cue, { toggle: from !== 'trigger' });
      liveChanged();
      return cue;
    },
    /**
     * Fire a scene: take the wall to that state in one step (one message to the output, so the fades start together).
     * Anything already showing that the scene wants stays as it is (a playing clip is not restarted).
     */
    scene(ref) {
      const scene = typeof ref === 'object' && ref ? ref : resolveScene(show, ref);
      if (!scene || scene.kind === 'header') throw new Error(`No scene called "${ref}"`);
      for (const l of show.layers) {
        if (!(l.id in scene.set)) continue;
        const v = scene.set[l.id];
        if (v === null) { clearLayer(l.id); continue; }
        if (l.mode === 'stack') {
          const want = v.on.map(findCue).filter(Boolean);
          let list = live.layers[l.id] || [];
          if (v.only) list = list.filter((e) => want.some((c) => c.id === e.cueId));
          for (const c of want) {
            const e = list.find((x) => x.cueId === c.id);
            if (e) resumeIfPaused(e); else list.push(entry(c));
          }
          live.layers[l.id] = list;
        } else {
          const c = findCue(v);
          if (c && live.layers[l.id]?.cueId !== c.id) { live.layers[l.id] = entry(c); stopTime(l.id); }
          else if (c) resumeIfPaused(live.layers[l.id]);
        }
      }
      if (scene.lyrics !== 'keep') live.lyrics.on = scene.lyrics === 'on';
      live.scene = { id: scene.id, at: Date.now(), index: playableScenes(show).findIndex((k) => k.id === scene.id) };
      liveChanged();
      return scene;
    },
    /** Next / previous scene in the service list (from the last one fired). */
    go(dir = 1) {
      const d = dir === 'prev' || dir === 'previous' || Number(dir) < 0 ? -1 : 1;
      const list = playableScenes(show);
      if (!list.length) throw new Error('The service list has no scenes yet');
      const i = list.findIndex((k) => k.id === live.scene?.id);
      const was = live.scene?.index;
      let n;
      if (i >= 0) n = Math.min(list.length - 1, Math.max(0, i + d));
      // The current scene was deleted mid-service: carry on from where it was, not from the top.
      else if (Number.isInteger(was)) n = Math.min(list.length - 1, Math.max(0, d > 0 ? was : was - 1));
      else n = d > 0 ? 0 : list.length - 1;
      return commands.scene(list[n]);
    },
    /** Save what's on the wall now as a new scene at the end of the service (it reproduces the wall exactly). */
    saveScene(name) {
      const set = {};
      for (const l of show.layers) {
        const v = live.layers[l.id];
        if (l.mode === 'stack') set[l.id] = (v || []).length ? { on: v.map((e) => e.cueId), only: true } : null;
        else set[l.id] = v ? v.cueId : null;
      }
      const n = playableScenes(show).length + 1;
      const scene = normalizeScene({
        name: (typeof name === 'string' && name.trim()) || `Scene ${n}`,
        set,
        lyrics: live.lyrics.on ? 'on' : 'off',
      }, show.cues, show.layers);
      show.scenes = [...(show.scenes || []), scene];
      showChanged();
      return scene;
    },
    /** Turn a cue on or off explicitly (Companion buttons). Named for the 0.1 Graphics row; works on any layer. */
    graphic(ref, on, layer) {
      const cue = resolveCue(show, ref);
      if (!cue) throw new Error(`No cue called "${ref}"`);
      const id = layerFor(cue, layer);
      const v = live.layers[id];
      const isOn = Array.isArray(v) ? v.some((e) => e.cueId === cue.id) : v?.cueId === cue.id;
      const want = toggleVal(on, isOn); // 'on'/'off'/'true'/'false'/'1'/'0' from HTTP, booleans from OSC
      if (want && !isOn) put(id, cue);
      else if (!want && isOn) {
        if (Array.isArray(v)) live.layers[id] = v.filter((e) => e.cueId !== cue.id);
        else clearLayer(id);
      }
      liveChanged();
      return want;
    },
    clear(layer = 'all') {
      const l = layer === 'all' ? 'all' : resolveLayer(show, layer);
      if (!l) throw new Error(`No layer called "${layer}"`);
      if (l === 'all') { live.layers = emptyLayers(); live.time = null; }
      else if (l === 'lyrics') live.lyrics.on = false;
      else clearLayer(l);
      liveChanged();
    },
    /** Next / previous cue on one layer. With no layer: next / previous scene in the service list. */
    next(layer, dir = 1) {
      if (layer === undefined || layer === null || layer === '') return commands.go(dir);
      const l = resolveLayer(show, layer);
      if (!l || l === 'lyrics' || l === 'all') throw new Error(`No layer called "${layer}"`);
      const list = show.cues.filter((c) => c.layer === l);
      if (!list.length) return null;
      const v = live.layers[l];
      const curId = Array.isArray(v) ? v.at(-1)?.cueId : v?.cueId;
      const i = list.findIndex((c) => c.id === curId);
      const n = list[(i + dir + list.length) % list.length];
      if (Array.isArray(v)) live.layers[l] = [];
      put(l, n);
      liveChanged();
      return n;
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
      const l = resolveLayer(show, layer);
      if (!l || l === 'lyrics' || l === 'all') { show.lyrics.opacity = clamp01(v); }
      else layerById(l).opacity = clamp01(v);
      showChanged();
    },
    /**
     * Pause or play clips (like ProPresenter's transport). on: true = pause, false = play, 'toggle'.
     * Layer: a layer ref; default the timed clip's layer, else every layer playing a video or audio clip.
     * A paused entry carries paused = its position in seconds; play moves entry.at so elapsed time stays right.
     */
    pause(layer, on = 'toggle') {
      const isClip = (e) => { const c = e && findCue(e.cueId); const m = c?.kind === 'media' ? show.media.find((x) => x.id === c.mediaId) : null; return Boolean(m && m.kind !== 'image'); };
      const entries = (id) => { const v = live.layers[id]; return (Array.isArray(v) ? v : v ? [v] : []).filter(isClip); };
      let ids;
      let held = null; // a timed clip that has reached its end and holds its last frame: no-layer pause leaves it alone
      if (layer !== undefined && layer !== null && layer !== '') {
        const id = resolveLayer(show, layer);
        if (!id || id === 'lyrics' || id === 'all') throw new Error(`No layer called "${layer}"`);
        ids = [id];
      } else {
        // The timed clip's layer, unless that clip has already reached its end and is holding its last frame.
        const tm = live.time;
        const timedEntry = tm?.layer ? entries(tm.layer).find((e) => e.seq === tm.seq) : null;
        const speed = timedEntry ? findCue(timedEntry.cueId)?.fx?.speed || 1 : 1;
        const finished = timedEntry && typeof timedEntry.paused !== 'number' && tm.d > 0 && tm.t + (Date.now() - tm.at) / 1000 * speed >= tm.d - 0.1;
        if (finished) held = timedEntry;
        ids = timedEntry && !finished ? [tm.layer] : show.layers.map((l) => l.id).filter((id) => entries(id).some((e) => e !== held));
      }
      const all = ids.flatMap(entries).filter((e) => e !== held);
      if (!all.length) throw new Error('No clip is playing');
      const want = on === 'toggle' ? !all.some((e) => typeof e.paused === 'number') : toggleVal(on, false);
      const now = Date.now();
      for (const e of all) {
        const speed = findCue(e.cueId)?.fx?.speed || 1;
        if (want && typeof e.paused !== 'number') {
          const t = live.time && live.time.seq === e.seq ? live.time.t + (now - live.time.at) / 1000 * speed : (now - e.at) / 1000 * speed;
          e.paused = Math.max(0, Math.round(t * 1000) / 1000);
          if (live.time && live.time.seq === e.seq) { live.time.t = e.paused; live.time.at = now; }
        } else if (!want && typeof e.paused === 'number') {
          e.at = now - (e.paused * 1000) / speed;
          delete e.paused;
          if (live.time && live.time.seq === e.seq) live.time.at = now;
        }
      }
      liveChanged();
      return { paused: want, layers: ids };
    },
    play(layer) { return commands.pause(layer, false); },
    playpause(layer) { return commands.pause(layer, 'toggle'); },
    panic() {
      live.layers = emptyLayers();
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
    // Layers can be added, removed or switched between single and stack; cues can be deleted.
    const next = {};
    for (const l of show.layers) {
      const v = live.layers[l.id];
      const list = (Array.isArray(v) ? v : v ? [v] : []).filter((e) => findCue(e.cueId));
      next[l.id] = l.mode === 'stack' ? list : list.at(-1) || null;
    }
    live.layers = next;
    if (live.time && !show.layers.some((l) => l.id === live.time.layer)) live.time = null;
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
  // A web page on another site (in any browser on the network, or on this Mac) must not be able to drive the wall.
  // Companion, curl and our own pages are allowed; only cross-site browser requests are refused.
  app.use((req, res, next) => (crossSite(req) ? res.status(403).json({ ok: false, error: 'Requests from other websites are not allowed.' }) : next()));
  app.use(express.json({ limit: '20mb' }));

  app.get('/', (req, res) => res.redirect('/control'));
  app.get('/control', (req, res) => res.sendFile(path.join(UI_DIR, 'control.html')));
  app.get('/output', (req, res) => res.sendFile(path.join(UI_DIR, 'output.html')));
  app.use('/ui', express.static(UI_DIR));
  app.use('/media', express.static(mediaDir, { acceptRanges: true, fallthrough: false }));

  app.get('/api/state', (req, res) => res.json({ show, live, rev, slug, info: info() }));
  app.get('/api/info', (req, res) => res.json(info()));

  app.put('/api/show', (req, res) => {
    // Only a whole show replaces the open one: an empty or partial body would wipe it.
    const b = req.body?.show;
    if (!b || typeof b !== 'object' || Array.isArray(b) || !Array.isArray(b.cues) || !Array.isArray(b.screens)) {
      return res.status(400).json({ ok: false, error: 'Not a whole show: nothing was changed.' });
    }
    // A page still showing the previous show must not save over the one just opened.
    if (typeof req.body.slug === 'string' && req.body.slug !== slug) {
      return res.status(409).json({ ok: false, error: 'Another show was opened. Reload this page.' });
    }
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
    app[method]('/api/next', cmd(() => run('go', 1)));
    app[method]('/api/prev', cmd(() => run('go', -1)));
    app[method]('/api/fire/:ref/:layer', cmd((req) => run('fire', req.params.ref, { layer: req.params.layer })));
    app[method]('/api/blackout', cmd(() => run('blackout', 'toggle')));
    app[method]('/api/blackout/:v', cmd((req) => run('blackout', req.params.v)));
    app[method]('/api/lyrics', cmd(() => run('lyrics', 'toggle')));
    app[method]('/api/lyrics/:v', cmd((req) => run('lyrics', req.params.v)));
    app[method]('/api/test', cmd(() => run('test', 'toggle')));
    app[method]('/api/test/:v', cmd((req) => run('test', req.params.v)));
    app[method]('/api/master/:v', cmd((req) => run('master', req.params.v)));
    app[method]('/api/panic', cmd(() => run('panic')));
    app[method]('/api/pause', cmd(() => run('pause', undefined, true)));
    app[method]('/api/pause/:layer', cmd((req) => run('pause', req.params.layer, true)));
    app[method]('/api/play', cmd(() => run('play')));
    app[method]('/api/play/:layer', cmd((req) => run('play', req.params.layer)));
    app[method]('/api/playpause', cmd(() => run('playpause')));
    app[method]('/api/playpause/:layer', cmd((req) => run('playpause', req.params.layer)));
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
      // Never let an upload fill the disk: shows and logs must still be able to save.
      const MIN_FREE = 2 * 1024 ** 3;
      const free = async () => { try { const s = await fsp.statfs(mediaDir); return s.bavail * s.bsize; } catch { return Infinity; } };
      const declared = Number(req.headers['content-length']) || 0;
      if ((await free()) - declared < MIN_FREE) throw Object.assign(new Error('Not enough free disk space for this file (2 GB must stay free).'), { status: 507 });
      await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(dest);
        let n = 0;
        req.on('data', async (chunk) => {
          n += chunk.length;
          if (n % (256 * 1024 ** 2) < chunk.length && (await free()) < MIN_FREE) {
            req.unpipe(ws); ws.destroy(); req.destroy();
            reject(Object.assign(new Error('The disk is almost full: the upload was stopped (2 GB must stay free).'), { status: 507 }));
          }
        });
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
      if (!res.headersSent) res.status(err.status || 500).json({ ok: false, error: err.message });
    }
  });
  app.delete('/api/media/:id', async (req, res) => {
    const m = show.media.find((x) => x.id === req.params.id);
    if (!m) return res.status(404).json({ ok: false, error: 'Not found' });
    if (liveMediaIds().has(m.id)) return res.status(409).json({ ok: false, error: `"${m.name || m.file}" is on the wall now. Clear it first.`, live: true });
    // Removing media from a show keeps the file in the library (DELETE /api/library/:file deletes files).
    show.media = show.media.filter((x) => x.id !== m.id);
    showChanged();
    res.json({ ok: true });
  });
  // Check show: what to fix before the service (missing files, empty scenes, lyrics or output not ready).
  app.get('/api/check', async (req, res) => {
    const problems = [];
    const add = (level, kind, text, extra = {}) => problems.push({ level, kind, text, ...extra });
    const layerNo = (id) => show.layers.findIndex((l) => l.id === id) + 1;
    const mediaById = new Map(show.media.map((m) => [m.id, m]));
    const missingFile = new Set();
    for (const m of show.media) if (!fs.existsSync(path.join(mediaDir, m.file))) missingFile.add(m.id);
    const badCue = new Map(); // cue id -> reason
    for (const c of show.cues) {
      if (c.kind !== 'media') continue;
      const m = mediaById.get(c.mediaId);
      if (!m) badCue.set(c.id, 'its media was removed from the show');
      else if (missingFile.has(m.id)) badCue.set(c.id, `the file ${m.file} is missing`);
    }
    for (const c of show.cues) if (badCue.has(c.id)) add('error', 'cue', `Cue "${c.name}" on layer ${layerNo(c.layer)} can't play: ${badCue.get(c.id)}.`, { cueId: c.id });
    const usesLyrics = show.lyrics.source !== 'off';
    let wantsLyrics = false;
    for (const k of playableScenes(show)) {
      const used = Object.entries(k.set || {});
      if (k.lyrics === 'on') wantsLyrics = true;
      if (!used.length && k.lyrics === 'keep') add('warn', 'scene', `Scene "${k.name}" changes nothing on the wall.`, { sceneId: k.id });
      for (const [lid, v] of used) {
        for (const id of v === null ? [] : typeof v === 'string' ? [v] : v.on || []) {
          if (badCue.has(id)) add('error', 'scene', `Scene "${k.name}" uses cue "${findCue(id)?.name || id}", which can't play.`, { sceneId: k.id, cueId: id, layer: lid });
        }
      }
    }
    if (!playableScenes(show).length) add('warn', 'show', 'The service list has no scenes yet.');
    if (wantsLyrics && !usesLyrics) add('warn', 'lyrics', 'Some scenes turn lyrics on, but the lyrics source is Off (Lyrics page).');
    if (usesLyrics && live.pp?.state !== 'online') add('error', 'lyrics', `Lyrics are set to come from ProPresenter, but it is not connected${live.pp?.error ? ` (${live.pp.error})` : ''}.`);
    if (!live.outputs) add('error', 'output', 'No output window is open: nothing reaches the wall.');
    if (live.saveError) add('error', 'save', live.saveError);
    try {
      const st = await fsp.statfs(dataDir);
      const gb = (st.bavail * st.bsize) / 1024 ** 3;
      if (gb < 5) add(gb < 2 ? 'error' : 'warn', 'disk', `Only ${gb.toFixed(1)} GB free on this Mac.`);
    } catch { /* not available */ }
    res.json({ ok: !problems.some((p) => p.level === 'error'), problems, at: Date.now() });
  });

  // Media library: every media file in the data folder, whatever show is open. Files are shared by all shows;
  // a show lists the ones it uses in show.media.
  app.get('/api/library', async (req, res) => {
    const byFile = new Map();
    for (const f of await fsp.readdir(mediaDir)) {
      if (f.startsWith('.') || !mediaKind(f)) continue;
      try {
        const st = await fsp.stat(path.join(mediaDir, f));
        if (!st.isFile()) continue;
        byFile.set(f, { file: f, name: f.replace(/\.[^.]+$/, ''), kind: mediaKind(f), size: st.size, modified: st.mtimeMs, shows: [], inShow: null });
      } catch { /* skip */ }
    }
    const note = (s, sl) => {
      for (const m of Array.isArray(s.media) ? s.media : []) {
        const x = byFile.get(m?.file);
        if (!x) continue;
        if (!x.shows.includes(sl)) x.shows.push(sl);
        if (typeof m.name === 'string' && m.name.trim() && x.name === x.file.replace(/\.[^.]+$/, '')) x.name = m.name;
      }
    };
    for (const f of await fsp.readdir(showsDir)) {
      if (!f.endsWith('.json') || f === `${slug}.json`) continue;
      try { note(JSON.parse(await fsp.readFile(path.join(showsDir, f), 'utf8')), f.replace(/\.json$/, '')); } catch { /* skip broken */ }
    }
    note(show, slug); // the open show from memory (it may have unsaved edits); its names win
    for (const m of show.media) { const x = byFile.get(m.file); if (x) { x.inShow = m.id; x.name = m.name; } }
    res.json({ media: [...byFile.values()].sort((a, b) => b.modified - a.modified) });
  });
  /** Add a library file to the open show (no upload). Returns the show's media record; adding twice returns the same one. */
  app.post('/api/library/add', (req, res) => {
    const file = String(req.body?.file || '');
    if (!file || file !== path.basename(file) || file.startsWith('.') || !mediaKind(file) || !fs.existsSync(path.join(mediaDir, file))) {
      return res.status(404).json({ ok: false, error: 'That file is not in the media library.' });
    }
    const have = show.media.find((m) => m.file === file);
    if (have) return res.json({ ok: true, media: have, added: false });
    const name = String(req.body?.name || file.replace(/\.[^.]+$/, '')).slice(0, 120);
    const m = { id: newId('m_'), name, file, kind: mediaKind(file), size: fs.statSync(path.join(mediaDir, file)).size };
    show.media.push(m);
    show = normalizeShow(show);
    showChanged();
    res.json({ ok: true, media: show.media.find((x) => x.id === m.id) || m, added: true });
  });
  /** Delete a file from the library: only when no show uses it. */
  app.delete('/api/library/:file', async (req, res) => {
    const file = req.params.file;
    if (!file || file !== path.basename(file) || file.startsWith('.') || !mediaKind(file)) return res.status(404).json({ ok: false, error: 'Not found' });
    const liveIds = liveMediaIds();
    if (show.media.some((m) => m.file === file && liveIds.has(m.id))) return res.status(409).json({ ok: false, error: 'This file is on the wall now. Clear it first.', live: true });
    const users = [];
    if (show.media.some((m) => m.file === file)) users.push(show.name);
    for (const f of await fsp.readdir(showsDir)) {
      if (!f.endsWith('.json') || f === `${slug}.json`) continue;
      try { const s = JSON.parse(await fsp.readFile(path.join(showsDir, f), 'utf8')); if (s.media?.some((m) => m.file === file)) users.push(s.name || f); } catch { /* skip */ }
    }
    if (users.length) return res.status(409).json({ ok: false, error: `Still used by: ${users.join(', ')}. Remove it from those shows first.`, shows: users });
    try { await fsp.unlink(path.join(mediaDir, file)); } catch (err) {
      if (err.code !== 'ENOENT') return res.status(500).json({ ok: false, error: `Could not delete the file: ${err.message}` });
    }
    res.json({ ok: true });
  });


  // Shows: list, new, open, rename, delete.
  app.get('/api/shows', async (req, res) => {
    const list = [];
    for (const f of await fsp.readdir(showsDir)) {
      if (!f.endsWith('.json')) continue;
      try {
        const s = JSON.parse(await fsp.readFile(path.join(showsDir, f), 'utf8'));
        const st = await fsp.stat(path.join(showsDir, f));
        list.push({ slug: f.replace(/\.json$/, ''), name: s.name || f, folder: typeof s.folder === 'string' ? s.folder : '', modified: st.mtimeMs, cues: s.cues?.length || 0 });
      } catch { /* skip broken */ }
    }
    // The open show may have unsaved edits (saveSoon waits 300 ms): list it from memory so a rename shows at once.
    const open = { slug, name: show.name || slug, folder: typeof show.folder === 'string' ? show.folder : '', modified: Date.now(), cues: show.cues?.length || 0 };
    const i = list.findIndex((x) => x.slug === slug);
    if (i >= 0) list[i] = { ...list[i], name: open.name, folder: open.folder, cues: open.cues };
    else list.push(open);
    const folders = [...new Set([...readFolders(), ...list.map((x) => x.folder).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
    res.json({ current: slug, shows: list.sort((a, b) => b.modified - a.modified), folders });
  });

  // Folders in the shows list. A show's folder is saved in the show; this file only remembers empty folders.
  const foldersFile = path.join(dataDir, 'folders.json');
  const cleanFolder = (v) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60);
  function readFolders() {
    try { const a = JSON.parse(fs.readFileSync(foldersFile, 'utf8')); return Array.isArray(a) ? a.map(cleanFolder).filter(Boolean) : []; } catch { return []; }
  }
  function writeFolders(list) {
    writeFileSafe(foldersFile, JSON.stringify([...new Set(list)]));
  }
  app.post('/api/folders', (req, res) => {
    const name = cleanFolder(req.body.name);
    if (!name) return res.status(400).json({ ok: false, error: 'A folder needs a name.' });
    writeFolders([...readFolders(), name]);
    res.json({ ok: true, name });
  });
  app.delete('/api/folders/:name', async (req, res) => {
    const name = cleanFolder(req.params.name);
    if (show.folder === name) return res.status(400).json({ ok: false, error: 'Move or delete the shows in this folder first.' });
    for (const f of await fsp.readdir(showsDir)) {
      if (!f.endsWith('.json')) continue;
      try { if (JSON.parse(await fsp.readFile(path.join(showsDir, f), 'utf8')).folder === name) return res.status(400).json({ ok: false, error: 'Move or delete the shows in this folder first.' }); } catch { /* skip */ }
    }
    writeFolders(readFolders().filter((x) => x !== name));
    res.json({ ok: true });
  });
  /** Move a show (open or not) into a folder; '' takes it out of any folder. */
  app.post('/api/shows/move', (req, res) => {
    const s = String(req.body.slug || '');
    const folder = cleanFolder(req.body.folder);
    if (!/^[\w-]+$/.test(s) || !fs.existsSync(showPath(s))) return res.status(404).json({ ok: false, error: 'Show not found' });
    if (s === slug) { show.folder = folder; showChanged(); writeSync(); }
    else {
      let data;
      try { data = JSON.parse(fs.readFileSync(showPath(s), 'utf8')); } catch (err) { return res.status(500).json({ ok: false, error: `Could not read that show: ${err.message}` }); }
      data.folder = folder;
      writeFileSafe(showPath(s), JSON.stringify(data, null, 2));
    }
    if (folder) writeFolders([...readFolders(), folder]);
    res.json({ ok: true });
  });
  app.post('/api/shows', (req, res) => {
    const name = String(req.body.name || 'New show').slice(0, 80);
    let s = slugify(name);
    for (let i = 2; fs.existsSync(showPath(s)); i++) s = `${slugify(name)}-${i}`;
    writeSync();
    // A new show starts in the folder you ask for (or the current show's), with this venue's screens, layers,
    // lyrics style and settings, and no cues or scenes.
    const folder = req.body.folder === undefined ? show.folder : cleanFolder(req.body.folder);
    // copy: true duplicates the open show; from: <slug> duplicates another saved show.
    let source = show;
    if (req.body.copy && req.body.from && req.body.from !== slug) {
      const f = String(req.body.from);
      if (!/^[\w-]+$/.test(f) || !fs.existsSync(showPath(f))) return res.status(404).json({ ok: false, error: 'Show not found' });
      try { source = normalizeShow(JSON.parse(fs.readFileSync(showPath(f), 'utf8'))); } catch (err) { return res.status(500).json({ ok: false, error: `Could not read that show: ${err.message}` }); }
      // Copying a show that isn't open just saves the copy: the open show and the wall stay as they are.
      const copy = normalizeShow({ ...source, name, folder: req.body.folder === undefined ? source.folder : folder });
      writeFileSafe(showPath(s), JSON.stringify(copy, null, 2));
      return res.json({ ok: true, slug: s, opened: false });
    }
    const fresh = req.body.copy
      ? normalizeShow({ ...JSON.parse(JSON.stringify(source)), name, folder: req.body.folder === undefined ? source.folder : folder })
      : normalizeShow({ ...defaultShow(name), folder, screens: show.screens, canvas: show.canvas, layers: show.layers, lyrics: show.lyrics, settings: show.settings });
    slug = s;
    show = fresh;
    live.layers = emptyLayers();
    live.scene = null;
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
    live.layers = emptyLayers();
    live.scene = null;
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
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2 * 1024 * 1024, verifyClient: ({ req }) => !crossSite(req) });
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
      if (!m || typeof m !== 'object' || Array.isArray(m)) return; // e.g. "null" or "1": ignore, never crash
      try { onClientMessage(ws, m); } catch (err) { try { send(ws, { type: 'error', error: String(err?.message || err), reqId: m.reqId }); } catch { /* ignore */ } }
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
      live.time = { layer: typeof m.layer === 'string' ? m.layer : null, cueId: m.cueId, seq: m.seq, t: Number(m.t) || 0, d: Number(m.d) || 0, at: Date.now() };
      broadcast({ type: 'time', time: live.time }, (c) => c.role === 'control');
    } else if (m.type === 'ended' && ws.isMain) {
      const v = live.layers[m.layer];
      const cur = Array.isArray(v) ? v.find((e) => e.seq === m.seq) : v;
      if (!cur || cur.seq !== m.seq) return;
      const cue = findCue(cur.cueId);
      if (!cue) return;
      if (cue.end === 'clear') {
        if (Array.isArray(v)) live.layers[m.layer] = v.filter((e) => e.seq !== m.seq);
        else clearLayer(m.layer);
        liveChanged();
      } else if (cue.end === 'next') commands.next(m.layer, 1);
    } else if (m.type === 'mediaError' && ws.isMain) {
      if (typeof m.layer !== 'string' || !Object.hasOwn(live.layers, m.layer)) return;
      live.mediaError = { layer: m.layer, cueId: typeof m.cueId === 'string' ? m.cueId.slice(0, 100) : null, error: String(m.error || 'Could not play').slice(0, 200), at: Date.now() };
      log(`Output could not play ${live.mediaError.cueId} on ${m.layer}: ${live.mediaError.error}`);
      liveChanged();
    } else if (m.type === 'devices' && ws.isMain) {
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
      case 'go': {
        const v = pathArg ?? a0;
        if (v === undefined || v === 'next' || v === 'prev' || v === 'previous') run('go', v === undefined ? 1 : v);
        else run('fire', v);
        break;
      }
      case 'fire': case 'cue': run('fire', pathArg ?? a0); break;
      case 'scene': run('scene', pathArg ?? a0); break;
      case 'graphic': run('graphic', pathArg ?? a0, pathArg !== undefined ? (a0 === undefined ? 'toggle' : flag === 'on') : 'toggle'); break;
      case 'clear': run('clear', pathArg ?? a0 ?? 'all'); break;
      case 'next': run('next', pathArg ?? a0, 1); break; // no layer: next scene
      case 'prev': case 'previous': run('next', pathArg ?? a0, -1); break;
      case 'blackout': run('blackout', flag === 'toggle' ? 'toggle' : flag === 'on'); break;
      case 'lyrics': run('lyrics', flag === 'toggle' ? 'toggle' : flag === 'on'); break;
      case 'test': run('test', flag === 'toggle' ? 'toggle' : flag === 'on'); break;
      case 'master': run('master', a0 ?? pathArg); break;
      case 'panic': run('panic'); break;
      case 'pause': run('pause', pathArg ?? (typeof a0 === 'string' || typeof a0 === 'number' ? String(a0) : undefined), true); break;
      case 'play': run('play', pathArg ?? (typeof a0 === 'string' || typeof a0 === 'number' ? String(a0) : undefined)); break;
      case 'playpause': run('playpause', pathArg ?? (typeof a0 === 'string' || typeof a0 === 'number' ? String(a0) : undefined)); break;
      default: log(`OSC: don't know ${address}`);
    }
  }

  return {
    app, server, events, commands, run, feed,
    get show() { return show; },
    get live() { return live; },
    get dataDir() { return dataDir; },
    /** Save the show and what's on the wall right now (before a crash exit). Never throws. */
    flush() {
      try { if (saveTimer) saveNow(); } catch { /* ignore */ }
      try { clearTimeout(liveSaveTimer); liveSaveTimer = null; writeLiveSync(); } catch { /* ignore */ }
    },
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

export { LAYERS };
