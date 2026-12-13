#!/usr/bin/env node
// Ask the relay how it's doing (npm run relay:status). Uses the relay address and token this
// computer's encoder uses (encoder/config.json + config.local.json, encoder/.env). Prints no secrets.
import { loadConfig, loadEnv } from '../encoder/lib.js';

const config = loadConfig();
const env = loadEnv();
const url = config.relay.url.replace(/\/$/, '');
const token = String(process.env[config.relay.tokenEnv] || env[config.relay.tokenEnv] || '').trim();

let res;
try {
  res = await fetch(`${url}/status`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
} catch (e) {
  console.log(`\nCan't reach the relay at ${url} (${e.cause?.code || e.message}).\n`);
  process.exit(1);
}
if (res.status === 401) { console.log(`\nThe relay at ${url} refused this computer's RELAY_TOKEN.\n`); process.exit(1); }
if (!res.ok) { console.log(`\nThe relay at ${url} answered ${res.status}.\n`); process.exit(1); }

const st = await res.json();
const words = {
  waiting: 'waiting for the encoder',
  buffering: 'filling the delay buffer',
  live: 'LIVE',
  slate: 'SHOWING THE SLATE (buffer ran dry)',
  stalled: 'STALLED (buffer ran dry, no slate)',
  done: 'finished',
};
console.log(`\nRelay ${url}: delay ${st.delaySeconds} s`);
if (!st.streams.length) console.log('  No streams right now.');
for (const s of st.streams) {
  console.log(`\n  ${s.id}: ${words[s.state] || s.state}`);
  console.log(`    buffered ${s.bufferedSeconds} s, ${s.chunksPlayed} of ${s.chunksReceived} chunks sent out, last chunk in ${s.lastChunkSecondsAgo} s ago`);
  if (s.drySeconds) console.log(`    dry for ${s.drySeconds} s`);
  if (s.slateSecondsTotal) console.log(`    slate shown for ${s.slateSecondsTotal} s in total`);
  if (!s.slateReady) console.log('    no slate yet');
  console.log(`    going to ${s.goingTo}`);
}
console.log('');
