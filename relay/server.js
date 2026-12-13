#!/usr/bin/env node
// WAVS Relay — stages 2 and 3.
//
// Receives the encoder's confirmed 2-second chunks, holds them for `delaySeconds`, then feeds them at
// an even, real-time pace into FFmpeg, which passes them to YouTube without re-encoding.
//  - An internet outage at the venue shorter than the delay never reaches viewers: the encoder keeps
//    the chunks on disk and catches up when the connection returns.
//  - If an outage outlasts the delay, the relay plays a "be right back" slate (stage 3), then resumes
//    the programme exactly where it stopped: nothing is lost; viewers are just further behind.
//  - Every piece's timestamps are rewritten (relay/ts.js) so YouTube sees one continuous stream.
//  - Chunks and their timing are kept on disk, so a relay restart mid-stream carries on.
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
import { Splicer, videoTiming, CLOCK } from './ts.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig();
const env = loadEnv(path.join(DIR, '.env'));
const LOG_LINES = [];   // the last few hundred log lines, for the control page (GET /log)
const getEnv = (k) => String(process.env[k] ?? env[k] ?? '').trim();
// Stream keys can be changed from the control page (PUT /keys/<destination>): saved in relay/.env.
const ENV_FILE = path.join(DIR, '.env');

const TOKEN = getEnv(config.tokenEnv);
if (!TOKEN) {
  console.error(`\nSTOPPED: no ${config.tokenEnv} in relay/.env. Run "npm run relay:token" (on the MacBook) or see relay/README.md.\n`);
  process.exit(1);
}
const DELAY_MS = Number(process.env.RELAY_DELAY_SECONDS || config.delaySeconds) * 1000;
const DATA = path.resolve(DIR, config.dataFolder);
const TEST_OUTPUT = process.env.RELAY_OUTPUT_FILE || '';
const PORT = Number(process.env.RELAY_PORT || config.port);
const HOST = process.env.RELAY_HOST || config.host;
const FFMPEG = process.env.FFMPEG_PATH || findTool('ffmpeg');
const FFPROBE = process.env.FFPROBE_PATH || findTool('ffprobe');
if (!FFMPEG) { console.error('\nSTOPPED: FFmpeg not found on this computer.\n'); process.exit(1); }
const SLATE_IMAGE = path.resolve(DIR, config.slateImage || 'slate.png');
const RESUME_BUFFER_S = Math.min(DELAY_MS / 2000, 10);   // rebuffer this much before leaving the slate

// Every secret we know about, so it can be blanked out of anything we print.
const SECRETS = [TOKEN, ...Object.values(config.destinations).map((d) => getEnv(d.keyEnv))].filter((s) => s.length >= 6);
const redact = (s) => SECRETS.reduce((t, k) => t.split(k).join('****'), String(s));
const log = (m) => {
  const line = `${new Date().toISOString().slice(11, 19)}  ${redact(m)}`;
  console.log(line);
  LOG_LINES.push(`${new Date().toISOString().slice(0, 10)} ${line}`);
  if (LOG_LINES.length > 500) LOG_LINES.splice(0, LOG_LINES.length - 500);
};

// ---------------------------------------------------------------------------------------------
// One incoming stream = one encoder session × one rendition (today: just "youtube").

const streams = new Map();   // "session/rendition" -> Stream

class Stream {
  constructor(session, rendition, order) {
    Object.assign(this, { session, rendition, order, id: `${session}/${rendition}` });
    this.dir = path.join(DATA, session, rendition);
    fs.mkdirSync(this.dir, { recursive: true });
    this.chunks = new Map();      // seq -> { file, start, end, arrived }: received, not yet sent out
    this.slate = null;            // { buf, duration, fromEncoder }
    this.received = 0;
    this.played = 0;
    this.slateSeconds = 0;
    this.firstArrival = null;
    this.lastArrival = Date.now();
    this.endSeq = null;
    this.nextSeq = null;
    this.started = false;
    this.done = false;
    this.nextAt = 0;              // wall-clock ms when the next piece should start going out
    this.writes = [];             // slices of the piece going out now: { at, buf }
    this.current = null;          // the piece going out now (original bytes, to resend after a reconnect)
    this.dry = false;
    this.dryAt = 0;
    this.splicer = new Splicer();
    this.outClock = null;         // output timeline position (90 kHz ticks) where the next piece starts
    this.ff = null;
    this.params = null;           // probed from the first chunk, for the relay's own slate
    this.delayMs = DELAY_MS;      // the encoder can ask for its own delay (X-Wavs-Delay) before playout starts
  }

