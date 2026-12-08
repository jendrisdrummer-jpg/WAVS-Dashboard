/**
 * Lyrics from ProPresenter 7 over its network API (Settings > Network > Enable Network).
 *
 * It listens to ProPresenter's streaming ("chunked") endpoints so a slide change arrives as soon as it
 * happens. If streaming isn't available, it falls back to asking every 250 ms. If ProPresenter goes away,
 * it keeps the last slide and reconnects on its own.
 *
 * Events: 'status' {state, error}, 'slide' {text, notes, presentation, group, index}
 */
import { EventEmitter } from 'node:events';

export class LyricsFeed extends EventEmitter {
  constructor({ pollMs = 250, timeoutMs = 2500 } = {}) {
    super();
    this.pollMs = pollMs;
    this.timeoutMs = timeoutMs;
    this.host = null;
    this.port = null;
    this.state = 'off';
    this.error = null;
    this.slide = { text: '', notes: '', presentation: null, group: null, index: null };
    this.groups = [];
    this.presUuid = null;
    this.gen = 0;
  }

  get base() { return `http://${this.host.includes(':') && !this.host.startsWith('[') ? `[${this.host}]` : this.host}:${this.port}`; }

  /** Point at a ProPresenter (or null to stop). Reconnects only if something changed. */
  connect(host, port) {
    host = normalizeHost(host);
    if (host === this.host && port === this.port && this.state !== 'off') return;
    this.stop();
    this.host = host;
    this.port = port;
    if (!host) return;
    const gen = ++this.gen;
    this.setState('connecting');
    this.run(gen);
  }

  stop() {
    this.gen++;
    for (const c of this.controllers || []) c.abort();
    this.controllers = [];
    clearTimeout(this.timer);
    this.setState('off');
  }

  setState(state, error = null) {
    if (state === this.state && error === this.error) return;
    this.state = state;
    this.error = error;
    this.emit('status', { state, error });
  }

  alive(gen) { return gen === this.gen; }

