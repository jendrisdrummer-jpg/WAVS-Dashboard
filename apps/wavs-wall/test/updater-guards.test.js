import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const W = '../electron/';
const { pickRollback, showsBackupName, backupShows, MIN_ROLLBACK_VERSION } = await import(new URL(W + 'updater.mjs', import.meta.url));
const { wallIsMoving } = await import(new URL(W + 'guards.mjs', import.meta.url));

test('rollback never offers < 0.2.0 nor the running version', () => {
  assert.equal(MIN_ROLLBACK_VERSION, '0.2.0');
  const b = (version) => ({ file: `/x/WAVS Wall ${version}.app`, version });
  assert.equal(pickRollback([b('0.1.9'), b('0.1.0')], '0.2.3'), null);
  assert.equal(pickRollback([b('0.2.3'), b('0.1.9'), b('0.2.1')], '0.2.3').version, '0.2.1');
  assert.equal(pickRollback([b('0.2.0')], '0.2.3').version, '0.2.0');
  assert.equal(pickRollback([b('0.2.0-rc.1')], '0.2.3'), null);
  assert.equal(pickRollback([b('bad')], '0.2.3'), null);
  assert.equal(pickRollback(null, '0.2.3'), null);
});

test('showsBackupName', () => {
  assert.equal(showsBackupName('0.2.3', new Date(2026, 11, 8, 21, 5, 9)), 'shows-0.2.3-2026-12-08-210509');
  assert.equal(showsBackupName('../x', new Date(2026, 0, 1)), 'shows-.._x-2026-01-01-000000');
});

test('backupShows copies and keeps the last 5', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-'));
  assert.equal(backupShows({ dataDir: dir, version: '0.2.3' }), null); // no shows folder
  fs.mkdirSync(path.join(dir, 'shows', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'shows', 'a.json'), '{"a":1}');
  fs.writeFileSync(path.join(dir, 'shows', 'sub', 'b.json'), 'b');
  fs.mkdirSync(path.join(dir, 'backups', 'WAVS Wall 0.2.2.app'), { recursive: true });
  const made = [];
  for (let i = 0; i < 7; i++) {
    const d = backupShows({ dataDir: dir, version: '0.2.3', now: new Date(2026, 11, 8, 21, 0, i < 2 ? 0 : i) });
    made.push(d);
    const t = (Date.now() / 1000) - 100 + i; fs.utimesSync(d, t, t); // deterministic order
  }
  assert.equal(new Set(made).size, 7);
  assert.equal(fs.readFileSync(path.join(made[6], 'sub', 'b.json'), 'utf8'), 'b');
  const left = fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('shows-'));
  assert.equal(left.length, 5);
  assert.ok(fs.existsSync(path.join(dir, 'backups', 'WAVS Wall 0.2.2.app'))); // app backups untouched
  assert.ok(!fs.existsSync(made[0]) && !fs.existsSync(made[1]));
});

test('backupShows throws when it cannot copy', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-'));
  fs.mkdirSync(path.join(dir, 'shows'));
  fs.writeFileSync(path.join(dir, 'backups'), 'a file where the folder should be');
  assert.throws(() => backupShows({ dataDir: dir, version: '0.2.3' }));
});

test('wallIsMoving', () => {
  const show = { cues: [{ id: 'v', kind: 'media', mediaId: 'mv' }, { id: 'i', kind: 'media', mediaId: 'mi' }, { id: 'a', kind: 'media', mediaId: 'ma' }, { id: 'c', kind: 'camera' }, { id: 'k', kind: 'color' }],
    media: [{ id: 'mv', kind: 'video' }, { id: 'mi', kind: 'image' }, { id: 'ma', kind: 'audio' }] };
  const L = (layers) => ({ layers });
  assert.equal(wallIsMoving(show, L({ bg: null, fg: [] })), false);
  assert.equal(wallIsMoving(show, L({ bg: { cueId: 'i' }, fg: [{ cueId: 'k' }] })), false);
  assert.equal(wallIsMoving(show, L({ bg: { cueId: 'v' } })), true);
  assert.equal(wallIsMoving(show, L({ fg: [{ cueId: 'k' }, { cueId: 'a' }] })), true);
  assert.equal(wallIsMoving(show, L({ fg: [{ cueId: 'c' }] })), true);
  assert.equal(wallIsMoving(show, L({ fg: [{ cueId: 'gone' }] })), false);
  assert.equal(wallIsMoving(null, null), false);
  assert.equal(wallIsMoving({ cues: 5 }, { layers: 'x' }), false);
});
