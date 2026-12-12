#!/usr/bin/env node
/**
 * WAVS Wall browser-level soak. Level: BROWSER (Playwright Chromium against `node bin/start.js`). Not Electron, not hardware.
 * Chromium has no H.264/HEVC, so the clips are VP9 webm made with ffmpeg; the real show files are for the Mac Studio run.
 *
 *   node scripts/browser-soak.mjs --minutes 60 --csv /path/samples.csv [--port 5090] [--interval 3] [--sample-sec 60]
 *
 * It starts the engine (bin/start.js with --inspect, in a temp data dir), opens /output?main=1 and /control in Chromium,
 * and runs scripts/soak.mjs against it (scene changes, loops and play-once clips, pause/play/playpause with and without a
 * layer, re-firing paused loops, lyrics, blackout, /output reloads, Companion-style HTTP and OSC commands).
 * Every --sample-sec it records one CSV row:
 *   engine RSS and V8 heap (after a forced GC, so a rising number is a real leak), output page JS heap (after GC) and DOM
 *   node count, number of <video> elements, dropped/total video frames of the videos on the page, stall-watchdog restarts
 *   (HTMLMediaElement.load() called from restartStalled), page errors, console errors, engine mediaError, output pages
 *   connected, and whether a video that the engine says is playing is really advancing.
 * Exit 0 = PASS, 1 = FAIL, 2 = could not run.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const require = createRequire(import.meta.url);
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const MINUTES = Number(opt('minutes', 60)), PORT = Number(opt('port', 5090)), OSC = Number(opt('osc', 7090)), INSPECT = Number(opt('inspect', 9339));
const SAMPLE_SEC = Number(opt('sample-sec', 60)), INTERVAL = Number(opt('interval', 3));
const CSV = opt('csv', path.join(os.tmpdir(), `browser-soak-${Date.now()}.csv`));
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(`${new Date().toTimeString().slice(0, 8)} ${m}`);

function loadPlaywright() {
  for (const t of ['playwright', '/opt/node-tools/node_modules/playwright', process.env.PLAYWRIGHT_DIR]) { if (!t) continue; try { return require(t); } catch { /* next */ } }
  return null;
}
const pw = loadPlaywright();
if (!pw) { console.error('Playwright not found (set PLAYWRIGHT_DIR).'); process.exit(2); }
const WS = require('ws');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-browser-soak-'));
const dataDir = path.join(work, 'data'); fs.mkdirSync(dataDir, { recursive: true });
const clip = path.join(work, 'soak-clip.webm');
try {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=12', '-c:v', 'libvpx-vp9', '-b:v', '500k', '-g', '25', '-an', clip]);
} catch (e) { console.error(`ffmpeg failed: ${e.message}`); process.exit(2); }

// ---- engine
const engineLog = [];
const engine = spawn(process.execPath, [`--inspect=127.0.0.1:${INSPECT}`, path.join(root, 'bin/start.js'), '--port', String(PORT), '--osc', String(OSC), '--data', dataDir], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
for (const s of [engine.stdout, engine.stderr]) s.on('data', (d) => { for (const l of String(d).split('\n')) if (l.trim()) engineLog.push(`${new Date().toISOString()} ${l}`); });
let engineDied = false; engine.on('exit', (c) => { engineDied = true; log(`ENGINE EXITED code ${c}`); });
const getJson = (url) => new Promise((res, rej) => http.get(url, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on('error', rej));
async function until(fn, ms) { const t0 = Date.now(); for (;;) { try { const v = await fn(); if (v) return v; } catch { /* retry */ } if (Date.now() - t0 > ms) return null; await sleep(250); } }
if (!await until(() => getJson(`${BASE}/api/info`), 15000)) { console.error('engine did not start'); engine.kill(); process.exit(2); }

// ---- engine heap via the inspector
let insp = null; let inspId = 0; const inspWait = new Map();
async function inspConnect() {
  const list = await getJson(`http://127.0.0.1:${INSPECT}/json/list`);
  insp = new WS(list[0].webSocketDebuggerUrl);
  insp.on('message', (m) => { const j = JSON.parse(m); const w = inspWait.get(j.id); if (w) { inspWait.delete(j.id); w(j.result); } });
  await new Promise((r) => insp.on('open', r));
}
const inspCall = (method, params = {}) => new Promise((res) => { const id = ++inspId; inspWait.set(id, res); insp.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (inspWait.delete(id)) res(null); }, 10000); });
await inspConnect();