  // ---- incoming -------------------------------------------------------------------------------

  add(seq, file, start, end, { restoring = false } = {}) {
    if (this.done || (this.started && seq < this.nextSeq) || this.chunks.has(seq)) {
      if (!restoring) fs.rm(file, { force: true }, () => {});   // duplicate or already played: harmless
      return;
    }
    const arrived = Date.now();
    this.chunks.set(seq, { file, start, end, arrived });
    this.received++;
    this.lastArrival = arrived;
    if (!restoring) fs.appendFileSync(path.join(this.dir, 'index.jsonl'), JSON.stringify({ seq, start, end }) + '\n');
    if (this.firstArrival === null) {
      this.firstArrival = arrived;
      if (!restoring) {
        log(`${this.id}: first chunk in. Going out in ${this.delayMs / 1000} s.`);
        this.prepareFallbackSlate(file, end - start);
      }
    }
  }

  setSlate(buf, duration, fromEncoder) {
    if (this.slate?.fromEncoder && !fromEncoder) return;   // the encoder's own slate wins
    this.slate = { buf, duration, fromEncoder };
    fs.writeFileSync(path.join(this.dir, 'slate.ts'), buf);
    fs.writeFileSync(path.join(this.dir, 'slate.json'), JSON.stringify({ duration, fromEncoder }));
    log(`${this.id}: slate ready (${fromEncoder ? 'made by the encoder' : 'made by the relay'}).`);
  }

  setEnd(lastSeq) {
    this.endSeq = lastSeq;
    fs.writeFileSync(path.join(this.dir, 'end.json'), JSON.stringify({ lastSeq }));
  }

  // ---- status ---------------------------------------------------------------------------------

  bufferedSeconds() {
    let s = 0;
    for (const c of this.chunks.values()) s += c.end - c.start;
    return Math.round(s * 10) / 10;
  }

  state() {
    if (this.done) return 'done';
    if (!this.started) return this.firstArrival === null ? 'waiting' : 'buffering';
    if (this.dry) return this.slate ? 'slate' : 'stalled';
    return 'live';
  }

  status(now) {
    return {
      id: this.id,
      state: this.state(),
      delaySeconds: this.delayMs / 1000,
      bufferedSeconds: this.bufferedSeconds(),
      chunksReceived: this.received,
      chunksPlayed: this.played,
      lastChunkSecondsAgo: Math.round((now - this.lastArrival) / 1000),
      drySeconds: this.dry ? Math.round((now - this.dryAt) / 1000) : 0,
      slateSecondsTotal: Math.round(this.slateSeconds),
      slateReady: !!this.slate,
      goingTo: this.targetLabel(),
    };
  }

  olderActive() {
    for (const s of streams.values()) {
      if (s !== this && !s.done && s.rendition === this.rendition && s.order < this.order && (s.started || s.chunks.size)) return s;
    }
    return null;
  }

  // ---- playout --------------------------------------------------------------------------------

  tick(now) {
    if (this.done) return;

    if (!this.started) {
      if (this.endSeq !== null && !this.chunks.size) return this.finish('nothing left to send');
      if (now - this.lastArrival > config.sessionTimeoutMinutes * 60000) return this.finish('no chunks for too long');
      if (this.firstArrival === null || now < this.firstArrival + this.delayMs || !this.chunks.size) return;
      if (this.olderActive()) return;               // let the previous session finish first
      this.nextSeq = Math.min(...this.chunks.keys());
      this.started = true;
      this.nextAt = now;
      this.startFfmpeg();
      log(`${this.id}: LIVE to ${this.targetLabel()} (${this.bufferedSeconds()} s buffered).`);
    }

    // Send the current piece in slices at real-time pace.
    while (this.writes.length && this.writes[0].at <= now) this.write(this.writes.shift().buf);
    if (this.writes.length) return;
    if (this.current) {
      if (this.current.kind === 'chunk') {
        this.played++;
        fs.rm(this.current.file, { force: true }, () => {});   // fully sent: now it can go
      }
      this.current = null;
    }
    if (now < this.nextAt - 200) return;            // not time for the next piece yet

    let c = this.chunks.get(this.nextSeq);
    if (!c && this.dry) {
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
      if (this.dry) {
        // Rebuild a little buffer before leaving the slate, so a slow catch-up doesn't flip back and forth.
        const ending = this.endSeq !== null && Math.max(...this.chunks.keys()) >= this.endSeq;
        const ready = this.bufferedSeconds() >= RESUME_BUFFER_S || ending || now - c.arrived > 15000;
        if (!ready) { if (this.slate) this.feedSlate(now); return; }
        log(`${this.id}: back on programme after ${((now - this.dryAt) / 1000).toFixed(1)} s` +
          `${this.slate ? ' of slate' : ''}. Resuming exactly where it stopped; nothing lost.`);
        this.dry = false;
      }
      this.feedChunk(this.nextSeq, c, now);
      return;
    }

    if (this.endSeq !== null && this.nextSeq > this.endSeq) return this.finish('end of stream');

    if (!this.dry) {
      this.dry = true;
      this.dryAt = now;
      log(`${this.id}: BUFFER RAN DRY at chunk #${this.nextSeq} (the venue's outage outlasted the ${this.delayMs / 1000} s delay). ` +
        (this.slate ? 'Showing the slate.' : 'No slate yet: holding.'));
    }
    if (this.slate) this.feedSlate(now);
    if (now - this.lastArrival > config.sessionTimeoutMinutes * 60000) this.finish('no chunks for too long');
  }

