#!/usr/bin/env node
/**
 * WAVS Wall UI smoke test. Level: browser (Chromium via Playwright against a real engine in a temp data folder).
 * Nothing here proves the Electron app or the hardware.
 *
 *   node scripts/ui-smoke.mjs
 *
 * Starts the engine on a free port, opens /control and fails on any page error, console error or failed request.
 * Checks: the page renders its service list; a section header with a colour has CSS variable --hc equal to that colour.
 * Exit code 0 = all passed, 1 = something failed, 2 = could not run (no Playwright / Chromium).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
function loadPlaywright() {
  const tries = ['playwright', '/opt/node-tools/node_modules/playwright', path.join(process.env.PLAYWRIGHT_DIR || '', '')];
  for (const t of tries) { if (!t) continue; try { return require(t); } catch { /* next */ } }
  return null;
}

const failures = [];
const pass = (m) => console.log(`  ok   ${m}`);
const fail = (m) => { failures.push(m); console.log(`  FAIL ${m}`); };
const check = (cond, m, detail = '') => (cond ? pass(m) : fail(`${m}${detail ? ` (${detail})` : ''}`));

const pw = loadPlaywright();
if (!pw) { console.error('Playwright is not installed (try PLAYWRIGHT_DIR=/path/to/node_modules/playwright).'); process.exit(2); }

const { createWall } = await import(pathToFileURL(path.join(here, '../engine/server.js')).href);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-ui-smoke-'));
const wall = createWall({ dataDir, port: 0, host: '127.0.0.1', oscPort: false, log: () => {} });
let browser;
try {
  const port = await wall.start();
  const base = `http://127.0.0.1:${port}`;
  console.log(`UI smoke (browser level) against ${base}, data ${dataDir}`);

  const st = await (await fetch(`${base}/api/state`)).json();
  const HC = '#5e5ce6';
  const put = await fetch(`${base}/api/show`, {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: st.slug, show: { ...st.show, scenes: [{ id: 'h1', kind: 'header', name: 'Worship', color: HC }, { id: 's1', kind: 'scene', name: 'Welcome', set: {} }] } }),
  });
  check(put.status === 200, 'PUT /api/show with a coloured header', `HTTP ${put.status}`);

  browser = await pw.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`); });

  await page.goto(`${base}/control`, { waitUntil: 'load' });
  await page.waitForTimeout(1500); // websocket state + first render
  const head = page.locator('.svchead', { hasText: 'Worship' }).first();
  const found = await head.count();
  check(found > 0, 'the "Worship" section header is on the page');
  if (found) {
    const hc = await head.evaluate((el) => getComputedStyle(el).getPropertyValue('--hc').trim());
    const inline = await head.evaluate((el) => el.style.getPropertyValue('--hc').trim());
    check(hc.toLowerCase() === HC, `header CSS variable --hc is ${HC}`, `computed "${hc}", inline "${inline}"`);
  }
  check(await page.locator('text=Welcome').count() > 0, 'the "Welcome" scene is on the page');
  await page.screenshot({ path: path.join(dataDir, 'control.png') });

  // Reload once: a second load must not throw either.
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(800);
  check(errors.length === 0, 'no page errors, console errors or failed requests', errors.join(' | '));
} catch (e) {
  fail(`script error: ${e.stack || e.message}`);
} finally {
  await browser?.close().catch(() => {});
  await wall.stop().catch(() => {});
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nAll passed');
process.exit(failures.length ? 1 : 0);
