#!/usr/bin/env node
/**
 * WAVS Wall soak test for the 0.2 engine (numbered layers + service list).
 * Level of a result: whatever the engine runs as (node bin/start.js = browser level, the installed app = electron,
 * the installed app on the Mac Studio with the wall lit = hardware).
 *
 * It drives a RUNNING engine for hours with a realistic service: next/prev through the service list, jumping to a
 * scene, cues fired on every layer, stack (several-at-once) layers switched on and off, a layer cleared, everything
 * cleared, blackout on/off, lyrics on/off and wall brightness. About 70% of the commands go over HTTP (what Companion's
 * HTTP buttons send) and 30% over OSC/UDP. After each command the script reads /api/state and checks the wall really
 * went to the state the command asked for.
 *
 * It needs only Node 18+ (no npm install, no other files). Everything is in this one file.
 *   From the repo:           node scripts/soak.mjs --hours 8
 *   On a Mac with the app:   ELECTRON_RUN_AS_NODE=1 "/Applications/WAVS Wall.app/Contents/MacOS/WAVS Wall" soak.mjs --hours 8
 *   (see docs/wall/HARDWARE-TESTS.md, "Overnight soak")
 *
 * Log: ~/Documents/WAVS Wall/logs/soak-YYYY-MM-DD.csv (change with --log-dir or --log).
 *   Columns: timestamp,type,command,latency_ms,http_status,rev,proc,pid,rss_mb,cpu_pct,note
 *   type=cmd: one row per command (http_status is "udp" for OSC). type=proc: one row per process every --sample-min minutes.
 *
 * Options (all optional):
 *   --hours 8 | --minutes 480      how long to run (default 8 hours)
 *   --url http://127.0.0.1:7300    engine address
 *   --osc 7000                     engine OSC UDP port (0 = HTTP only)
 *   --interval 20                  average seconds between commands (jittered 50-150%)
 *   --sample-min 5                 minutes between memory/CPU samples
 *   --proc "WAVS Wall"             pattern for `pgrep -f`: which processes to sample (default: every "WAVS Wall" process)
 *   --pids 123,456                 sample exactly these pids instead of using pgrep
 *   --use-open-show                drive the show that is open (its scenes and cues) instead of making a "Soak test" show
 *   --media /path/clip.mp4         with the default "Soak test" show: also upload this file; it loops on the bottom layer
 *                                  and plays once on the second layer. Real video is what finds decoder leaks.
 *   --keep                         leave the "Soak test" show in place at the end (default: reopen your show, delete it)
 *   --log-dir DIR | --log FILE.csv where to write the CSV
 *   Thresholds (PASS/FAIL):  --max-p95 50 (ms)  --max-latency 1000 (ms)  --max-growth 50 (MB/hour per process, after the warm-up)
 *                            --warmup 30 (minutes ignored for growth)  --growth-span 30 (minutes of data needed after it)  --max-rss 4096 (MB)  --max-errors 0
 *
 * Exit code: 0 PASS, 1 FAIL, 2 could not start.
 */
import dgram from 'node:dgram';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ---------------------------------------------------------------- args
const argv = process.argv.slice(2);
const has = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
if (has('help') || has('h')) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(0); }
const BASE = opt('url', 'http://127.0.0.1:7300').replace(/\/$/, '');
const OSC_PORT = Number(opt('osc', 7000));
const MINUTES = opt('minutes') ? Number(opt('minutes')) : Number(opt('hours', 8)) * 60;
const INTERVAL = Number(opt('interval', 20));
const SAMPLE_MIN = Number(opt('sample-min', 5));
const PROC = opt('proc', 'WAVS Wall');
const FIXED_PIDS = opt('pids') ? opt('pids').split(',').map(Number).filter(Boolean) : null;
const T = {
  p95: Number(opt('max-p95', 50)), max: Number(opt('max-latency', 1000)), growth: Number(opt('max-growth', 50)),
  warmup: Number(opt('warmup', 30)), span: Number(opt('growth-span', 30)), rss: Number(opt('max-rss', 4096)), errors: Number(opt('max-errors', 0)),
};
if (!(MINUTES > 0) || !(INTERVAL > 0) || !(SAMPLE_MIN > 0)) { console.error('Bad --hours/--minutes/--interval/--sample-min.'); process.exit(2); }