  feedChunk(seq, c, now) {
    let buf = null;
    try { buf = fs.readFileSync(c.file); } catch (e) { log(`${this.id}: chunk #${seq} unreadable (${e.code}); skipping.`); }
    this.chunks.delete(seq);
    this.nextSeq = seq + 1;
    if (buf) this.feed('chunk', buf, c.end - c.start, now, c.file);
    else fs.rm(c.file, { force: true }, () => {});
  }

  feedSlate(now) {
    this.slateSeconds += this.slate.duration;
    this.feed('slate', this.slate.buf, this.slate.duration, now);
  }

  // Shift the piece onto the output timeline (right after the previous one), then send it in ten
  // slices across its duration. The length is measured from the piece's own video frames, so
  // consecutive chunks keep exactly their original timing.
  feed(kind, buf, listed, now, file = null) {
    const at = Math.max(now, this.nextAt);
    const t = videoTiming(buf);
    if (!t) { log(`${this.id}: a ${kind} piece had no video; skipped.`); if (file) fs.rm(file, { force: true }, () => {}); return; }
    if (this.outClock === null) this.outClock = t.first;
    const out = this.splicer.rewrite(buf, this.outClock - t.first);
    this.outClock += t.duration;
    const duration = t.duration / CLOCK;
    this.current = { kind, buf, duration, file };
    this.schedule(out, at, duration * 1000);
    this.nextAt = at + duration * 1000;
  }

  schedule(buf, at, durMs) {
    const n = 10;
    const size = Math.ceil(buf.length / 188 / n) * 188;   // slice on packet boundaries
    for (let i = 0; i < n && i * size < buf.length; i++) {
      this.writes.push({ at: at + (i * durMs) / n, buf: buf.subarray(i * size, (i + 1) * size) });
    }
  }

  write(buf) {
    if (this.ff?.stdin?.writable && buf.length) this.ff.stdin.write(buf);
  }

  // ---- the connection to YouTube --------------------------------------------------------------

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
    const args = ['-hide_banner', '-loglevel', process.env.RELAY_FFMPEG_LOGLEVEL || 'error', '-y', '-f', 'mpegts', '-i', 'pipe:0', '-map', '0', '-c', 'copy', ...out];
    const ff = spawn(FFMPEG, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    this.ff = ff;
    ff.stdin.on('error', () => {});   // FFmpeg went away mid-write; handled on 'exit'
    ff.stderr.on('data', (d) => {
      for (const line of d.toString().split('\n')) if (line.trim()) log(`${this.id}: ffmpeg: ${line.trim()}`);
    });
    ff.on('exit', (code) => {
      if (this.ff !== ff || this.done || stopping) return;
      log(`${this.id}: connection to ${this.targetLabel()} stopped (code ${code}). Reconnecting in 2 s.`);
      this.ff = null;
      setTimeout(() => {
        if (this.done) return;
        // New connection = new timeline. Resend the piece that was going out (it starts on a keyframe).
        this.splicer = new Splicer();
        this.outClock = null;
        this.writes = [];
        this.startFfmpeg();
        const cur = this.current;
        this.nextAt = Date.now();
        if (cur) this.feed(cur.kind, cur.buf, cur.duration, Date.now(), cur.file);
      }, 2000);
    });
  }