// ---- processes
const psRss = (pid) => { try { return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim()) / 1024; } catch { return null; } };
function chromeRss(browserPid) {
  // main (browser) + renderers + gpu: every descendant of the Playwright browser process
  try {
    const out = execFileSync('ps', ['-eo', 'pid=,ppid=,rss=,args='], { encoding: 'utf8' }).split('\n');
    const kids = new Map(); const rows = new Map();
    for (const l of out) { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(l); if (m) { rows.set(+m[1], { rss: +m[3] / 1024, args: m[4] }); (kids.get(+m[2]) || kids.set(+m[2], []).get(+m[2])).push(+m[1]); } }
    let total = 0, renderer = 0; const stack = [browserPid];
    while (stack.length) { const p = stack.pop(); const r = rows.get(p); if (r) { total += r.rss; if (/--type=renderer/.test(r.args)) renderer += r.rss; } stack.push(...(kids.get(p) || [])); }
    return { total, renderer };
  } catch { return { total: null, renderer: null }; }
}

// ---- browser
const browser = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc'] });
// Playwright's browser is our direct child process (the one that is not a --type= helper).
const browserPid = Number(execFileSync('ps', ['-eo', 'pid=,ppid=,args='], { encoding: 'utf8' }).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m) => m && +m[2] === process.pid && !/--type=/.test(m[3]) && /chrom|headless/i.test(m[3])).map((m) => m[1])[0]) || null;
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const errors = { page: [], console: [] };
await ctx.addInitScript(() => {
  const orig = HTMLMediaElement.prototype.load;
  HTMLMediaElement.prototype.load = function (...a) {
    try { if (/restartStalled/.test(new Error().stack || '')) sessionStorage.__stall = String(Number(sessionStorage.__stall || 0) + 1); } catch { /* ignore */ }
    return orig.apply(this, a);
  };
});
const out = await ctx.newPage(), ctl = await ctx.newPage();
for (const [name, p] of [['output', out], ['control', ctl]]) {
  p.on('pageerror', (e) => { if (errors.page.length < 50) errors.page.push(`${name}: ${e.message}`); errors.pageCount = (errors.pageCount || 0) + 1; });
  p.on('console', (m) => { if (m.type() === 'error') { errors.consoleCount = (errors.consoleCount || 0) + 1; if (errors.console.length < 50) errors.console.push(`${name}: ${m.text().slice(0, 160)}`); } });
}
await out.goto(`${BASE}/output?main=1`);
await ctl.goto(`${BASE}/control`);
if (!await until(async () => (await getJson(`${BASE}/api/info`)).outputs >= 1 || (await getJson(`${BASE}/api/state`)).live.outputs >= 1, 10000)) log('WARNING: the output page did not connect');