// ---------------------------------------------------------------- helpers
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];
const hhmmss = () => new Date().toTimeString().slice(0, 8);
const pad2 = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const mb = (n) => (n == null ? '?' : `${n.toFixed(0)} MB`);

async function http(method, p, body, raw) {
  const t0 = performance.now();
  try {
    const res = await fetch(BASE + p, {
      method,
      headers: body === undefined ? undefined : { 'content-type': raw ? 'application/octet-stream' : 'application/json' },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text, ms: performance.now() - t0, ok: res.ok && !(json && json.ok === false) };
  } catch (err) {
    return { status: 0, json: null, text: String(err.message || err), ms: performance.now() - t0, ok: false };
  }
}
const getState = async () => { const r = await http('GET', '/api/state'); return r.ok ? r.json : null; };

/** Minimal OSC encoder (strings, ints, floats), so this file needs nothing else. */
function oscPacket(address, args = []) {
  const padded = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]);
  const parts = [padded(Buffer.from(address))];
  let tags = ',';
  const data = [];
  for (const a of args) {
    if (typeof a === 'number' && Number.isInteger(a)) { tags += 'i'; const b = Buffer.alloc(4); b.writeInt32BE(a); data.push(b); }
    else if (typeof a === 'number') { tags += 'f'; const b = Buffer.alloc(4); b.writeFloatBE(a); data.push(b); }
    else { tags += 's'; data.push(padded(Buffer.from(String(a)))); }
  }
  return Buffer.concat([parts[0], padded(Buffer.from(tags)), ...data]);
}
const osc = OSC_PORT ? dgram.createSocket('udp4') : null;
const oscSend = (address, args) => new Promise((res, rej) => osc.send(oscPacket(address, args), OSC_PORT, new URL(BASE).hostname, (e) => (e ? rej(e) : res())));

// ---------------------------------------------------------------- CSV log
const csvField = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
let LOG = opt('log') || null;
function openLog() {
  if (!LOG) {
    const dir = opt('log-dir') || path.join(os.homedir(), 'Documents', 'WAVS Wall', 'logs');
    fs.mkdirSync(dir, { recursive: true });
    let f = path.join(dir, `soak-${today()}.csv`);
    for (let i = 2; fs.existsSync(f); i++) f = path.join(dir, `soak-${today()}-${i}.csv`);
    LOG = f;
  } else fs.mkdirSync(path.dirname(path.resolve(LOG)), { recursive: true });
  fs.writeFileSync(LOG, 'timestamp,type,command,latency_ms,http_status,rev,proc,pid,rss_mb,cpu_pct,note\n');
}
const logRow = (r) => fs.appendFileSync(LOG, [new Date().toISOString(), r.type, r.command, r.latency ?? '', r.status ?? '', r.rev ?? '', r.proc ?? '', r.pid ?? '', r.rss ?? '', r.cpu ?? '', r.note ?? ''].map(csvField).join(',') + '\n');

// ---------------------------------------------------------------- process sampling (ps)
function labelOf(cmd) {
  const t = /--type=([\w-]+)/.exec(cmd);
  if (t) return t[1] === 'gpu-process' ? 'gpu' : t[1];
  if (/crashpad/i.test(cmd)) return 'crashpad';
  return 'main';
}
function listPids() {
  if (FIXED_PIDS) return FIXED_PIDS;
  try {
    return execFileSync('pgrep', ['-f', PROC], { encoding: 'utf8' }).split(/\s+/).map(Number).filter((p) => p && p !== process.pid);
  } catch { return []; } // pgrep exits 1 when nothing matches
}
/** Returns [{ pid, label, rss (MB), cpu (%) }] for the processes that match, never this script itself. */
function sampleProcs() {
  const pids = listPids();
  if (!pids.length) return [];
  let out = '';
  try { out = execFileSync('ps', ['-o', 'pid=,rss=,%cpu=,command=', '-p', pids.join(',')], { encoding: 'utf8' }); } catch (err) { out = err.stdout?.toString() || ''; }
  const rows = [];
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/.exec(line);
    if (!m) continue;
    const [, pid, rss, cpu, cmd] = m;
    if (Number(pid) === process.pid || /soak(-lite)?\.(mjs|sh)/.test(cmd)) continue; // not ourselves (or the shell script alternative)
    rows.push({ pid: Number(pid), label: labelOf(cmd), rss: Number(rss) / 1024, cpu: Number(cpu) });
  }
  return rows;
}