  async fetchJson(path, gen) {
    const ctrl = new AbortController();
    this.controllers.push(ctrl);
    const t = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await fetch(this.base + path, { signal: ctrl.signal });
      this.lastStatus = res.status;
      if (!res.ok) return undefined;
      const text = await res.text();
      try { return JSON.parse(text); } catch { return undefined; }
    } finally {
      clearTimeout(t);
      this.controllers = this.controllers.filter((c) => c !== ctrl);
      if (!this.alive(gen)) throw new Error('stopped');
    }
  }

  async run(gen) {
    let backoff = 1000;
    while (this.alive(gen)) {
      try {
        const version = await this.fetchJson('/version', gen);
        if (!version) {
          if (this.lastStatus === 401 || this.lastStatus === 403) throw new Error('ProPresenter refused the connection (password or permission). Check Settings > Network in ProPresenter');
          if (this.lastStatus) throw new Error(`Something answered at ${this.host}:${this.port} but it is not ProPresenter's network API (HTTP ${this.lastStatus}). Check the port`);
          throw new Error('ProPresenter did not answer. Is Network enabled in its settings?');
        }
        this.version = version;
        backoff = 1000;
        // Get the current slide right away, then stream (or poll) for changes.
        await this.pollOnce(gen);
        this.setState('online');
        const streamed = await this.stream(gen);
        if (!streamed) await this.pollLoop(gen);
      } catch (err) {
        if (!this.alive(gen)) return;
        const code = String(err.cause?.code || '');
        const msg = err.name === 'AbortError' ? 'ProPresenter is not answering (timed out)'
          : code === 'ENOTFOUND' ? `Can't find a computer called "${this.host}". Try its IP address`
          : /ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|fetch failed/i.test(String(err.message) + code) ? `Can't reach ProPresenter at ${this.host}:${this.port}`
          : err.message;
        this.setState('error', msg);
      }
      if (!this.alive(gen)) return;
      await sleep(backoff);
      backoff = Math.min(backoff * 2, 5000);
    }
  }

  async pollOnce(gen) {
    const [slide, idx] = await Promise.all([
      this.fetchJson('/v1/status/slide', gen),
      this.fetchJson('/v1/presentation/slide_index', gen).catch(() => undefined),
    ]);
    if (idx) await this.onIndex(idx, gen);
    if (slide) this.onSlide(slide);
  }

  async pollLoop(gen) {
    let fails = 0;
    while (this.alive(gen)) {
      try {
        await this.pollOnce(gen);
        fails = 0;
        this.setState('online');
      } catch (err) {
        if (!this.alive(gen)) return;
        if (++fails >= 3) throw err;
      }
      await sleep(this.pollMs);
    }
  }

  /**
   * Stream slide changes. Resolves false if streaming isn't supported (so we poll instead),
   * true when the stream ends (we reconnect), and throws if ProPresenter stops answering.
   */
  async stream(gen) {
    const ctrl = new AbortController();
    this.controllers.push(ctrl);
    const live = () => this.alive(gen) && !ctrl.signal.aborted;
    const open = async (path, onObj) => {
      const res = await fetch(this.base + path + '?chunked=true', { signal: ctrl.signal });
      if (!res.ok || !res.body) return false;
      const parser = new JsonStream(onObj);
      const decoder = new TextDecoder();
      for await (const chunk of res.body) {
        if (!live()) break;
        parser.push(decoder.decode(chunk, { stream: true }));
      }
      return true;
    };
    // Slide index (for group names and triggers): stream it too. If that stream ends or isn't supported,
    // ask once, then try the stream again (or keep asking every 400 ms when streaming isn't supported).
    (async () => {
      let streamable = true;
      while (live()) {
        if (streamable) {
          try { streamable = await open('/v1/presentation/slide_index', (o) => this.onIndex(o, gen).catch(() => {})); } catch { /* fall through to a poll */ }
          if (!live()) break;
        }
        try { const idx = await this.fetchJson('/v1/presentation/slide_index', gen); if (idx) await this.onIndex(idx, gen); } catch { /* next time */ }
        await sleep(streamable ? 500 : 400);
      }
    })().catch(() => {});
    // A stream can go quiet forever if the network drops, so check ProPresenter is still there.
    let misses = 0;
    let dead = null;
    const watchdog = setInterval(async () => {
      try { if (await this.fetchJson('/version', gen)) misses = 0; else misses++; } catch { misses++; }
      if (misses >= 2 && !dead) { dead = new Error(`Lost ProPresenter at ${this.host}:${this.port}`); ctrl.abort(); }
    }, 3000);
    try {
      const startedAt = Date.now();
      const ok = await open('/v1/status/slide', (o) => this.onSlide(o));
      if (dead) throw dead;
      // A "stream" that ends within a moment isn't streaming (ProPresenter just answered once): poll instead of hammering.
      if (ok && Date.now() - startedAt < 1500 && live()) return false;
      return ok;
    } catch (err) {
      throw dead || err;
    } finally {
      clearInterval(watchdog);
      ctrl.abort();
      this.controllers = this.controllers.filter((c) => c !== ctrl);
    }
  }

  async onIndex(o, gen) {
    const pi = o?.presentation_index;
    const id = pi?.presentation_id;
    if (id?.uuid && id.uuid !== this.presUuid) {
      const pres = await this.fetchJson(`/v1/presentation/${encodeURIComponent(id.uuid)}`, gen).catch(() => undefined)
        || await this.fetchJson('/v1/presentation/active', gen).catch(() => undefined);
      // Only remember this presentation once its groups were read, so a failed read is tried again on the next event.
      if (pres?.presentation?.groups) { this.presUuid = id.uuid; this.groups = flattenGroups(pres.presentation.groups); }
      else if (this.presUuid !== id.uuid) this.groups = [];
    }
    const index = Number.isInteger(pi?.index) ? pi.index : null;
    const group = index === null ? null : (this.groups.find((g) => index >= g.start && index < g.start + g.count)?.name || null);
    const presentation = id?.name || null;
    if (index !== this.slide.index || presentation !== this.slide.presentation || group !== this.slide.group) {
      this.slide = { ...this.slide, index, presentation, group };
      this.emitSlide();
    }
  }

  onSlide(o) {
    const cur = o?.current;
    const text = cleanText(cur?.text);
    const notes = cleanText(cur?.notes);
    if (text !== this.slide.text || notes !== this.slide.notes) {
      this.slide = { ...this.slide, text, notes };
      this.emitSlide();
    }
  }

  emitSlide() {
    // Slide text and slide index arrive separately; wait a moment so triggers see both together.
    clearTimeout(this.emitTimer);
    this.emitTimer = setTimeout(() => this.emit('slide', { ...this.slide }), 15);
  }
}

/** Accepts what people type: "192.168.1.20", "http://mac.local:1025/", "[::1]". Returns just the host (or null). */
export function normalizeHost(h) {
  if (typeof h !== 'string') return h ?? null;
  let s = h.trim().replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
  if (/^[^:]+:\d+$/.test(s)) s = s.replace(/:\d+$/, ''); // host:port typed into the host box (port is its own field)
  s = s.replace(/^\[([^\]]*)\](?::\d+)?$/, '$1'); // "[::1]" or "[::1]:1025" (a bare "::1" has no brackets and is left alone)
  return s || null;
}

export function cleanText(t) {
  if (typeof t !== 'string') return '';
  return t.replace(/\r\n?/g, '\n').replace(/[\u2028\u2029]/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
}

function flattenGroups(groups) {
  let i = 0;
  return groups.map((g) => {
    const start = i;
    i += g.slides?.length || 0;
    return { name: g.name || '', start, count: g.slides?.length || 0 };
  });
}

/** Pulls whole JSON objects out of a stream however it happens to be split into chunks. */
export class JsonStream {
  constructor(onObj) { this.buf = ''; this.onObj = onObj; }
  push(text) {
    this.buf += text;
    let depth = 0, inStr = false, esc = false, start = -1;
    let consumed = 0;
    for (let i = 0; i < this.buf.length; i++) {
      const ch = this.buf[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{' || ch === '[') { if (depth === 0) start = i; depth++; }
      else if (ch === '}' || ch === ']') {
        depth--;
        if (depth === 0 && start >= 0) {
          const piece = this.buf.slice(start, i + 1);
          consumed = i + 1;
          start = -1;
          try { this.onObj(JSON.parse(piece)); } catch { /* ignore a broken piece */ }
        }
        if (depth < 0) { depth = 0; consumed = i + 1; }
      }
    }
    this.buf = this.buf.slice(consumed);
    if (this.buf.length > 5_000_000) this.buf = '';
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
