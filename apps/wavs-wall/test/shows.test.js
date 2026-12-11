/**
 * Show folders and duplicate (contract 0.2.1). Level: browser-less engine tests (HTTP against a real engine in a temp folder).
 * Nothing here proves the control page menus; that is the Chromium / Electron level.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWall } from '../engine/server.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wall-shows-'));
const get = (url) => fetch(url).then((r) => r.json());
const send = async (method, url, body) => {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
async function startWall() {
  const dataDir = tmp();
  const wall = createWall({ dataDir, port: 0, oscPort: false, log: () => {} });
  const port = await wall.start();
  return { wall, base: `http://127.0.0.1:${port}`, dataDir };
}
const readShowFile = (dataDir, slug) => JSON.parse(fs.readFileSync(path.join(dataDir, 'shows', `${slug}.json`), 'utf8'));
const shows = async (base) => (await get(`${base}/api/shows`));

/** Give the open show its own venue set-up plus cues and scenes, so copying can be told apart from starting fresh. */
async function dressShow(base, extra = {}) {
  const st = await get(`${base}/api/state`);
  const layers = [
    { id: 'l1', name: 'Titles', mode: 'stack' },
    { id: 'l2', name: 'Loops', mode: 'single' },
    { id: 'l3', name: 'Camera', mode: 'single' },
  ];
  const cues = [
    { id: 'logo', name: 'Logo', layer: 'l1', kind: 'color' },
    { id: 'bgA', name: 'Blue', layer: 'l2', kind: 'color' },
    { id: 'bgB', name: 'Red', layer: 'l2', kind: 'color' },
  ];
  const scenes = [
    { id: 'sc1', kind: 'scene', name: 'Walk in', set: { l2: 'bgA', l1: { on: ['logo'], only: true } }, lyrics: 'off' },
    { id: 'sc2', kind: 'scene', name: 'Worship', set: { l2: 'bgB', l1: null }, lyrics: 'on' },
  ];
  const show = {
    ...st.show, layers, cues, scenes, name: 'Original',
    canvas: { w: 1920, h: 1080 },
    screens: [{ id: 'main', name: 'Wall', x: 0, y: 0, w: 1920, h: 1080, color: '#3b82f6' }],
    lyrics: { ...st.show.lyrics, source: 'off', opacity: 0.55, style: { ...st.show.lyrics.style, size: 91 } },
    ...extra,
  };
  const r = await send('PUT', `${base}/api/show`, { show });
  assert.equal(r.body.ok, true);
  return (await get(`${base}/api/state`)).show;
}

test('folders: list includes empty folders from folders.json and folders used by shows; sorted, no duplicates', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    assert.deepEqual((await shows(base)).folders, [], 'a fresh engine has no folders');
    assert.equal((await send('POST', `${base}/api/folders`, { name: 'Zeta' })).body.ok, true);
    assert.equal((await send('POST', `${base}/api/folders`, { name: '  Alpha  ' })).body.name, 'Alpha', 'names are trimmed');
    await send('POST', `${base}/api/folders`, { name: 'Alpha' });
    assert.deepEqual((await shows(base)).folders, ['Alpha', 'Zeta'], 'empty folders are listed once, sorted');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'folders.json'), 'utf8')).sort(), ['Alpha', 'Zeta'], 'empty folders are remembered on disk');
    // A folder that only a show knows about is listed too.
    await send('PUT', `${base}/api/show`, { show: { ...(await get(`${base}/api/state`)).show, folder: 'Mid' } });
    // GET /api/shows reads the files; an edit through PUT /api/show is saved about 300 ms later (saveSoon).
    await new Promise((r) => setTimeout(r, 450));
    assert.deepEqual((await shows(base)).folders, ['Alpha', 'Mid', 'Zeta']);
    const list = await shows(base);
    assert.equal(list.shows.find((s) => s.slug === list.current).folder, 'Mid', 'each show lists its folder');
  } finally { await wall.stop(); }
});

test('folders: they survive a restart', async () => {
  const { wall, base, dataDir } = await startWall();
  await send('POST', `${base}/api/folders`, { name: 'Sundays' });
  await wall.stop();
  const wall2 = createWall({ dataDir, port: 0, oscPort: false, log: () => {} });
  const port = await wall2.start();
  try { assert.deepEqual((await shows(`http://127.0.0.1:${port}`)).folders, ['Sundays']); } finally { await wall2.stop(); }
});