// ---------------------------------------------------------------- results
const R = { cmds: 0, http: 0, osc: 0, errors: 0, lat: [], latHttp: [], latOsc: [], byCmd: {}, problems: [], noEffect: 0, endRev: null };
const problem = (msg) => { R.errors++; if (R.problems.length < 40) R.problems.push(`${hhmmss()} ${msg}`); console.log(`  ! ${msg}`); };
const procs = new Map(); // "label:pid" -> { label, pid, series: [[tMin, rss]], cpu: [] }
const verdicts = [];
let startAt = Date.now();
let outputsAtStart = null, outputsLost = false, lastOutputs = null;
const tMin = () => (Date.now() - startAt) / 60_000;

function takeSample(rev) {
  const t = tMin();
  const rows = sampleProcs();
  const seen = new Set();
  let total = 0;
  for (const p of rows) {
    const key = `${p.label}:${p.pid}`;
    seen.add(key);
    if (!procs.has(key)) procs.set(key, { label: p.label, pid: p.pid, firstT: t, series: [], cpu: [], gone: null });
    const e = procs.get(key);
    e.series.push([t, p.rss]); e.cpu.push(p.cpu); total += p.rss;
    logRow({ type: 'proc', command: 'sample', rev, proc: p.label, pid: p.pid, rss: p.rss.toFixed(1), cpu: p.cpu });
  }
  for (const [key, e] of procs) if (!seen.has(key) && e.gone == null) {
    e.gone = t;
    const msg = `process ${e.label} (pid ${e.pid}) is gone at t=${t.toFixed(0)} min`;
    verdicts.push(msg); problem(msg); logRow({ type: 'proc', command: 'gone', rev, proc: e.label, pid: e.pid, note: 'process disappeared' });
  }
  return { rows, total };
}

// ---------------------------------------------------------------- the show to drive
let prevSlug = null, soakSlug = null, initialMaster = 1;
let M = { layers: [], cues: [], scenes: [] }; // what we drive: layers (top first), cues, playable scenes
const refreshModel = (st) => { M = { layers: st.show.layers, cues: st.show.cues, scenes: (st.show.scenes || []).filter((k) => k.kind !== 'header') }; };
const layerNo = (l) => M.layers.findIndex((x) => x.id === l.id) + 1;
const cueLayer = (c) => M.layers.find((l) => l.id === c.layer);

async function setupShow() {
  const st = await getState();
  prevSlug = st.slug;
  const made = await http('POST', '/api/shows', { name: 'Soak test' });
  if (!made.ok) throw new Error(`could not create the Soak test show: ${made.text.slice(0, 120)}`);
  soakSlug = made.json.slug;
  let cur = (await getState()).show;
  const colors = ['#1e3a8a', '#7f1d1d', '#14532d', '#78350f', '#4c1d95', '#0e7490'];
  const cues = [];
  cur.layers.forEach((l, i) => {
    for (const [j, nm] of ['A', 'B', 'C'].entries()) cues.push({ id: `sk-${l.id}-${nm}`, name: `L${i + 1}-${nm}`, layer: l.id, kind: 'color', color: colors[(i * 3 + j) % colors.length], target: 'all', loop: true, end: 'loop', ...(l.mode === 'stack' ? { box: { x: 0.1 + j * 0.25, y: 0.1, w: 0.2, h: 0.3 } } : {}) });
  });
  const file = opt('media');
  if (file) {
    const up = await http('POST', `/api/media?name=${encodeURIComponent(path.basename(file))}`, fs.readFileSync(file), true);
    if (!up.ok) throw new Error(`media upload failed: ${up.text.slice(0, 120)}`);
    const bottom = cur.layers.at(-1), second = cur.layers[1] || bottom;
    cues.push({ id: 'sk-media-loop', name: 'Media-Loop', layer: bottom.id, kind: 'media', mediaId: up.json.media.id, target: 'all', loop: true, end: 'loop' });
    cues.push({ id: 'sk-media-clip', name: 'Media-Clip', layer: second.id, kind: 'media', mediaId: up.json.media.id, target: 'main', loop: false, end: 'hold' });
    cur = (await getState()).show;
  }
  const byLayer = (id) => cues.filter((c) => c.layer === id);
  const names = ['Walk-in', 'Welcome', 'Worship 1', 'Worship 2', 'Message', 'Closing'];
  const scenes = [{ id: 'sk-h1', kind: 'header', name: 'Soak: before' }];
  names.forEach((nm, k) => {
    if (k === 2) scenes.push({ id: 'sk-h2', kind: 'header', name: 'Soak: worship' });
    const set = {};
    cur.layers.forEach((l, i) => {
      const list = byLayer(l.id);
      if ((k + i) % 5 === 4) return;                 // leave this layer alone
      if ((k + i) % 5 === 3) { set[l.id] = null; return; } // clear it
      set[l.id] = l.mode === 'stack' ? { on: [list[k % 3].id, list[(k + 1) % 3].id].slice(0, 1 + (k % 2)), only: true } : list[(k + i) % list.length].id;
    });
    scenes.push({ id: `sk-s${k + 1}`, kind: 'scene', name: `S${k + 1} ${nm}`, color: '', set, lyrics: ['on', 'off', 'keep'][k % 3], notes: '' });
  });
  const put = await http('PUT', '/api/show', { show: { ...cur, cues, scenes }, from: 'soak' });
  if (!put.ok) throw new Error(`could not save the Soak test show: ${put.text.slice(0, 160)}`);
  console.log(`${hhmmss()} Made show "Soak test" (${soakSlug}): ${cur.layers.length} layers, ${cues.length} cues, ${scenes.filter((s) => s.kind === 'scene').length} scenes. Your show "${prevSlug}" is untouched and comes back at the end.`);
}
async function teardown() {
  try { await http('GET', '/api/blackout/off'); await http('GET', `/api/master/${Math.round(initialMaster * 100)}`); } catch { /* ignore */ }
  if (!soakSlug || has('keep')) return;
  const o = await http('POST', '/api/shows/open', { slug: prevSlug });
  const d = o.ok ? await http('DELETE', `/api/shows/${soakSlug}`) : o;
  console.log(d.ok ? `${hhmmss()} Reopened "${prevSlug}" and deleted "Soak test".` : `Cleanup failed (${d.text.slice(0, 100)}): reopen your show and delete "Soak test" by hand.`);
}

