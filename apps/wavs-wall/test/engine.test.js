import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { createWall, lanAddresses } from '../engine/server.js';
import { normalizeShow, resolveCue, resolveScene, defaultShow } from '../engine/show.js';
import { JsonStream, LyricsFeed, cleanText, normalizeHost } from '../engine/propresenter.js';
import { buildOsc, parseOsc } from '../engine/osc.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wall-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(20); }
  throw new Error('timed out waiting');
}

/** A fake ProPresenter 7 that streams slide changes like the real one (or only answers polls). */
function fakePP({ chunked = true, failPresentation = 0, oneShot = false, versionStatus = 200 } = {}) {
  // failPresentation: the first N reads of /v1/presentation/<uuid or active> answer 500.
  // oneShot: ?chunked=true answers one JSON body and closes (a "stream" that isn't one).
  // versionStatus: what /version answers (401 = password / permission).
  const st = { text: 'Amazing grace', index: 0, uuid: 'P1', name: 'Amazing Grace', streams: new Set(), calls: { version: 0, presentation: 0 }, indexStreamOk: true };
  const groups = [{ name: 'Verse 1', slides: [{}, {}] }, { name: 'Chorus', slides: [{}, {}] }];
  const slideObj = () => ({ current: { text: st.text, notes: '' }, next: null });
  const idxObj = () => ({ presentation_index: { index: st.index, presentation_id: { uuid: st.uuid, name: st.name } } });
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/version') {
      st.calls.version++;
      if (versionStatus !== 200) { res.writeHead(versionStatus); return res.end(); }
      return send({ api_version: 'v1', host_description: 'ProPresenter 7.16' });
    }
    const stream = u.searchParams.get('chunked') === 'true';
    if (stream && !chunked) { res.writeHead(400); return res.end(); }
    if (u.pathname === '/v1/status/slide' || u.pathname === '/v1/presentation/slide_index') {
      const make = u.pathname.includes('slide_index') ? idxObj : slideObj;
      if (!stream || oneShot) return send(make());
      if (!st.indexStreamOk && u.pathname.includes('slide_index')) { res.writeHead(400); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json', 'transfer-encoding': 'chunked' });
      res.write(JSON.stringify(make()) + '\r\n\r\n');
      const s = { res, make, path: u.pathname };
      st.streams.add(s);
      req.on('close', () => st.streams.delete(s));
      return;
    }
    if (u.pathname.startsWith('/v1/presentation/')) {
      if (st.calls.presentation++ < failPresentation) { res.writeHead(500); return res.end(); }
      return send({ presentation: { id: { uuid: st.uuid, name: st.name }, groups } });
    }
    res.writeHead(404); res.end();
  });
  return {
    st,
    async listen() { await new Promise((r) => server.listen(0, '127.0.0.1', r)); return server.address().port; },
    go(index, text) {
      st.index = index; st.text = text;
      for (const s of st.streams) {
        // Split one message across two writes, like a real network can.
        const msg = JSON.stringify(s.make()) + '\r\n\r\n';
        s.res.write(msg.slice(0, 7));
        s.res.write(msg.slice(7));
      }
    },
    /** Close the slide_index streams only (the slide stream stays open). With reopen=false, new ones are refused. */
    dropIndexStreams(reopen) { st.indexStreamOk = reopen; for (const s of [...st.streams]) if (s.path.includes('slide_index')) s.res.destroy(); },
    close() { for (const s of st.streams) s.res.destroy(); server.closeAllConnections?.(); server.close(); },
  };
}

async function startWall(extra = {}) {
  const dataDir = tmp();
  const wall = createWall({ dataDir, port: 0, oscPort: false, log: () => {}, ...extra });
  const port = await wall.start();
  const base = `http://127.0.0.1:${port}`;
  return { wall, base, dataDir, port };
}
const get = (url) => fetch(url).then((r) => r.json());
const put = (url, body) => fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

test('normalizeShow fills defaults and keeps this month\'s screen layout', () => {
  const s = defaultShow();
  assert.equal(s.canvas.w, 1792);
  assert.equal(s.canvas.h, 512);
  const main = s.screens.find((x) => x.id === 'main');
  assert.deepEqual([main.x, main.y, main.w, main.h], [128, 0, 1536, 512]);
  const left = s.screens.find((x) => x.id === 'left');
  assert.deepEqual([left.x, left.y, left.w, left.h], [0, 64, 128, 384]);
  // Junk in, safe show out.
  const n = normalizeShow({ cues: [{ layer: 'nope', target: 'nowhere', fx: { blur: 9999 } }, null], media: [{ file: '../etc/passwd' }] });
  assert.equal(n.cues[0].layer, 'l4', 'a cue on an unknown layer goes to the bottom layer');
  assert.deepEqual(n.layers.map((l) => l.id), ['l1', 'l2', 'l3', 'l4'], 'new shows get four numbered layers');
  assert.equal(n.cues[0].target, 'all');
  assert.equal(n.cues[0].fx.blur, 100);
  assert.equal(n.media.length, 0, 'paths are not allowed in media file names');
});

