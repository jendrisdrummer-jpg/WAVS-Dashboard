#!/usr/bin/env node
/**
 * WAVS Wall soak test (level: whatever the engine runs at: browser or Electron).
 *
 * Drives a RUNNING engine for hours with random backgrounds, clips, graphics, lyrics and brightness,
 * over HTTP and OSC (UDP), while a WebSocket "control client" checks that the live state stays
 * consistent and arrives within 500 ms of each command. Prints one line per minute and a PASS/FAIL summary.
 *
 * Run it from apps/wavs-wall (it needs the `ws` package in node_modules):
 *   node scripts/soak.mjs --minutes 480 --setup --pid <engine pid>
 *
 * Options:
 *   --url http://127.0.0.1:7300   engine address
 *   --osc 7000                    engine OSC UDP port (use --osc 0 to skip OSC)
 *   --minutes 120                 how long to run
 *   --interval 3                  seconds between commands (a little random jitter is added)
 *   --setup                       make a NEW show called "Soak test" with color cues (never touches other shows);
 *                                 at the end the show you had open is opened again and "Soak test" is deleted
 *   --keep                        with --setup: leave "Soak test" in place at the end
 *   --media file.webm             with --setup: also upload this file and use it for one background and one clip
 *   --pid 1234                    engine process id: its memory (RSS) is printed every minute
 *   --max-latency 500             ms allowed from command to the state arriving
 *   --extra-pid label=1234        more processes to watch (repeatable), e.g. --extra-pid renderer=5678
 *
 * Exit code 0 = PASS, 1 = FAIL.
 */
import dgram from 'node:dgram';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { buildOsc } from '../engine/osc.js';
import WebSocket from 'ws';

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const optAll = (n) => argv.flatMap((a, i) => (a === `--${n}` ? [argv[i + 1]] : []));
const BASE = opt('url', 'http://127.0.0.1:7300').replace(/\/$/, '');
const OSC_PORT = Number(opt('osc', 7000));
const MINUTES = Number(opt('minutes', 120));
const INTERVAL = Number(opt('interval', 3));
const MAX_LAT = Number(opt('max-latency', 500));
const PID = opt('pid') ? Number(opt('pid')) : null;
const WATCH = [...(PID ? [['engine', PID]] : []), ...optAll('extra-pid').map((s) => { const [l, p] = s.split('='); return [l, Number(p)]; })];
if (flag('help') || flag('h')) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(0); }

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];
const stamp = () => new Date().toISOString().slice(11, 19);
async function api(method, path, body, raw) {
  const res = await fetch(BASE + path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': raw ? 'application/octet-stream' : 'application/json' },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  if (!res.ok || (json && json.ok === false)) throw new Error(`${method} ${path} -> ${res.status} ${json?.error || text.slice(0, 120)}`);
  return json;
}
function rssMB(pid) {
  try { return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim()) / 1024; } catch { return null; }
}
function cpuPct(pid) {
  try { return Number(execFileSync('ps', ['-o', '%cpu=', '-p', String(pid)], { encoding: 'utf8' }).trim()); } catch { return null; }
}

// ---------- results ----------
const stats = { cmds: 0, http: 0, osc: 0, errors: 0, maxLat: 0, lat: [], wsReconnects: 0, mismatches: 0 };
const problems = [];
const problem = (m) => { stats.errors++; if (problems.length < 50) problems.push(`${stamp()} ${m}`); console.log(`  ! ${m}`); };

