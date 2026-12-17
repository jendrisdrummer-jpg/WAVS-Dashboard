#!/usr/bin/env node
/**
 * WAVS Wall pause/play smoke test. Level: browser (Chromium via Playwright against a real engine, VP9 webm made with ffmpeg).
 * Not Electron, not hardware: Chromium has no H.264/HEVC, so the real show files are covered by docs/wall/HARDWARE-TESTS.md.
 *
 *   node scripts/pause-smoke.mjs
 *
 * Fires a looping clip, pauses, checks the <video> stays on one frame (currentTime and a canvas hash of the pixels),
 * reloads /output?main=1 while paused and checks it comes back frozen on the same position, re-fires the paused loop
 * (resumes), pauses again, plays, and checks time advances and the engine entry has no `paused`.
 * Then (issue #36) a live media cue whose media record is gone must be transparent on /output?main=1 (no red, the lower
 * layer shows through) and still say "Missing media" in the /control preview.
 * Exit 0 = all passed, 1 = a check failed, 2 = could not run (no Playwright, Chromium or ffmpeg).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
function loadPlaywright() {
  for (const t of ['playwright', '/opt/node-tools/node_modules/playwright', process.env.PLAYWRIGHT_DIR]) { if (!t) continue; try { return require(t); } catch { /* next */ } }
  return null;
}
const failures = [];
const check = (cond, m, detail = '') => { if (cond) console.log(`  ok   ${m}`); else { failures.push(m); console.log(`  FAIL ${m}${detail ? ` (${detail})` : ''}`); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pw = loadPlaywright();
if (!pw) { console.error('Playwright is not installed (try PLAYWRIGHT_DIR=/path/to/node_modules/playwright).'); process.exit(2); }
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-pause-smoke-'));
fs.mkdirSync(path.join(dataDir, 'media'), { recursive: true });
try {
  // 20 s of a moving test pattern, so a frozen frame and a playing one differ in pixels. Short GOP so seeking is cheap.
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=20', '-c:v', 'libvpx-vp9', '-b:v', '300k', '-g', '10', '-an', path.join(dataDir, 'media', 'clip.webm')]);
} catch (e) { console.error(`ffmpeg could not make the test clip: ${e.message}`); process.exit(2); }

const { createWall } = await import(pathToFileURL(path.join(here, '../engine/server.js')).href);
const wall = createWall({ dataDir, port: 0, host: '127.0.0.1', oscPort: false, restore: false, log: () => {} });
let browser;
try {
  const base = `http://127.0.0.1:${await wall.start()}`;
  console.log(`Pause smoke (browser level) against ${base}`);
  const j = async (p, o = {}) => (await fetch(base + p, { headers: { 'content-type': 'application/json' }, ...o })).json();
  const a = await j('/api/library/add', { method: 'POST', body: JSON.stringify({ file: 'clip.webm' }) });
  const s = structuredClone(wall.show);
  const layer = s.layers.find((l) => l.mode === 'single').id;
  s.cues.push({ id: 'c_loop', name: 'PauseLoop', kind: 'media', mediaId: a.media.id, layer, loop: true });
  check((await j('/api/show', { method: 'PUT', body: JSON.stringify({ show: s }) })).ok === true, 'show saved with a looping clip cue');

  browser = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}/output?main=1`);
  await page.waitForSelector('#wall', { state: 'attached', timeout: 10000 }).catch(() => {});

  // Video state plus a hash of the visible pixels (so "frozen" means the picture, not only the clock).
  const snap = () => page.evaluate(() => {
    const v = document.querySelector('video');
    if (!v) return null;
    const c = document.createElement('canvas'); c.width = 64; c.height = 36;
    let hash = null;
    try { const x = c.getContext('2d'); x.drawImage(v, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data; let h = 0; for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) >>> 0; hash = h; } catch { /* tainted */ }
    return { t: v.currentTime, paused: v.paused, muted: v.muted, ready: v.readyState, hash };
  });
  const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const r = await fn(); if (r) return r; await sleep(100); } return null; };

  wall.run('fire', 'c_loop');
  const playing = await until(async () => { const v = await snap(); return v && v.ready >= 2 && v.t > 0.5 && !v.paused ? v : null; });
  check(!!playing, 'clip plays on /output?main=1', JSON.stringify(await snap()));
  if (!playing) throw new Error('clip never started; later steps would be meaningless');
  await sleep(500);
  const p2 = await snap();
  check(p2.t > playing.t, 'time advances while playing', `${playing.t} -> ${p2.t}`);

  // Pause
  wall.run('pause');
  await sleep(500);
  const f1 = await snap();
  await sleep(2500);
  const f2 = await snap();
  const entry = wall.live.layers[layer];
  check(typeof entry.paused === 'number', 'engine entry is paused', String(entry.paused));
  check(f1.paused === true && f2.paused === true, 'the video element is paused');
  check(Math.abs(f2.t - f1.t) < 0.05, 'currentTime frozen for 2.5 s', `${f1.t} -> ${f2.t}`);
  check(f1.hash !== null && f1.hash === f2.hash, 'pixels frozen for 2.5 s', `${f1.hash} vs ${f2.hash}`);
  check(Math.abs(f2.t - entry.paused) < 0.5, 'frozen position matches the engine\'s paused position', `${f2.t} vs ${entry.paused}`);

  // Reload while paused: must come back on the same frame, not black and not playing
  await page.reload();
  const r1 = await until(async () => { const v = await snap(); return v && v.ready >= 2 ? v : null; }, 10000);
  check(!!r1, 'video is back after reload while paused', JSON.stringify(await snap()));
  if (r1) {
    await sleep(2500);
    const r2 = await snap();
    check(r2.paused === true, 'still paused after reload');
    check(Math.abs(r2.t - r1.t) < 0.05, 'frozen after reload', `${r1.t} -> ${r2.t}`);
    check(Math.abs(r2.t - entry.paused) < 0.5, 'reloaded page holds the paused position', `${r2.t} vs ${entry.paused}`);
    check(r2.hash !== null && r2.hash === r1.hash, 'frozen picture is the same after the 2.5 s wait');
    check(r2.hash !== 0, 'picture after reload is not blank');
  }

  // Re-fire a paused loop: resumes (contract 0.2.5)
  wall.run('fire', 'c_loop');
  check(wall.live.layers[layer].paused === undefined, 're-firing the paused loop clears paused in the engine');
  const rs = await until(async () => { const v = await snap(); return v && !v.paused && v.t > (r1?.t ?? 0) + 0.5 ? v : null; });
  check(!!rs, 'video continues after the paused loop is fired again', JSON.stringify(await snap()));

  // Pause again, then play
  wall.run('pause'); await sleep(600);
  const q1 = await snap(); await sleep(1500); const q2 = await snap();
  check(q1.paused && Math.abs(q2.t - q1.t) < 0.05, 'paused again and frozen', `${q1.t} -> ${q2.t}`);
  wall.run('play');
  check(wall.live.layers[layer].paused === undefined, 'play clears paused in the engine');
  const pl = await until(async () => { const v = await snap(); return v && !v.paused && v.t > q2.t + 0.8 ? v : null; });
  check(!!pl, 'time continues after play', `${q2.t} -> ${(await snap())?.t}`);
  if (pl) check(pl.t < q2.t + 5, 'play continues from the paused position (no jump)', `${q2.t} -> ${pl.t}`);

  check(errs.length === 0, 'no page errors', errs.join(' | '));

  // Issue #36: a live media cue whose media record is gone renders transparent on the output (no red, the lower layer
  // shows through) but still says "Missing media" in the control preview.
  console.log('Missing media on a live cue (#36)');
  wall.run('clear');
  const st = await j('/api/state');
  const top = st.show.layers[0].id, bottom = st.show.layers.at(-1).id;
  const show36 = { ...st.show, media: [{ id: 'm_gone', name: 'Gone', kind: 'image', file: 'gone.png' }], cues: [
    { id: 'c_bg36', name: 'Green BG', kind: 'color', color: '#00ff00', layer: bottom, target: 'span' },
    { id: 'c_miss36', name: 'Will vanish', kind: 'media', mediaId: 'm_gone', layer: top, target: 'span' },
  ] };
  check((await j('/api/show', { method: 'PUT', body: JSON.stringify({ slug: st.slug, show: show36 }) })).ok === true, 'show with a colour background and an image cue saved');
  wall.run('fire', 'c_bg36'); wall.run('fire', 'c_miss36');
  const st2 = await j('/api/state');
  await j('/api/show', { method: 'PUT', body: JSON.stringify({ slug: st2.slug, show: { ...st2.show, media: [] } }) });
  const liveIds = Object.values(wall.live.layers).flatMap((v) => (Array.isArray(v) ? v : v ? [v] : [])).map((e) => e.cueId);
  check(liveIds.includes('c_miss36') && liveIds.includes('c_bg36'), 'the cue is still live after its media record is removed');

  const out = await browser.newPage({ viewport: { width: 1280, height: 360 } });
  const errs36 = [];
  out.on('pageerror', (e) => errs36.push(e.message));
  await out.goto(`${base}/output?main=1`);
  await sleep(2500);
  const missing = await out.evaluate(() => [...document.querySelectorAll('.wall-missing')].map((n) => {
    const cs = getComputedStyle(n);
    return { bg: cs.backgroundImage, bgc: cs.backgroundColor, color: cs.color, quiet: n.classList.contains('quiet'), w: n.offsetWidth, h: n.offsetHeight, opacity: cs.opacity, vis: cs.visibility };
  }));
  const invisible = (m) => (m.bgc === 'rgba(0, 0, 0, 0)' || m.bgc === 'transparent') && m.bg === 'none' && (m.color === 'rgba(0, 0, 0, 0)' || m.color === 'transparent');
  check(missing.length > 0, 'output: a .wall-missing element exists for the live cue (the cue is rendered, not dropped)');
  check(missing.every(invisible), 'output: the missing-media element has no background and transparent text', JSON.stringify(missing));
  // Sample the real pixels: decode a screenshot on a canvas.
  const shot = (await out.screenshot()).toString('base64');
  const probe = await browser.newPage();
  const px = await probe.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let red = 0, green = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) red++; if (d[i] < 60 && d[i + 1] > 200 && d[i + 2] < 60) green++; }
    return { red: red / n, green: green / n };
  }, shot);
  await probe.close();
  check(px.red < 0.001, 'output: no red pixels', `red ${px.red.toFixed(4)}`);
  check(px.green > 0.9, 'output: the lower layer (green) shows through', `green ${px.green.toFixed(3)}`);
  check(errs36.length === 0, 'output: no page errors', errs36.join(' | '));
  await out.close();

  const ctl = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await ctl.goto(`${base}/control`);
  const sawMissing = await until(async () => ctl.evaluate(() => [...document.querySelectorAll('.wall-missing')].some((n) => /missing media/i.test(n.textContent))), 8000);
  check(!!sawMissing, 'control preview still shows "Missing media"', JSON.stringify(await ctl.evaluate(() => [...document.querySelectorAll('.wall-missing')].map((n) => n.textContent.trim()))));
  await ctl.close();
} catch (e) {
  failures.push(`script error: ${e.message}`); console.log(`  FAIL script error: ${e.stack || e.message}`);
} finally {
  await browser?.close().catch(() => {});
  await wall.stop?.().catch(() => {});
}
console.log(failures.length ? `\nFAILED: ${failures.length} check(s)` : '\nPASSED (browser level)');
process.exit(failures.length ? 1 : 0);
