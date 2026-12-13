#!/usr/bin/env node
// WAVS encoder — stage 1: capture the input, stream to YouTube, record a local copy.
//
//   node encoder/stream.js                 stream + record until you press Ctrl+C
//   node encoder/stream.js --seconds 60    stop by itself after 60 s (the 1-minute test)
//   node encoder/stream.js --record-only   no YouTube, just the local recording
//   node encoder/stream.js --dry-run       show what it would do, don't start
//   node encoder/stream.js --input test-pattern-1080   use a different input from config.json
//   node encoder/stream.js --preset "4K event"         force a preset
//
// Resolution and frame rate are read from the input; the frame rate is never converted.
// The stream key comes from encoder/.env and is never printed.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  ENCODER_DIR, ENCODER_FAMILIES, loadConfig, loadEnv, machineSettings, findFfmpeg, ffmpegInfo,
  pickEncoder, videoEncoderArgs, buildInput, probeInput, fpsLabel,
} from './lib.js';

// ---------- command line ----------
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const seconds = opt('--seconds') ? Number(opt('--seconds')) : null;
const recordOnly = flag('--record-only');
const dryRun = flag('--dry-run');

function fail(msg) { console.error(`\nSTOPPED: ${msg}\n`); process.exit(1); }

// ---------- settings ----------
const config = loadConfig();
const machine = machineSettings(config);
const inputName = opt('--input') || machine.input;
const input = config.inputs[inputName];
if (!input) fail(`config.json has no input called "${inputName}".`);

const { ffmpeg, ffprobe } = findFfmpeg(config);
if (!ffmpeg) fail('FFmpeg not found. Run the hardware check (node encoder/check-hardware.js) for install steps.');
if (!ffprobe) fail('ffprobe not found (it comes with FFmpeg). Set "ffprobePath" in config.json.');
const info = ffmpegInfo(ffmpeg);

// Stream key (never printed)
const env = loadEnv();
const dest = config.destinations.youtube;
const streamKey = (process.env[dest.keyEnv] || env[dest.keyEnv] || '').trim();
if (!recordOnly && !dryRun && (!streamKey || /^paste|^x+$/i.test(streamKey))) {
  fail(`No YouTube stream key. Copy encoder/.env.example to encoder/.env and put your key after ${dest.keyEnv}=`);
}
if (recordOnly && !config.recording.enabled) fail('--record-only but recording is disabled in config.json.');

// ---------- input ----------
console.log(`Opening input "${inputName}"...`);
let src, probe;
try {
  src = buildInput(ffmpeg, input);
  probe = probeInput(ffprobe, src.inputs[0]);
} catch (e) { fail(e.message); }
if (!probe.fpsNum) fail('Could not read the input frame rate. Set deviceOptions.framerate for this input in config.json.');

// ---------- preset ----------
let presetName = opt('--preset') || config.presetSelection;
if (presetName === 'auto') presetName = probe.height >= 2160 ? '4K event' : '1080p event';
const preset = config.presets[presetName];
if (!preset) fail(`No preset called "${presetName}" in config.json.`);
const yt = preset.youtube;

// ---------- video encoder ----------
let codec = yt.codec;
let kbps = yt.bitrateKbps;
let note = '';
if (codec !== 'h264' && !info.enhancedRtmp) {
  note = `${codec.toUpperCase()} over RTMP needs FFmpeg 6.1+ (you have ${info.major}.${info.minor}); using ${yt.fallbackCodec || 'h264'} instead.`;
  codec = yt.fallbackCodec || 'h264'; kbps = yt.fallbackBitrateKbps || kbps;
}
let enc = pickEncoder(ffmpeg, info, machine.videoEncoder, codec);
if (!enc && yt.fallbackCodec && codec !== yt.fallbackCodec) {
  note = `No working ${codec.toUpperCase()} encoder; using ${yt.fallbackCodec.toUpperCase()}.`;
  codec = yt.fallbackCodec; kbps = yt.fallbackBitrateKbps || kbps;
  enc = pickEncoder(ffmpeg, info, machine.videoEncoder, codec);
}
if (!enc) fail(`No working ${codec.toUpperCase()} encoder found (setting: ${machine.videoEncoder}). Run the hardware check.`);

// ---------- output size (stage 1: YouTube = source) ----------
let outW = probe.width, outH = probe.height;
if (yt.resolution && yt.resolution !== 'source') [outW, outH] = yt.resolution.split('x').map(Number);
const scale = outW !== probe.width || outH !== probe.height;

const gop = Math.max(1, Math.round(probe.fps * config.keyframeSeconds));
const a = config.audio;