test('resolveCue by id, name, row/number and overall number', () => {
  const s = normalizeShow({ cues: [
    { id: 'a', name: 'Walk In', layer: 'video' },
    { id: 'b', name: 'Blue loop', layer: 'bg' },
    { id: 'c', name: 'Red loop', layer: 'bg' },
  ] });
  assert.equal(resolveCue(s, 'a').id, 'a');
  assert.equal(resolveCue(s, 'walk in').id, 'a');
  assert.equal(resolveCue(s, 'bg/2').id, 'c');
  assert.equal(resolveCue(s, 'background:1').id, 'b');
  assert.equal(resolveCue(s, '1').id, 'a', 'numbers count from the top layer (Videos is above Backgrounds on a converted show)');
  assert.equal(resolveCue(s, '2').id, 'b');
  assert.equal(resolveCue(s, '3').id, 'c');
  assert.equal(resolveCue(s, 'missing'), null);
});

test('JsonStream pulls objects out of split chunks, including braces inside strings', () => {
  const got = [];
  const p = new JsonStream((o) => got.push(o));
  p.push('{"a":"x{y');
  p.push('}z"}\r\n\r\n{"b":');
  p.push('[1,2]}');
  assert.deepEqual(got, [{ a: 'x{y}z' }, { b: [1, 2] }]);
  assert.equal(cleanText('Line 1\rLine 2  \r\n'), 'Line 1\nLine 2');
});

test('OSC build/parse round trip and bundles', () => {
  const m = parseOsc(buildOsc('/wall/fire', ['Walk In', 3, 0.5, true]));
  assert.equal(m[0].address, '/wall/fire');
  assert.equal(m[0].args[0], 'Walk In');
  assert.equal(m[0].args[1], 3);
  assert.ok(Math.abs(m[0].args[2] - 0.5) < 1e-6);
  assert.equal(m[0].args[3], true);
  const inner = buildOsc('/wall/blackout', [1]);
  const size = Buffer.alloc(4); size.writeInt32BE(inner.length);
  const bundle = Buffer.concat([Buffer.from('#bundle\0'), Buffer.alloc(8), size, inner]);
  assert.equal(parseOsc(bundle)[0].address, '/wall/blackout');
});

for (const chunked of [true, false]) {
  test(`lyrics feed follows ProPresenter (${chunked ? 'streaming' : 'polling'})`, async () => {
    const pp = fakePP({ chunked });
    const port = await pp.listen();
    const feed = new LyricsFeed({ pollMs: 50 });
    const slides = [];
    feed.on('slide', (s) => slides.push(s));
    feed.connect('127.0.0.1', port);
    try {
      await until(() => feed.state === 'online' && slides.at(-1)?.text === 'Amazing grace');
      assert.equal(slides.at(-1).group, 'Verse 1');
      assert.equal(slides.at(-1).presentation, 'Amazing Grace');
      pp.go(2, 'How sweet\rthe sound');
      await until(() => slides.at(-1)?.text === 'How sweet\nthe sound');
      await until(() => slides.at(-1)?.group === 'Chorus');
    } finally {
      feed.stop();
      pp.close();
    }
  });
}

test('lyrics feed reports when ProPresenter is unreachable and recovers', async () => {
  const feed = new LyricsFeed({ timeoutMs: 300 });
  const states = [];
  feed.on('status', (s) => states.push(s));
  feed.connect('127.0.0.1', 1); // nothing listens on port 1
  await until(() => feed.state === 'error');
  assert.match(feed.error, /reach ProPresenter|not answering/);
  feed.stop();
  assert.equal(feed.state, 'off');
});

// ---- ProPresenter feed hardening (integrations-engineer's changes). Level: browser-less engine tests against a fake ProPresenter.
async function withFeed(pp, fn, feedOpts = { pollMs: 50 }) {
  const port = await pp.listen();
  const feed = new LyricsFeed(feedOpts);
  const slides = [];
  feed.on('slide', (s) => slides.push(s));
  feed.connect('127.0.0.1', port);
  try { await fn({ feed, slides, port }); } finally { feed.stop(); pp.close(); }
}

test('lyrics feed: a failed presentation read (500) is retried and the group name shows after the next slide_index event', async () => {
  // The first two reads fail: /v1/presentation/<uuid> and the /active fallback.
  const pp = fakePP({ failPresentation: 2 });
  await withFeed(pp, async ({ feed, slides }) => {
    await until(() => feed.state === 'online' && slides.at(-1)?.text === 'Amazing grace');
    pp.go(1, 'Amazing grace');                     // slide_index event on the open stream
    await until(() => slides.at(-1)?.group === 'Verse 1', 4000);
    pp.go(2, 'How sweet the sound');
    await until(() => slides.at(-1)?.group === 'Chorus', 4000);
    assert.ok(pp.st.calls.presentation >= 3, 'the presentation was read again after the failure');
  });
});

test('lyrics feed: "streams" that answer once and close fall back to polling without a reconnect loop', async () => {
  const pp = fakePP({ oneShot: true });
  await withFeed(pp, async ({ feed, slides }) => {
    await until(() => feed.state === 'online' && slides.at(-1)?.text === 'Amazing grace');
    pp.go(2, 'How sweet the sound');
    await until(() => slides.at(-1)?.text === 'How sweet the sound' && slides.at(-1)?.group === 'Chorus', 3000);
    await wait(3000);
    assert.ok(pp.st.calls.version < 20, `/version was called ${pp.st.calls.version} times in about 3 s: reconnect loop`);
    pp.go(0, 'Back to the start');
    await until(() => slides.at(-1)?.text === 'Back to the start', 2000);
    assert.equal(feed.state, 'online');
  });
});