async function pageMetrics(page) {
  const cdp = await ctx.newCDPSession(page);
  try {
    await cdp.send('HeapProfiler.enable').catch(() => {});
    await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    await cdp.send('Performance.enable');
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    return { heap: m.JSHeapUsedSize / 1048576, nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents };
  } catch { return { heap: null, nodes: null, listeners: null, docs: null }; } finally { await cdp.detach().catch(() => {}); }
}
const videoProbe = () => out.evaluate(() => {
  const vs = [...document.querySelectorAll('video')];
  let dropped = 0, total = 0;
  for (const v of vs) { try { const q = v.getVideoPlaybackQuality(); dropped += q.droppedVideoFrames; total += q.totalVideoFrames; } catch { /* ignore */ } }
  return { n: vs.length, dropped, total, stall: Number(sessionStorage.__stall || 0), times: vs.map((v) => [v.currentTime, v.paused, v.ended, v.readyState]) };
}).catch(() => null);
let frozenSuspect = 0, frozenChecks = 0, frozenSkips = {};
const SABOTAGE = argv.includes('--sabotage'); // test of the check itself: freeze the video (DOM pause) in the middle of the probe
const liveEntries = (st) => Object.values(st.live.layers).flatMap((v) => (Array.isArray(v) ? v : v ? [v] : []));
const getState = async () => (await fetch(`${BASE}/api/state`)).json();
const skip = (why) => { frozenSkips[why] = (frozenSkips[why] || 0) + 1; return `skip: ${why}`; };
/**
 * Does a video the engine says is playing really advance? The soak child is frozen (SIGSTOP) for the probe so its
 * commands cannot clear the loop or pause it underneath us; it carries on right after. Steps: fire the loop, wait ~5 s,
 * read every <video> time, wait 1.5 s, read again. PASS = a video moved; FROZEN = none moved while the engine entry stayed
 * playing (same seq, no `paused`). A skip always says why and is counted in the summary.
 */
async function frozenCheck() {
  const first = await getState();
  if (first.live.blackout) return skip('blackout on');
  if (!first.live.outputs) return skip('no output page connected');
  try { soak.kill('SIGSTOP'); } catch { /* already gone */ }
  try {
    await fetch(`${BASE}/api/fire/sk-media-loop`); // fires it, or resumes it when paused
    await sleep(5000);
    let st = await getState();
    const loop = liveEntries(st).find((e) => e.cueId === 'sk-media-loop');
    if (!loop) return skip('loop not live after firing it');
    if (typeof loop.paused === 'number') return skip('loop still paused in the engine after firing');
    if (st.live.blackout) return skip('blackout on');
    const a = await videoProbe();
    if (!a || !a.n) return skip(`no <video> element on the output page (n=${a?.n})`);
    if (a.times.every((t) => t[3] < 2)) return skip(`video not ready (readyState ${a.times.map((t) => t[3])})`);
    if (SABOTAGE) await out.evaluate(() => document.querySelectorAll('video').forEach((v) => v.pause())).catch(() => {});
    await sleep(1500);
    const b = await videoProbe();
    st = await getState();
    const still = liveEntries(st).find((e) => e.seq === loop.seq);
    if (!b) return skip('output page did not answer');
    if (!still || typeof still.paused === 'number') return skip('engine entry changed during the probe');
    frozenChecks++;
    const moved = b.times.some((t, i) => a.times[i] && Math.abs(t[0] - a.times[i][0]) > 0.5); // ~1.5 s passed; a loop wrap also counts (a big jump). A paused video only creeps by milliseconds.
    if (!moved) { frozenSuspect++; return `FROZEN: ${a.n} video(s), time ${a.times.map((t) => t[0].toFixed(2))} -> ${b.times.map((t) => t[0].toFixed(2))}`; }
    return `ok ${a.times[0][0].toFixed(2)}->${b.times[0]?.[0].toFixed(2)}`;
  } finally { try { soak.kill('SIGCONT'); } catch { /* ignore */ } }
}

// ---- soak child
const soakOut = [];
const soak = spawn(process.execPath, [path.join(here, 'soak.mjs'), '--url', BASE, '--osc', String(OSC), '--minutes', String(MINUTES), '--interval', String(INTERVAL), '--sample-min', '1',
  '--pids', String(engine.pid), '--media', clip, '--log', path.join(path.dirname(CSV), `${path.basename(CSV, '.csv')}-commands.csv`), '--warmup', '10', '--growth-span', '20', '--max-p95', '150'], { cwd: root });