  finish(reason) {
    if (this.done) return;
    this.done = true;
    try { fs.writeFileSync(path.join(this.dir, 'done'), ''); } catch { /* folder already gone */ }
    for (const w of this.writes) this.write(w.buf);
    this.writes = [];
    const ff = this.ff;
    this.ff = null;
    if (ff) ff.stdin.end();
    log(`${this.id}: finished (${reason}). ${this.played} chunks went out` +
      (this.slateSeconds ? `, plus ${Math.round(this.slateSeconds)} s of slate.` : '.'));
    setTimeout(() => {
      fs.rm(this.dir, { recursive: true, force: true }, () => fs.rmdir(path.dirname(this.dir), () => {}));
      streams.delete(this.id);
    }, 60000);
  }

  // ---- the relay's own slate (only used if the encoder's never arrives) -----------------------

  prepareFallbackSlate(firstChunk, duration) {
    if (!FFPROBE) return;
    const p = spawn(FFPROBE, ['-v', 'error', '-show_streams', '-of', 'json', firstChunk]);
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('exit', (code) => {
      if (code !== 0) return;
      try {
        const st = JSON.parse(out).streams;
        const v = st.find((s) => s.codec_type === 'video');
        const a = st.find((s) => s.codec_type === 'audio');
        const size = fs.existsSync(firstChunk) ? fs.statSync(firstChunk).size : 0;
        this.params = { v, a, kbps: Math.max(1000, Math.round((size * 8) / duration / 1000)) };
      } catch { return; }
      setTimeout(() => { if (!this.slate && !this.done) this.makeFallbackSlate(); }, 20000);
    });
  }

  makeFallbackSlate() {
    const { v, a, kbps } = this.params || {};
    if (!v || !fs.existsSync(SLATE_IMAGE)) return;
    const codec = { h264: 'libx264', hevc: 'libx265' }[v.codec_name];
    if (!codec) { log(`${this.id}: can't make a slate for ${v.codec_name} video.`); return; }
    const rate = v.r_frame_rate && v.r_frame_rate !== '0/0' ? v.r_frame_rate : v.avg_frame_rate;
    const [num, den] = rate.split('/').map(Number);
    const gop = Math.max(1, Math.round((num / den) * 2));
    const file = path.join(this.dir, 'slate-relay.ts');
    const sr = a?.sample_rate || 48000;
    const ch = a?.channels || 2;
    const args = ['-hide_banner', '-loglevel', 'error', '-y',
      '-loop', '1', '-framerate', rate, '-i', SLATE_IMAGE,
      '-f', 'lavfi', '-i', `anullsrc=r=${sr}:cl=${ch === 1 ? 'mono' : 'stereo'}`,
      '-map', '0:v', '-map', '1:a',
      '-vf', `scale=${v.width}:${v.height}:force_original_aspect_ratio=decrease,pad=${v.width}:${v.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=${v.pix_fmt || 'yuv420p'}`,
      '-r', rate, '-c:v', codec, '-preset', 'veryfast', '-b:v', `${kbps}k`, '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`,
      '-g', String(gop), '-keyint_min', String(gop), '-frames:v', String(gop),
      '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:a', 'aac', '-b:a', '160k', '-ar', String(sr), '-ac', String(ch),
      '-shortest', '-pes_payload_size', '0', '-f', 'mpegts', file];
    log(`${this.id}: no slate from the encoder yet; making one here (${v.width}x${v.height} ${v.codec_name}).`);
    const p = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('exit', (code) => {
      if (code !== 0 || !fs.existsSync(file)) { log(`${this.id}: couldn't make a slate: ${err.trim().split('\n').pop()}`); return; }
      if (!this.done) this.setSlate(fs.readFileSync(file), (gop * den) / num, false);
    });
  }
}

function getStream(session, rendition) {
  const id = `${session}/${rendition}`;
  let s = streams.get(id);
  if (!s) {
    const order = Math.max(-1, ...[...streams.values()].map((x) => x.order)) + 1;
    s = new Stream(session, rendition, order);
    streams.set(id, s);
  }
  return s;
}

// When a stream has run dry and a newer session for the same rendition is waiting, hand over.
function handOver() {
  for (const s of streams.values()) {
    if (s.done || !s.dry || Date.now() - s.dryAt < 5000) continue;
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
      (st.drySeconds ? `, dry for ${st.drySeconds} s` : '') + (st.slateReady ? '' : ', no slate yet'));
  }
}, 30000);

// ---------------------------------------------------------------------------------------------
// Restart safety: pick up sessions that were in progress when the relay stopped.