for (const reopen of [true, false]) {
  test(`lyrics feed: the slide_index stream closes mid-run (${reopen ? 'reopens fine' : 'cannot be reopened'}) and group changes still arrive`, async () => {
    const pp = fakePP();
    await withFeed(pp, async ({ feed, slides }) => {
      await until(() => feed.state === 'online' && slides.at(-1)?.group === 'Verse 1');
      pp.dropIndexStreams(reopen);
      await wait(100);
      assert.ok([...pp.st.streams].some((x) => x.path.includes('status/slide')), 'the slide stream is still open');
      pp.go(2, 'How sweet the sound');
      await until(() => slides.at(-1)?.group === 'Chorus' && slides.at(-1)?.text === 'How sweet the sound', 4000);
      pp.go(0, 'Amazing grace');
      await until(() => slides.at(-1)?.group === 'Verse 1', 4000);
      assert.equal(feed.state, 'online', 'the lyrics feed did not drop');
    });
  });
}

test('normalizeHost accepts what people type into the host box', () => {
  assert.equal(normalizeHost('192.168.1.20'), '192.168.1.20');
  assert.equal(normalizeHost('  192.168.1.20  '), '192.168.1.20');
  assert.equal(normalizeHost('http://mac.local:1025/'), 'mac.local');
  assert.equal(normalizeHost('https://mac.local/some/path'), 'mac.local');
  assert.equal(normalizeHost('mac.local:1025'), 'mac.local', 'host:port pasted into the host box');
  assert.equal(normalizeHost('[::1]'), '::1');
  assert.equal(normalizeHost('::1'), '::1');
  assert.equal(normalizeHost('   '), null);
  assert.equal(normalizeHost(''), null);
  assert.equal(normalizeHost(null), null);
  assert.equal(normalizeHost(undefined), null);
  const f = new LyricsFeed();
  f.host = '::1'; f.port = 1025;
  assert.equal(f.base, 'http://[::1]:1025', 'IPv6 is bracketed in the URL');
});

// Known engine bug (P2, reported to the Lead): the port is not stripped when the address is a bracketed IPv6 one. Remove `todo` once fixed.
test('normalizeHost strips scheme and port from a bracketed IPv6 address', { todo: 'normalizeHost("http://[::1]:1025/") returns "[::1]:1025"' }, () => {
  assert.equal(normalizeHost('http://[::1]:1025/'), '::1');
  assert.equal(normalizeHost('[::1]:1025'), '::1');
});

test('lyrics feed: a pasted URL in the host box still connects', async () => {
  const pp = fakePP();
  const port = await pp.listen();
  const feed = new LyricsFeed({ pollMs: 50 });
  try {
    feed.connect(`http://127.0.0.1:${port}/`, port);
    await until(() => feed.state === 'online');
    assert.equal(feed.host, '127.0.0.1');
  } finally { feed.stop(); pp.close(); }
});

test('lyrics feed: 401 on /version says ProPresenter refused; another answer says it is not the ProPresenter API', async () => {
  for (const [status, re] of [[401, /refused/i], [403, /refused/i], [404, /not ProPresenter's network API.*404|HTTP 404/i]]) {
    const pp = fakePP({ versionStatus: status });
    await withFeed(pp, async ({ feed }) => {
      await until(() => feed.state === 'error');
      assert.match(feed.error, re, `HTTP ${status}: ${feed.error}`);
    });
  }
});

test('HTTP commands for Companion: fire, toggle graphics, clear, next, blackout, master', async () => {
  const { wall, base } = await startWall();
  try {
    const st = await get(`${base}/api/state`);
    const show = { ...st.show, layers: undefined, lyrics: { ...st.show.lyrics, source: 'off' }, cues: [
      { id: 'bg1', name: 'Blue', layer: 'bg', kind: 'color' },
      { id: 'bg2', name: 'Red', layer: 'bg', kind: 'color' },
      { id: 'logo', name: 'Logo', layer: 'graphics', kind: 'color' },
      { id: 'clip', name: 'Walk In', layer: 'video', kind: 'color', loop: false },
    ] };
    assert.equal((await put(`${base}/api/show`, { show })).ok, true);
    assert.equal((await get(`${base}/api/fire/Blue`)).ok, true);
    assert.equal(wall.live.layers.bg.cueId, 'bg1');
    const seq = wall.live.layers.bg.seq;
    await get(`${base}/api/fire/blue`);
    assert.equal(wall.live.layers.bg.seq, seq, 're-firing a loop does not restart it');
    await get(`${base}/api/next/bg`);
    assert.equal(wall.live.layers.bg.cueId, 'bg2');
    await get(`${base}/api/fire/Walk%20In`);
    const s1 = wall.live.layers.video.seq;
    await get(`${base}/api/fire/Walk%20In`);
    assert.notEqual(wall.live.layers.video.seq, s1, 're-firing a clip restarts it');
    await get(`${base}/api/fire/Logo`);
    assert.equal(wall.live.layers.graphics.length, 1);
    await get(`${base}/api/fire/Logo`);
    assert.equal(wall.live.layers.graphics.length, 0, 'graphics are on/off switches');
    await get(`${base}/api/graphic/Logo/on`);
    await get(`${base}/api/graphic/Logo/on`);
    assert.equal(wall.live.layers.graphics.length, 1);
    await get(`${base}/api/graphic/Logo/off`);
    assert.equal(wall.live.layers.graphics.length, 0, 'HTTP "off" turns a graphic off (soak test found this)');
    await get(`${base}/api/graphic/Logo/false`);
    assert.equal(wall.live.layers.graphics.length, 0, '"off" on an already-off graphic keeps it off');
    await get(`${base}/api/graphic/Logo/on`);
    await get(`${base}/api/clear/video`);
    assert.equal(wall.live.layers.video, null);
    await get(`${base}/api/blackout/on`);
    assert.equal(wall.live.blackout, true);
    await get(`${base}/api/blackout`);
    assert.equal(wall.live.blackout, false);
    await get(`${base}/api/master/50`);
    assert.equal(wall.live.master, 0.5);
    const bad = await fetch(`${base}/api/fire/nothing`);
    assert.equal(bad.status, 404);
    await get(`${base}/api/clear`);
    assert.equal(wall.live.layers.bg, null);
    assert.equal(wall.live.layers.graphics.length, 0);
  } finally { await wall.stop(); }
});

test('OSC over UDP fires cues', async () => {
  const oscPort = 17000 + Math.floor(Math.random() * 2000);
  const { wall, base } = await startWall({ oscPort });
  const sock = dgram.createSocket('udp4');
  try {
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: { ...st.show, layers: undefined, lyrics: { ...st.show.lyrics, source: 'off' }, cues: [{ id: 'x', name: 'Loop', layer: 'bg', kind: 'color' }] } });
    sock.send(buildOsc('/wall/fire', ['Loop']), oscPort, '127.0.0.1');
    await until(() => wall.live.layers.bg?.cueId === 'x');
    sock.send(buildOsc('/wall/blackout', [1]), oscPort, '127.0.0.1');
    await until(() => wall.live.blackout === true);
    sock.send(buildOsc('/wall/clear/bg'), oscPort, '127.0.0.1');
    await until(() => wall.live.layers.bg === null);
  } finally { sock.close(); await wall.stop(); }
});

