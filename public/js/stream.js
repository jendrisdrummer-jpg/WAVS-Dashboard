// Stream page: start and stop the WAVS encoder, watch the program, the venue upload and what viewers
// see (the cloud relay), read the logs, and change the settings. No Terminal needed.
import { start, store, esc, api, toast, confirmBox, can, setHTML, fmtDuration } from './common.js';

await start({ page: 'stream' });

const $ = (id) => document.getElementById(id);
if (store.config.hosted) {
  document.querySelector('main').innerHTML = '<div class="panel"><div class="panel-body">The Stream page runs on the computer at the venue (open the dashboard there).</div></div>';
  throw new Error('website');
}

let S = null;              // last answer from /api/encoder
let controlMode = null;    // what the Control panel currently shows
let settingsDrawn = false;
let logTab = 'encoder';
let previewAt = 0;

// ---------------------------------------------------------------- polling

async function poll() {
  try {
    S = await api('GET', '/api/encoder');
    render();
  } catch (e) {
    setHTML($('banner'), `Can't get the encoder status: ${esc(e.message)}`);
    $('banner').className = 'st-banner bad';
  } finally {
    setTimeout(poll, 1000);
  }
}

// ---------------------------------------------------------------- helpers

const st = () => S?.status || null;
const running = () => Boolean(st()?.running);

/** The relay's stream for this encoder session (or the latest one still going). */
function relayStream() {
  const r = S?.relay;
  if (!r?.ok) return null;
  const list = r.streams || [];
  const sess = st()?.session;
  return (sess && list.find((s) => s.id.startsWith(`${sess}/`))) || list.filter((s) => s.state !== 'done').at(-1) || null;
}

const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${Math.round(b / 1e6)} MB`);
const SEND_LABEL = { relay: 'Cloud relay (protected)', youtube: 'Straight to YouTube', none: 'Record only' };

// ---------------------------------------------------------------- render

function render() {
  const s = st();
  const rs = relayStream();
  renderOnAir(s, rs);
  renderBanner(s, rs);
  renderPreview(s);
  renderTiles(s);
  renderRelay(rs);
  renderUpload(s);
  renderControl(s, rs);
  if (!settingsDrawn && S) renderSettings();
}

function renderOnAir(s, rs) {
  let text = 'OFF';
  let tone = 'off';
  if (rs && rs.state === 'live') { text = s?.running ? 'ON AIR' : `ON AIR · ending in ${Math.ceil(rs.bufferedSeconds)} s`; tone = 'live'; }
  else if (rs && rs.state === 'slate') { text = 'BE RIGHT BACK slate'; tone = 'warn'; }
  else if (rs && rs.state === 'stalled') { text = 'STALLED'; tone = 'bad'; }
  else if (rs && rs.state === 'buffering') { text = `GOING LIVE in ~${Math.max(1, Math.round(rs.delaySeconds - rs.bufferedSeconds))} s`; tone = 'accent'; }
  else if (s?.phase === 'starting') { text = 'STARTING'; tone = 'accent'; }
  else if (s?.running && s.sendTo === 'youtube') { text = 'LIVE (direct)'; tone = 'live'; }
  else if (s?.running && s.sendTo === 'none') { text = 'RECORDING'; tone = 'accent'; }
  else if (s?.running && s.sendTo === 'relay') { text = 'SENDING'; tone = 'accent'; }
  else if (s?.phase === 'failed') { text = 'STOPPED: PROBLEM'; tone = 'bad'; }
  const el = $('onair');
  el.textContent = text;
  el.dataset.tone = tone;
}

function renderBanner(s, rs) {
  const msgs = [];
  if (s?.phase === 'failed') msgs.push(['bad', `<b>The encoder stopped.</b> ${esc(s.problem || s.message || '')}`]);
  if (rs?.state === 'slate') msgs.push(['warn', `<b>Viewers see the "be right back" slate</b> (${rs.drySeconds} s so far). The programme comes back by itself, exactly where it stopped, once the venue's internet is back. Nothing is lost.`]);
  if (rs?.state === 'stalled') msgs.push(['bad', '<b>The relay ran out of video and has no slate.</b> Viewers see a frozen stream until the internet comes back.']);
  const up = s?.running || s?.phase === 'draining' ? s?.uploader : null;
  if (up?.state === 'down' && rs?.state !== 'slate') {
    msgs.push(['warn', `<b>The venue's internet is down</b> (${esc(up.lastError || 'no connection')}). Viewers won't notice for about <b>${Math.max(0, Math.floor(rs?.bufferedSeconds ?? 0))} s</b>; after that they see the slate. Everything is saved here (${up.waitingSeconds} s so far) and catches up by itself.`]);
  }
  if (s?.running && s.sendTo === 'relay' && S?.relay && !S.relay.ok) msgs.push(['warn', `Can't ask the relay how it's doing: ${esc(S.relay.error)}.`]);
  if (s?.running && s.hardware === false) msgs.push(['warn', 'Software encoding (no hardware encoder found): fine for testing, not for a show.']);
  if (S?.relay?.ok && S.relay.keys && S.relay.keys.youtube === false && !S.relay.testMode) msgs.push(['warn', 'The relay has no YouTube stream key. Add it under Settings below.']);
  const el = $('banner');
  el.classList.toggle('hidden', !msgs.length);
  el.className = `st-banner ${msgs.length ? msgs.some((m) => m[0] === 'bad') ? 'bad' : 'warn' : 'hidden'}`;
  setHTML(el, msgs.map((m) => `<div>${m[1]}</div>`).join(''));
}

