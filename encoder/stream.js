#!/usr/bin/env node
// WAVS encoder — stage 1: capture the input, stream to YouTube, record a local copy.
//
//   node encoder/stream.js                 stream + record until you press Ctrl+C
//   node encoder/stream.js --seconds 60    stop by itself after 60 s (the 1-minute test)
//   node encoder/stream.js --relay         send to the WAVS relay (stage 2) instead of straight to YouTube
//   node encoder/stream.js --direct        send straight to YouTube (stage 1), whatever config.json says
//   node encoder/stream.js --record-only   no streaming, just the local recording
//   node encoder/stream.js --dry-run       show what it would do, don't start
//   node encoder/stream.js --input test-pattern-1080   use a different input from config.json
//   node encoder/stream.js --preset "4K event"         force a preset
//   node encoder/stream.js --delay 90      this stream's delay on the relay (default: the relay's own)
//
// The Stream page of the WAVS Dashboard starts and stops this same script. While it runs it keeps
// encoder/run/status.json (what it's doing), encoder/run/preview.jpg (1 frame a second) up to date,
// and stops cleanly when encoder/run/stop appears (or on Ctrl+C).
// Resolution and frame rate are read from the input; the frame rate is never converted.
// The stream key comes from encoder/.env and is never printed.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Uploader, relayHealth } from './uploader.js';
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

// ---------- status for the control page ----------
const RUN_DIR = path.join(ENCODER_DIR, 'run');
const STATUS_FILE = path.join(RUN_DIR, 'status.json');
const STOP_FILE = path.join(RUN_DIR, 'stop');
const PREVIEW_FILE = path.join(RUN_DIR, 'preview.jpg');
const status = { pid: process.pid, phase: 'starting', startedAt: Date.now(), updatedAt: Date.now(), message: 'Opening the input…', recentErrors: [] };
function writeStatus(patch = {}) {
  if (dryRun) return;
  Object.assign(status, patch, { updatedAt: Date.now() });
  try {
    fs.mkdirSync(RUN_DIR, { recursive: true });
    fs.writeFileSync(`${STATUS_FILE}.tmp`, JSON.stringify(status));
    fs.renameSync(`${STATUS_FILE}.tmp`, STATUS_FILE);
  } catch { /* the stream matters more than the status file */ }
}
if (!dryRun) { fs.rmSync(STOP_FILE, { force: true }); fs.rmSync(PREVIEW_FILE, { force: true }); }
writeStatus();

function fail(msg) {
  console.error(`\nSTOPPED: ${msg}\n`);
  writeStatus({ phase: 'failed', message: msg, endedAt: Date.now() });
  process.exit(1);
}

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