function restore() {
  if (!fs.existsSync(DATA)) return;
  const cutoff = Date.now() - config.sessionTimeoutMinutes * 60000;
  for (const session of fs.readdirSync(DATA).sort()) {
    const sdir = path.join(DATA, session);
    if (!fs.statSync(sdir).isDirectory()) continue;
    for (const rendition of fs.readdirSync(sdir)) {
      const dir = path.join(sdir, rendition);
      const files = fs.readdirSync(dir);
      const newest = Math.max(0, ...files.map((f) => fs.statSync(path.join(dir, f)).mtimeMs));
      if (newest < cutoff || fs.existsSync(path.join(dir, 'done'))) { fs.rmSync(dir, { recursive: true, force: true }); continue; }
      if (!files.some((f) => /^\d+\.ts$/.test(f))) { fs.rmSync(dir, { recursive: true, force: true }); continue; }
      const s = getStream(session, rendition);
      const times = new Map();
      if (fs.existsSync(path.join(dir, 'index.jsonl'))) {
        for (const line of fs.readFileSync(path.join(dir, 'index.jsonl'), 'utf8').split('\n')) {
          try { const r = JSON.parse(line); times.set(r.seq, r); } catch { /* partial line */ }
        }
      }
      for (const f of files.filter((x) => /^\d+\.ts$/.test(x))) {
        const r = times.get(parseInt(f, 10));
        if (r) s.add(r.seq, path.join(dir, f), r.start, r.end, { restoring: true });
      }
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(dir, 'slate.json'), 'utf8'));
        s.slate = { buf: fs.readFileSync(path.join(dir, 'slate.ts')), duration: meta.duration, fromEncoder: meta.fromEncoder };
      } catch { /* no slate yet */ }
      try { s.endSeq = JSON.parse(fs.readFileSync(path.join(dir, 'end.json'), 'utf8')).lastSeq; } catch { /* still running */ }
      s.firstArrival = Date.now() - s.delayMs;   // go straight back out
      log(`${s.id}: picked up after a relay restart: ${s.chunks.size} chunks (${s.bufferedSeconds()} s) waiting.`);
    }
    try { fs.rmdirSync(sdir); } catch { /* not empty */ }
  }
}

// ---------------------------------------------------------------------------------------------
// HTTP: PUT /ingest/<session>/<rendition>/<seq>   a chunk (body = MPEG-TS, headers X-Chunk-Start/End)
//       PUT /ingest/<session>/<rendition>/slate   the encoder's "be right back" clip (X-Chunk-End = length)
//       PUT /ingest/<session>/<rendition>/end     the encoder stopped; finish after the last chunk
//       GET /status                               JSON for the dashboard (needs the token)
//       GET /log                                  the last log lines (needs the token; secrets blanked)
//       PUT /keys/<destination>                   set a stream key (body = the key; saved in relay/.env)
//       GET /health                               "wavs-relay ok" (no token)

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
    if (req.method === 'GET' && url.pathname === '/health') return reply(res, 200, 'wavs-relay ok');
    if (!authorized(req)) return reply(res, 401, { error: 'bad token' });

    if (req.method === 'GET' && url.pathname === '/status') {
      const now = Date.now();
      const keys = Object.fromEntries(Object.entries(config.destinations).map(([n, d]) => [n, !!getEnv(d.keyEnv)]));
      return reply(res, 200, { delaySeconds: DELAY_MS / 1000, keys, testMode: !!TEST_OUTPUT, streams: [...streams.values()].map((s) => s.status(now)) });
    }
    if (req.method === 'GET' && url.pathname === '/log') return reply(res, 200, { lines: LOG_LINES });

    const k = url.pathname.match(/^\/keys\/([a-z0-9_-]+)$/);
    if (k && req.method === 'PUT') {
      const d = config.destinations[k[1]];
      if (!d) return reply(res, 404, { error: `unknown destination ${k[1]}` });
      const key = (await readBody(req, 4096)).toString().trim();
      if (!/^[\x21-\x7e]{0,400}$/.test(key)) return reply(res, 400, { error: 'that does not look like a stream key' });
      saveKey(d.keyEnv, key);
      log(`stream key for ${k[1]} ${key ? 'changed' : 'removed'} from the control page (used from the next stream).`);
      return reply(res, 200, { ok: true });
    }

    const m = url.pathname.match(/^\/ingest\/([^/]+)\/([^/]+)\/(\d+|end|slate)$/);
    if (req.method !== 'PUT' || !m) return reply(res, 404, { error: 'not found' });
    const [, session, rendition, what] = m;
    if (!ID.test(session) || !ID.test(rendition)) return reply(res, 400, { error: 'bad id' });
    if (!config.renditions[rendition]) return reply(res, 404, { error: `unknown rendition ${rendition}` });

    if (what === 'end') {
      const body = await readBody(req, 4096);
      let lastSeq = null;
      try { lastSeq = JSON.parse(body.toString() || '{}').lastSeq; } catch { /* ignore */ }
      const s = streams.get(`${session}/${rendition}`);
      if (s && !s.done && Number.isInteger(lastSeq)) {
        s.setEnd(lastSeq);
        log(`${s.id}: encoder stopped (last chunk #${lastSeq}). Finishing after the buffer plays out.`);
      }
      return reply(res, 200, { ok: true });
    }

    const start = Number(req.headers['x-chunk-start']);
    const end = Number(req.headers['x-chunk-end']);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return reply(res, 400, { error: 'missing chunk times' });
    const body = await readBody(req, MAX_CHUNK);
    const s = getStream(session, rendition);
    // The encoder's chosen delay for this stream (10 s to 10 min); only before playout starts.
    const wantDelay = Number(req.headers['x-wavs-delay']);
    if (!s.started && s.firstArrival === null && wantDelay >= 10 && wantDelay <= 600) s.delayMs = wantDelay * 1000;
    if (s.done) return reply(res, 200, { ok: true, note: 'stream already finished' });

    if (what === 'slate') {
      s.setSlate(body, end - start, true);
      return reply(res, 200, { ok: true });
    }

    // Write to a temp name and rename: a chunk is only confirmed once it is fully on disk.
    const seq = Number(what);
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

