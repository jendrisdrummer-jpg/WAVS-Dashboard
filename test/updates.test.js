import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AutoUpdater, busyReason } from '../server/updates.js';

const local = (ms) => { // "2026-12-28T19:00" in local time, like the schedule stores it
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const H = 3600000;
const now = new Date('2026-12-20T12:00:00').getTime();
const svc = (name, state, startMs) => ({ name, state, start: local(startMs) });

test('updates wait while a service is live, starting soon, or just due', () => {
  const one = (services) => busyReason([{ org: 'WAVS', services }], now);
  assert.equal(one([]), null);
  assert.equal(one([svc('Night 1', 'live', now - 5 * H)]), 'Night 1 is live');
  assert.equal(one([svc('Night 2', 'planned', now + 2 * H)]), 'Night 2 starts soon');
  assert.equal(one([svc('Night 2', 'planned', now - 1 * H)]), 'Night 2 was due to start just now');
  assert.equal(one([svc('Night 3', 'planned', now + 8 * H), svc('Night 0', 'done', now - 1 * H)]), null, 'later services and finished ones are fine');
  assert.equal(one([svc('Old', 'planned', now - 30 * H)]), null, 'a long-missed service does not block updates forever');
  assert.equal(busyReason([{ org: 'A', services: [] }, { org: 'B', services: [svc('Sun', 'live', now)] }], now), 'Sun (B) is live');
});

const fakeSystem = (behind) => {
  const calls = [];
  return {
    calls,
    isGit: true,
    asService: true,
    check: async () => ({ git: true, behind, changes: behind ? ['Fix things'] : [] }),
    update: async () => { calls.push('update'); return { updated: behind, restart: true }; },
    restartSoon: () => { calls.push('restart'); return true; },
  };
};

test('installs by itself only when it is safe, and remembers the choice', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-upd-'));
  let services = [svc('Night 1', 'live', Date.now() - H)];
  const sys = fakeSystem(3);
  const u = new AutoUpdater({ system: sys, dataDir: dir, schedules: () => [{ org: 'WAVS', services }] });

  await u.tick();
  assert.deepEqual(sys.calls, [], 'not during a live service');
  assert.equal(u.view().behind, 3);
  assert.equal(u.view().waitingFor, 'Night 1 is live');

  services = [];
  await u.tick();
  assert.deepEqual(sys.calls, ['update', 'restart']);
  assert.equal(u.view().behind, 0);

  u.setAuto(false);
  assert.equal(new AutoUpdater({ system: sys, dataDir: dir, schedules: () => [] }).auto, false, 'saved for this computer');
  const sys2 = fakeSystem(1);
  const off = new AutoUpdater({ system: sys2, dataDir: dir, schedules: () => [] });
  await off.tick();
  assert.deepEqual(sys2.calls, [], 'turned off: only says an update is available');
  assert.equal(off.view().behind, 1);

  const sys3 = { ...fakeSystem(2), asService: false };
  const term = new AutoUpdater({ system: sys3, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wavs-upd-')), schedules: () => [] });
  await term.tick();
  assert.deepEqual(sys3.calls, [], 'started from Terminal: it cannot restart itself, so it waits for a person');
  assert.equal(term.view().autoActive, false);
});