// ---------------------------------------------------------------- commands
const liveOf = (st, l) => { const v = st.live.layers[l.id]; return Array.isArray(v) ? v : v ? [v] : []; };
const isOn = (st, cue) => liveOf(st, cueLayer(cue)).some((e) => e.cueId === cue.id);
const emptyLayer = (st, l) => liveOf(st, l).length === 0;
/** What scene /api/next or /prev goes to, the way the engine decides it. */
function sceneAfter(st, dir) {
  const list = M.scenes;
  const i = list.findIndex((k) => k.id === st.live.scene?.id);
  const was = st.live.scene?.index;
  let n;
  if (i >= 0) n = Math.min(list.length - 1, Math.max(0, i + dir));
  else if (Number.isInteger(was)) n = Math.min(list.length - 1, Math.max(0, dir > 0 ? was : was - 1));
  else n = dir > 0 ? 0 : list.length - 1;
  return list[n];
}
const sceneArrived = (after, scene) => after.live.scene?.id === scene.id
  && M.layers.every((l) => typeof scene.set?.[l.id] !== 'string' || (liveOf(after, l).at(-1)?.cueId === scene.set[l.id]) || cueEndsItself(scene.set[l.id]));
const cueEndsItself = (id) => M.cues.find((c) => c.id === id)?.end === 'clear';
const uniqueName = (list, x) => list.filter((y) => y.name === x.name).length === 1;

const isClipEntry = (e) => { const c = M.cues.find((x) => x.id === e.cueId); return c?.kind === 'media' && c.id.startsWith('sk-media'); };
const entryOf = (st, cue) => liveOf(st, cueLayer(cue)).find((e) => e.cueId === cue.id);
const isPaused = (e) => !!e && typeof e.paused === 'number';
/**
 * The newer features (only when --media made the clips): fire the loop / the play-once clip, pause / play / playpause with
 * and without a layer, re-fire a paused loop (must resume, not restart paused), and an occasional /output reload.
 */