test('ProPresenter triggers fire once when a group starts, and lyrics reach the output', async () => {
  const pp = fakePP();
  const ppPort = await pp.listen();
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=output&main=1`);
  const msgs = [];
  ws.on('message', (d) => msgs.push(JSON.parse(d)));
  try {
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: {
      ...st.show, layers: undefined,
      lyrics: { ...st.show.lyrics, source: 'network', pp: { host: '127.0.0.1', port: ppPort } },
      cues: [{ id: 'chorusbg', name: 'Chorus loop', layer: 'bg', kind: 'color' }, { id: 'hit', name: 'Hit', layer: 'video', kind: 'color', loop: false }],
      triggers: [
        { field: 'group', match: 'contains', value: 'chorus', action: 'fire', cueId: 'chorusbg' },
        { field: 'group', match: 'is', value: 'Chorus', action: 'fire', cueId: 'hit' },
      ],
    } });
    await until(() => wall.live.pp.state === 'online' && wall.live.lyrics.text === 'Amazing grace');
    assert.equal(wall.live.layers.bg, null);
    pp.go(2, 'Chorus line one');
    await until(() => wall.live.layers.bg?.cueId === 'chorusbg' && wall.live.layers.video?.cueId === 'hit');
    const seq = wall.live.layers.video.seq;
    pp.go(3, 'Chorus line two');
    await until(() => wall.live.lyrics.text === 'Chorus line two');
    await wait(50);
    assert.equal(wall.live.layers.video.seq, seq, 'a second slide in the same group does not re-fire');
    await until(() => msgs.some((m) => m.type === 'live' && m.live.lyrics.text === 'Chorus line two'));
  } finally { ws.close(); pp.close(); await wall.stop(); }
});

test('clip end: the main output reports it and the clip fades out', async () => {
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=output&main=1`);
  await new Promise((r) => ws.on('open', r));
  try {
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: { ...st.show, layers: undefined, lyrics: { ...st.show.lyrics, source: 'off' }, cues: [
      { id: 'a', name: 'A', layer: 'video', kind: 'color', loop: false, end: 'clear' },
      { id: 'b', name: 'B', layer: 'video', kind: 'color', loop: false, end: 'next' },
      { id: 'c', name: 'C', layer: 'video', kind: 'color', loop: false, end: 'hold' },
    ] } });
    wall.run('fire', 'A');
    ws.send(JSON.stringify({ type: 'ended', layer: 'video', seq: wall.live.layers.video.seq }));
    await until(() => wall.live.layers.video === null);
    wall.run('fire', 'B');
    ws.send(JSON.stringify({ type: 'ended', layer: 'video', seq: wall.live.layers.video.seq }));
    await until(() => wall.live.layers.video?.cueId === 'c', 1000);
    ws.send(JSON.stringify({ type: 'ended', layer: 'video', seq: wall.live.layers.video.seq }));
    await wait(50);
    assert.equal(wall.live.layers.video?.cueId, 'c', 'hold keeps the last frame');
    // A stale "ended" (from a clip that was replaced) is ignored.
    ws.send(JSON.stringify({ type: 'ended', layer: 'video', seq: 1 }));
    await wait(50);
    assert.equal(wall.live.layers.video?.cueId, 'c');
  } finally { ws.close(); await wall.stop(); }
});

