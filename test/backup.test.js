import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { OrgRegistry } from '../server/orgs.js';
import { Auth } from '../server/auth.js';
import { createBackup, readBackup, importBackup, isEncrypted } from '../server/backup.js';

function computer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-'));
  const orgs = new OrgRegistry(dir);
  orgs.dir = (id) => path.join(dir, 'orgs', id); // where FileDocs keeps an organization
  return { dir, orgs, auth: new Auth(dir) };
}

test('move an organization (with photos and accounts) to another computer', async () => {
  const mac = computer();
  const church = mac.orgs.create('Grace Church', { mics: { receivers: [{ name: 'Rack A', host: '10.0.0.5', channels: [{ label: 'Pastor' }] }] } });
  const company = mac.orgs.create('WAVS Events');
  fs.mkdirSync(path.join(mac.orgs.dir(church), 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(mac.orgs.dir(church), 'uploads', 'pastor.jpg'), Buffer.from([0xff, 0xd8, 1, 2, 3]));
  fs.writeFileSync(path.join(mac.orgs.dir(church), 'comms.json'), '{"members":[{"name":"Sam"}]}');
  const owner = mac.auth.createOwner({ name: 'Jon', username: 'jon', password: 'password1' });
  const inv = mac.auth.invite({ orgId: church, role: 'crew', by: owner.id });
  mac.auth.acceptInvite(inv.code, { name: 'Casey', username: 'casey', password: 'password2' });
  const inv2 = mac.auth.invite({ orgId: company, role: 'producer', by: owner.id });
  mac.auth.acceptInvite(inv2.code, { name: 'Pat', username: 'pat', password: 'password3' });

  const file = await createBackup({ orgs: mac.orgs, auth: mac.auth, orgIds: [church], password: 'secret pw' });
  assert.ok(isEncrypted(file));
  assert.throws(() => readBackup(file), /protected with a password/);
  assert.throws(() => readBackup(file, 'nope'), /doesn't open/);
  const data = readBackup(file, 'secret pw');
  assert.deepEqual(data.users.map((u) => u.username).sort(), ['casey', 'jon'], 'only people with access to that org (and the owner)');

  const pc = computer(); // a fresh computer at church
  const r = await importBackup({ data, orgs: pc.orgs, auth: pc.auth });
  assert.equal(r.imported[0].name, 'Grace Church');
  assert.equal(pc.orgs.read(church).mics.receivers[0].host, '10.0.0.5');
  assert.deepEqual([...fs.readFileSync(path.join(pc.orgs.dir(church), 'uploads', 'pastor.jpg'))], [0xff, 0xd8, 1, 2, 3]);
  assert.ok(fs.existsSync(path.join(pc.orgs.dir(church), 'comms.json')));
  // people sign in with the same passwords; the old owner becomes owner on a computer without one
  assert.ok(pc.auth.login('casey', 'password2'));
  assert.equal(pc.auth.roleIn(pc.auth.byName('casey'), church), 'crew');
  assert.equal(pc.auth.byName('jon').owner, true);
  assert.equal(pc.auth.byName('pat'), undefined);
});

test('importing again: replace or keep both; existing accounts keep their password', async () => {
  const a = computer();
  const id = a.orgs.create('Grace Church', { org: { serviceName: 'Sunday 9' } });
  const data = readBackup(await createBackup({ orgs: a.orgs, auth: a.auth, orgIds: [id] }));
  const b = computer();
  b.auth.createOwner({ name: 'Other', username: 'other', password: 'password9' });
  await importBackup({ data, orgs: b.orgs, auth: b.auth, choices: { [id]: 'new' } });
  const r = await importBackup({ data, orgs: b.orgs, auth: b.auth, choices: { [id]: 'new' } });
  assert.equal(r.imported[0].id, `${id}-2`, 'a second copy gets its own id');
  b.orgs.write(id, { ...b.orgs.read(id), org: { ...b.orgs.read(id).org, serviceName: 'changed here' } });
  await importBackup({ data, orgs: b.orgs, auth: b.auth, choices: { [id]: 'replace' } });
  assert.equal(b.orgs.read(id).org.serviceName, 'Sunday 9');
  assert.equal(b.auth.byName('other').owner, true, 'existing owner stays');
  // the default when the org already exists is to skip, never overwrite silently
  assert.equal((await importBackup({ data, orgs: b.orgs, auth: b.auth })).imported.length, 0);
});

test('a crafted backup cannot write outside the organization folder', async () => {
  const a = computer();
  const evil = { format: 'wavs-backup', version: 1, orgs: [{ id: 'x', name: 'X', files: { '../../evil.txt': Buffer.from('hi').toString('base64'), 'settings.json': Buffer.from('{}').toString('base64') } }], users: [] };
  const data = readBackup(zlib.gzipSync(Buffer.from(JSON.stringify(evil))));
  await importBackup({ data, orgs: a.orgs, auth: a.auth });
  assert.equal(fs.existsSync(path.join(a.dir, 'evil.txt')), false);
  assert.equal(fs.existsSync(path.join(a.dir, '..', 'evil.txt')), false);
  assert.throws(() => readBackup(Buffer.from('not a backup')), /isn't a WAVS Dashboard backup/);
});

test("an admin's backup never holds the owner's password; the website's holds no accounts", async () => {
  const a = computer();
  const id = a.orgs.create('Grace Church');
  const owner = a.auth.createOwner({ name: 'Jon', username: 'jon', password: 'password1' });
  const inv = a.auth.invite({ orgId: id, role: 'admin', by: owner.id });
  a.auth.acceptInvite(inv.code, { name: 'Alice', username: 'alice', password: 'password2' });
  const byAdmin = readBackup(await createBackup({ orgs: a.orgs, auth: a.auth, orgIds: [id], ownerPassword: false }));
  const ownerEntry = byAdmin.users.find((u) => u.owner);
  assert.equal(ownerEntry.username, 'jon');
  assert.equal(ownerEntry.pass, null, 'no password hash for the owner');
  assert.match(byAdmin.users.find((u) => u.username === 'alice').pass, /^scrypt\$/, 'the team keeps theirs');
  // on a new computer the owner is still the owner, and sets a new password
  const pc = computer();
  await importBackup({ data: byAdmin, orgs: pc.orgs, auth: pc.auth });
  assert.equal(pc.auth.byName('jon').owner, true);
  assert.throws(() => pc.auth.login('jon', 'password1'), /not right/);
  assert.ok(pc.auth.login('alice', 'password2'));

  const web = readBackup(await createBackup({ orgs: a.orgs, auth: a.auth, orgIds: [id], withUsers: false }));
  assert.deepEqual(web.users, []);
});

test('an imported organization that gets the id of a deleted one starts with no team', async () => {
  const a = computer();
  const id = a.orgs.create('Grace Church');
  const data = readBackup(await createBackup({ orgs: a.orgs, auth: a.auth, orgIds: [id], withUsers: false }));
  const b = computer();
  b.auth.createOwner({ name: 'Owner', username: 'owner', password: 'password1' });
  const old = b.auth.create({ name: 'Carol', username: 'carol', password: 'password2' });
  b.auth.join(old.id, id, 'crew'); // left over from an organization deleted with an older version
  await importBackup({ data, orgs: b.orgs, auth: b.auth, choices: { [id]: 'new' }, withUsers: false });
  assert.ok(b.orgs.data.orgs.some((o) => o.id === id));
  assert.equal(b.auth.roleIn(b.auth.user(old.id), id), null);
});