test('folders: POST needs a name', async () => {
  const { wall, base } = await startWall();
  try {
    for (const name of ['', '   ', undefined, '\u0001\u0002']) {
      const r = await send('POST', `${base}/api/folders`, name === undefined ? {} : { name });
      assert.equal(r.status, 400, `name ${JSON.stringify(name)}`);
      assert.equal(r.body.ok, false);
    }
    assert.deepEqual((await shows(base)).folders, []);
  } finally { await wall.stop(); }
});

test('folders: DELETE is refused while a show is in it, works when empty, and an unknown folder is not an error', async () => {
  const { wall, base } = await startWall();
  try {
    const cur = (await shows(base)).current;
    await send('POST', `${base}/api/folders`, { name: 'Easter' });
    assert.equal((await send('POST', `${base}/api/shows/move`, { slug: cur, folder: 'Easter' })).body.ok, true);
    const refused = await send('DELETE', `${base}/api/folders/Easter`);
    assert.equal(refused.status, 400);
    assert.equal(refused.body.ok, false);
    assert.match(refused.body.error, /Move or delete the shows/);
    assert.ok((await shows(base)).folders.includes('Easter'), 'still listed');
    // Empty it, then it can go.
    await send('POST', `${base}/api/shows/move`, { slug: cur, folder: '' });
    assert.equal((await send('DELETE', `${base}/api/folders/Easter`)).body.ok, true);
    assert.deepEqual((await shows(base)).folders, []);
    assert.equal((await send('DELETE', `${base}/api/folders/Nope`)).body.ok, true);
    // Names with spaces come through the URL.
    await send('POST', `${base}/api/folders`, { name: 'Good Friday' });
    assert.equal((await send('DELETE', `${base}/api/folders/Good%20Friday`)).body.ok, true);
    assert.deepEqual((await shows(base)).folders, []);
  } finally { await wall.stop(); }
});

test('folders: a show in a closed state also blocks deleting its folder', async () => {
  const { wall, base } = await startWall();
  try {
    const first = (await shows(base)).current;
    const made = (await send('POST', `${base}/api/shows`, { name: 'Second' })).body;
    await send('POST', `${base}/api/shows/move`, { slug: first, folder: 'Old' });   // first is closed now
    const refused = await send('DELETE', `${base}/api/folders/Old`);
    assert.equal(refused.status, 400);
    assert.equal((await get(`${base}/api/state`)).slug, made.slug, 'the open show was not touched');
  } finally { await wall.stop(); }
});

test('move: the OPEN show goes into a folder (state and file), and out again with an empty name', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    const cur = (await shows(base)).current;
    const rev0 = (await get(`${base}/api/state`)).rev;
    assert.equal((await send('POST', `${base}/api/shows/move`, { slug: cur, folder: 'Christmas' })).body.ok, true);
    const st = await get(`${base}/api/state`);
    assert.equal(st.show.folder, 'Christmas');
    assert.ok(st.rev > rev0, 'control pages are told (rev went up)');
    assert.equal(readShowFile(dataDir, cur).folder, 'Christmas', 'saved to disk at once');
    assert.ok((await shows(base)).folders.includes('Christmas'), 'moving creates the folder');
    await send('POST', `${base}/api/shows/move`, { slug: cur, folder: '' });
    assert.equal((await get(`${base}/api/state`)).show.folder, '');
    assert.equal(readShowFile(dataDir, cur).folder, '');
  } finally { await wall.stop(); }
});

test('move: a CLOSED show is moved on disk; the open show and the wall are not touched', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    await dressShow(base);
    const closedSlug = (await shows(base)).current;
    const open = (await send('POST', `${base}/api/shows`, { name: 'Open one' })).body.slug;
    await send('POST', `${base}/api/fire/Blue`.replace('Blue', 'bgA'));
    const before = JSON.stringify((await get(`${base}/api/state`)).live.layers);
    const rev = (await get(`${base}/api/state`)).rev;
    assert.equal((await send('POST', `${base}/api/shows/move`, { slug: closedSlug, folder: 'Archive' })).body.ok, true);
    const moved = readShowFile(dataDir, closedSlug);
    assert.equal(moved.folder, 'Archive');
    assert.equal(moved.name, 'Original', 'the rest of the closed show is intact');
    assert.equal(moved.cues.length, 3);
    assert.equal(moved.scenes.length, 2);
    const st = await get(`${base}/api/state`);
    assert.equal(st.slug, open, 'still the same show open');
    assert.equal(st.rev, rev, 'nothing changed for the control pages');
    assert.equal(JSON.stringify(st.live.layers), before, 'the wall is unchanged');
    assert.equal((await shows(base)).shows.find((s) => s.slug === closedSlug).folder, 'Archive');
  } finally { await wall.stop(); }
});