// ---------- setup ----------
let prevSlug = null;
let soakSlug = null;
async function setup() {
  const st = await api('GET', '/api/state');
  prevSlug = st.slug;
  const made = await api('POST', '/api/shows', { name: 'Soak test' });
  soakSlug = made.slug;
  const cur = (await api('GET', '/api/state')).show;
  const cue = (name, layer, color, extra = {}) => ({ name, layer, kind: 'color', color, target: layer === 'bg' ? 'all' : 'main', ...extra });
  const cues = [
    ...['#1e3a8a', '#7f1d1d', '#14532d', '#78350f'].map((c, i) => cue(`Soak-BG-${i + 1}`, 'bg', c)),
    ...['#9333ea', '#0891b2'].map((c, i) => cue(`Soak-Clip-${i + 1}`, 'video', c)),
    ...['#ffffff', '#facc15', '#f43f5e'].map((c, i) => cue(`Soak-Gfx-${i + 1}`, 'graphics', c, { box: { x: 0.1 + i * 0.25, y: 0.1, w: 0.2, h: 0.3 } })),
  ];
  const mediaFile = opt('media');
  if (mediaFile) {
    const name = mediaFile.split('/').pop();
    const up = await api('POST', `/api/media?name=${encodeURIComponent(name)}`, fs.readFileSync(mediaFile), true);
    cues.push({ name: 'Soak-BG-Media', layer: 'bg', kind: 'media', mediaId: up.media.id, target: 'all', loop: true });
    cues.push({ name: 'Soak-Clip-Media', layer: 'video', kind: 'media', mediaId: up.media.id, target: 'main', loop: false, end: 'clear' });
  }
  const after = (await api('GET', '/api/state')).show;
  await api('PUT', '/api/show', { show: { ...after, cues }, from: 'soak' });
  console.log(`${stamp()} Setup: created show "Soak test" (${soakSlug}) with ${cues.length} cues. Previous show: ${prevSlug}`);
}
async function teardown() {
  if (!soakSlug || flag('keep')) return;
  try {
    await api('POST', '/api/shows/open', { slug: prevSlug });
    await api('DELETE', `/api/shows/${soakSlug}`);
    console.log(`${stamp()} Cleanup: reopened "${prevSlug}" and deleted "Soak test".`);
  } catch (err) { console.log(`Cleanup failed (delete "Soak test" by hand): ${err.message}`); }
}

// ---------- control-client websocket ----------
let ws = null;
let wsLive = null;       // last live state seen on the socket
let wsShow = null;
let wsOutputs = 0;
let wsUp = false;
let liveWaiters = [];
function connectWs() {
  ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws?role=control');
  ws.on('open', () => { wsUp = true; });
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'hello') { wsLive = m.live; wsShow = m.show; }
    else if (m.type === 'live') wsLive = m.live;
    else if (m.type === 'show') wsShow = m.show;
    else return;
    wsOutputs = wsLive?.outputs ?? 0;
    liveWaiters = liveWaiters.filter((w) => !w());
  });
  ws.on('close', () => { if (wsUp && !stopping) { stats.wsReconnects++; problem('WebSocket closed; reconnecting'); } wsUp = false; if (!stopping) setTimeout(connectWs, 1000); });
  ws.on('error', () => {});
}
/** Resolve with elapsed ms once pred(live) is true, or null after MAX_LAT * 4. */
function waitFor(pred, t0) {
  return new Promise((resolve) => {
    const done = () => { if (wsLive && pred(wsLive)) { resolve(performance.now() - t0); return true; } return false; };
    if (done()) return;
    liveWaiters.push(done);
    setTimeout(() => { liveWaiters = liveWaiters.filter((w) => w !== done); resolve(null); }, MAX_LAT * 4);
  });
}

// ---------- commands ----------
const osc = OSC_PORT ? dgram.createSocket('udp4') : null;
const oscSend = (addr, args = []) => new Promise((res, rej) => osc.send(buildOsc(addr, args), OSC_PORT, new URL(BASE).hostname, (e) => (e ? rej(e) : res())));
let cues = [];
const byLayer = (l) => cues.filter((c) => c.layer === l);

