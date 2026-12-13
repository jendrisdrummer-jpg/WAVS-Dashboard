#!/usr/bin/env node
// WAVS Relay — stage 2.
// Receives the encoder's confirmed 2-second chunks, holds them for `delaySeconds`, then feeds them
// at an even, real-time pace into FFmpeg, which passes them to YouTube without re-encoding.
// An internet outage at the venue shorter than the delay never reaches viewers: the encoder keeps
// the chunks on disk and catches up when the connection returns.
//
//   node relay/server.js            (or: npm run relay:start)
//
// Testing without YouTube: RELAY_OUTPUT_FILE=/path/out.flv writes the outgoing stream to a file.
// Secrets come from relay/.env (RELAY_TOKEN, YOUTUBE_STREAM_KEY) and are never printed.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
const env = loadEnv(path.join(DIR, '.env'));
const getEnv = (k) => String(process.env[k] ?? env[k] ?? '').trim();

const TOKEN = getEnv(config.tokenEnv);
if (!TOKEN) {
  console.error(`\nSTOPPED: no ${config.tokenEnv} in relay/.env. Run "npm run relay:token" (on the MacBook) or see relay/README.md.\n`);
  process.exit(1);
}
const DELAY_MS = Number(process.env.RELAY_DELAY_SECONDS || config.delaySeconds) * 1000;
const DATA = path.resolve(DIR, config.dataFolder);
const TEST_OUTPUT = process.env.RELAY_OUTPUT_FILE || '';
const FFMPEG = process.env.FFMPEG_PATH || findFfmpeg();
if (!FFMPEG) { console.error('\nSTOPPED: FFmpeg not found on this computer.\n'); process.exit(1); }