test('move: unknown or unsafe slugs are 404 and create no folder', async () => {
  const { wall, base } = await startWall();
  try {
    for (const slug of ['nope', '../etc/passwd', '', undefined]) {
      const r = await send('POST', `${base}/api/shows/move`, slug === undefined ? { folder: 'X' } : { slug, folder: 'X' });
      assert.equal(r.status, 404, `slug ${JSON.stringify(slug)}`);
    }
    assert.deepEqual((await shows(base)).folders, []);
  } finally { await wall.stop(); }
});

test('new show: goes in the current show\'s folder and keeps screens, layers, lyrics style and settings, but no cues or scenes', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    const orig = await dressShow(base, { folder: 'Sundays' });
    assert.equal(orig.cues.length, 3);
    const made = (await send('POST', `${base}/api/shows`, { name: 'Next week' })).body;
    assert.equal(made.ok, true);
    const st = await get(`${base}/api/state`);
    assert.equal(st.slug, made.slug, 'the new show is open');
    const s = st.show;
    assert.equal(s.name, 'Next week');
    assert.equal(s.folder, 'Sundays', 'defaults to the current show\'s folder');
    assert.deepEqual(s.canvas, orig.canvas);
    assert.deepEqual(s.screens, orig.screens);
    assert.deepEqual(s.layers, orig.layers, 'this venue\'s layers (names, modes) carry over');
    assert.equal(s.lyrics.opacity, 0.55);
    assert.equal(s.lyrics.style.size, 91);
    assert.deepEqual(s.settings, orig.settings);
    assert.deepEqual(s.cues, [], 'no cues');
    assert.deepEqual(s.scenes, [], 'no scenes');
    assert.equal(st.live.scene, null);
    assert.ok(Object.values(st.live.layers).every((v) => v === null || (Array.isArray(v) && !v.length)), 'nothing on the wall');
    assert.equal(readShowFile(dataDir, made.slug).folder, 'Sundays', 'saved to disk');
    assert.equal(readShowFile(dataDir, (await shows(base)).shows.find((x) => x.name === 'Original').slug).cues.length, 3, 'the old show kept its cues');
  } finally { await wall.stop(); }
});

test('new show: an explicit folder (or "" for none) wins over the current folder', async () => {
  const { wall, base } = await startWall();
  try {
    await dressShow(base, { folder: 'Sundays' });
    const a = (await send('POST', `${base}/api/shows`, { name: 'In Youth', folder: 'Youth' })).body;
    assert.equal((await get(`${base}/api/state`)).show.folder, 'Youth');
    const b = (await send('POST', `${base}/api/shows`, { name: 'No folder', folder: '' })).body;
    assert.equal((await get(`${base}/api/state`)).show.folder, '');
    const list = await shows(base);
    assert.equal(list.shows.find((s) => s.slug === a.slug).folder, 'Youth');
    assert.equal(list.shows.find((s) => s.slug === b.slug).folder, '');
  } finally { await wall.stop(); }
});

test('new show: the same name twice gets a new slug each time and never overwrites', async () => {
  const { wall, base } = await startWall();
  try {
    const a = (await send('POST', `${base}/api/shows`, { name: 'Sunday' })).body.slug;
    const b = (await send('POST', `${base}/api/shows`, { name: 'Sunday' })).body.slug;
    const c = (await send('POST', `${base}/api/shows`, { name: 'Sunday', copy: true })).body.slug;
    assert.equal(new Set([a, b, c]).size, 3);
    assert.equal((await shows(base)).shows.filter((s) => s.name === 'Sunday').length, 3);
  } finally { await wall.stop(); }
});