function makeCommand() {
  const useOsc = osc && Math.random() < 0.4;
  const kinds = ['bg', 'bg', 'clip', 'graphic', 'lyrics', 'master'];
  const kind = pick(kinds);
  if (kind === 'bg' || kind === 'clip') {
    const cue = pick(byLayer(kind === 'bg' ? 'bg' : 'video'));
    if (!cue) return null;
    const layer = cue.layer;
    return {
      label: `${useOsc ? 'osc' : 'http'} fire ${cue.name}`, useOsc,
      send: () => (useOsc ? oscSend(`/fire/${encodeURIComponent(cue.name)}`) : api('GET', `/api/fire/${encodeURIComponent(cue.id)}`)),
      // A clip with end:'clear' may already have finished when we look, so only check that it arrived or cleared.
      pred: (l) => l.layers[layer]?.cueId === cue.id,
    };
  }
  if (kind === 'graphic') {
    const cue = pick(byLayer('graphics'));
    if (!cue) return null;
    const on = !(wsLive?.layers.graphics || []).some((g) => g.cueId === cue.id);
    return {
      label: `${useOsc ? 'osc' : 'http'} graphic ${cue.name} ${on ? 'on' : 'off'}`, useOsc,
      send: () => (useOsc ? oscSend(`/graphic/${encodeURIComponent(cue.name)}`, [on ? 1 : 0]) : api('GET', `/api/graphic/${encodeURIComponent(cue.id)}/${on ? 'on' : 'off'}`)),
      pred: (l) => l.layers.graphics.some((g) => g.cueId === cue.id) === on,
    };
  }
  if (kind === 'lyrics') {
    const on = !wsLive?.lyrics.on;
    return {
      label: `${useOsc ? 'osc' : 'http'} lyrics ${on ? 'on' : 'off'}`, useOsc,
      send: () => (useOsc ? oscSend('/lyrics', [on ? 1 : 0]) : api('GET', `/api/lyrics/${on ? 'on' : 'off'}`)),
      pred: (l) => l.lyrics.on === on,
    };
  }
  const v = (20 + rnd(81)) / 100; // 0.20 - 1.00
  return {
    label: `${useOsc ? 'osc' : 'http'} master ${v}`, useOsc,
    send: () => (useOsc ? oscSend('/master', [Math.round(v * 100)]) : api('GET', `/api/master/${v}`)),
    pred: (l) => Math.abs(l.master - v) < 0.011,
  };
}

async function runOne() {
  const c = makeCommand();
  if (!c) return;
  if (!wsUp) { problem(`skipped "${c.label}": WebSocket not connected`); return; }
  stats.cmds++; c.useOsc ? stats.osc++ : stats.http++;
  const t0 = performance.now();
  const waiting = waitFor(c.pred, t0);
  try { await c.send(); } catch (err) { problem(`${c.label}: ${err.message}`); return; }
  const lat = await waiting;
  if (lat === null) { problem(`${c.label}: state never arrived on the WebSocket (>${MAX_LAT * 4} ms)`); stats.maxLat = Math.max(stats.maxLat, MAX_LAT * 4); return; }
  stats.lat.push(lat);
  stats.maxLat = Math.max(stats.maxLat, lat);
  if (lat > MAX_LAT) problem(`${c.label}: took ${lat.toFixed(0)} ms (limit ${MAX_LAT})`);
}

/** The live state on the socket must equal the engine's own answer once things are quiet. */
async function checkConsistency() {
  const pick = (l) => JSON.stringify({ bg: l.layers.bg?.cueId ?? null, camera: l.layers.camera?.cueId ?? null, video: l.layers.video?.cueId ?? null, gfx: l.layers.graphics.map((g) => g.cueId).sort(), lyrics: l.lyrics.on, blackout: l.blackout, master: Math.round(l.master * 1000) });
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(150);
    let http;
    try { http = (await api('GET', '/api/state')).live; } catch (err) { problem(`GET /api/state: ${err.message}`); return; }
    if (wsLive && pick(wsLive) === pick(http)) return;
  }
  stats.mismatches++;
  problem(`state mismatch: websocket ${pick(wsLive || { layers: { graphics: [] }, lyrics: {} })} vs http ${pick((await api('GET', '/api/state')).live)}`);
}

// ---------- main ----------
let stopping = false;
const startAt = Date.now();
const samples = []; // [minute, {label: rss}]
function pct(arr, p) { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }
function minuteLine(min) {
  const mem = WATCH.map(([l, p]) => { const r = rssMB(p); return r === null ? `${l}=gone` : `${l}=${r.toFixed(0)}MB/${cpuPct(p)}%cpu`; });
  samples.push([min, Object.fromEntries(WATCH.map(([l, p]) => [l, rssMB(p)]))]);
  console.log(`${stamp()} t=${String(min).padStart(4)}m cmds=${stats.cmds} (http ${stats.http}/osc ${stats.osc}) errors=${stats.errors} maxLat=${stats.maxLat.toFixed(0)}ms outputs=${wsOutputs} ${mem.join(' ')}`.trim());
}

