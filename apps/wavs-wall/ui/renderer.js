/**
 * Draws the LED canvas: layers, cues, lyrics, blackout, master and the test pattern.
 * The same code runs in the output window (full size, with sound) and in the control page's preview
 * (scaled down, muted), so what the operator sees is what's on the wall.
 */
/**
 * Layers come from the show (show.layers, TOP FIRST: layers[0] is drawn over everything; lyrics above all).
 * LAYER_ORDER is the 0.1 fixed order (bottom to top), kept only for anything that still imports it.
 * @deprecated use show.layers
 */
export const LAYER_ORDER = ['bg', 'camera', 'video', 'graphics'];
const LEGACY_MODES = { bg: 'single', camera: 'single', video: 'single', graphics: 'stack' };
const LYRICS_Z = 100; // above every layer (at most 12), below master/blackout/mask/test (wall.css)

export class Renderer {
  /**
   * @param {HTMLElement} host
   * @param {{role:'output'|'preview', report?:(msg)=>void, mediaBase?:string}} opts
   */
  constructor(host, opts = {}) {
    this.host = host;
    this.role = opts.role || 'preview';
    this.report = opts.report || (() => {});
    this.mediaBase = opts.mediaBase || '/media/';
    // The preview on another computer can't open the Mac's capture devices, so it shows a placeholder.
    this.cameras = opts.cameras ?? true;
    this.show = null;
    this.live = null;
    this.items = new Map(); // key -> item {key, layer, cueId, seq, el, sig, ...}
    this.streams = new Map(); // deviceId -> Promise<MediaStream>
    this.liveStreams = new Map(); // deviceId -> the MediaStream that promise gave (to notice it ending)
    this.camAttach = new Set(); // every <video> that wants a camera: {video, ph, key, deviceId, label, stream}
    this.camRetryTimer = null;
    this.root = el('div', 'wall-root');
    // layerId -> container. Stacking is by z-index (set in setShow), so reordering never moves playing
    // <video> elements in the page. 'lyrics' is fixed and always on top of the layers.
    this.layerEls = {};
    this.layerList = []; // [{ id, mode, fade, opacity }] top first, from the show
    this.layerEls.lyrics = el('div', 'wall-layer wall-layer-lyrics');
    this.layerEls.lyrics.style.zIndex = String(LYRICS_Z);
    this.root.append(this.layerEls.lyrics);
    this.masterEl = el('div', 'wall-master');
    this.blackoutEl = el('div', 'wall-blackout');
    this.testEl = el('div', 'wall-test');
    this.maskEl = el('div', 'wall-mask');
    this.root.append(this.masterEl, this.blackoutEl, this.maskEl, this.testEl);
    host.append(this.root);
    this.lyricsState = { key: null, node: null, captureEl: null };
    this.audioSinkId = '';
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
    if (this.role === 'output') this.timeTimer = setInterval(() => this.reportTime(), 250);
    // Stalled videos: notice a frozen picture and try to get it moving again (checkPlayback).
    this.watchTimer = setInterval(() => this.checkPlayback(), 1000);
    // The first build (page opened or reloaded mid-show) and rebuilds resume clips where they should be
    // instead of restarting them from 0 (see resumeFrom).
    this.resumeNext = true;
    if (this.cameras && navigator.mediaDevices) {
      // A capture device plugged back in: try now instead of waiting for the next retry.
      navigator.mediaDevices.addEventListener?.('devicechange', () => {
        if (![...this.camAttach].some((a) => !a.stream)) return;
        clearTimeout(this.camRetryTimer);
        this.camRetryTimer = null;
        this.retryCameras();
      });
      // Belt and braces: some drivers end a track without an 'ended' event.
      this.camHealthTimer = setInterval(() => this.checkStreams(), 1000);
    }
  }