function renderPreview(s) {
  const on = s?.running && s.phase !== 'draining';
  $('preview-off').classList.toggle('hidden', on);
  $('preview-off').textContent = s?.phase === 'draining' ? 'Encoder stopped: sending the last chunks' : 'Encoder off';
  if (on && Date.now() - previewAt > 1000) {
    previewAt = Date.now();
    const img = new Image();
    img.onload = () => { $('preview').src = img.src; };
    img.src = `/api/encoder/preview.jpg?t=${previewAt}`;
  }
  if (!on) $('preview').removeAttribute('src');
  $('elapsed').textContent = s?.running && s.startedAt ? fmtDuration((Date.now() - s.startedAt) / 1000) : '';
}

function tile(label, value, sub = '', tone = '') {
  return `<div class="st-tile ${tone}"><small>${esc(label)}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
}

function renderTiles(s) {
  if (!s || !s.input || (!s.running && s.phase !== 'draining')) { setHTML($('tiles'), ''); return; }
  const x = s.stats || {};
  const dropped = (x.drop || 0) + (x.dup || 0);
  const speedTone = x.speed && x.speed < 0.97 ? 'bad' : '';
  setHTML($('tiles'), [
    tile('Input', `${s.width}×${s.height} @ ${esc(s.fps)}`, esc(s.inputDescription || s.input)),
    tile('Video', `${esc(s.codec)} ${(s.kbps / 1000).toFixed(s.kbps % 1000 ? 1 : 0)} Mb/s`, `${s.outWidth}×${s.outHeight} · ${esc(s.encoderLabel || s.encoder)}`, s.hardware === false ? 'warn' : ''),
    tile('Encoder speed', x.speed ? `${x.speed.toFixed(2)}×` : '—', x.speed && x.speed < 0.97 ? 'too slow: the computer is overloaded' : 'should stay at 1.00×', speedTone),
    tile('Dropped frames', String(dropped), `${x.drop || 0} dropped · ${x.dup || 0} repeated`, dropped > 30 ? 'warn' : ''),
    tile('Recording', s.recordBytes != null ? gb(s.recordBytes) : 'off', s.recordFile ? esc(s.recordFile.split(/[\\/]/).pop()) : ''),
    tile('Sending to', esc(SEND_LABEL[s.sendTo] || s.sendTo), s.sendTo === 'relay' ? esc(s.relayUrl || '') : ''),
  ].join(''));
}

function renderRelay(rs) {
  const r = S?.relay;
  let html;
  if (!r) html = '<p class="muted">…</p>';
  else if (!r.ok) html = `<p class="st-big bad">Can't reach the relay</p><p class="muted">${esc(r.error)}</p>`;
  else if (!rs) {
    html = `<p class="st-big">Nothing on air</p><p class="muted">Delay: ${r.delaySeconds} s (the relay's default). YouTube key on the relay: ${r.keys?.youtube ? 'yes' : '<b>missing</b>'}.${r.testMode ? ' <b>Test mode:</b> going to a file, not YouTube.' : ''}</p>`;
  } else {
    const words = { waiting: 'Waiting', buffering: 'Filling the delay', live: 'On air', slate: 'Slate showing', stalled: 'Stalled', done: 'Finished' };
    const pct = Math.max(0, Math.min(100, (rs.bufferedSeconds / rs.delaySeconds) * 100));
    const tone = rs.state === 'live' ? (rs.bufferedSeconds < 10 && running() ? 'warn' : 'good') : rs.state === 'slate' || rs.state === 'stalled' ? 'bad' : '';
    const ending = rs.state === 'live' && !running();
    html = `<p class="st-big ${rs.state === 'live' ? 'good' : rs.state === 'slate' ? 'warn' : ''}">${words[rs.state] || esc(rs.state)}</p>
      <div class="st-bar ${tone}"><i style="width:${pct}%"></i></div>
      <p class="st-line"><b>${Math.floor(rs.bufferedSeconds)} s</b> in the safety buffer (of ${rs.delaySeconds} s)${ending ? ', still to go out before the stream ends' : ''}</p>
      <p class="st-line muted">Viewers are about ${Math.round(rs.delaySeconds + rs.slateSecondsTotal)} s behind the room · ${rs.chunksPlayed} of ${rs.chunksReceived} chunks sent out${rs.slateSecondsTotal ? ` · slate shown ${rs.slateSecondsTotal} s in total` : ''}${rs.slateReady ? '' : ' · <b>no slate yet</b>'}</p>
      <p class="st-line muted">Going to: ${esc(rs.goingTo)}</p>`;
  }
  setHTML($('relay'), html);
}