// Every secret we know about, so it can be blanked out of anything we print.
const SECRETS = [TOKEN, ...Object.values(config.destinations).map((d) => getEnv(d.keyEnv))].filter((s) => s.length >= 6);
const redact = (s) => SECRETS.reduce((t, k) => t.split(k).join('****'), String(s));
const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)}  ${redact(m)}`);

// ---------------------------------------------------------------------------------------------
// One incoming stream = one encoder session × one rendition (stage 2: just "youtube").

const streams = new Map();   // "session/rendition" -> Stream
let created = 0;

class Stream {
  constructor(session, rendition) {
    Object.assign(this, { session, rendition, id: `${session}/${rendition}`, order: created++ });
    this.dir = path.join(DATA, session, rendition);
    fs.mkdirSync(this.dir, { recursive: true });
    this.chunks = new Map();      // seq -> { file, start, end } received, not yet played
    this.received = 0;
    this.played = 0;
    this.firstArrival = null;
    this.lastArrival = Date.now();
    this.endSeq = null;
    this.nextSeq = null;
    this.started = false;
    this.done = false;
    this.anchorWall = 0;          // wall-clock ms at which media time `anchorMedia` goes out
    this.anchorMedia = 0;
    this.lastEnd = null;          // media end time of the last chunk fed
    this.writes = [];             // pending slices of the chunk being fed: { at, buf }
    this.current = null;          // the chunk being fed (kept to resend if FFmpeg restarts)
    this.stalledAt = null;
    this.ff = null;
  }

  add(seq, file, start, end) {
    if (this.done || (this.started && seq < this.nextSeq) || this.chunks.has(seq)) {
      fs.rm(file, { force: true }, () => {});   // duplicate or already played: harmless
      return;
    }
    this.chunks.set(seq, { file, start, end, arrived: Date.now() });
    this.received++;
    this.lastArrival = Date.now();
    if (this.firstArrival === null) {
      this.firstArrival = this.lastArrival;
      log(`${this.id}: first chunk in. Going out in ${DELAY_MS / 1000} s.`);
    }
  }

  bufferedSeconds() {
    let s = 0;
    for (const c of this.chunks.values()) s += c.end - c.start;
    return Math.round(s);
  }

  state() {
    if (this.done) return 'done';
    if (!this.started) return this.firstArrival === null ? 'waiting' : 'buffering';
    return this.stalledAt ? 'stalled' : 'live';
  }

  due(media) { return this.anchorWall + (media - this.anchorMedia) * 1000; }

  olderActive() {
    for (const s of streams.values()) if (s !== this && !s.done && s.rendition === this.rendition && s.order < this.order) return s;
    return null;
  }

  tick(now) {
    if (this.done) return;

    if (!this.started) {
      if (this.firstArrival === null || now < this.firstArrival + DELAY_MS || !this.chunks.size) return;
      if (this.olderActive()) return;               // let the previous session finish first
      this.nextSeq = Math.min(...this.chunks.keys());
      this.anchorWall = now;
      this.anchorMedia = this.chunks.get(this.nextSeq).start;
      this.started = true;
      this.startFfmpeg();
      log(`${this.id}: LIVE to ${this.targetLabel()} (${this.bufferedSeconds()} s buffered).`);
    }

    // Feed the current chunk in slices at real-time pace.
    while (this.writes.length && this.writes[0].at <= now) this.write(this.writes.shift().buf);
    if (this.writes.length) return;
    if (this.current) { this.played++; this.current = null; }

    let c = this.chunks.get(this.nextSeq);
    if (!c && this.stalledAt) {
      // The encoder sends oldest-first, so a gap that later chunks have been waiting behind for 20 s
      // means the encoder had to drop those chunks (its queue cap): skip ahead.
      const later = [...this.chunks.keys()].filter((k) => k > this.nextSeq);
      if (later.length) {
        const first = Math.min(...later);
        if (now - this.chunks.get(first).arrived > 20000) {
          log(`${this.id}: chunks #${this.nextSeq}–#${first - 1} never arrived; skipping to #${first}.`);
          this.nextSeq = first;
          c = this.chunks.get(first);
        }
      }
    }

    if (c) {
      if (this.stalledAt) {
        // Rebuild a little buffer before resuming, so a slow catch-up doesn't stutter on and off.
        const ending = this.endSeq !== null && Math.max(...this.chunks.keys()) >= this.endSeq;
        if (this.bufferedSeconds() < Math.min(DELAY_MS / 2000, 10) && !ending && now - c.arrived < 15000) return;
        // Ran dry and the stream is back: carry on from exactly where we stopped, so nothing is lost.
        // Viewers are now further behind by the length of the stall.
        log(`${this.id}: chunks arriving again after ${((now - this.stalledAt) / 1000).toFixed(1)} s. Resuming; nothing lost.`);
        this.anchorWall = now;
        this.anchorMedia = c.start;
        this.stalledAt = null;
      }
      const at = this.lastEnd === null ? now : this.due(c.start);
      if (now < at - 200) return;
      this.feed(this.nextSeq, c, Math.max(at, now));
      return;
    }

    if (this.endSeq !== null && this.nextSeq > this.endSeq) return this.finish('end of stream');
    if (this.lastEnd !== null && now > this.due(this.lastEnd) && !this.stalledAt) {
      this.stalledAt = now;
      log(`${this.id}: BUFFER RAN DRY waiting for chunk #${this.nextSeq} (the venue's outage outlasted the ${DELAY_MS / 1000} s delay). Stage 3 will show the slate here.`);
    }
    if (this.stalledAt && now - this.lastArrival > config.sessionTimeoutMinutes * 60000) this.finish('no chunks for too long');
  }

  feed(seq, c, at) {
    let buf;
    try { buf = fs.readFileSync(c.file); } catch (e) { log(`${this.id}: chunk #${seq} unreadable (${e.code}); skipping.`); }
    this.chunks.delete(seq);
    fs.rm(c.file, { force: true }, () => {});
    this.nextSeq = seq + 1;
    this.lastEnd = c.end;
    if (!buf) return;
    this.current = { seq, c, buf };
    this.schedule(buf, at, (c.end - c.start) * 1000);
  }

  // Ten slices spread over the chunk's duration: an even flow instead of a 2-second burst.
  schedule(buf, at, durMs) {
    const n = 10;
    const size = Math.ceil(buf.length / n);
    for (let i = 0; i < n; i++) this.writes.push({ at: at + (i * durMs) / n, buf: buf.subarray(i * size, (i + 1) * size) });
  }

  write(buf) {
    if (this.ff?.stdin?.writable && buf.length) this.ff.stdin.write(buf);
  }

  targets() {
    return (config.renditions[this.rendition]?.destinations || []).map((name) => {
      const d = config.destinations[name];
      return { name, url: `${d.url.replace(/\/$/, '')}/${getEnv(d.keyEnv)}`, hasKey: !!getEnv(d.keyEnv) };
    });
  }

  targetLabel() { return TEST_OUTPUT ? `test file ${TEST_OUTPUT}` : this.targets().map((t) => t.name).join(' + '); }

  startFfmpeg() {
    const out = [];
    if (TEST_OUTPUT) out.push('-f', 'flv', TEST_OUTPUT);
    else {
      const t = this.targets().filter((x) => x.hasKey);
      if (!t.length) log(`${this.id}: ! no stream key in relay/.env for ${this.targetLabel()}; nothing will go out.`);
      if (t.length === 1) out.push('-f', 'flv', t[0].url);
      else out.push('-f', 'tee', t.map((x) => `[f=flv:onfail=ignore]${x.url}`).join('|'));
    }
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'mpegts', '-i', 'pipe:0', '-map', '0', '-c', 'copy', ...out];
    const ff = spawn(FFMPEG, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    this.ff = ff;
    ff.stdin.on('error', () => {});   // FFmpeg went away mid-write; handled on 'exit'
    ff.stderr.on('data', (d) => {
      for (const line of d.toString().split('\n')) if (line.trim()) log(`${this.id}: ffmpeg: ${line.trim()}`);
    });
    ff.on('exit', (code) => {
      if (this.ff !== ff || this.done) return;
      log(`${this.id}: connection to ${this.targetLabel()} stopped (code ${code}). Reconnecting in 2 s.`);
      this.ff = null;
      setTimeout(() => {
        if (this.done) return;
        this.startFfmpeg();
        // Resend the chunk that was going out (it starts on a keyframe), then carry on.
        this.writes = [];
        if (this.current) this.schedule(this.current.buf, Date.now(), (this.current.c.end - this.current.c.start) * 1000);
        this.anchorWall = Date.now();
        this.anchorMedia = this.current ? this.current.c.start : (this.lastEnd ?? 0);
      }, 2000);
    });
  }

  finish(reason) {
    if (this.done) return;
    this.done = true;
    for (const w of this.writes) this.write(w.buf);
    this.writes = [];
    const ff = this.ff;
    this.ff = null;
    if (ff) ff.stdin.end();
    log(`${this.id}: finished (${reason}). ${this.played} chunks went out.`);
    setTimeout(() => {
      fs.rm(this.dir, { recursive: true, force: true }, () => {
        fs.rmdir(path.dirname(this.dir), () => {});
      });
      streams.delete(this.id);
    }, 60000);
  }

  status(now) {
    return {
      id: this.id,
      state: this.state(),
      bufferedSeconds: this.bufferedSeconds(),
      chunksReceived: this.received,
      chunksPlayed: this.played,
      lastChunkSecondsAgo: Math.round((now - this.lastArrival) / 1000),
      stalledSeconds: this.stalledAt ? Math.round((now - this.stalledAt) / 1000) : 0,
      goingTo: this.targetLabel(),
    };
  }
}