  // ---------------------------------------------------------------- geometry
  rectFor(target) {
    const { canvas, screens } = this.show;
    if (target === 'span' || target === 'all') return { x: 0, y: 0, w: canvas.w, h: canvas.h };
    const s = screens.find((x) => x.id === target);
    return s ? { x: s.x, y: s.y, w: s.w, h: s.h } : { x: 0, y: 0, w: canvas.w, h: canvas.h };
  }
  regionsFor(target) {
    if (target === 'all') return this.show.screens.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h }));
    return [this.rectFor(target)];
  }

  // ---------------------------------------------------------------- state in
  setShow(show) {
    const prevSig = this.show ? JSON.stringify([this.show.canvas, this.show.screens]) : '';
    this.show = show;
    const { w, h } = show.canvas;
    Object.assign(this.root.style, { width: `${w}px`, height: `${h}px` });
    this.syncLayers(show);
    this.layerEls.lyrics.style.opacity = show.lyrics.opacity;
    if (prevSig !== JSON.stringify([show.canvas, show.screens])) {
      this.drawMask();
      this.drawTest();
      // Regions moved: rebuild everything on screen.
      for (const it of this.items.values()) this.removeItem(it, 0);
      this.items.clear();
      this.lyricsState.key = null;
      this.resumeNext = true; // the rebuild continues clips from where they are, not from 0
    }
    if (this.live) this.sync();
    this.setAudioSink(show.settings.audioSinkId);
    this.onResize?.();
  }

  /** Make the layer containers match show.layers: add, remove, reorder, opacity. Items on unchanged layers are left alone. */
  syncLayers(show) {
    const list = layersOf(show);
    const ids = new Set(list.map((l) => l.id));
    // Removed layers: take their items off (stopping media and freeing cameras), then drop the container.
    for (const id of Object.keys(this.layerEls)) {
      if (id === 'lyrics' || ids.has(id)) continue;
      const box = this.layerEls[id];
      delete this.layerEls[id];
      let longest = 0;
      for (const it of [...this.items.values()]) {
        if (it.layer !== id) continue;
        const cue = show.cues.find((c) => c.id === it.cueId);
        const fade = cue?.fade ?? 0.5;
        longest = Math.max(longest, fade);
        this.removeItem(it, fade);
        this.items.delete(it.key);
      }
      setTimeout(() => box.remove(), longest * 1000 + 120);
    }
    const n = list.length;
    list.forEach((l, i) => {
      let box = this.layerEls[l.id];
      if (!box) {
        box = el('div', `wall-layer wall-layer-${l.id}`);
        this.layerEls[l.id] = box;
        this.root.insertBefore(box, this.layerEls.lyrics);
      }
      box.style.zIndex = String(n - i); // layers[0] highest
      box.style.opacity = String(l.opacity ?? 1);
      box.dataset.mode = l.mode;
    });
    this.layerList = list;
  }

  setLive(live) {
    this.live = live;
    if (this.show) this.sync();
  }

  sync() {
    const { show, live } = this;
    this.masterEl.style.opacity = String(1 - (live.master ?? 1));
    this.blackoutEl.classList.toggle('on', Boolean(live.blackout));
    this.testEl.classList.toggle('on', Boolean(live.test));

    // Which cue instances should be on screen?
    // Only layers the show has; a stale live entry for a removed layer is ignored. Accepts either shape
    // (single object or list) because the show and the live state arrive in separate messages.
    const want = new Map();
    const resume = this.resumeNext;
    this.resumeNext = false;
    const layerOf = new Map(this.layerList.map((l) => [l.id, l]));
    for (const L of this.layerList) {
      const v = live.layers?.[L.id];
      let list = (Array.isArray(v) ? v : v ? [v] : []).filter((e) => e && e.cueId != null);
      if (L.mode !== 'stack') list = list.slice(-1);
      for (const e of list) want.set(`${L.id}:${e.seq}`, { layer: L.id, ...e });
    }

    for (const [key, w] of want) {
      const cue = show.cues.find((c) => c.id === w.cueId);
      if (!cue) continue;
      const sig = cueSig(cue, show);
      const it = this.items.get(key);
      if (it && it.sig === sig) { this.applyTransport(it, w); continue; }
      const replaced = [];
      if (it) {
        // Same cue edited while live: update in place where possible.
        if (it.mediaSig === mediaSig(cue)) { this.updateItem(it, cue); it.sig = sig; this.applyTransport(it, w); continue; }
        this.items.delete(key);
        replaced.push(it);
      }
      const fade = cue.fade ?? layerOf.get(w.layer)?.fade ?? 0.5;
      const item = this.createItem(key, w, cue, fade, resume);
      this.items.set(key, item);
      // Crossfade: the new one fades in on top; on a single layer the older one fades away underneath,
      // but only once the new one has a picture (reveal). If the new file can't be played, the old one stays.
      if (layerOf.get(w.layer)?.mode !== 'stack') {
        for (const other of [...this.items.values()]) {
          if (other !== item && other.layer === w.layer && !want.has(other.key)) {
            replaced.push(other);
            this.items.delete(other.key);
          }
        }
      }
      this.handOver(item, replaced);
      if (!item.waiting) this.reveal(item);
    }
    for (const it of [...this.items.values()]) {
      if (!want.has(it.key)) {
        const cue = show.cues.find((c) => c.id === it.cueId);
        this.removeItem(it, cue?.fade ?? layerOf.get(it.layer)?.fade ?? 0.5);
        this.items.delete(it.key);
      }
    }
    this.syncLyrics();
  }

  // ---------------------------------------------------------------- cue items
  /**
   * @param fade  seconds for the fade in (and for the item(s) it replaces to fade out)
   * @param resume  true when building a wall that was already live (page reload): clips continue from
   *   where they are (w.at = engine time the cue was fired) instead of from 0
   */
  createItem(key, w, cue, fade = 0.5, resume = false) {
    const item = {
      key, layer: w.layer, cueId: cue.id, seq: w.seq, sig: cueSig(cue, this.show), mediaSig: mediaSig(cue), el: el('div', 'wall-item'), regions: [], primary: null, mirrors: [], ended: false,
      fadeIn: fade,
      // Paused by the engine (pause/play, CONTRACT-0.2): the clip position in seconds it holds, else null.
      pausedAt: isPaused(w) ? w.paused : null,
      at: Number.isFinite(w.at) ? w.at : Date.now(), // engine time the clip's position counts from (moved on play)
      // A paused entry is built like a resumed one: it shows the paused frame instead of starting at 0.
      resumeAt: (resume && Number.isFinite(w.at)) || isPaused(w) ? (Number.isFinite(w.at) ? w.at : Date.now()) : null,
      waiting: false, // a file that has to load before it is shown
      shown: false, // faded in (has a picture)
      failed: false, // couldn't load: hidden, the item(s) it replaced stay on screen
      gone: false, // a play-once clip that had already finished before this page built it
      fallback: [], // items still on screen until this one has a picture
    };
    item.el.style.opacity = '0';
    this.layerEls[w.layer].append(item.el); // sync() only asks for layers that have a container
    this.buildContent(item, cue);
    if (item.waiting) {
      // Keep the old picture while it loads; tell the operator if it takes far too long.
      item.loadTimer = setTimeout(() => {
        if (!item.shown && !item.failed && !item.removed && !item.gone) this.reportError(item, 'File is taking too long to load');
      }, 8000);
    }
    return item;
  }

  /** `item` replaces `olds` on its layer: the ones with a picture stay until it has one; the rest go now. */
  handOver(item, olds) {
    for (const o of olds) {
      if (o.shown && !o.failed && !o.gone) {
        item.fallback.push(o);
      } else {
        // Never got a picture (still loading or failed): whatever it was holding on screen passes on.
        item.fallback.push(...o.fallback);
        o.fallback = [];
        this.removeItem(o, 0.2, true);
      }
    }
  }

  /** The item has a picture: fade it in and fade out what it replaces. */
  reveal(item) {
    if (item.shown || item.removed || item.failed) return;
    item.shown = true;
    item.waiting = false;
    clearTimeout(item.loadTimer);
    const fade = item.fadeIn;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (item.removed) return;
      item.el.style.transition = `opacity ${fade}s ease`;
      item.el.style.opacity = '1';
    }));
    for (const f of item.fallback) this.removeItem(f, fade, true);
    item.fallback = [];
  }

  /**
   * The file couldn't be played. Before it had a picture: hide it (what it replaced stays on screen).
   * Once playing: leave the last frame up. Either way the engine is told once.
   */
  mediaFailed(item, error) {
    if (item.removed || item.gone) return;
    clearTimeout(item.loadTimer);
    if (!item.shown && !item.failed) {
      item.failed = true;
      item.waiting = false;
      item.el.style.visibility = 'hidden';
      const v = item.primary;
      if (v) { v.pause(); v.removeAttribute('src'); v.load(); } // free the decoder
    } else if (item.shown && item.primary && !item.snap) {
      this.snapshot(item);
    }
    Promise.resolve(error).then((msg) => this.reportError(item, msg));
  }

  reportError(item, error) {
    if (item.errorReported || item.removed) return;
    item.errorReported = true;
    if (this.role === 'output') this.report({ type: 'mediaError', layer: item.layer, cueId: item.cueId, seq: item.seq, error: String(error || 'Could not play') });
  }

  /** A short, readable reason for a media error ("File missing", "Can't play this file (codec)"). */
  async describeError(url, code, kind) {
    if (this.role !== 'output') return ''; // only the output reports; don't ask the server for nothing
    try {
      const r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (r.status === 404) return 'File missing';
      if (!r.ok) return `File can't be read (HTTP ${r.status})`;
    } catch { return "File can't be read"; }
    if (kind === 'image') return "Can't show this image (format)";
    if (code === 3) return "Can't play this file (decode error)";
    if (code === 2) return "File can't be read (network)";
    return "Can't play this file (codec)";
  }

  /**
   * Built while already live (page reload, watchdog restart, GPU crash): continue from where the clip
   * should be. Play-once clips that have finished are not shown again and don't report 'ended' again
   * (the engine already handled it); 'hold' clips show their last frame.
   */
  resumeFrom(item, cue) {
    const v = item.primary;
    if (item.removed || item.failed || !v) return;
    const d = v.duration;
    const elapsed = Math.max(0, (Date.now() - item.at) / 1000) * (v.playbackRate > 0 ? v.playbackRate : 1);
    let t = null;
    if (item.pausedAt != null) {
      // Paused: show that frame, silent, not playing. Never 'ended' or 'gone' (the engine keeps it).
      t = this.pausedTarget(item);
      v.pause();
    } else if (!Number.isFinite(d) || d <= 0) t = null; // unknown length: just play
    else if (v.loop) t = elapsed % d;
    else if (elapsed < d - 0.05) t = elapsed;
    else {
      item.ended = true; // never report this one as ended
      if (cue.end === 'hold') {
        t = Math.max(0, d - 0.05); // the frame it stopped on, silent
      } else {
        item.gone = true;
        clearTimeout(item.loadTimer);
        item.el.style.visibility = 'hidden';
        v.pause();
        v.removeAttribute('src');
        v.load();
        return;
      }
    }
    const show = () => this.reveal(item);
    if (t != null && t > 0.01) {
      v.addEventListener('seeked', show, { once: true });
      setTimeout(show, 1500); // in case the seek never reports back
      v.currentTime = t;
    } else if (v.readyState >= 2) show();
    else v.addEventListener('loadeddata', show, { once: true });
    if (!item.ended && item.pausedAt == null) playSafe(v);
  }

  /** Where a paused clip should stand: `paused` seconds, modulo the length when looping, never past the end. */
  pausedTarget(item) {
    const v = item.primary;
    const d = v?.duration;
    const p = Math.max(0, item.pausedAt ?? 0);
    if (!Number.isFinite(d) || d <= 0) return p;
    if (v.loop) return p % d;
    return Math.min(p, Math.max(0, d - 0.05));
  }

  /**
   * Follow the engine's pause/play for a clip already on the page (no reload, no crossfade restart).
   * Paused: pause the element at `paused` seconds (seek only if it drifted more than 0.1 s).
   * Play: continue from where it is (seek only if more than 0.25 s off the engine's position).
   */
  applyTransport(item, w) {
    if (Number.isFinite(w.at)) item.at = w.at;
    const was = item.pausedAt;
    item.pausedAt = isPaused(w) ? w.paused : null;
    const v = item.primary;
    if (!v || item.removed || item.failed || item.gone) return;
    if (item.pausedAt == null && was == null) return; // playing and still playing: nothing to do
    if (item.pausedAt == null) {
      // The watchdog starts counting from now, not from before the pause.
      item.lastMove = performance.now();
      item.lastT = v.currentTime;
    }
    if (item.pausedAt != null && !v.paused) v.pause();
    if (v.readyState >= 1) { this.followEngine(item); return; }
    // No length yet. A resuming item does this itself in resumeFrom; otherwise wait for the metadata.
    if (item.resumeAt != null || item.transportWait) return;
    item.transportWait = true;
    v.addEventListener('loadedmetadata', () => { item.transportWait = false; this.followEngine(item); }, { once: true });
  }

  /** Put a loaded clip where the engine says: paused at its frame, or playing from (now - at) * speed. */
  followEngine(item) {
    const v = item.primary;
    if (!v || item.removed || item.failed || item.gone) return;
    if (item.pausedAt != null) {
      if (!v.paused) v.pause();
      const t = this.pausedTarget(item);
      if (Math.abs(v.currentTime - t) > 0.1) { try { v.currentTime = t; } catch { /* ignore */ } }
      return;
    }
    if (item.ended && !v.loop) return; // a 'hold' clip on its last frame: play() would restart it from 0
    const d = v.duration;
    const speed = v.playbackRate > 0 ? v.playbackRate : 1;
    let t = Math.max(0, (Date.now() - item.at) / 1000) * speed;
    let off = 0; // unknown length: just continue
    if (Number.isFinite(d) && d > 0) {
      if (v.loop) {
        t %= d;
        off = Math.abs(v.currentTime - t);
        off = Math.min(off, d - off); // around the loop point
      } else {
        t = Math.min(t, Math.max(0, d - 0.05)); // past the end: play the last moment so it ends (and reports) normally
        off = Math.abs(v.currentTime - t);
      }
    }
    if (off > 0.25) { try { v.currentTime = t; } catch { /* ignore */ } }
    playSafe(v);
  }

  /** Put a still of the video's current frame over it (kept while it reloads; stays if it can't). */
  snapshot(item) {
    const v = item.primary;
    const box = v?.parentElement;
    if (!box || v.readyState < 2) return;
    const c = document.createElement('canvas');
    c.className = 'wall-content';
    c.width = box.clientWidth || v.videoWidth || 1;
    c.height = box.clientHeight || v.videoHeight || 1;
    c.style.transform = v.style.transform;
    c.style.zIndex = '1';
    try { drawFit(c.getContext('2d'), v, c.width, c.height, item.fit); } catch { return; }
    v.after(c);
    item.snap = c;
  }

  /**
   * Once a second: a video that should be playing but whose time hasn't moved for 3 s is reloaded and
   * played from the same time, once (its last frame stays up meanwhile). If that doesn't get it going,
   * the engine is told and the last frame stays up.
   */
  checkPlayback() {
    const now = performance.now();
    const visible = document.visibilityState === 'visible';
    for (const it of this.items.values()) {
      const v = it.primary;
      if (!v || it.removed || !it.shown || it.failed || it.gone || it.ended) continue;
      if (it.pausedAt != null) { it.lastT = v.currentTime; it.lastMove = now; continue; } // paused on purpose
      const t = v.currentTime;
      // Not supposed to be moving (hidden page, ended, speed 0, never started): nothing to check.
      const exempt = !visible || v.ended || !(v.playbackRate > 0) || (v.paused && !it.stall);
      if (exempt || t !== it.lastT) {
        it.lastT = t;
        it.lastMove = now;
        if (!exempt && it.snap && !v.seeking && v.readyState >= 3) { it.snap.remove(); it.snap = null; }
        if (!exempt && it.stall && !it.stall.reported && now - it.stall.at > 10000) it.stall = null; // recovered
        continue;
      }
      if (now - it.lastMove < 3000) continue;
      if (!it.stall) this.restartStalled(it, now);
      else if (!it.stall.reported) { it.stall.reported = true; this.mediaFailed(it, 'Video stalled'); }
    }
  }

  restartStalled(it, now) {
    const v = it.primary;
    const t = v.currentTime;
    it.stall = { at: now, reported: false };
    it.lastMove = now;
    if (!it.snap) this.snapshot(it);
    v.addEventListener('loadedmetadata', () => {
      if (it.removed) return;
      try { v.currentTime = it.pausedAt != null ? this.pausedTarget(it) : t; } catch { /* ignore */ }
      if (it.pausedAt == null) playSafe(v);
    }, { once: true });
    v.load();
  }

  buildContent(item, cue) {
    item.el.textContent = '';
    item.regions = [];
    item.mirrors = [];
    item.primary = null;
    const media = cue.kind === 'media' ? this.show.media.find((m) => m.id === cue.mediaId) : null;
    const regions = this.regionsFor(cue.target);
    regions.forEach((r, i) => {
      const reg = el('div', 'wall-region');
      Object.assign(reg.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      const box = el('div', 'wall-box');
      reg.append(box);
      item.el.append(reg);
      item.regions.push({ reg, box, rect: r });
      let node;
      if (cue.kind === 'color') {
        node = el('div', 'wall-fill');
      } else if (cue.kind === 'text') {
        node = el('div', 'wall-text');
        node.append(el('div', 'wall-text-inner'));
      } else if (cue.kind === 'camera') {
        node = this.attachCamera(box, cue.deviceId, cue.deviceLabel);
      } else if (media?.kind === 'image') {
        node = document.createElement('img');
        const url = this.mediaBase + encodeURIComponent(media.file);
        item.waiting = true;
        node.addEventListener('load', () => this.reveal(item), { once: true });
        node.addEventListener('error', () => this.mediaFailed(item, this.describeError(url, 0, 'image')), { once: true });
        node.src = url;
        node.draggable = false;
      } else if (media?.kind === 'video' || media?.kind === 'audio') {
        if (i === 0) {
          node = document.createElement('video');
          const url = this.mediaBase + encodeURIComponent(media.file);
          item.waiting = true;
          node.addEventListener('error', () => {
            if (item.removed || item.gone || !node.getAttribute('src')) return;
            this.mediaFailed(item, this.describeError(url, node.error?.code, media.kind));
          });
          node.src = url;
          node.playsInline = true;
          node.preload = 'auto';
          node.loop = cue.loop || cue.end === 'loop';
          node.muted = this.role !== 'output' || !cue.audio;
          node.volume = cue.volume;
          if (this.role === 'output' && this.audioSinkId && node.setSinkId) node.setSinkId(this.audioSinkId).catch(() => {});
          node.addEventListener('ended', () => {
            if (item.ended || item.pausedAt != null) return; // a paused entry never ends (play reaches the end again)
            item.ended = true;
            if (this.role === 'output') this.report({ type: 'ended', layer: item.layer, seq: item.seq, cueId: item.cueId });
          });
          node.addEventListener('loadedmetadata', () => {
            item.duration = node.duration;
            // A video whose picture Chromium can't decode (e.g. ProRes) may still load and play only its sound.
            if (media.kind === 'video' && !node.videoWidth && !item.shown) this.mediaFailed(item, "Can't play this file (video codec)");
          });
          item.primary = node;
          if (item.resumeAt != null) {
            node.addEventListener('loadedmetadata', () => this.resumeFrom(item, cue), { once: true });
          } else {
            node.addEventListener('loadeddata', () => this.reveal(item), { once: true });
            playSafe(node);
          }
          if (media.kind === 'audio') node.style.display = 'none';
        } else {
          // Other screens copy frames from the first video, so they stay in sync and it decodes once.
          node = document.createElement('canvas');
          item.mirrors.push({ canvas: node, rect: r });
        }
      } else {
        // On the real wall missing media renders nothing (the layers below show through, like a lost
        // camera); the striped "Missing media" marker is for the operator's preview only (issue #36).
        node = el('div', `wall-missing${this.role === 'output' ? ' quiet' : ''}`);
        node.textContent = cue.kind === 'media' ? 'Missing media' : '';
      }
      node.classList.add('wall-content');
      box.append(node);
      item.regions[i].node = node;
    });
    this.updateItem(item, cue);
  }

  updateItem(item, cue) {
    const fx = cue.fx;
    const filters = [];
    if (fx.blur) filters.push(`blur(${fx.blur}px)`);
    if (fx.brightness !== 1) filters.push(`brightness(${fx.brightness})`);
    if (fx.contrast !== 1) filters.push(`contrast(${fx.contrast})`);
    if (fx.saturate !== 1) filters.push(`saturate(${fx.saturate})`);
    if (fx.hue) filters.push(`hue-rotate(${fx.hue}deg)`);
    item.el.style.filter = filters.join(' ');
    item.el.style.setProperty('--item-opacity', fx.opacity);
    item.fit = cue.fit;
    for (const r of item.regions) {
      const b = cue.box;
      Object.assign(r.box.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, opacity: fx.opacity });
      const n = r.node;
      if (!n) continue;
      n.style.transform = fx.mirror ? 'scaleX(-1)' : '';
      if (n.tagName === 'VIDEO' || n.tagName === 'IMG') n.style.objectFit = cue.fit === 'stretch' ? 'fill' : cue.fit;
      if (cue.kind === 'color') n.style.background = cue.color2 ? `linear-gradient(135deg, ${cue.color}, ${cue.color2})` : cue.color;
      if (cue.kind === 'text') this.styleText(n, cue.text, cue.textStyle, r.rect, b);
    }
    if (item.primary) {
      item.primary.playbackRate = fx.speed;
      item.primary.loop = cue.loop || cue.end === 'loop';
      item.primary.volume = cue.volume;
      item.primary.muted = this.role !== 'output' || !cue.audio;
    }
  }

  removeItem(item, fade = 0.5, under = false) {
    const node = item.el;
    item.removed = true;
    clearTimeout(item.loadTimer);
    // Whatever it was still holding on screen (it never got a picture) goes with it.
    for (const f of item.fallback || []) this.removeItem(f, fade, under);
    item.fallback = [];
    if (under) node.style.zIndex = '-1';
    node.style.transition = `opacity ${fade}s ease`;
    node.style.opacity = '0';
    // Fade the sound with the picture.
    const v = item.primary;
    if (v && !v.muted && fade > 0) {
      const start = v.volume;
      const t0 = performance.now();
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / (fade * 1000));
        v.volume = Math.max(0, start * (1 - k));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    setTimeout(() => {
      for (const r of item.regions) {
        if (r.node?.tagName === 'VIDEO') { r.node.pause(); r.node.removeAttribute('src'); r.node.srcObject = null; r.node.load?.(); }
      }
      node.remove();
      // A cleared camera cue frees its capture device once the fade is done.
      this.releaseUnusedStreams();
    }, fade * 1000 + 60);
  }

  // ---------------------------------------------------------------- cameras
  getStream(deviceId) {
    const key = deviceId || 'default';
    if (!this.streams.has(key)) {
      const p = (navigator.mediaDevices?.getUserMedia({
        audio: false,
        video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } },
      }) ?? Promise.reject(new Error('No camera support here'))).then((s) => {
        if (this.streams.get(key) !== p) { s.getTracks().forEach((t) => t.stop()); throw new Error('Camera released'); }
        this.liveStreams.set(key, s);
        // Unplugged (USB capture / ATEM): the track ends. Drop it from the cache and reopen.
        for (const t of s.getVideoTracks()) t.addEventListener('ended', () => this.streamEnded(key, s), { once: true });
        return s;
      });
      p.catch(() => { if (this.streams.get(key) === p) this.streams.delete(key); });
      this.streams.set(key, p);
    }
    return this.streams.get(key);
  }

  /** Makes the node for a camera in `box`: a <video> fed by the device (plus a hidden "disconnected" overlay), or a placeholder when this page can't open cameras. */
  attachCamera(box, deviceId, label = '') {
    if (!this.cameras) return Object.assign(el('div', 'wall-camera-ph'), { textContent: `📷 ${label || 'Camera'}` });
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    // On the real wall a lost camera just disappears (the layers below show through); the warning is for the operator.
    const ph = el('div', `wall-missing wall-content wall-camera-lost${this.role === 'output' ? ' quiet' : ''}`);
    Object.assign(ph.style, { display: 'none', zIndex: '1' });
    box.append(ph);
    const a = { video, ph, key: deviceId || 'default', deviceId, label, stream: null };
    this.camAttach.add(a);
    this.connectCamera(a);
    return video;
  }
  connectCamera(a) {
    this.getStream(a.deviceId).then((s) => {
      if (!this.camAttach.has(a)) return;
      if (a.stream !== s) { a.stream = s; a.lost = false; a.video.srcObject = s; }
      a.video.play().catch(() => {});
      a.ph.style.display = 'none';
    }).catch((err) => {
      if (!this.camAttach.has(a) || a.stream) return;
      this.showCamProblem(a, a.lost ? 'Camera disconnected: retrying…' : `Camera: ${err?.message || err}: retrying…`);
      this.scheduleCamRetry();
    });
  }
  showCamProblem(a, text) {
    const name = a.label ? `${a.label}\n` : '';
    a.ph.textContent = name + text;
    a.ph.style.whiteSpace = 'pre-line';
    a.ph.style.textAlign = 'center';
    a.ph.style.display = '';
  }
  streamEnded(key, s) {
    if (this.liveStreams.get(key) !== s) return; // already handled
    this.liveStreams.delete(key);
    this.streams.delete(key);
    s.getTracks().forEach((t) => t.stop());
    for (const a of this.camAttach) {
      if (a.stream !== s) continue;
      a.stream = null;
      a.lost = true;
      a.video.srcObject = null; // no frozen last frame
      this.showCamProblem(a, 'Camera disconnected: retrying…');
    }
    this.scheduleCamRetry();
  }
  checkStreams() {
    for (const [key, s] of this.liveStreams) {
      const v = s.getVideoTracks();
      if (!v.length || v.every((t) => t.readyState === 'ended')) this.streamEnded(key, s);
    }
  }
  scheduleCamRetry(ms = 2000) {
    if (this.camRetryTimer) return;
    this.camRetryTimer = setTimeout(() => { this.camRetryTimer = null; this.retryCameras(); }, ms);
  }
  retryCameras() {
    this.pruneCameras();
    for (const a of this.camAttach) if (!a.stream) this.connectCamera(a);
  }
  /** Forget camera videos that are no longer on the page. */
  pruneCameras() {
    for (const a of this.camAttach) {
      if (!a.video.isConnected) { this.camAttach.delete(a); a.video.srcObject = null; }
    }
  }
  /** Close capture devices no camera video on the page still uses (fading-out items count until their fade ends). */
  releaseUnusedStreams() {
    this.pruneCameras();
    const used = new Set([...this.camAttach].map((a) => a.key));
    for (const [k, p] of this.streams) {
      if (used.has(k)) continue;
      this.streams.delete(k);
      this.liveStreams.delete(k);
      p.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
    }
  }

  // ---------------------------------------------------------------- lyrics
  syncLyrics() {
    const { show, live } = this;
    const ly = show.lyrics;
    const layer = this.layerEls.lyrics;
    const st = this.lyricsState;
    const on = live.lyrics.on && ly.source !== 'off';
    const rect = this.rectFor(ly.target);

    if (ly.source === 'capture') {
      const capKey = `${ly.captureDeviceId}|${ly.target}|${JSON.stringify(ly.box)}|${ly.captureBlend}|${ly.captureFit}|${JSON.stringify(show.screens)}`;
      if (st.captureKey !== capKey || !st.captureEl) {
        st.captureEl?.remove();
        this.clearLyricText(0);
        const reg = el('div', 'wall-region');
        Object.assign(reg.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px`, mixBlendMode: ly.captureBlend === 'normal' ? 'normal' : ly.captureBlend });
        const box = el('div', 'wall-box');
        Object.assign(box.style, { left: `${ly.box.x * 100}%`, top: `${ly.box.y * 100}%`, width: `${ly.box.w * 100}%`, height: `${ly.box.h * 100}%` });
        reg.append(box);
        layer.append(reg);
        const v = this.attachCamera(box, ly.captureDeviceId, ly.captureDeviceLabel || 'Lyrics capture');
        v.classList.add('wall-content');
        v.style.objectFit = ly.captureFit === 'stretch' ? 'fill' : ly.captureFit;
        box.append(v);
        reg.style.transition = `opacity ${Math.max(0.15, ly.fade)}s ease`;
        st.captureEl = reg;
        st.captureKey = capKey;
      }
      st.captureEl.style.opacity = on ? '1' : '0';
      layer.style.mixBlendMode = ly.captureBlend === 'normal' ? 'normal' : ly.captureBlend;
      this.releaseUnusedStreams();
      return;
    }
    layer.style.mixBlendMode = '';
    if (st.captureEl) { st.captureEl.remove(); st.captureEl = null; st.captureKey = null; this.releaseUnusedStreams(); }

    const text = on ? (live.lyrics.text || '') : '';
    const key = `${text}|${JSON.stringify(ly.style)}|${JSON.stringify(ly.box)}|${ly.target}|${JSON.stringify(rect)}`;
    if (key === st.key) return;
    const onlyStyle = st.text === text && st.node;
    st.key = key;
    st.text = text;
    if (onlyStyle) {
      this.placeLyricNode(st.node, rect, ly);
      return;
    }
    this.clearLyricText(ly.fade);
    if (!text) return;
    const reg = el('div', 'wall-region');
    reg.style.opacity = '0';
    layer.append(reg);
    st.node = reg;
    this.placeLyricNode(reg, rect, ly, text);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      reg.style.transition = `opacity ${ly.fade}s ease`;
      reg.style.opacity = '1';
    }));
  }
  placeLyricNode(reg, rect, ly, text) {
    Object.assign(reg.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    let box = reg.firstChild;
    if (!box) {
      box = el('div', 'wall-box');
      const t = el('div', 'wall-text');
      t.append(el('div', 'wall-text-inner'));
      box.append(t);
      reg.append(box);
    }
    Object.assign(box.style, { left: `${ly.box.x * 100}%`, top: `${ly.box.y * 100}%`, width: `${ly.box.w * 100}%`, height: `${ly.box.h * 100}%` });
    this.styleText(box.firstChild, text ?? this.lyricsState.text, ly.style, rect, ly.box);
  }
  clearLyricText(fade) {
    const st = this.lyricsState;
    if (st.node) {
      const n = st.node;
      n.style.transition = `opacity ${fade}s ease`;
      n.style.opacity = '0';
      setTimeout(() => n.remove(), fade * 1000 + 60);
      st.node = null;
    }
  }

  /** Apply a text look and shrink the text until it fits its box (when auto-fit is on). */
  styleText(node, text, s, rect, box) {
    const inner = node.firstChild;
    inner.textContent = s.uppercase ? String(text).toUpperCase() : String(text);
    Object.assign(node.style, {
      justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[s.valign],
      textAlign: s.align,
      background: s.bg ? hexA(s.bgColor, s.bgOpacity) : 'transparent',
    });
    Object.assign(inner.style, {
      fontFamily: `"${s.font}", "Helvetica Neue", Helvetica, Arial, sans-serif`,
      fontWeight: s.weight,
      fontStyle: s.italic ? 'italic' : 'normal',
      color: s.color,
      lineHeight: String(s.lineHeight),
      textShadow: s.shadow ? `0 ${2 + s.size * 0.03}px ${4 + s.size * 0.12}px rgba(0,0,0,${s.shadow})` : 'none',
      WebkitTextStroke: s.outline ? `${s.outline}px ${s.outlineColor}` : '0',
      paintOrder: 'stroke fill',
    });
    let size = s.size;
    inner.style.fontSize = `${size}px`;
    if (s.autoFit && text) {
      const maxW = rect.w * box.w - 16;
      const maxH = rect.h * box.h - 8;
      // Measure while laid out at full size (works inside a scaled preview too).
      let lo = 6, hi = size, guard = 0;
      if (inner.scrollWidth > maxW + 1 || inner.scrollHeight > maxH + 1) {
        while (hi - lo > 1 && guard++ < 14) {
          const mid = Math.floor((lo + hi) / 2);
          inner.style.fontSize = `${mid}px`;
          if (inner.scrollWidth > maxW + 1 || inner.scrollHeight > maxH + 1) hi = mid; else lo = mid;
        }
        size = lo;
        inner.style.fontSize = `${size}px`;
      }
    }
  }

  // ---------------------------------------------------------------- frame loop
  loop() {
    for (const it of this.items.values()) {
      if (!it.mirrors.length || !it.primary || it.primary.readyState < 2) continue;
      const v = it.primary;
      for (const m of it.mirrors) {
        const c = m.canvas;
        const box = c.parentElement;
        const bw = box?.clientWidth || m.rect.w;
        const bh = box?.clientHeight || m.rect.h;
        if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
        drawFit(c.getContext('2d'), v, bw, bh, it.fit);
      }
    }
    requestAnimationFrame(this.loop);
  }

  /**
   * The clip to time: the most recently fired play-once (not looping) video/audio on any layer.
   * A looping clip is never timed. If that clip's length isn't known (metadata not loaded yet, or a
   * file without a duration) it is still the timed clip but reported with d = 0 ("--:--" on the
   * control page); there is no fallback to another clip. No play-once clip: nothing is reported.
   */
  reportTime() {
    let once = null;
    for (const it of this.items.values()) {
      const v = it.primary;
      if (it.removed || it.failed || it.gone || !v || v.loop) continue;
      if (!once || it.seq > once.seq) once = it;
    }
    if (!once) return;
    const v = once.primary;
    const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
    let t = Number.isFinite(v.currentTime) && v.currentTime > 0 ? v.currentTime : 0;
    if (once.pausedAt != null) t = this.pausedTarget(once); // frozen while paused, even mid-seek
    this.report({ type: 'time', layer: once.layer, cueId: once.cueId, seq: once.seq, t, d });
  }

  setAudioSink(id) {
    if (this.role !== 'output' || id === this.audioSinkId) return;
    this.audioSinkId = id || '';
    for (const it of this.items.values()) if (it.primary?.setSinkId) it.primary.setSinkId(this.audioSinkId).catch(() => {});
  }

  // ---------------------------------------------------------------- mask + test pattern
  /** Black everywhere that isn't an LED screen, so the preview shows the real shapes. */
  drawMask() {
    const { canvas, screens } = this.show;
    const holes = screens.map((s) => `M${s.x} ${s.y}h${s.w}v${s.h}h${-s.w}z`).join('');
    this.maskEl.innerHTML = `<svg width="${canvas.w}" height="${canvas.h}" viewBox="0 0 ${canvas.w} ${canvas.h}"><path fill-rule="evenodd" d="M0 0h${canvas.w}v${canvas.h}h${-canvas.w}z${holes}" fill="${this.role === 'output' ? '#000' : 'rgba(10,12,16,0.92)'}"/></svg>`;
  }
  drawTest() {
    const { canvas, screens } = this.show;
    const parts = [`<svg width="${canvas.w}" height="${canvas.h}" viewBox="0 0 ${canvas.w} ${canvas.h}" font-family="Helvetica, Arial, sans-serif">`,
      `<defs><pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#555" stroke-width="1"/></pattern></defs>`,
      `<rect width="${canvas.w}" height="${canvas.h}" fill="#111"/><rect width="${canvas.w}" height="${canvas.h}" fill="url(#g)"/>`];
    for (const s of screens) {
      const fs = Math.max(10, Math.min(s.w / 9, s.h / 5, 64));
      const vertical = s.h > s.w * 1.6;
      parts.push(`<rect x="${s.x + 1}" y="${s.y + 1}" width="${s.w - 2}" height="${s.h - 2}" fill="${s.color}" fill-opacity="0.25" stroke="${s.color}" stroke-width="2"/>`,
        `<line x1="${s.x}" y1="${s.y}" x2="${s.x + s.w}" y2="${s.y + s.h}" stroke="${s.color}" stroke-opacity="0.7"/>`,
        `<line x1="${s.x + s.w}" y1="${s.y}" x2="${s.x}" y2="${s.y + s.h}" stroke="${s.color}" stroke-opacity="0.7"/>`,
        `<circle cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" r="${Math.min(s.w, s.h) * 0.3}" fill="none" stroke="#fff" stroke-opacity="0.6" stroke-width="2"/>`);
      const label = `<tspan x="0" dy="0">${esc(s.name)}</tspan><tspan x="0" dy="${fs * 1.1}" font-size="${fs * 0.55}">${s.w}×${s.h} @ ${s.x},${s.y}</tspan>`;
      const tx = s.x + s.w / 2, ty = s.y + s.h / 2 - fs * 0.2;
      parts.push(`<text transform="translate(${tx} ${ty})${vertical ? ' rotate(-90)' : ''}" fill="#fff" font-size="${fs}" font-weight="700" text-anchor="middle" stroke="#000" stroke-width="3" paint-order="stroke">${label}</text>`);
      // Corner marks so you can check nothing is cut off on the LED processor.
      for (const [cx, cy] of [[s.x, s.y], [s.x + s.w, s.y], [s.x, s.y + s.h], [s.x + s.w, s.y + s.h]]) {
        parts.push(`<circle cx="${cx}" cy="${cy}" r="10" fill="#fff"/>`);
      }
    }
    parts.push('</svg>');
    this.testEl.innerHTML = parts.join('');
  }
}

// ---------------------------------------------------------------- helpers
/** show.layers as a list, top first. Accepts the 0.1 object form ({ bg: {...}, ... }) just in case. */
function layersOf(show) {
  const L = show?.layers;
  if (Array.isArray(L)) return L.filter((l) => l && typeof l.id === 'string' && l.id && l.id !== 'lyrics');
  const o = L && typeof L === 'object' ? L : {};
  return [...LAYER_ORDER].reverse().map((id) => ({ id, mode: LEGACY_MODES[id], fade: o[id]?.fade, opacity: o[id]?.opacity ?? 1 }));
}
/** play(), and if autoplay with sound is refused, play muted. (Not on other refusals: a reload interrupting play() must not mute the clip.) */
function playSafe(v) {
  const p = v.play();
  if (p) p.catch((e) => { if (e?.name !== 'NotAllowedError') return; v.muted = true; v.play().catch(() => {}); });
}
function isPaused(w) { return typeof w?.paused === 'number' && Number.isFinite(w.paused); }
function el(tag, cls) { const e = document.createElement(tag); if (cls) e.className = cls; return e; }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function hexA(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function mediaSig(cue) { return JSON.stringify([cue.kind, cue.mediaId, cue.deviceId, cue.target]); }
function cueSig(cue, show) {
  const m = cue.mediaId ? show.media.find((x) => x.id === cue.mediaId)?.file : '';
  return JSON.stringify([cue, m]);
}
function drawFit(ctx, v, w, h, fit) {
  const vw = v.videoWidth, vh = v.videoHeight;
  if (!vw || !vh) return;
  ctx.fillStyle = '#000';
  if (fit === 'stretch') { ctx.drawImage(v, 0, 0, w, h); return; }
  const s = fit === 'contain' ? Math.min(w / vw, h / vh) : Math.max(w / vw, h / vh);
  const dw = vw * s, dh = vh * s;
  if (fit === 'contain') ctx.clearRect(0, 0, w, h);
  ctx.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh);
}