function renderUpload(s) {
  let html;
  if (!s || (!s.running && s.phase !== 'draining')) html = '<p class="muted">Encoder off.</p>';
  else if (s.sendTo === 'youtube') html = '<p class="st-big">Straight to YouTube</p><p class="muted">No relay: if the internet drops, YouTube drops too (the recording keeps going).</p>';
  else if (s.sendTo === 'none') html = '<p class="st-big">Not sending</p><p class="muted">Recording only.</p>';
  else {
    const u = s.uploader || { state: 'starting' };
    const words = {
      starting: ['', 'Starting'],
      ok: ['good', 'Up to date'],
      'catching-up': ['warn', `Catching up: ${u.waitingSeconds} s to send`],
      down: ['bad', `DOWN: ${esc(u.lastError || 'no connection')}`],
    }[u.state] || ['', esc(u.state)];
    html = `<p class="st-big ${words[0]}">${words[1]}</p>
      <p class="st-line muted">${u.sent || 0} chunks confirmed by the relay${u.waitingChunks ? ` · ${u.waitingChunks} waiting safely on this computer (${u.waitingSeconds} s)` : ''}${u.slateSent ? ' · slate on the relay' : ''}</p>`;
  }
  setHTML($('upload'), html);
}

// ---------------------------------------------------------------- control