// When a stream has run dry and a newer session for the same rendition is waiting, hand over.
function handOver() {
  for (const s of streams.values()) {
    if (s.done || !s.stalledAt || Date.now() - s.stalledAt < 5000) continue;
    const newer = [...streams.values()].some((o) => o !== s && !o.done && o.rendition === s.rendition && o.order > s.order && o.received);
    if (newer) s.finish('replaced by a newer encoder session');
  }
}

setInterval(() => {
  const now = Date.now();
  handOver();
  for (const s of [...streams.values()].sort((a, b) => a.order - b.order)) s.tick(now);
}, 20);

// A heartbeat line every 30 s while something is going on.
setInterval(() => {
  const now = Date.now();
  for (const s of streams.values()) {
    if (s.done) continue;
    const st = s.status(now);
    log(`${s.id}: ${st.state.toUpperCase()}, ${st.bufferedSeconds} s buffered, ${st.chunksPlayed}/${st.chunksReceived} chunks out` +
      (st.stalledSeconds ? `, dry for ${st.stalledSeconds} s` : ''));
  }
}, 30000);

// ---------------------------------------------------------------------------------------------
// HTTP: PUT /ingest/<session>/<rendition>/<seq>   a chunk (body = MPEG-TS, headers X-Chunk-Start/End)
//       PUT /ingest/<session>/<rendition>/end     the encoder stopped; finish after the last chunk
//       GET /status                               JSON for the dashboard (needs the token)
//       GET /health                               "ok" (no token)

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_CHUNK = 64 * 1024 * 1024;