soak.stdout.on('data', (d) => { soakOut.push(String(d)); process.stdout.write(String(d)); });
soak.stderr.on('data', (d) => { soakOut.push(String(d)); process.stderr.write(String(d)); });
let soakCode = null; soak.on('exit', (c) => { soakCode = c; });
await sleep(8000); // let the Soak test show be created and the first commands run

fs.mkdirSync(path.dirname(CSV), { recursive: true });
const cols = ['t_min', 'time', 'engine_rss_mb', 'engine_heap_mb', 'out_heap_mb', 'out_dom_nodes', 'out_listeners', 'out_videos', 'out_dropped_frames', 'out_total_frames', 'stall_restarts', 'ctl_heap_mb', 'ctl_dom_nodes', 'chromium_rss_mb', 'renderer_rss_mb', 'page_errors', 'console_errors', 'media_error', 'outputs', 'rev', 'frozen_check'];
fs.writeFileSync(CSV, cols.join(',') + '\n');
const rows = [];
const t0 = Date.now();
let lastMediaErr = null; const mediaErrs = [];
async function sample() {
  const st = await (await fetch(`${BASE}/api/state`)).json().catch(() => null);
  await inspCall('HeapProfiler.collectGarbage');
  const h = await inspCall('Runtime.getHeapUsage');
  const o = await pageMetrics(out), c = await pageMetrics(ctl), v = await videoProbe();
  const cr = chromeRss(browserPid);
  const me = st?.live?.mediaError; if (me && me.at !== lastMediaErr) { lastMediaErr = me.at; mediaErrs.push(`${me.cueId}: ${me.error}`); }
  const fz = await frozenCheck().catch((e) => `err ${e.message}`);
  const r = { t_min: ((Date.now() - t0) / 60000).toFixed(1), time: new Date().toISOString(), engine_rss_mb: psRss(engine.pid)?.toFixed(1), engine_heap_mb: h ? (h.usedSize / 1048576).toFixed(1) : '',
    out_heap_mb: o.heap?.toFixed(1) ?? '', out_dom_nodes: o.nodes ?? '', out_listeners: o.listeners ?? '', out_videos: v?.n ?? '', out_dropped_frames: v?.dropped ?? '', out_total_frames: v?.total ?? '', stall_restarts: v?.stall ?? '',
    ctl_heap_mb: c.heap?.toFixed(1) ?? '', ctl_dom_nodes: c.nodes ?? '', chromium_rss_mb: cr.total?.toFixed(0) ?? '', renderer_rss_mb: cr.renderer?.toFixed(0) ?? '',
    page_errors: errors.pageCount || 0, console_errors: errors.consoleCount || 0, media_error: mediaErrs.length, outputs: st?.live?.outputs ?? '', rev: st?.rev ?? '', frozen_check: String(fz).replace(/[,\n]/g, ';') };
  rows.push(r);
  fs.appendFileSync(CSV, cols.map((k) => r[k]).join(',') + '\n');
  log(`t=${r.t_min}m engRSS=${r.engine_rss_mb} engHeap=${r.engine_heap_mb} outHeap=${r.out_heap_mb} dom=${r.out_dom_nodes} vids=${r.out_videos} drop=${r.out_dropped_frames}/${r.out_total_frames} stall=${r.stall_restarts} errs=${r.page_errors}/${r.console_errors} mediaErr=${r.media_error} outputs=${r.outputs} frozen=${fz}`);
}
let stopRequested = false;
process.on('SIGTERM', () => { stopRequested = true; }); process.on('SIGINT', () => { stopRequested = true; });
while (!stopRequested && soakCode == null && !engineDied && Date.now() - t0 < (MINUTES + 2) * 60000) {
  await sample().catch((e) => log(`sample failed: ${e.message}`));
  const next = t0 + Math.ceil((Date.now() - t0 + 1000) / (SAMPLE_SEC * 1000)) * SAMPLE_SEC * 1000;
  while (Date.now() < next && soakCode == null && !stopRequested) await sleep(500);
}
if (stopRequested) soak.kill('SIGTERM');
for (let i = 0; i < 60 && soakCode == null; i++) await sleep(500);
await sample().catch(() => {});

