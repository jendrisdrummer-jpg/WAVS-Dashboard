#!/usr/bin/env node
// Put the relay on the cloud server (run on the MacBook / Mac Studio):
//
//   npm run relay:deploy -- 203.0.113.10                (the droplet's IP address)
//   npm run relay:deploy -- 203.0.113.10 relay.wavspro.com
//
// What it does:
//  1. Makes sure relay/.env and encoder/.env share the same RELAY_TOKEN and the relay has the YouTube key.
//  2. Copies the relay folder (with relay/.env) to /opt/wavs-relay on the server over SSH and runs
//     deploy/install.sh there (FFmpeg, Node, Caddy for HTTPS, firewall, a service that restarts itself).
//     SSH asks for the server's root password (once, the first time it connects).
//  3. Waits until https://<domain>/health answers, then points this computer's encoder at the relay
//     (encoder/config.local.json: relay.url and sendTo "relay").
// Running it again later updates the relay; a stream in progress carries on after the restart.
// No secrets are printed.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setLocalConfig } from '../../encoder/lib.js';

const RELAY = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.join(RELAY, '..');
const [ip, domain = 'relay.wavspro.com'] = process.argv.slice(2);

if (!ip || !/^[A-Za-z0-9.:-]+$/.test(ip) || !/^[A-Za-z0-9.-]+$/.test(domain)) {
  console.log('\nUsage: npm run relay:deploy -- <server IP address> [domain, default relay.wavspro.com]\n');
  process.exit(1);
}

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const get = (text, key) => (text.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*?)\\s*$`, 'm')) || [])[1] || '';
const relayEnv = path.join(RELAY, '.env');
const encoderEnv = path.join(ROOT, 'encoder', '.env');

// 1. Secrets ready?
const tokenR = get(read(relayEnv), 'RELAY_TOKEN');
if (!tokenR || tokenR !== get(read(encoderEnv), 'RELAY_TOKEN')) {
  console.log('Making a new relay password (RELAY_TOKEN) for this computer and the server...');
  spawnSync(process.execPath, [path.join(RELAY, 'make-token.js')], { stdio: 'inherit' });
}
if (!get(read(relayEnv), 'YOUTUBE_STREAM_KEY')) {
  console.log('\nSTOPPED: no YOUTUBE_STREAM_KEY in relay/.env (or encoder/.env). Add it, then run this again.\n');
  process.exit(1);
}

// Does the domain already point at the server? (Caddy can't get a certificate until it does.)
const dns = spawnSync('dig', ['+short', domain], { encoding: 'utf8' });
if (dns.status === 0) {
  const ips = dns.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
  if (!ips.includes(ip)) {
    console.log(`\n! ${domain} does not point at ${ip} yet (it shows: ${ips.join(', ') || 'nothing'}).`);
    console.log('  Add the DNS "A" record first (see relay/deploy/README.md). New records can take a few minutes.');
    console.log('  Carrying on; HTTPS will start working once the record is live.\n');
  }
}

// 2. Copy and install. One SSH connection: the folder goes in as a tar stream, then install.sh runs.
console.log(`\nCopying the relay to ${ip} and installing. If SSH asks "Are you sure you want to continue connecting", type yes.`);
console.log('When it asks for a password, type the droplet\'s root password (nothing shows as you type) and press Return.\n');
const remote = `mkdir -p /opt/wavs-relay && tar -xzf - --no-same-owner -C /opt/wavs-relay && bash /opt/wavs-relay/deploy/install.sh ${domain}`;
const tar = spawn('tar', ['-czf', '-', '--exclude', './data', '--exclude', './config.local.json', '--exclude', '.DS_Store', '-C', RELAY, '.'],
  { env: { ...process.env, COPYFILE_DISABLE: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
const ssh = spawn('ssh', ['-o', 'StrictHostKeyChecking=accept-new', `root@${ip}`, remote], { stdio: ['pipe', 'inherit', 'inherit'] });
tar.stdout.pipe(ssh.stdin);
const code = await new Promise((resolve) => ssh.on('exit', resolve));
if (code !== 0) {
  console.log('\nSTOPPED: the install on the server did not finish (see the messages above).');
  console.log('Wrong password? Run this again. Anything else: send me a screenshot of the messages.\n');
  process.exit(1);
}

// 3. Wait for HTTPS, then point the encoder at the relay.
console.log(`\nWaiting for https://${domain} (the first time, getting the certificate can take a minute)...`);
let ok = false;
for (let i = 0; i < 40 && !ok; i++) {
  try { ok = (await (await fetch(`https://${domain}/health`, { signal: AbortSignal.timeout(5000) })).text()).includes('wavs-relay'); } catch { /* not yet */ }
  if (!ok) await new Promise((r) => setTimeout(r, 3000));
}
if (!ok) {
  console.log(`\n! The relay is installed, but https://${domain} isn't answering yet.`);
  console.log('  Usually the DNS record is missing or still spreading. Wait 10 minutes, then run this again.\n');
  process.exit(1);
}
setLocalConfig({ relay: { url: `https://${domain}` }, sendTo: 'relay' });
console.log(`\nDone. The relay is live at https://${domain}.`);
console.log('This computer\'s encoder now sends to the relay by default (saved in encoder/config.local.json).');
console.log('Start a stream as usual:  npm run encoder:stream\n');