function transportCommand(st) {
  const loop = M.cues.find((c) => c.id === 'sk-media-loop'), clip = M.cues.find((c) => c.id === 'sk-media-clip');
  if (!loop || !clip) return null;
  const loopE = entryOf(st, loop), clipE = entryOf(st, clip);
  const w = Math.random() * 100;
  if (w < 6) return { name: 'reload /output', http: '/api/output/reload', method: 'POST', osc: null, waitOutputs: true, check: (_b, a) => a.live.outputs >= 1 };
  if (w < 24) { const c = Math.random() < 0.6 ? loop : clip; return { name: `fire ${c.name} (${c.loop ? 'loop' : 'play once'})`, http: `/api/fire/${c.id}`, osc: ['/wall/fire', [c.id]], check: (_b, a) => isOn(a, c) }; }
  if (w < 36 && isPaused(loopE)) return { name: 're-fire paused loop', http: `/api/fire/${loop.id}`, osc: ['/wall/fire', [loop.id]], check: (_b, a) => isOn(a, loop) && !isPaused(entryOf(a, loop)) };
  if (!loopE && !clipE) return null;
  const withLayer = Math.random() < 0.5;
  const target = loopE && (!clipE || Math.random() < 0.6) ? loop : clip;
  const ln = layerNo(cueLayer(target));
  const verb = pick(['pause', 'play', 'playpause']);
  const sel = (a) => (withLayer ? entryOf(a, target) : entryOf(a, loop)); // no layer: judge the loop (a finished held clip is left alone)
  if (!withLayer && (!loopE || clipE)) return null; // no layer: the engine picks the timed clip's layer, so only judge it when the loop is alone
  const was = isPaused(sel(st));
  const expect = verb === 'pause' ? true : verb === 'play' ? false : !was;
  return { name: `${verb} ${withLayer ? `layer ${ln}` : '(no layer)'}`, http: `/api/${verb}${withLayer ? `/${ln}` : ''}`, osc: [`/wall/${verb}`, withLayer ? [String(ln)] : []], check: (_b, a) => isPaused(sel(a)) === expect };
}

/** A command: { name, http: path, osc: [address, args] | null, check(before, after) }. */
function buildCommand(st) {
  const L = M.layers, cues = M.cues, scenes = M.scenes;
  const singles = cues.filter((c) => cueLayer(c)?.mode === 'single');
  const stacks = cues.filter((c) => cueLayer(c)?.mode === 'stack');
  const last = scenes[scenes.length - 1];
  const w = Math.random() * 100;
  const media = transportCommand(st);
  if (media && Math.random() < 0.3) return media;
  if (w < 40 && scenes.length) {
    const atEnd = st.live.scene?.id === last.id;
    if (atEnd && Math.random() < 0.7) { const s = scenes[0]; return { name: `scene "${s.name}" (restart the service)`, http: `/api/scene/${encodeURIComponent(s.name)}`, osc: ['/wall/scene', [s.name]], check: (_b, a) => sceneArrived(a, s) }; }
    const t = sceneAfter(st, 1);
    return { name: atEnd ? 'next (at the end: stays)' : 'next', http: '/api/next', osc: Math.random() < 0.5 ? ['/wall/go', ['next']] : ['/wall/next', []], check: (_b, a) => sceneArrived(a, t) };
  }
  if (w < 44 && scenes.length) { const t = sceneAfter(st, -1); return { name: 'prev', http: '/api/prev', osc: ['/wall/go', ['prev']], check: (_b, a) => sceneArrived(a, t) }; }
  if (w < 48 && scenes.length) { const s = pick(scenes); return { name: `scene "${s.name}"`, http: `/api/scene/${encodeURIComponent(uniqueName(scenes, s) ? s.name : s.id)}`, osc: ['/wall/scene', [uniqueName(scenes, s) ? s.name : s.id]], check: (_b, a) => sceneArrived(a, s) }; }
  if (w < 62 && singles.length) {
    const c = pick(singles);
    return { name: `fire ${c.name} (layer ${layerNo(cueLayer(c))})`, http: `/api/fire/${encodeURIComponent(c.id)}`, osc: ['/wall/fire', [uniqueName(cues, c) ? c.name : c.id]], check: (_b, a) => isOn(a, c) || (c.end === 'clear' && emptyLayer(a, cueLayer(c))) };
  }
  if (w < 76 && stacks.length) {
    const c = pick(stacks);
    const on = Math.random() < 0.6;
    if (Math.random() < 0.25) { const was = isOn(st, c); return { name: `fire ${c.name} (stack toggle)`, http: `/api/fire/${encodeURIComponent(c.id)}`, osc: ['/wall/fire', [c.id]], check: (_b, a) => isOn(a, c) === !was }; }
    return { name: `graphic ${c.name} ${on ? 'on' : 'off'}`, http: `/api/graphic/${encodeURIComponent(c.id)}/${on ? 'on' : 'off'}`, osc: [`/wall/graphic/${c.id}`, [on ? 1 : 0]], check: (_b, a) => isOn(a, c) === on };
  }
  if (w < 82) { const l = pick(L); return { name: `clear layer ${layerNo(l)}`, http: `/api/clear/${layerNo(l)}`, osc: ['/wall/clear', [String(layerNo(l))]], check: (_b, a) => emptyLayer(a, l) }; }
  if (w < 85) return { name: 'clear everything', http: '/api/clear', osc: ['/wall/clear', []], check: (_b, a) => L.every((l) => emptyLayer(a, l)) };
  if (w < 89) return { name: 'blackout on', http: '/api/blackout/on', osc: ['/wall/blackout', [1]], check: (_b, a) => a.live.blackout === true, then: 'blackout off' };
  if (w < 94) { const on = !st.live.lyrics.on; return { name: `lyrics ${on ? 'on' : 'off'}`, http: `/api/lyrics/${on ? 'on' : 'off'}`, osc: ['/wall/lyrics', [on ? 1 : 0]], check: (_b, a) => a.live.lyrics.on === on }; }
  const v = 30 + rnd(71);
  return { name: `master ${v}`, http: `/api/master/${v}`, osc: ['/wall/master', [v / 100]], check: (_b, a) => Math.abs(a.live.master - v / 100) < 0.011 };
}
const BLACKOUT_OFF = { name: 'blackout off', http: '/api/blackout/off', osc: ['/wall/blackout', [0]], check: (_b, a) => a.live.blackout === false };