fs.mkdirSync(DATA, { recursive: true });
restore();
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`\nSTOPPED: something else on this computer already uses port ${PORT}. Set another "port" in relay/config.json (and the same in the encoder's relay url).\n`);
  else console.error(`\nSTOPPED: ${e.message}\n`);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  const missing = Object.entries(config.destinations).filter(([, d]) => !getEnv(d.keyEnv)).map(([n]) => n);
  log(`WAVS relay listening on ${HOST}:${PORT}. Delay ${DELAY_MS / 1000} s. FFmpeg: ${FFMPEG}`);
  if (TEST_OUTPUT) log(`TEST MODE: the outgoing stream is written to ${TEST_OUTPUT}, not sent to YouTube.`);
  else if (missing.length) log(`! No stream key in relay/.env for: ${missing.join(', ')}.`);
  log('Waiting for the encoder. Ctrl+C to stop.');
});

// Stopping the relay (Ctrl+C, or the server restarting it) keeps the buffered chunks on disk:
// if it starts again within sessionTimeoutMinutes, the stream carries on from where it was.
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  log('Stopping. Buffered chunks stay on disk and resume if the relay starts again.');
  for (const s of streams.values()) if (s.ff) s.ff.stdin.end();
  setTimeout(() => process.exit(0), 1000);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// ---------------------------------------------------------------------------------------------

function loadConfig() {
  const base = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
  const localFile = path.join(DIR, 'config.local.json');
  if (!fs.existsSync(localFile)) return base;
  const merge = (a, b) => {
    if (Array.isArray(b) || typeof b !== 'object' || b === null) return b;
    const out = { ...(a && typeof a === 'object' && !Array.isArray(a) ? a : {}) };
    for (const [k, v] of Object.entries(b)) out[k] = k in out ? merge(out[k], v) : v;
    return out;
  };
  return merge(base, JSON.parse(fs.readFileSync(localFile, 'utf8')));
}

// Change one key in relay/.env (and in memory), keeping every other line as it was.
function saveKey(name, value) {
  delete process.env[name];
  env[name] = value;
  if (value.length >= 6) SECRETS.push(value);
  let lines = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/) : [];
  const re = new RegExp(`^\\s*${name}\\s*=`);
  if (lines.some((l) => re.test(l))) lines = lines.map((l) => (re.test(l) ? `${name}=${value}` : l));
  else lines.splice(lines.length && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length, 0, `${name}=${value}`);
  fs.writeFileSync(ENV_FILE, lines.join('\n'), { mode: 0o600 });
}

function loadEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

function findTool(name) {
  for (const c of [name, `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`, `/usr/bin/${name}`]) {
    if (spawnSync(c, ['-version'], { stdio: 'ignore' }).status === 0) return c;
  }
  return null;
}