test('media upload, shows saved to disk, new show keeps screens', async () => {
  const { wall, base, dataDir } = await startWall();
  try {
    const r = await fetch(`${base}/api/media?name=${encodeURIComponent('Walk In.mp4')}`, { method: 'POST', body: Buffer.alloc(1000, 1) }).then((x) => x.json());
    assert.equal(r.ok, true);
    assert.equal(r.media.kind, 'video');
    assert.ok(fs.existsSync(path.join(dataDir, 'media', 'Walk In.mp4')));
    const served = await fetch(`${base}/media/${encodeURIComponent('Walk In.mp4')}`, { headers: { Range: 'bytes=0-9' } });
    assert.equal(served.status, 206, 'videos can be seeked');
    const bad = await fetch(`${base}/api/media?name=evil.exe`, { method: 'POST', body: 'x' });
    assert.equal(bad.status, 400);
    // A page with an old media list can't drop the upload.
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: { ...st.show, media: [], name: 'Christmas' } });
    assert.equal(wall.show.media.length, 1);
    await wait(400);
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'shows', 'my-show.json'), 'utf8'));
    assert.equal(saved.name, 'Christmas');
    const n = await fetch(`${base}/api/shows`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Dec 27' }) }).then((x) => x.json());
    assert.equal(n.slug, 'dec-27');
    assert.equal(wall.show.name, 'Dec 27');
    assert.equal(wall.show.screens.length, 3);
    const list = await get(`${base}/api/shows`);
    assert.equal(list.shows.length, 2);
    await fetch(`${base}/api/shows/open`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: 'my-show' }) });
    assert.equal(wall.show.name, 'Christmas');
  } finally { await wall.stop(); }
});

test('Companion address: LAN first, Thunderbolt Bridge / link-local last', () => {
  const ips = lanAddresses({
    bridge0: [{ family: 'IPv4', address: '169.254.10.2', internal: false }],
    lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    en1: [{ family: 'IPv4', address: '192.168.1.40', internal: false }],
    utun3: [{ family: 'IPv4', address: '100.80.1.2', internal: false }],
    en0: [{ family: 'IPv4', address: '10.0.0.25', internal: false }, { family: 'IPv6', address: 'fe80::1', internal: false }],
  });
  assert.deepEqual(ips, ['10.0.0.25', '192.168.1.40', '100.80.1.2', '169.254.10.2']);
});

test('recovery: after a restart the wall comes back (but a play-once clip does not restart)', async () => {
  const dataDir = tmp();
  const opts = { dataDir, port: 0, oscPort: false, log: () => {} };
  let wall = createWall(opts);
  let base = `http://127.0.0.1:${await wall.start()}`;
  const st = await get(`${base}/api/state`);
  await put(`${base}/api/show`, { show: { ...st.show, layers: undefined, lyrics: { ...st.show.lyrics, source: 'off' }, cues: [
    { id: 'bg', name: 'Loop', layer: 'bg', kind: 'color' },
    { id: 'logo', name: 'Logo', layer: 'graphics', kind: 'color' },
    { id: 'clip', name: 'Walk In', layer: 'video', kind: 'color', loop: false },
  ] } });
  wall.run('fire', 'Loop');
  wall.run('fire', 'Logo');
  wall.run('fire', 'Walk In');
  wall.run('lyrics', false);
  wall.run('master', 0.6);
  await wait(400);
  await wall.stop();
  wall = createWall(opts);
  base = `http://127.0.0.1:${await wall.start()}`;
  try {
    assert.equal(wall.live.layers.bg?.cueId, 'bg');
    assert.deepEqual(wall.live.layers.graphics.map((g) => g.cueId), ['logo']);
    assert.equal(wall.live.layers.video, null, 'a walk-in video must not restart with sound after a crash');
    assert.equal(wall.live.lyrics.on, false);
    assert.equal(wall.live.master, 0.6);
    assert.ok(wall.live.restored);
  } finally { await wall.stop(); }
});

// ---------- Scenes ----------
const SCENE_CUES = [
  { id: 'bg1', name: 'Blue', layer: 'bg', kind: 'color' },
  { id: 'bg2', name: 'Red', layer: 'bg', kind: 'color' },
  { id: 'g1', name: 'Logo', layer: 'graphics', kind: 'color' },
  { id: 'g2', name: 'Socials', layer: 'graphics', kind: 'color' },
  { id: 'v1', name: 'Clip', layer: 'video', kind: 'color', loop: false },
];
const SCENES = [
  { id: 'sA', name: 'Walk in', cueIds: ['bg1', 'g1', 'v1'], clear: ['camera', 'graphics'], lyrics: 'off' },
  { id: 'sB', name: 'Worship', cueIds: ['bg2', 'g2'], clear: ['video', 'graphics'], lyrics: 'on' },
  { id: 'sC', name: 'Add logo', cueIds: ['g1'], clear: [], lyrics: 'keep' },
];
async function putScenes(base, extra = {}) {
  const st = await get(`${base}/api/state`);
  const r = await put(`${base}/api/show`, { show: { ...st.show, layers: undefined, lyrics: { ...st.show.lyrics, source: 'off' }, cues: SCENE_CUES, scenes: SCENES, ...extra } });
  assert.equal(r.ok, true);
}