test('duplicate: { copy: true } copies the open show, opens the copy, and the original stays on disk', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    const orig = await dressShow(base, { folder: 'Sundays' });
    const origSlug = (await shows(base)).current;
    await send('GET', `${base}/api/fire/bgA`);
    const made = (await send('POST', `${base}/api/shows`, { name: 'Original copy', copy: true })).body;
    assert.equal(made.ok, true);
    assert.notEqual(made.slug, origSlug);
    assert.notEqual(made.opened, false, 'the copy is opened');
    const st = await get(`${base}/api/state`);
    assert.equal(st.slug, made.slug);
    assert.equal(st.show.name, 'Original copy');
    assert.equal(st.show.folder, 'Sundays', 'a copy stays in the same folder');
    assert.deepEqual(st.show.cues, orig.cues);
    assert.deepEqual(st.show.scenes, orig.scenes);
    assert.deepEqual(st.show.layers, orig.layers);
    assert.deepEqual(st.show.lyrics, orig.lyrics);
    assert.equal(readShowFile(dataDir, origSlug).name, 'Original');
    assert.equal(readShowFile(dataDir, made.slug).cues.length, 3);
    assert.equal(st.live.scene, null, 'a fresh show starts with no scene fired');
  } finally { await wall.stop(); }
});

test('duplicate: { copy: true, from } saves a copy of a CLOSED show without opening it; the wall is untouched', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    const orig = await dressShow(base, { folder: 'Sundays' });
    const closed = (await shows(base)).current;
    const open = (await send('POST', `${base}/api/shows`, { name: 'On the wall now' })).body.slug;
    await dressShow(base, { name: 'On the wall now' });
    await send('GET', `${base}/api/fire/bgB`);
    await send('GET', `${base}/api/scene/Worship`);
    const before = await get(`${base}/api/state`);
    const r = await send('POST', `${base}/api/shows`, { name: 'Closed copy', copy: true, from: closed });
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.opened, false);
    assert.ok(r.body.slug && r.body.slug !== closed && r.body.slug !== open);
    const after = await get(`${base}/api/state`);
    assert.equal(after.slug, open, 'current slug unchanged');
    assert.equal(after.show.name, before.show.name);
    assert.deepEqual(after.live.layers, before.live.layers, 'live.layers unchanged');
    assert.deepEqual(after.live.scene, before.live.scene);
    assert.equal(after.live.blackout, before.live.blackout);
    assert.equal(after.rev, before.rev, 'control pages see no change');
    const saved = readShowFile(dataDir, r.body.slug);
    assert.equal(saved.name, 'Closed copy');
    assert.deepEqual(saved.cues.map((c) => c.id), orig.cues.map((c) => c.id), 'the copy has the cues of the show it came from');
    assert.deepEqual(saved.scenes.map((c) => c.name), ['Walk in', 'Worship']);
    assert.deepEqual(saved.layers.map((l) => l.name), ['Titles', 'Loops', 'Camera']);
    assert.equal(saved.folder, 'Sundays', 'the copy stays in the folder of the show it came from');
    const list = await shows(base);
    assert.ok(list.shows.some((s) => s.slug === r.body.slug && s.name === 'Closed copy'));
    assert.equal(list.current, open);
    assert.equal(readShowFile(dataDir, closed).name, 'Original', 'the source is unchanged');
  } finally { await wall.stop(); }
});

test('duplicate: an explicit folder wins when copying a closed show', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    await dressShow(base, { folder: 'Sundays' });
    const closed = (await shows(base)).current;
    await send('POST', `${base}/api/shows`, { name: 'Other' });
    const r = (await send('POST', `${base}/api/shows`, { name: 'Elsewhere', copy: true, from: closed, folder: 'Youth' })).body;
    assert.equal(readShowFile(dataDir, r.slug).folder, 'Youth');
    const r2 = (await send('POST', `${base}/api/shows`, { name: 'Nowhere', copy: true, from: closed, folder: '' })).body;
    assert.equal(readShowFile(dataDir, r2.slug).folder, '');
  } finally { await wall.stop(); }
});

test('duplicate: a bad "from" is a 404 and nothing is created or changed', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    await dressShow(base);
    const before = await get(`${base}/api/state`);
    const files = fs.readdirSync(path.join(dataDir, 'shows')).sort();
    for (const from of ['does-not-exist', '../etc/passwd', 'a/b', 'x y']) {
      const r = await send('POST', `${base}/api/shows`, { name: 'Ghost', copy: true, from });
      assert.equal(r.status, 404, `from ${JSON.stringify(from)}`);
      assert.equal(r.body.ok, false);
    }
    assert.deepEqual(fs.readdirSync(path.join(dataDir, 'shows')).sort(), files, 'no show file was written');
    const after = await get(`${base}/api/state`);
    assert.equal(after.slug, before.slug);
    assert.deepEqual(after.show, before.show, 'the open show is unchanged');
    assert.deepEqual(after.live.layers, before.live.layers);
  } finally { await wall.stop(); }
});