/** Send one command, time it, then check the wall really changed. Latency: HTTP = request round trip; OSC = send until the state shows it. */
async function runCommand(cmd, forceHttp) {
  const before = await getState();
  if (!before) { R.cmds++; problem(`${cmd.name}: engine not answering (GET /api/state)`); logRow({ type: 'cmd', command: cmd.name, status: 0, note: 'engine not answering' }); return; }
  const useOsc = Boolean(osc && cmd.osc && !forceHttp && Math.random() < 0.3);
  R.cmds++; useOsc ? R.osc++ : R.http++;
  let latency, status, note = 'ok', rev = before.rev, after = null;
  if (useOsc) {
    const t0 = performance.now();
    try { await oscSend(...cmd.osc); } catch (err) { problem(`${cmd.name}: OSC send failed: ${err.message}`); logRow({ type: 'cmd', command: `osc ${cmd.osc[0]} ${cmd.name}`, status: 'udp', note: `send failed: ${err.message}` }); return; }
    status = 'udp';
    for (;;) {
      const a = await getState();
      if (a && cmd.check(before, a)) { after = a; latency = performance.now() - t0; break; }
      if (performance.now() - t0 > 2500) { latency = performance.now() - t0; note = 'no effect within 2.5 s'; break; }
      await sleep(8);
    }
  } else {
    const r = await http(cmd.method || 'GET', cmd.http);
    latency = r.ms; status = r.status;
    if (!r.ok) note = `HTTP ${r.status} ${(r.json?.error || r.text).slice(0, 80)}`;
    else {
      if (cmd.waitOutputs) await sleep(1500); // let the old page drop before looking for the new one
      for (let i = 0; i < (cmd.waitOutputs ? 200 : 6); i++) { // a /output reload: wait up to 8 s for the page to reconnect
        const a = await getState();
        if (a && cmd.check(before, a)) { after = a; break; }
        await sleep(40);
      }
      if (!after) note = 'ok but the wall did not go to the asked state';
    }
  }
  if (cmd.waitOutputs && !after) outputsLost = true; // the page did not come back after a reload
  if (after) { rev = after.rev; const o = after.live.outputs; lastOutputs = o; if (outputsAtStart == null) outputsAtStart = o; if (outputsAtStart > 0 && o === 0) outputsLost = true; }
  const label = `${useOsc ? 'osc' : 'http'} ${useOsc ? cmd.osc[0] : cmd.http} [${cmd.name}]`;
  logRow({ type: 'cmd', command: label, latency: latency.toFixed(1), status, rev, note });
  if (note !== 'ok') { problem(`${label}: ${note}`); if (note.startsWith('no effect') || note.startsWith('ok but')) R.noEffect++; return; }
  R.lat.push(latency); (useOsc ? R.latOsc : R.latHttp).push(latency);
  const k = cmd.name.replace(/".*"|\(.*\)|\d+/g, '').trim();
  R.byCmd[k] = (R.byCmd[k] || 0) + 1;
}