// Where the stream goes: straight to YouTube (stage 1) or to the WAVS relay (stage 2).
const sendTo = recordOnly ? 'none' : flag('--relay') ? 'relay' : flag('--direct') ? 'youtube' : (config.sendTo || 'youtube');
const env = loadEnv();
const dest = config.destinations.youtube;
// Stream key (never printed). Only needed when sending straight to YouTube; with the relay, the relay holds it.
const streamKey = sendTo === 'youtube' ? (process.env[dest.keyEnv] || env[dest.keyEnv] || '').trim() : '';
if (sendTo === 'youtube' && !dryRun && (!streamKey || /^paste|^x+$/i.test(streamKey))) {
  fail(`No YouTube stream key. Copy encoder/.env.example to encoder/.env and put your key after ${dest.keyEnv}=`);
}
const relay = config.relay || {};
const relayToken = sendTo === 'relay' ? (process.env[relay.tokenEnv] || env[relay.tokenEnv] || '').trim() : '';
if (sendTo === 'relay' && !dryRun && !relayToken) {
  fail(`No relay token. Run "npm run relay:token" (same computer) or put ${relay.tokenEnv}= in encoder/.env.`);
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
const delaySeconds = Number(opt('--delay') || relayDelay()) || null;
function relayDelay() { return config.relay?.delaySeconds; }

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
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const outputs = [];
if (sendTo === 'youtube') {
  outputs.push(`[f=flv:onfail=ignore]${dest.url.replace(/\/$/, '')}/${streamKey}`);
}
// Relay: 2-second MPEG-TS chunks (cut on the 2 s keyframes) into encoder/outbox/<session>/.
// FFmpeg runs inside that folder, so the names here stay relative (no escaping trouble).
let session = null, outboxDir = null;
if (sendTo === 'relay') {
  session = `${stamp}-${Math.random().toString(16).slice(2, 6)}`;
  outboxDir = path.join(ENCODER_DIR, 'outbox', session);
  if (!dryRun) fs.mkdirSync(outboxDir, { recursive: true });
  outputs.push(`[f=segment:segment_time=${config.keyframeSeconds}:segment_format=mpegts:reset_timestamps=0` +
    `:segment_list=chunks.csv:segment_list_type=csv:segment_format_options=pes_payload_size=0:onfail=ignore]%06d.ts`);
}
let recordFile = null;
if (config.recording.enabled) {
  const folder = path.resolve(ENCODER_DIR, config.recording.folder);
  fs.mkdirSync(folder, { recursive: true });
  recordFile = path.join(folder, `${stamp}_${probe.width}x${probe.height}_${fpsLabel(probe.fps)}fps.ts`);
  // tee treats "\" as an escape character: hand it forward slashes (fine on Windows too).
  outputs.push(`[f=mpegts:onfail=ignore]${recordFile.replace(/\\/g, '/')}`);
}
if (!outputs.length) fail('Nothing to do: streaming is off and recording is disabled.');

// ---------- FFmpeg command ----------
const args = ['-hide_banner', '-y', '-loglevel', 'info', '-stats'];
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
// A small picture for the control page, once a second (a separate, tiny output: it doesn't touch the stream).
args.push('-map', '0:v:0', '-vf', 'fps=1,scale=-2:360:out_range=pc,format=yuvj420p', '-q:v', '7');
if (seconds) args.push('-t', String(seconds));
args.push('-f', 'image2', '-update', '1', '-atomic_writing', '1', PREVIEW_FILE.replace(/\\/g, '/'));

// ---------- never let the key reach the screen ----------
const redact = (s) => (streamKey ? s.split(streamKey).join('****') : s);

console.log('');
console.log(`WAVS Encoder — ${sendTo === 'relay' ? 'stage 2 (via relay)' : 'stage 1'}`);
console.log(`  Input:      ${src.description}`);
console.log(`              ${probe.width}x${probe.height} @ ${fpsLabel(probe.fps)} fps (${probe.fpsNum}/${probe.fpsDen}), read from the input`);
console.log(`  Preset:     ${presetName}`);
console.log(`  Video:      ${codec.toUpperCase()} ${outW}x${outH}, CBR ${kbps.toLocaleString()} kb/s, keyframe every ${config.keyframeSeconds} s (${gop} frames)`);
console.log(`  Encoder:    ${enc.name} — ${ENCODER_FAMILIES[enc.family].label}${enc.hardware ? '' : '   <-- NOT HARDWARE'}`);
if (enc.family === 'videotoolbox' && enc.variant === 1) console.log('              (this Mac has no true-CBR mode: bitrate is capped instead)');
console.log(`  Audio:      ${a.codec.toUpperCase()} ${a.sampleRate / 1000} kHz ${a.channels}ch ${a.bitrateKbps} kb/s`);
console.log(`  Send to:    ${{
  none: 'nowhere (--record-only)',
  youtube: `YouTube directly, ${dest.url}  (key from .env, hidden)`,
  relay: `WAVS relay ${relay.url}  (session ${session})`,
}[sendTo]}`);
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

let uploader = null;
if (sendTo === 'relay') {
  const problem = await relayHealth(relay.url);
  if (problem) console.log(`! Relay not reachable right now (${problem}). Starting anyway: chunks wait on disk and send when it's back.\n`);
  uploader = new Uploader({
    dir: outboxDir, relayUrl: relay.url, token: relayToken, session, rendition: 'youtube',
    maxQueueSeconds: (relay.maxQueueMinutes || 30) * 60, delaySeconds,
    log: (m) => process.stdout.write(`${m}\n`),
  });
  uploader.start();
}

// "Be right back" slate for the relay (stage 3): 2 s made with EXACTLY the same encoder settings as the
// stream, so the relay can splice it in seamlessly if the venue's outage outlasts its delay.
function makeSlate() {
  const png = path.resolve(ENCODER_DIR, config.slateImage || 'slate.png');
  if (!fs.existsSync(png)) { console.log(`! No slate image (${png}); the relay will make its own.`); return; }
  const file = path.join(outboxDir, 'slate.ts');
  const rate = `${probe.fpsNum}/${probe.fpsDen}`;
  const sargs = ['-hide_banner', '-loglevel', 'error', '-y',
    '-loop', '1', '-framerate', rate, '-i', png,
    '-f', 'lavfi', '-i', `anullsrc=r=${a.sampleRate}:cl=stereo`,
    '-map', '0:v', '-map', '1:a',
    '-vf', `scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2,setsar=1`,
    info.fpsModeOption, 'cfr', '-r', rate,
    ...videoEncoderArgs(enc.family, codec, kbps, gop, enc.variant),
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-frames:v', String(gop),
    '-c:a', a.codec, '-b:a', `${a.bitrateKbps}k`, '-ar', String(a.sampleRate), '-ac', String(a.channels),
    '-shortest', '-pes_payload_size', '0', '-f', 'mpegts', file];
  const p = spawn(ffmpeg, sargs, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  p.on('exit', (code) => {
    if (code !== 0 || !fs.existsSync(file)) { console.log(`\n! Could not make the slate (${err.trim().split('\n').pop()}); the relay will make its own.`); return; }
    uploader.sendSlate(file, (gop * probe.fpsDen) / probe.fpsNum);
  });
}

console.log('Starting. Press Ctrl+C to stop (the recording is closed cleanly).\n');
writeStatus({
  phase: 'running', message: '',
  input: inputName, inputDescription: src.description, width: probe.width, height: probe.height, fps: fpsLabel(probe.fps),
  preset: presetName, codec: codec.toUpperCase(), outWidth: outW, outHeight: outH, kbps,
  encoder: enc.name, encoderLabel: ENCODER_FAMILIES[enc.family].label, hardware: enc.hardware, note,
  sendTo, relayUrl: sendTo === 'relay' ? relay.url : null, session, delaySeconds, recordFile, seconds,
});
const child = spawn(ffmpeg, args, { stdio: ['pipe', 'inherit', 'pipe'], windowsHide: true, cwd: outboxDir || undefined });
if (uploader) setTimeout(makeSlate, 1500);

// Pass FFmpeg's messages through, line by line, with the key blanked out. The progress line
// (frame= fps= ... speed=) also goes to the control page.
let buf = '';
const stats = {};
child.stderr.on('data', (d) => {
  buf += d.toString();
  const parts = buf.split(/(\r|\n)/);
  buf = parts.pop();
  process.stderr.write(redact(parts.join('')));
  for (const line of parts) {
    if (!line.trim() || line === '\r' || line === '\n') continue;
    if (/frame=\s*\d+/.test(line)) {
      const num = (k) => { const m = line.match(new RegExp(`${k}=\\s*(-?[\\d.]+)`)); return m ? Number(m[1]) : undefined; };
      Object.assign(stats, { frame: num('frame'), fps: num('fps'), bitrateKbps: num('bitrate'), dup: num('dup') ?? 0, drop: num('drop') ?? 0, speed: num('speed'), time: line.match(/time=\s*([\d:.]+)/)?.[1] });
    } else if (/\b(error|failed|invalid|cannot|could not|unable)\b/i.test(line) && !/^(Output|Input|Stream) #/.test(line.trim())) {
      status.recentErrors = [...status.recentErrors, redact(line.trim()).slice(0, 300)].slice(-5);
    }
  }
});
const statusTimer = setInterval(() => {
  let recordBytes = null;
  try { if (recordFile) recordBytes = fs.statSync(recordFile).size; } catch { /* not yet */ }
  writeStatus({ stats, recordBytes, uploader: uploader ? uploader.status() : null });
}, 1000);
// Stop request from the control page: "stop" = finish cleanly (send the rest); "now" = don't wait.
setInterval(() => {
  let req;
  try { req = fs.readFileSync(STOP_FILE, 'utf8').trim(); } catch { return; }
  fs.rmSync(STOP_FILE, { force: true });
  requestStop(req === 'now');
}, 500).unref();

let stopping = false;
let exited = false;
function requestStop(now = false) {
  if (exited) {
    if (!now) return;   // already finishing: sending the last chunks
    console.log('\nStopped without sending the rest. Unsent chunks stay in encoder/outbox.');
    writeStatus({ phase: 'stopped', message: 'Stopped without sending the last chunks (they are still in encoder/outbox).', endedAt: Date.now() });
    process.exit(1);
  }
  if (stopping) return;
  stopping = true;
  console.log('\nStopping...');
  writeStatus({ phase: 'stopping', message: 'Stopping the encoder…' });
  try { child.stdin.write('q'); } catch { /* already gone */ }
}
process.on('SIGINT', () => requestStop(exited));
process.on('SIGTERM', () => requestStop(exited));

child.on('exit', async (code) => {
  exited = true;
  if (buf) process.stderr.write(redact(buf));
  console.log('');
  if (recordFile && fs.existsSync(recordFile)) {
    console.log(`Recording: ${recordFile} (${(fs.statSync(recordFile).size / 1024 ** 2).toFixed(1)} MB)`);
  }
  let summary = '';
  if (uploader) {
    console.log('Sending the last chunks to the relay... (Ctrl+C again to skip)');
    writeStatus({ phase: 'draining', message: 'Sending the last chunks to the relay…' });
    const drain = setInterval(() => writeStatus({ uploader: uploader.status() }), 1000);
    const r = await uploader.finish((relay.drainMinutes || 10) * 60000);
    clearInterval(drain);
    summary = r.left ? `${r.left} chunks were not delivered; they are still in ${outboxDir}.`
      : `The relay has all ${r.sent} chunks and finishes the stream after its delay.`;
    console.log(r.left ? `! ${summary}` : summary);
  }
  const ok = code === 0 || stopping;
  console.log(ok ? 'Stopped.' : `FFmpeg exited with code ${code}. Look at the messages above.`);
  clearInterval(statusTimer);
  writeStatus({
    phase: ok ? 'stopped' : 'failed', endedAt: Date.now(), uploader: uploader ? uploader.status() : null,
    message: ok ? summary : `FFmpeg stopped unexpectedly (code ${code}). ${status.recentErrors.at(-1) || ''} ${summary}`.trim(),
  });
  process.exit(code ?? 0);
});