test('scenes: normalize converts the old { cueIds, clear } form, drops unknown cues and duplicate ids, resolves by id/name/number', () => {
  const s = normalizeShow({ cues: SCENE_CUES, scenes: [
    { id: 'x', name: 'One', cueIds: ['bg1', 'nope', 'bg1', 42, 'g1'], clear: ['bg', 'lyrics', 'sparkles', 'bg', 'graphics', 'camera'], lyrics: 'loud' },
    { id: 'x', name: 'Dup id', cueIds: [] },
    { name: '', cueIds: 'not-an-array', clear: 'nope' },
    null,
  ] });
  assert.equal(s.scenes[0].id, 'x');
  assert.equal(s.scenes[0].kind, 'scene');
  assert.deepEqual(s.scenes[0].set, { graphics: { on: ['g1'], only: true }, camera: null, bg: 'bg1' }, 'old form converts: stack layer in clear = only, clear of an unused layer = null');
  assert.equal(s.scenes[0].lyrics, 'keep', 'bad lyrics value becomes keep');
  assert.ok(!s.scenes.some((k) => k.name === 'Dup id'), 'a second scene with the same id is dropped');
  const blank = s.scenes.find((k) => k.id !== 'x');
  assert.equal(blank.name, 'Scene');
  assert.deepEqual(blank.set, {});
  assert.ok(blank.id, 'a scene without an id gets one');
  const n = normalizeShow({ cues: SCENE_CUES, scenes: SCENES });
  assert.equal(resolveScene(n, 'sB').id, 'sB');
  assert.equal(resolveScene(n, 'WALK IN').id, 'sA');
  assert.equal(resolveScene(n, '2').id, 'sB');
  assert.equal(resolveScene(n, 'scene/3').id, 'sC');
  assert.equal(resolveScene(n, 'scenes:1').id, 'sA');
  assert.equal(resolveScene(n, '9'), null);
  assert.equal(resolveScene(n, 'nothing'), null);
  assert.equal(resolveScene(n, undefined), null);
  assert.deepEqual(normalizeShow({}).scenes, [], 'an old show file has no scenes');
});

test('scenes over HTTP: by id, name, number and scene/N; wrong name is a 404 and changes nothing', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base);
    assert.equal((await get(`${base}/api/scene/sA`)).ok, true);
    assert.equal(wall.live.layers.bg.cueId, 'bg1');
    assert.equal(wall.live.scene.id, 'sA');
    await get(`${base}/api/scene/Worship`);
    assert.equal(wall.live.scene.id, 'sB');
    await get(`${base}/api/scene/walk%20in`);
    assert.equal(wall.live.scene.id, 'sA', 'names are not case sensitive and %20 works');
    await get(`${base}/api/scene/2`);
    assert.equal(wall.live.scene.id, 'sB');
    await get(`${base}/api/scene/scene%2F1`);
    assert.equal(wall.live.scene.id, 'sA', '"scene/1" (encoded slash) works');
    const before = JSON.stringify(wall.live.layers);
    const bad = await fetch(`${base}/api/scene/nothing`);
    assert.equal(bad.status, 404);
    assert.equal(JSON.stringify(wall.live.layers), before, 'a failed scene leaves the wall alone');
  } finally { await wall.stop(); }
});

test('scenes over OSC UDP: /wall/scene by name argument, number argument and path', async () => {
  const oscPort = 19000 + Math.floor(Math.random() * 2000);
  const { wall, base } = await startWall({ oscPort });
  const sock = dgram.createSocket('udp4');
  try {
    await putScenes(base);
    sock.send(buildOsc('/wall/scene', ['Worship']), oscPort, '127.0.0.1');
    await until(() => wall.live.scene?.id === 'sB');
    sock.send(buildOsc('/wall/scene', [1]), oscPort, '127.0.0.1');
    await until(() => wall.live.scene?.id === 'sA');
    sock.send(buildOsc('/wall/scene/Worship'), oscPort, '127.0.0.1');
    await until(() => wall.live.scene?.id === 'sB');
    sock.send(buildOsc('/wall/scene/Walk%20in'), oscPort, '127.0.0.1');
    await until(() => wall.live.scene?.id === 'sA');
    sock.send(buildOsc('/wall/scene', ['no such scene']), oscPort, '127.0.0.1');
    sock.send(buildOsc('/wall/scene', ['Worship']), oscPort, '127.0.0.1');
    await until(() => wall.live.scene?.id === 'sB', 3000); // a bad scene name does not stop the next one
    assert.equal(wall.live.layers.bg.cueId, 'bg2');
  } finally { sock.close(); await wall.stop(); }
});

test('scenes: fire/NAME falls back to a scene, but a cue with the same name wins and a bare number is a cue', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base);
    await get(`${base}/api/fire/Worship`);
    assert.equal(wall.live.scene?.id, 'sB');
    assert.equal(wall.live.layers.bg.cueId, 'bg2');
    await get(`${base}/api/fire/Blue`);
    assert.equal(wall.live.layers.bg.cueId, 'bg1', 'a cue name still fires the cue');
    assert.equal(wall.live.scene.id, 'sB', 'firing a cue is not a scene');
    // "1" means cue number 1 (Backgrounds row), never scene 1.
    await get(`${base}/api/fire/5`); // converted show, top layer first: Logo, Socials, Clip, Blue, Red
    assert.equal(wall.live.layers.bg.cueId, 'bg2');
    assert.equal(wall.live.scene.id, 'sB');
    // A cue and a scene with the same name: the cue wins on /api/fire.
    await putScenes(base, { scenes: [{ id: 'same', name: 'Blue', cueIds: ['bg2'], clear: [] }] });
    wall.run('clear', 'all');
    await get(`${base}/api/fire/Blue`);
    assert.equal(wall.live.layers.bg.cueId, 'bg1');
    assert.equal((await fetch(`${base}/api/fire/zzz`)).status, 404);
  } finally { await wall.stop(); }
});