function renderControl(s, rs) {
  const mode = !can('producer') ? 'viewer' : s?.phase === 'draining' ? 'draining' : s?.phase === 'stopping' ? 'stopping' : s?.running ? 'running' : 'idle';
  const el = $('control');
  if (mode === 'draining') {
    const u = s.uploader || {};
    const line = `<p>Encoder stopped. Sending the last ${u.waitingSeconds ?? '…'} s to the relay so viewers get the whole thing.</p>`;
    if (controlMode !== mode) {
      el.innerHTML = `<div data-line>${line}</div><button class="btn danger" id="stop-now" type="button">Stop now (don't send the rest)</button>`;
      $('stop-now').onclick = async () => {
        if (!await confirmBox("Stop without sending the rest? Viewers miss the end; it's still in the recording.", { ok: 'Stop now', danger: true })) return;
        try { await api('POST', '/api/encoder/stop', { now: true }); } catch (e) { toast(e.message, true); }
      };
    } else setHTML(el.querySelector('[data-line]'), line);
  } else if (controlMode === mode) {
    return;
  } else if (mode === 'viewer') {
    el.innerHTML = '<p class="muted">Starting and stopping needs producer access.</p>';
  } else if (mode === 'stopping') {
    el.innerHTML = '<p>Stopping the encoder…</p>';
  } else if (mode === 'running') {
    el.innerHTML = `<button class="btn big danger-fill st-wide" id="stop" type="button">■ Stop stream</button>
      <p class="muted small">Stopping is clean: the recording is closed, the last chunks go to the relay, and viewers see everything up to the moment you pressed Stop.</p>`;
    $('stop').onclick = async () => {
      const left = relayStream()?.bufferedSeconds;
      if (!await confirmBox(`Stop the stream?${left ? ` Viewers still see the next ${Math.round(left)} s (the delay), then it ends.` : ''}`, { title: 'Stop stream', ok: 'Stop', danger: true })) return;
      try { await api('POST', '/api/encoder/stop', {}); toast('Stopping…'); } catch (e) { toast(e.message, true); }
    };
  } else {
    drawStartForm(el, s);
  }
  controlMode = mode;
}

function drawStartForm(el, s) {
  const o = S.options;
  const d = o.defaults;
  const last = s?.endedAt && s.phase === 'stopped' && s.message
    ? `<p class="muted small st-last">Last stream (${new Date(s.endedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}): ${esc(s.message)}</p>` : '';
  el.innerHTML = `${last}<div class="grid-form st-form">
      <label class="full">Input<select name="input">${o.inputs.map((i) => `<option value="${esc(i.name)}" ${i.name === d.input ? 'selected' : ''}>${esc(i.label)}</option>`).join('')}</select></label>
      <label class="full">Send to<select name="sendTo">
        <option value="relay" ${d.sendTo === 'relay' ? 'selected' : ''}>Cloud relay → YouTube (protected from internet drops)</option>
        <option value="youtube" ${d.sendTo === 'youtube' ? 'selected' : ''}>Straight to YouTube (no protection)</option>
        <option value="none">Record only (nothing goes out)</option></select></label>
      <label data-delay>Delay (seconds)<input type="number" name="delaySeconds" min="10" max="600" step="5" value="${esc(d.delaySeconds ?? '')}" placeholder="${esc(S.relay?.delaySeconds ?? 90)}"></label>
      <label>Length<select name="seconds"><option value="">Until I press Stop</option><option value="60">1-minute test</option><option value="300">5-minute test</option></select></label>
    </div>
    <p class="muted small" data-hint></p>
    <button class="btn big primary st-wide" id="go" type="button">● Start stream</button>`;
  const f = (n) => el.querySelector(`[name="${n}"]`);
  const hint = () => {
    const to = f('sendTo').value;
    el.querySelector('[data-delay]').classList.toggle('hidden', to !== 'relay');
    const delay = f('delaySeconds').value || S.relay?.delaySeconds || 90;
    el.querySelector('[data-hint]').innerHTML = {
      relay: `Viewers see the program about ${esc(delay)} s after it happens. An internet drop shorter than that is invisible; a longer one shows the "be right back" slate, then carries on exactly where it stopped.${o.relayToken ? '' : ' <b>This computer has no relay token yet.</b>'}`,
      youtube: o.youtubeKeyHere ? 'Goes straight to YouTube from here. If the internet drops, the stream drops.' : '<b>No YouTube stream key on this computer.</b> Add it under Settings below.',
      none: 'Records to this computer only.',
    }[to];
  };
  f('sendTo').onchange = hint;
  f('delaySeconds').oninput = hint;
  hint();
  $('go').onclick = async () => {
    const body = { input: f('input').value, sendTo: f('sendTo').value, delaySeconds: f('delaySeconds').value, seconds: f('seconds').value };
    if (body.sendTo !== 'relay') delete body.delaySeconds;
    $('go').disabled = true;
    try { await api('POST', '/api/encoder/start', body); toast('Starting…'); controlMode = null; } catch (e) { toast(e.message, true); $('go').disabled = false; }
  };
}