async function main() {
  console.log(`WAVS Wall soak test: ${BASE}  osc=${OSC_PORT || 'off'}  ${MINUTES} min  every ~${INTERVAL}s  (level: whatever the engine runs at)`);
  try { await api('GET', '/api/info'); } catch (err) { console.error(`Cannot reach the engine at ${BASE}: ${err.message}`); process.exit(2); }
  if (flag('setup')) await setup();
  cues = (await api('GET', '/api/state')).show.cues;
  if (!cues.some((c) => c.layer === 'bg')) { console.error('The open show has no background cues. Use --setup.'); process.exit(2); }
  connectWs();
  for (let i = 0; i < 50 && !wsLive; i++) await sleep(100);
  if (!wsLive) { console.error('WebSocket did not connect.'); process.exit(2); }
  if (!flag('setup')) console.log(`${stamp()} Using the open show (${cues.length} cues). It will be changed live while the test runs.`);
  if (!wsOutputs) console.log('  note: no output page is connected, so this tests the engine only (open /output to include the page).');
  minuteLine(0);

  const end = startAt + MINUTES * 60_000;
  let nextMinute = 1;
  let n = 0;
  while (!stopping && Date.now() < end) {
    await runOne();
    if (++n % 5 === 0) await checkConsistency();
    const elapsedMin = Math.floor((Date.now() - startAt) / 60_000);
    while (nextMinute <= elapsedMin) minuteLine(nextMinute++);
    await sleep(Math.max(0, INTERVAL * 1000 * (0.5 + Math.random())));
  }
  await sleep(300);
  await checkConsistency();
  finish();
}

async function finish() {
  stopping = true;
  const mins = (Date.now() - startAt) / 60_000;
  minuteLine(Math.round(mins));
  ws?.close(); osc?.close();
  await teardown();
  const verdicts = [];
  if (stats.cmds < 10) verdicts.push(`only ${stats.cmds} commands ran`);
  if (stats.errors) verdicts.push(`${stats.errors} errors`);
  if (stats.maxLat > MAX_LAT) verdicts.push(`max latency ${stats.maxLat.toFixed(0)} ms > ${MAX_LAT}`);
  const memLines = [];
  for (const [label] of WATCH) {
    const series = samples.map(([m, o]) => [m, o[label]]).filter(([, v]) => v != null);
    if (series.length < 2) { verdicts.push(`${label}: no memory samples (process gone?)`); continue; }
    const first = series[0][1], last = series.at(-1)[1];
    // Baseline after warm-up: the sample nearest 10% of the run (at most 5 min in).
    const warm = Math.min(5, Math.max(1, mins * 0.1));
    const base = (series.find(([m]) => m >= warm) || series[0])[1];
    const tail = series.slice(-3).reduce((a, [, v]) => a + v, 0) / Math.min(3, series.length);
    const peak = Math.max(...series.map(([, v]) => v));
    const perHour = mins > warm ? ((tail - base) / (mins - warm)) * 60 : 0;
    memLines.push(`  ${label}: start ${first.toFixed(0)} MB, after warm-up ${base.toFixed(0)} MB, end ${last.toFixed(0)} MB, peak ${peak.toFixed(0)} MB, trend ${perHour >= 0 ? '+' : ''}${perHour.toFixed(1)} MB/hour`);
    if (mins >= 20 && tail > base * 1.25 + 50) verdicts.push(`${label} memory grew ${base.toFixed(0)} -> ${tail.toFixed(0)} MB after warm-up`);
  }
  console.log('\n===== SOAK SUMMARY =====');
  console.log(`Duration ${mins.toFixed(1)} min; commands ${stats.cmds} (http ${stats.http}, osc ${stats.osc}); errors ${stats.errors}; state mismatches ${stats.mismatches}; websocket drops ${stats.wsReconnects}`);
  console.log(`Latency command->state: median ${pct(stats.lat, 0.5).toFixed(0)} ms, p95 ${pct(stats.lat, 0.95).toFixed(0)} ms, max ${stats.maxLat.toFixed(0)} ms (limit ${MAX_LAT})`);
  console.log(memLines.length ? memLines.join('\n') : '  (no --pid given: engine memory not measured. Watch Activity Monitor.)');
  if (problems.length) console.log('First problems:\n' + problems.slice(0, 15).map((p) => '  ' + p).join('\n'));
  console.log(verdicts.length ? `RESULT: FAIL (${verdicts.join('; ')})` : 'RESULT: PASS');
  process.exit(verdicts.length ? 1 : 0);
}
process.on('SIGINT', () => { console.log('\nStopped early.'); finish(); });
process.on('SIGTERM', () => { finish(); });
main().catch((err) => { console.error(err); process.exit(2); });