test('duplicate: "from" without copy is ignored (it is a new, empty show) and "from" naming the open show duplicates and opens it', async () => {
  const { wall, base } = await startWall();
  try {
    const orig = await dressShow(base);
    const cur = (await shows(base)).current;
    const plain = (await send('POST', `${base}/api/shows`, { name: 'Plain', from: 'does-not-exist' })).body;
    assert.equal(plain.ok, true, 'from is only looked at together with copy');
    assert.deepEqual((await get(`${base}/api/state`)).show.cues, []);
    // Back to the dressed show, then copy "from" itself.
    await send('POST', `${base}/api/shows/open`, { slug: cur });
    const self = (await send('POST', `${base}/api/shows`, { name: 'Self copy', copy: true, from: cur })).body;
    assert.equal(self.ok, true);
    const st = await get(`${base}/api/state`);
    assert.equal(st.slug, self.slug, 'copying the open show always opens the copy');
    assert.deepEqual(st.show.cues, orig.cues);
  } finally { await wall.stop(); }
});

// Regression for 5da7533: folders, move and copy write through writeFileSafe: valid JSON, no .tmp left behind.
const noTmp = (dataDir) => {
  for (const d of [dataDir, path.join(dataDir, 'shows')]) {
    const left = fs.readdirSync(d).filter((f) => f.endsWith('.tmp'));
    assert.deepEqual(left, [], `no .tmp files in ${d}`);
  }
};
const validJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('safe writes: folder create, show move (open and not open) and show copy leave valid JSON and no .tmp files', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    await dressShow(base);
    const first = (await get(`${base}/api/state`)).show.name;
    assert.ok(first);
    // folder create
    assert.equal((await send('POST', `${base}/api/folders`, { name: 'Sundays' })).body.ok, true);
    assert.deepEqual(validJson(path.join(dataDir, 'folders.json')), ['Sundays']);
    // a second show so one is not open
    const made = (await send('POST', `${base}/api/shows`, { name: 'Other' })).body;
    assert.equal(made.ok, true);
    const slugs = fs.readdirSync(path.join(dataDir, 'shows')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
    const closed = slugs.find((s) => s !== made.slug);
    assert.ok(closed, 'a saved show that is not open');
    // move the closed show (rewrites its file), then "rename" the folder by moving it again
    assert.equal((await send('POST', `${base}/api/shows/move`, { slug: closed, folder: 'Sundays' })).body.ok, true);
    assert.equal(readShowFile(dataDir, closed).folder, 'Sundays');
    assert.equal((await send('POST', `${base}/api/shows/move`, { slug: closed, folder: 'Weekends' })).body.ok, true);
    assert.equal(readShowFile(dataDir, closed).folder, 'Weekends');
    // move the open show
    assert.equal((await send('POST', `${base}/api/shows/move`, { slug: made.slug, folder: 'Weekends' })).body.ok, true);
    // copy a show that is not open: saved straight to disk
    const cp = (await send('POST', `${base}/api/shows`, { name: 'Closed copy', copy: true, from: closed })).body;
    assert.equal(cp.ok, true);
    assert.equal(cp.opened, false);
    const copy = readShowFile(dataDir, cp.slug);
    assert.equal(copy.name, 'Closed copy');
    assert.equal(copy.cues.length, 3, 'cues were copied');
    assert.equal(copy.folder, 'Weekends');
    // copy of the open show
    assert.equal((await send('POST', `${base}/api/shows`, { name: 'Open copy', copy: true })).body.ok, true);
    await new Promise((r) => setTimeout(r, 500)); // let any debounced save land
    for (const f of fs.readdirSync(path.join(dataDir, 'shows')).filter((f) => f.endsWith('.json'))) validJson(path.join(dataDir, 'shows', f));
    assert.deepEqual(validJson(path.join(dataDir, 'folders.json')).sort(), ['Sundays', 'Weekends']);
    noTmp(dataDir);
  } finally { await wall.stop?.(); }
});