test('scenes: re-firing keeps a playing clip and keeps graphics on', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base);
    wall.run('scene', 'Walk in');
    const L = wall.live.layers;
    const vseq = L.video.seq, bseq = L.bg.seq, gseq = L.graphics[0].seq;
    wall.run('scene', 'Walk in');
    assert.equal(wall.live.layers.video.seq, vseq, 'clip not restarted');
    assert.equal(wall.live.layers.bg.seq, bseq, 'background not restarted');
    assert.equal(wall.live.layers.graphics.length, 1, 'graphic not toggled off');
    assert.equal(wall.live.layers.graphics[0].seq, gseq, 'graphic not re-added');
    // A time already reported for the clip survives a re-fire (the clip is not restarted).
    wall.live.time = { layer: 'video', t: 12 };
    wall.run('scene', 'Walk in');
    assert.ok(wall.live.time, 'clip position is kept when the scene re-fires');
  } finally { await wall.stop(); }
});

test('scenes: graphics are replaced when "graphics" is in clear, added to when it is not', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base);
    wall.run('scene', 'Worship');
    assert.deepEqual(wall.live.layers.graphics.map((g) => g.cueId), ['g2']);
    wall.run('scene', 'Add logo'); // clear: [] and graphics g1
    assert.deepEqual(wall.live.layers.graphics.map((g) => g.cueId).sort(), ['g1', 'g2'], 'kept the other graphic');
    assert.equal(wall.live.layers.bg.cueId, 'bg2', 'bg untouched when not in clear');
    wall.run('scene', 'Add logo');
    assert.equal(wall.live.layers.graphics.length, 2, 're-firing does not toggle off');
    wall.run('scene', 'Worship'); // graphics in clear: g1 goes, g2 stays
    assert.deepEqual(wall.live.layers.graphics.map((g) => g.cueId), ['g2']);
    wall.run('scene', 'Walk in'); // g1 in, g2 removed
    assert.deepEqual(wall.live.layers.graphics.map((g) => g.cueId), ['g1']);
  } finally { await wall.stop(); }
});

test('scenes: clear empties rows the scene does not use, and leaves other rows alone', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base);
    wall.run('scene', 'Walk in');
    assert.equal(wall.live.layers.video.cueId, 'v1');
    wall.run('scene', 'Worship'); // clear video
    assert.equal(wall.live.layers.video, null);
    assert.equal(wall.live.time, null);
    wall.run('fire', 'Clip');
    wall.run('scene', 'Add logo'); // no clear
    assert.equal(wall.live.layers.video?.cueId, 'v1', 'video stays when not in clear');
  } finally { await wall.stop(); }
});

test('scenes: lyrics on, off and keep', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base);
    wall.run('scene', 'Walk in');
    assert.equal(wall.live.lyrics.on, false);
    wall.run('scene', 'Add logo');
    assert.equal(wall.live.lyrics.on, false, 'keep leaves lyrics off');
    wall.run('scene', 'Worship');
    assert.equal(wall.live.lyrics.on, true);
    wall.run('scene', 'Add logo');
    assert.equal(wall.live.lyrics.on, true, 'keep leaves lyrics on');
  } finally { await wall.stop(); }
});

test('scenes: saveScene reproduces the wall, over HTTP too', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base, { scenes: [] });
    wall.run('fire', 'Red'); wall.run('fire', 'Logo'); wall.run('fire', 'Socials'); wall.run('fire', 'Clip');
    wall.run('lyrics', false);
    const s = wall.run('saveScene', 'Now');
    assert.equal(s.name, 'Now');
    assert.equal(s.kind, 'scene');
    assert.deepEqual(s.set, { graphics: { on: ['g1', 'g2'], only: true }, video: 'v1', camera: null, bg: 'bg2' });
    assert.equal(s.lyrics, 'off');
    assert.equal(wall.show.scenes.length, 1);
    wall.run('clear', 'all'); wall.run('lyrics', true);
    wall.run('fire', 'Blue'); wall.run('fire', 'Logo'); // a different state, with one graphic the scene also has
    wall.run('scene', 'Now');
    const L = wall.live.layers;
    assert.equal(L.bg.cueId, 'bg2');
    assert.equal(L.video.cueId, 'v1');
    assert.deepEqual(L.graphics.map((g) => g.cueId).sort(), ['g1', 'g2']);
    assert.equal(wall.live.lyrics.on, false);
    // Saved from an empty wall, a scene clears everything.
    wall.run('clear', 'all');
    const empty = wall.run('saveScene');
    assert.equal(empty.name, 'Scene 2', 'default name counts scenes');
    assert.deepEqual(empty.set, { graphics: null, video: null, camera: null, bg: null });
    wall.run('fire', 'Blue'); wall.run('fire', 'Logo');
    wall.run('scene', empty.id);
    assert.equal(wall.live.layers.bg, null);
    assert.equal(wall.live.layers.graphics.length, 0);
    // The scene reaches the control page and the disk copy.
    const st = await get(`${base}/api/state`);
    assert.equal(st.show.scenes.length, 2);
  } finally { await wall.stop(); }
});

test('scenes: a page that does not know about scenes (older build) cannot wipe them; a page that sends scenes can edit them', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base);
    const { scenes: _drop, ...noScenes } = wall.show;
    assert.equal((await put(`${base}/api/show`, { show: noScenes })).ok, true);
    assert.equal(wall.show.scenes.length, 3, 'scenes kept when the body has none');
    assert.equal((await put(`${base}/api/show`, { show: { ...noScenes, scenes: [SCENES[1]] } })).ok, true);
    assert.equal(wall.show.scenes.length, 1, 'an explicit list replaces them');
    assert.equal((await put(`${base}/api/show`, { show: { ...noScenes, scenes: [] } })).ok, true);
    assert.equal(wall.show.scenes.length, 0, 'an explicit empty list deletes them');
  } finally { await wall.stop(); }
});