// ---------- outputs ----------
const outputs = [];
if (!recordOnly) {
  outputs.push(`[f=flv:onfail=ignore]${dest.url.replace(/\/$/, '')}/${streamKey}`);
}
let recordFile = null;
if (config.recording.enabled) {
  const folder = path.resolve(ENCODER_DIR, config.recording.folder);
  fs.mkdirSync(folder, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  recordFile = path.join(folder, `${stamp}_${probe.width}x${probe.height}_${fpsLabel(probe.fps)}fps.ts`);
  // tee treats "\" as an escape character: hand it forward slashes (fine on Windows too).
  outputs.push(`[f=mpegts:onfail=ignore]${recordFile.replace(/\\/g, '/')}`);
}
if (!outputs.length) fail('Nothing to do: streaming is off and recording is disabled.');

// ---------- FFmpeg command ----------
const args = ['-hide_banner', '-loglevel', 'info', '-stats'];
const extraInputs = [];
if (src.audioIndex == null || (src.audioIndex === 0 && !probe.hasAudio)) {
  extraInputs.push(['-f', 'lavfi', '-i', `anullsrc=r=${a.sampleRate}:cl=stereo`]);
  console.warn('! No audio in the input: sending a silent audio track (YouTube needs audio).');
}
for (const i of src.inputs) args.push(...i);
for (const i of extraInputs) args.push(...i);
const audioIdx = extraInputs.length ? src.inputs.length : src.audioIndex;

args.push('-map', '0:v:0', '-map', `${audioIdx}:a:0`);
if (scale) args.push('-vf', `scale=${outW}:${outH}:flags=lanczos`);
// Constant frame rate AT THE INPUT'S OWN RATE (never a different rate). Capture devices stamp frames
// with their own clock (AVFoundation: 1/1000000), so this gives players a clean, correctly labelled
// stream; frames are only duplicated/dropped if the device's timing wobbles (watch dup=/drop=).
args.push(info.fpsModeOption, 'cfr', '-r', `${probe.fpsNum}/${probe.fpsDen}`);
args.push(...videoEncoderArgs(enc.family, codec, kbps, gop, enc.variant));
args.push('-force_key_frames', `expr:gte(t,n_forced*${config.keyframeSeconds})`);
// Label the picture as Rec.709, limited (broadcast) range, so players never guess wrong.
args.push('-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709');
args.push('-c:a', a.codec, '-b:a', `${a.bitrateKbps}k`, '-ar', String(a.sampleRate), '-ac', String(a.channels),
  '-af', 'aresample=async=1');
if (seconds) args.push('-t', String(seconds));
args.push('-flags', '+global_header', '-f', 'tee', outputs.join('|'));

// ---------- never let the key reach the screen ----------
const redact = (s) => (streamKey ? s.split(streamKey).join('****') : s);

console.log('');
console.log('WAVS Encoder — stage 1');
console.log(`  Input:      ${src.description}`);
console.log(`              ${probe.width}x${probe.height} @ ${fpsLabel(probe.fps)} fps (${probe.fpsNum}/${probe.fpsDen}), read from the input`);
console.log(`  Preset:     ${presetName}`);
console.log(`  Video:      ${codec.toUpperCase()} ${outW}x${outH}, CBR ${kbps.toLocaleString()} kb/s, keyframe every ${config.keyframeSeconds} s (${gop} frames)`);
console.log(`  Encoder:    ${enc.name} — ${ENCODER_FAMILIES[enc.family].label}${enc.hardware ? '' : '   <-- NOT HARDWARE'}`);
if (enc.family === 'videotoolbox' && enc.variant === 1) console.log('              (this Mac has no true-CBR mode: bitrate is capped instead)');
console.log(`  Audio:      ${a.codec.toUpperCase()} ${a.sampleRate / 1000} kHz ${a.channels}ch ${a.bitrateKbps} kb/s`);
console.log(`  YouTube:    ${recordOnly ? 'OFF (--record-only)' : `${dest.url}  (key from .env, hidden)`}`);
console.log(`  Recording:  ${recordFile || 'OFF'}`);
console.log(`  Length:     ${seconds ? `${seconds} s, then stops` : 'until Ctrl+C'}`);
if (note) console.log(`  Note:       ${note}`);
if (!enc.hardware) console.log('\n  ! Software encoding: OK for testing on this computer, not for a show.');
console.log('');

if (dryRun) {
  const shown = args.map((x) => (/[\s|"]/.test(x) ? `"${x}"` : x)).join(' ');
  console.log('Dry run. FFmpeg command:\n');
  console.log(redact(`${ffmpeg} ${shown}`));
  process.exit(0);
}

console.log('Starting. Press Ctrl+C to stop (the recording is closed cleanly).\n');
const child = spawn(ffmpeg, args, { stdio: ['pipe', 'inherit', 'pipe'], windowsHide: true });

// Pass FFmpeg's messages through, line by line, with the key blanked out.
let buf = '';
child.stderr.on('data', (d) => {
  buf += d.toString();
  const parts = buf.split(/(\r|\n)/);
  buf = parts.pop();
  process.stderr.write(redact(parts.join('')));
});

let stopping = false;
process.on('SIGINT', () => {
  if (stopping) return;
  stopping = true;
  console.log('\nStopping...');
  try { child.stdin.write('q'); } catch { /* already gone */ }
});

child.on('exit', (code) => {
  if (buf) process.stderr.write(redact(buf));
  console.log('');
  if (recordFile && fs.existsSync(recordFile)) {
    console.log(`Recording: ${recordFile} (${(fs.statSync(recordFile).size / 1024 ** 2).toFixed(1)} MB)`);
  }
  console.log(code === 0 || stopping ? 'Stopped.' : `FFmpeg exited with code ${code}. Look at the messages above.`);
  process.exit(code ?? 0);
});