// ---------------------------------------------------------------- main
let stopping = false;
async function main() {
  const probe = await http('GET', '/api/info');
  if (!probe.ok) { console.error(`Cannot reach the engine at ${BASE}: ${probe.text}\nIs WAVS Wall open? (For the browser version: node bin/start.js)`); process.exit(2); }
  openLog();
  console.log(`WAVS Wall soak: ${BASE}  osc=${OSC_PORT || 'off'}  ${(MINUTES / 60).toFixed(2)} h  a command about every ${INTERVAL}s  sample every ${SAMPLE_MIN} min\nLog: ${LOG}`);
  const st0 = await getState();
  initialMaster = st0.live.master;
  if (!has('use-open-show')) await setupShow();
  const st = await getState();
  refreshModel(st);
  if (!M.scenes.length) { console.error('The open show has no scenes. Add a few to the service list, or drop --use-open-show.'); await teardown(); process.exit(2); }
  outputsAtStart = st.live.outputs;
  console.log(`${hhmmss()} Driving ${M.layers.length} layers, ${M.cues.length} cues, ${M.scenes.length} scenes. Output pages connected: ${st.live.outputs}${st.live.outputs ? '' : ' (none: this tests the engine only, not the picture)'}`);
  startAt = Date.now();
  const first = takeSample(st.rev);
  console.log(`${hhmmss()} Processes sampled (${PROC}): ${first.rows.length ? first.rows.map((p) => `${p.label} ${p.pid} ${mb(p.rss)}`).join(', ') : 'NONE FOUND (memory will not be measured; check --proc)'}`);
  if (first.rows.length && !first.rows.some((p) => p.label === 'main')) console.log('  note: no process without --type= found, so no "main" process. Check --proc.');
  if (!first.rows.length) verdicts.push('no processes matched --proc: memory not measured');

  const end = startAt + MINUTES * 60_000;
  let nextSample = SAMPLE_MIN, nextBeat = 5, rev = st.rev;
  // Begin from a known place: nothing on the wall, then the first scene.
  await runCommand({ name: 'clear everything', http: '/api/clear', osc: null, check: (_b, a) => M.layers.every((l) => emptyLayer(a, l)) }, true);
  await runCommand({ name: `scene "${M.scenes[0].name}"`, http: `/api/scene/${encodeURIComponent(M.scenes[0].id)}`, osc: null, check: (_b, a) => sceneArrived(a, M.scenes[0]) }, true);
  while (!stopping && Date.now() < end) {
    await sleep(INTERVAL * 1000 * (0.5 + Math.random()));
    if (stopping) break;
    const cur = await getState();
    if (cur) { refreshModel(cur); rev = cur.rev; const cmd = buildCommand(cur); await runCommand(cmd); if (cmd.then) { await sleep(2000 + rnd(3000)); await runCommand(BLACKOUT_OFF); } }
    else { R.cmds++; problem('engine not answering (GET /api/state)'); logRow({ type: 'cmd', command: 'GET /api/state', status: 0, note: 'engine not answering' }); }
    while (tMin() >= nextSample) { takeSample(rev); nextSample += SAMPLE_MIN; }
    if (tMin() >= nextBeat) {
      nextBeat += 5;
      const main = [...procs.values()].find((e) => e.label === 'main' && e.gone == null);
      console.log(`${hhmmss()} t=${tMin().toFixed(0)}m cmds=${R.cmds} errors=${R.errors} p95=${pct(R.lat, 0.95).toFixed(0)}ms max=${Math.max(0, ...R.lat).toFixed(0)}ms rev=${rev} outputs=${lastOutputs ?? '?'} main=${main ? mb(main.series.at(-1)[1]) : 'n/a'}`);
    }
  }
  await finish();
}

/** Least-squares slope (MB per minute) of [t, mb] pairs. */
function slope(pts) {
  const n = pts.length;
  const mt = pts.reduce((a, p) => a + p[0], 0) / n, mv = pts.reduce((a, p) => a + p[1], 0) / n;
  let num = 0, den = 0;
  for (const [t, v] of pts) { num += (t - mt) * (v - mv); den += (t - mt) ** 2; }
  return den ? num / den : 0;
}

