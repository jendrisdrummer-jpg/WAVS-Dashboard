#!/usr/bin/env node
// For testing the relay on the same computer as the encoder (npm run relay:token):
// makes a random RELAY_TOKEN and puts the SAME value in relay/.env and encoder/.env.
// Also copies the YouTube stream key from encoder/.env into relay/.env if the relay has none.
// Prints no secrets.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const relayEnv = path.join(ROOT, 'relay', '.env');
const encoderEnv = path.join(ROOT, 'encoder', '.env');

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const get = (text, key) => (text.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*?)\\s*$`, 'm')) || [])[1] || '';
function set(file, key, value) {
  let text = read(file);
  const line = `${key}=${value}`;
  text = new RegExp(`^\\s*${key}\\s*=.*$`, 'm').test(text) ? text.replace(new RegExp(`^\\s*${key}\\s*=.*$`, 'm'), line)
    : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`;
  fs.writeFileSync(file, text, { mode: 0o600 });
}

const token = crypto.randomBytes(24).toString('hex');
set(relayEnv, 'RELAY_TOKEN', token);
set(encoderEnv, 'RELAY_TOKEN', token);
console.log('New RELAY_TOKEN written to relay/.env and encoder/.env (same value in both).');

const ytKey = get(read(encoderEnv), 'YOUTUBE_STREAM_KEY');
if (!get(read(relayEnv), 'YOUTUBE_STREAM_KEY') && ytKey && !/^paste/i.test(ytKey)) {
  set(relayEnv, 'YOUTUBE_STREAM_KEY', ytKey);
  console.log('Copied your YouTube stream key from encoder/.env into relay/.env.');
} else if (!get(read(relayEnv), 'YOUTUBE_STREAM_KEY')) {
  console.log('! relay/.env has no YOUTUBE_STREAM_KEY yet: add it before streaming to YouTube.');
}