// ---------------------------------------------------------------- logs

document.querySelectorAll('[data-log]').forEach((b) => {
  b.onclick = () => { logTab = b.dataset.log; markTab(); loadLog(); };
});
function markTab() { document.querySelectorAll('[data-log]').forEach((b) => b.classList.toggle('primary', b.dataset.log === logTab)); }
markTab();
async function loadLog() {
  if (!$('logs').open) return;
  const pre = $('log');
  const atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 30;
  try {
    const r = await api('GET', logTab === 'relay' ? '/api/encoder/relay-log' : '/api/encoder/log');
    pre.textContent = r.lines.length ? r.lines.join('\n') : 'Nothing yet.';
  } catch (e) { pre.textContent = `Couldn't load the log: ${e.message}`; }
  if (atBottom) pre.scrollTop = pre.scrollHeight;
}
$('logs').addEventListener('toggle', loadLog);
setInterval(loadLog, 2000);

// ---------------------------------------------------------------- settings

function renderSettings() {
  settingsDrawn = true;
  const body = $('settings-body');
  if (!can('admin')) { body.innerHTML = '<p class="muted">Settings need admin access.</p>'; return; }
  const o = S.options;
  const d = o.defaults;
  const capInputs = o.inputs.filter((i) => i.capture === 'avfoundation' || i.capture === 'dshow');
  body.innerHTML = `
    <section class="st-set">
      <h3>YouTube stream key</h3>
      <p class="muted small">From YouTube Studio → Go live → Stream. Saved on this computer and on the cloud relay; it's never shown again. ${o.youtubeKeyHere ? 'A key is saved.' : '<b>No key saved yet.</b>'}</p>
      <div class="row-btns"><input type="password" id="yt-key" autocomplete="off" placeholder="Paste the stream key" style="flex:1"><button class="btn primary" id="yt-save" type="button">Save key</button></div>
    </section>
    <section class="st-set">
      <h3>Defaults</h3>
      <div class="grid-form">
        <label class="full">Input<select id="def-input">${o.inputs.map((i) => `<option value="${esc(i.name)}" ${i.name === d.input ? 'selected' : ''}>${esc(i.label)}</option>`).join('')}</select></label>
        <label class="full">Send to<select id="def-send"><option value="relay" ${d.sendTo === 'relay' ? 'selected' : ''}>Cloud relay</option><option value="youtube" ${d.sendTo === 'youtube' ? 'selected' : ''}>Straight to YouTube</option></select></label>
        <label>Delay (seconds)<input type="number" id="def-delay" min="10" max="600" step="5" value="${esc(d.delaySeconds ?? '')}" placeholder="relay: ${esc(S.relay?.delaySeconds ?? 90)}"></label>
        <label class="cb" style="align-self:end"><input type="checkbox" id="def-rec" ${d.recording ? 'checked' : ''}> Record a copy here</label>
      </div>
      <p class="muted small">Delay: leave empty to use the relay's (${esc(S.relay?.delaySeconds ?? 90)} s). 90–120 s for important events at venues with shaky internet.</p>
      <button class="btn primary" id="def-save" type="button">Save defaults</button>
    </section>
    <section class="st-set">
      <h3>Capture mode</h3>
      <p class="muted small">For Elgato-type devices, set the program feed's frame rate (29.97 or 23.976) and size, so the device delivers exactly that. Leave empty to use whatever the device gives.</p>
      <div class="grid-form">
        <label class="full">Device<select id="cap-input">${capInputs.map((i) => `<option value="${esc(i.name)}" ${i.name === d.input ? 'selected' : ''}>${esc(i.label)}</option>`).join('')}</select></label>
        <label>Frame rate<input type="text" id="cap-rate" placeholder="e.g. 29.97"></label>
        <label>Size<input type="text" id="cap-size" placeholder="e.g. 1920x1080"></label>
      </div>
      <button class="btn primary" id="cap-save" type="button">Save capture mode</button>
    </section>
    <section class="st-set">
      <h3>Hardware check</h3>
      <p class="muted small">Lists the capture devices and tests the hardware encoders (about a minute). Nothing is changed.</p>
      <button class="btn" id="check" type="button">Run the hardware check</button>
      <pre class="st-log hidden" id="check-out"></pre>
    </section>
    <section class="st-set">
      <h3>Relay</h3>
      <p class="muted small">Address: ${esc(o.relayUrl || 'none')} · token on this computer: ${o.relayToken ? 'yes' : '<b>no</b>'}. To update the relay's software, run the relay deploy from Terminal (relay/deploy/README.md).</p>
    </section>`;

  $('yt-save').onclick = async () => {
    const key = $('yt-key').value.trim();
    if (!key) return toast('Paste the key first', true);
    try {
      const r = await api('PUT', '/api/encoder/key/youtube', { key });
      $('yt-key').value = '';
      toast(r.relay === 'saved' ? 'Key saved here and on the relay' : `Saved here. Relay: ${r.relay}`, r.relay !== 'saved');
      S.options.youtubeKeyHere = true;
    } catch (e) { toast(e.message, true); }
  };
  $('def-save').onclick = async () => {
    try {
      S.options = await api('PUT', '/api/encoder/settings', { input: $('def-input').value, sendTo: $('def-send').value, delaySeconds: $('def-delay').value, recording: $('def-rec').checked });
      controlMode = null;
      toast('Saved');
    } catch (e) { toast(e.message, true); }
  };
  const fillCap = () => {
    const i = o.inputs.find((x) => x.name === $('cap-input').value);
    $('cap-rate').value = i?.deviceOptions?.framerate || '';
    $('cap-size').value = i?.deviceOptions?.video_size || '';
  };
  if (capInputs.length) { $('cap-input').onchange = fillCap; fillCap(); }
  $('cap-save').onclick = async () => {
    try {
      S.options = await api('PUT', '/api/encoder/settings', { deviceInput: $('cap-input').value, deviceOptions: { framerate: $('cap-rate').value, video_size: $('cap-size').value } });
      toast('Saved: used from the next start');
    } catch (e) { toast(e.message, true); }
  };
  $('check').onclick = async () => {
    const out = $('check-out');
    out.classList.remove('hidden');
    out.textContent = 'Running… (about a minute)';
    $('check').disabled = true;
    try {
      await api('POST', '/api/encoder/check');
      for (;;) {
        await new Promise((r) => setTimeout(r, 2000));
        const r = await api('GET', '/api/encoder/check');
        if (!r.running) { out.textContent = r.report || 'No report.'; break; }
      }
    } catch (e) { out.textContent = e.message; }
    $('check').disabled = false;
  };
}

poll();