let finishing = false;
async function finish() {
  if (finishing) return;
  finishing = true; stopping = true;
  const st = await getState();
  takeSample(st?.rev);
  R.endRev = st?.rev;
  const mins = tMin();
  await teardown();
  osc?.close();

  console.log('\n===== SOAK SUMMARY =====');
  console.log(`Ran ${(mins / 60).toFixed(2)} h (${mins.toFixed(0)} min). Commands: ${R.cmds} (HTTP ${R.http}, OSC ${R.osc}). Failed or not applied: ${R.errors} (of which wall did not reach the asked state: ${R.noEffect}).`);
  const line = (nm, a) => a.length ? `  ${nm}: n=${a.length}  p50 ${pct(a, 0.5).toFixed(1)} ms  p95 ${pct(a, 0.95).toFixed(1)} ms  max ${Math.max(...a).toFixed(1)} ms` : `  ${nm}: no samples`;
  console.log('Latency (HTTP = request round trip, OSC = send until the engine state shows the change):');
  console.log([line('all ', R.lat), line('http', R.latHttp), line('osc ', R.latOsc)].join('\n'));
  console.log(`Command mix: ${Object.entries(R.byCmd).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`Output pages connected at start: ${outputsAtStart ?? '?'}, at end: ${lastOutputs ?? '?'}`);

  console.log(`Memory (RSS) and CPU per process; growth is the trend after the first ${T.warmup} min (needs ${T.span} more minutes of data):`);
  const warm = [];
  for (const e of procs.values()) {
    const s = e.series, first = s[0][1], lastv = s.at(-1)[1], peak = Math.max(...s.map((p) => p[1]));
    const pts = s.filter(([t]) => t >= T.warmup);
    const enough = pts.length >= 3 && pts.at(-1)[0] - pts[0][0] >= T.span;
    const perHour = enough ? slope(pts) * 60 : null;
    if (perHour != null) warm.push(perHour);
    const cpuAvg = e.cpu.reduce((a, b) => a + b, 0) / e.cpu.length;
    console.log(`  ${e.label.padEnd(9)} pid ${String(e.pid).padEnd(6)} start ${mb(first)}  end ${mb(lastv)}  peak ${mb(peak)}  growth ${perHour == null ? 'n/a (run too short)' : `${perHour >= 0 ? '+' : ''}${perHour.toFixed(1)} MB/hour`}  cpu avg ${cpuAvg.toFixed(0)}% max ${Math.max(...e.cpu).toFixed(0)}%${e.gone != null ? `  GONE at ${e.gone.toFixed(0)} min` : ''}`);
    if (perHour != null && perHour > T.growth) verdicts.push(`${e.label} (pid ${e.pid}) memory grows ${perHour.toFixed(0)} MB/hour (limit ${T.growth})`);
    if (peak > T.rss) verdicts.push(`${e.label} (pid ${e.pid}) peaked at ${peak.toFixed(0)} MB (limit ${T.rss})`);
  }
  if (!procs.size) console.log('  (no processes were found: memory not measured)');
  else if (!warm.length) console.log(`  Run was too short for a growth verdict (needs at least ${T.warmup + T.span} min). Memory is not judged.`);
  console.log('  Note: macOS ps %cpu is an average over the process life, not "right now": use Activity Monitor for live CPU.');

  if (R.cmds < 5) verdicts.push(`only ${R.cmds} commands ran`);
  if (R.errors > T.errors) verdicts.push(`${R.errors} failed commands (limit ${T.errors})`);
  const p95 = pct(R.lat, 0.95), mx = Math.max(0, ...R.lat);
  if (p95 > T.p95) verdicts.push(`p95 latency ${p95.toFixed(0)} ms (limit ${T.p95})`);
  if (mx > T.max) verdicts.push(`max latency ${mx.toFixed(0)} ms (limit ${T.max})`);
  if (outputsLost) verdicts.push('the output page disconnected during the run');
  if (R.problems.length) console.log('First problems:\n' + R.problems.slice(0, 15).map((p) => '  ' + p).join('\n'));
  console.log(`CSV: ${LOG}`);
  console.log(verdicts.length ? `RESULT: FAIL (${verdicts.join('; ')})` : 'RESULT: PASS');
  process.exit(verdicts.length ? 1 : 0);
}
process.on('SIGINT', () => { console.log('\nStopping early...'); finish(); });
process.on('SIGTERM', () => { finish(); });
main().catch(async (err) => { console.error(err); try { await teardown(); } catch { /* ignore */ } process.exit(2); });