// ---- verdict
const num = (k) => rows.map((r) => [Number(r.t_min), Number(r[k])]).filter(([, v]) => Number.isFinite(v) && v > 0);
const at = (k, tt) => { const p = num(k); if (!p.length) return null; return p.reduce((b, x) => (Math.abs(x[0] - tt) < Math.abs(b[0] - tt) ? x : b))[1]; };
const slope = (pts) => { const n = pts.length; if (n < 3) return null; const mt = pts.reduce((a, p) => a + p[0], 0) / n, mv = pts.reduce((a, p) => a + p[1], 0) / n; let nu = 0, de = 0; for (const [t, v] of pts) { nu += (t - mt) * (v - mv); de += (t - mt) ** 2; } return de ? (nu / de) * 60 : null; };
console.log('\n===== BROWSER SOAK SUMMARY (level: browser) =====');
const last = Number(rows.at(-1)?.t_min || 0);
for (const k of ['engine_rss_mb', 'engine_heap_mb', 'out_heap_mb', 'out_dom_nodes', 'out_videos', 'ctl_heap_mb', 'ctl_dom_nodes', 'chromium_rss_mb', 'renderer_rss_mb']) {
  const pts = num(k); const late = pts.filter(([t]) => t >= 10);
  const s = slope(late);
  console.log(`  ${k.padEnd(16)} start ${at(k, 1)}  @30m ${at(k, 30)}  @60m ${at(k, 60) ?? at(k, last)}  max ${Math.max(0, ...pts.map((p) => p[1]))}  trend after 10 min ${s == null ? 'n/a' : `${s >= 0 ? '+' : ''}${s.toFixed(1)} per hour`}`);
}
const lastRow = rows.at(-1) || {};
console.log(`  frozen-video probe: ${frozenChecks} real checks, skips ${JSON.stringify(frozenSkips)}`);
console.log(`  stall restarts ${lastRow.stall_restarts}, page errors ${errors.pageCount || 0}, console errors ${errors.consoleCount || 0}, engine mediaErrors ${mediaErrs.length}, frozen checks ${frozenChecks} (suspects ${frozenSuspect}), engine exited ${engineDied}`);
if (errors.page.length) console.log('Page errors:\n  ' + errors.page.slice(0, 10).join('\n  '));
if (errors.console.length) console.log('Console errors:\n  ' + errors.console.slice(0, 10).join('\n  '));
if (mediaErrs.length) console.log('mediaErrors:\n  ' + mediaErrs.slice(0, 10).join('\n  '));
const engErr = engineLog.filter((l) => /error|could not play|unhandled|exception/i.test(l));
if (engErr.length) console.log('Engine log (errors):\n  ' + engErr.slice(0, 10).join('\n  '));
fs.writeFileSync(path.join(path.dirname(CSV), `${path.basename(CSV, '.csv')}-engine.log`), engineLog.join('\n'));
console.log(`CSV: ${CSV}`);
const verdicts = [];
if (soakCode !== 0) verdicts.push(`soak.mjs exit code ${soakCode}`);
if (engineDied) verdicts.push('engine died');
if (errors.pageCount) verdicts.push(`${errors.pageCount} page errors`);
if (mediaErrs.length) verdicts.push(`${mediaErrs.length} mediaErrors`);
if (frozenSuspect) verdicts.push(`${frozenSuspect} frozen-video suspects`);
console.log(verdicts.length ? `RESULT: FAIL (${verdicts.join('; ')})` : 'RESULT: PASS');
await browser.close().catch(() => {}); engine.kill('SIGTERM');
process.exit(verdicts.length ? 1 : 0);