test('scenes: deleting a cue removes it from scenes; a deleted trigger target scene is dropped', async () => {
  const { wall, base } = await startWall();
  try {
    await putScenes(base, { triggers: [{ field: 'group', match: 'is', value: 'Chorus', action: 'scene', sceneId: 'sB' }] });
    assert.equal(wall.show.triggers[0].sceneId, 'sB');
    const st = await get(`${base}/api/state`);
    await put(`${base}/api/show`, { show: { ...st.show, cues: SCENE_CUES.filter((c) => c.id !== 'g1' && c.id !== 'bg2') } });
    const a = wall.show.scenes.find((k) => k.id === 'sA'), b = wall.show.scenes.find((k) => k.id === 'sB');
    assert.deepEqual(a.set, { graphics: { on: [], only: true }, video: 'v1', camera: null, bg: 'bg1' });
    assert.deepEqual(b.set, { graphics: { on: ['g2'], only: true }, video: null });
    wall.run('scene', 'Walk in'); // still fires, without the deleted cues
    assert.equal(wall.live.layers.bg.cueId, 'bg1');
    assert.equal(wall.live.layers.graphics.length, 0);
    // Delete scene sB: a trigger that pointed at it loses the target and fires nothing.
    await put(`${base}/api/show`, { show: { ...wall.show, scenes: wall.show.scenes.filter((k) => k.id !== 'sB') } });
    assert.equal(wall.show.triggers[0].sceneId, null);
    assert.equal(wall.show.triggers[0].action, 'scene');
  } finally { await wall.stop(); }
});

test('scenes: a ProPresenter group trigger fires a scene once; later slides in the group do not re-fire it', async () => {
  const pp = fakePP();
  const ppPort = await pp.listen();
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=output&main=1`);
  const msgs = [];
  ws.on('message', (d) => msgs.push(JSON.parse(d)));
  try {
    await putScenes(base, {
      lyrics: { ...(await get(`${base}/api/state`)).show.lyrics, source: 'network', pp: { host: '127.0.0.1', port: ppPort } },
      triggers: [{ field: 'group', match: 'is', value: 'Chorus', action: 'scene', sceneId: 'sB' }],
    });
    await until(() => wall.live.pp.state === 'online' && wall.live.lyrics.text === 'Amazing grace');
    assert.equal(wall.live.scene, null);
    pp.go(2, 'Chorus line one');
    await until(() => wall.live.scene?.id === 'sB');
    assert.equal(wall.live.layers.bg.cueId, 'bg2');
    assert.deepEqual(wall.live.layers.graphics.map((g) => g.cueId), ['g2']);
    const at = wall.live.scene.at, seq = wall.live.layers.bg.seq;
    // The operator turns the graphic off by hand; a later slide in the same group must not put it back.
    wall.run('fire', 'Socials');
    assert.equal(wall.live.layers.graphics.length, 0);
    pp.go(3, 'Chorus line two');
    await until(() => wall.live.lyrics.text === 'Chorus line two');
    await wait(50);
    assert.equal(wall.live.scene.at, at, 'scene not fired again inside the same group');
    assert.equal(wall.live.layers.graphics.length, 0);
    assert.equal(wall.live.layers.bg.seq, seq);
  } finally { ws.close(); pp.close(); await wall.stop(); }
});

test('scenes: one output message per scene fire, so the fades start together', async () => {
  const { wall, base } = await startWall();
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?role=output&main=1`);
  const msgs = [];
  ws.on('message', (d) => msgs.push(JSON.parse(d)));
  await new Promise((r) => ws.on('open', r));
  try {
    await putScenes(base);
    await wait(100);
    wall.run('clear', 'all');
    await wait(100);
    msgs.length = 0;
    wall.run('scene', 'Walk in'); // bg + graphic + video + lyrics off
    await wait(150);
    const lives = msgs.filter((m) => m.type === 'live');
    assert.equal(lives.length, 1, `expected one live message, got ${lives.length}`);
    const l = lives[0].live.layers;
    assert.equal(l.bg.cueId, 'bg1'); assert.equal(l.video.cueId, 'v1'); assert.equal(l.graphics.length, 1);
    assert.equal(lives[0].live.lyrics.on, false);
  } finally { ws.close(); await wall.stop(); }
});

test('scenes: recovery after a restart still works with scenes present', async () => {
  const dataDir = tmp();
  const opts = { dataDir, port: 0, oscPort: false, log: () => {} };
  let wall = createWall(opts);
  let base = `http://127.0.0.1:${await wall.start()}`;
  await putScenes(base);
  wall.run('scene', 'Worship');
  wall.run('saveScene', 'Mine');
  await wait(400);
  await wall.stop();
  wall = createWall(opts);
  base = `http://127.0.0.1:${await wall.start()}`;
  try {
    assert.equal(wall.show.scenes.length, 4, 'scenes saved with the show');
    assert.deepEqual(wall.show.scenes.map((k) => k.name), ['Walk in', 'Worship', 'Add logo', 'Mine']);
    assert.equal(wall.live.layers.bg?.cueId, 'bg2', 'wall comes back as the scene left it');
    assert.deepEqual(wall.live.layers.graphics.map((g) => g.cueId), ['g2']);
    assert.equal(wall.live.lyrics.on, true);
    assert.ok(wall.live.restored);
    assert.equal((await get(`${base}/api/scene/Walk%20in`)).ok, true);
    assert.equal(wall.live.layers.bg.cueId, 'bg1', 'scenes fire after a restart');
  } finally { await wall.stop(); }
});