function authorized(req) {
  const got = Buffer.from(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(TOKEN);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

function reply(res, code, body) {
  res.writeHead(code, { 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > limit) { reject(Object.assign(new Error('chunk too large'), { code: 413 })); req.destroy(); return; }
      parts.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://relay');
    if (req.method === 'GET' && url.pathname === '/health') return reply(res, 200, 'ok');
    if (!authorized(req)) return reply(res, 401, { error: 'bad token' });

    if (req.method === 'GET' && url.pathname === '/status') {
      const now = Date.now();
      return reply(res, 200, { delaySeconds: DELAY_MS / 1000, streams: [...streams.values()].map((s) => s.status(now)) });
    }

    const m = url.pathname.match(/^\/ingest\/([^/]+)\/([^/]+)\/(\d+|end)$/);
    if (req.method !== 'PUT' || !m) return reply(res, 404, { error: 'not found' });
    const [, session, rendition, what] = m;
    if (!ID.test(session) || !ID.test(rendition)) return reply(res, 400, { error: 'bad id' });
    if (!config.renditions[rendition]) return reply(res, 404, { error: `unknown rendition ${rendition}` });

    const id = `${session}/${rendition}`;
    let s = streams.get(id);

    if (what === 'end') {
      const body = await readBody(req, 4096);
      let lastSeq = null;
      try { lastSeq = JSON.parse(body.toString() || '{}').lastSeq; } catch { /* ignore */ }
      if (s && Number.isInteger(lastSeq)) {
        s.endSeq = lastSeq;
        log(`${id}: encoder stopped (last chunk #${lastSeq}). Finishing after the buffer plays out.`);
      }
      return reply(res, 200, { ok: true });
    }

    const seq = Number(what);
    const start = Number(req.headers['x-chunk-start']);
    const end = Number(req.headers['x-chunk-end']);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return reply(res, 400, { error: 'missing chunk times' });

    const body = await readBody(req, MAX_CHUNK);
    if (!s) { s = new Stream(session, rendition); streams.set(id, s); }
    if (s.done) return reply(res, 200, { ok: true, note: 'stream already finished' });

    // Write to a temp name and rename: a chunk is only confirmed once it is fully on disk.
    const file = path.join(s.dir, `${String(seq).padStart(6, '0')}.ts`);
    await fs.promises.writeFile(`${file}.part`, body);
    await fs.promises.rename(`${file}.part`, file);
    s.add(seq, file, start, end);
    return reply(res, 200, { ok: true, seq });
  } catch (e) {
    return reply(res, e.code === 413 ? 413 : 500, { error: e.message });
  }
});

// ---------------------------------------------------------------------------------------------

fs.rmSync(DATA, { recursive: true, force: true });   // stage 2: leftovers from a previous run are not resumed
fs.mkdirSync(DATA, { recursive: true });
server.listen(config.port, config.host, () => {
  const missing = Object.entries(config.destinations).filter(([, d]) => !getEnv(d.keyEnv)).map(([n]) => n);
  log(`WAVS relay listening on port ${config.port}. Delay ${DELAY_MS / 1000} s. FFmpeg: ${FFMPEG}`);
  if (TEST_OUTPUT) log(`TEST MODE: the outgoing stream is written to ${TEST_OUTPUT}, not sent to YouTube.`);
  else if (missing.length) log(`! No stream key in relay/.env for: ${missing.join(', ')}.`);
  log('Waiting for the encoder. Ctrl+C to stop.');
});

process.on('SIGINT', () => {
  log('Stopping: finishing streams.');
  for (const s of streams.values()) s.finish('relay stopped');
  setTimeout(() => process.exit(0), 1500);
});

// ---------------------------------------------------------------------------------------------

function loadEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

function findFfmpeg() {
  for (const c of ['ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg']) {
    if (spawnSync(c, ['-version'], { stdio: 'ignore' }).status === 0) return c;
  }
  return null;
}
