// Forms for adding / editing gear, shared by the Gear page, Settings and the setup wizard.
import { esc, api, icon } from './common.js';

/** Shure models and how many channels each has, so picking a model fills in the channels. */
export const SHURE_MODELS = [
  ['SLXD4', 'SLX-D4 (single)', 1], ['SLXD4D', 'SLX-D4D (dual)', 2], ['SLXD4Q', 'SLX-D4Q (quad)', 4],
  ['ULXD4', 'ULX-D4 (single)', 1], ['ULXD4D', 'ULX-D4D (dual)', 2], ['ULXD4Q', 'ULX-D4Q (quad)', 4],
  ['QLXD4', 'QLX-D4', 1], ['AD4D', 'Axient AD4D', 2], ['AD4Q', 'Axient AD4Q', 4],
  ['', 'Other / not sure', 2],
];
/** Brands to pick from for mics that aren't connected (any other can be typed). */
export const MIC_BRANDS = ['Shure', 'Sennheiser', 'Audio-Technica', 'Sony', 'Line 6', 'Electro-Voice', 'AKG', 'Telefunken', 'Samson', 'Other'];
const IP_HINT = 'Leave empty if you don\'t know it yet: it\'s saved as a placeholder and connects once you add the address.';
const KINDS = [['handheld', 'Handheld'], ['headset', 'Headset'], ['lav', 'Lav'], ['iem', 'In-ear'], ['instrument', 'Instrument']];

export const KIND_LABEL = {
  receiver: 'Wireless receiver', switcher: 'Switcher', propresenter: 'ProPresenter', video: 'Video source', planningCenter: 'Planning Center', stream: 'Live stream',
};

const opt = (list, v) => list.map(([val, lab]) => `<option value="${esc(val)}" ${String(v ?? '') === String(val) ? 'selected' : ''}>${esc(lab)}</option>`).join('');
const field = (label, html, hint = '') => `<label class="f"><span>${esc(label)}</span>${html}${hint ? `<small class="muted">${hint}</small>` : ''}</label>`;
const input = (name, v, attrs = '') => `<input type="text" name="${name}" value="${esc(v ?? '')}" ${attrs}>`;

function channelRows(channels) {
  return channels.map((c, i) => `<div class="ch-row" data-ch>
    <span class="muted">Ch ${i + 1}</span>
    <input type="text" name="ch-label" value="${esc(c.label || '')}" placeholder="e.g. HH ${i + 1}, Pastor HS" aria-label="Channel ${i + 1} label">
    <select name="ch-kind" aria-label="Channel ${i + 1} type">${opt(KINDS, c.kind || 'handheld')}</select>
    <label class="cb ch-off" title="Not used right now: hidden from the Green Room, mic boards and mic plans (still here to turn back on)"><input type="checkbox" name="ch-hidden" ${c.hidden ? 'checked' : ''}> Not in use</label>
  </div>`).join('');
}

/** HTML for one device's form. `ctx.switchers` lists switchers for the video tally choice. */
export function deviceForm(kind, d = {}, ctx = {}) {
  switch (kind) {
    case 'receiver': {
      const chans = d.channels?.length ? d.channels : [{ label: 'HH 1' }, { label: 'HH 2' }];
      return `
        ${field('Name', input('name', d.name, 'placeholder="e.g. SLX-D Rack A, Sennheiser rack" required'))}
        ${field('Type', `<select name="type">${opt([['shure', 'Shure, connected (SLX-D, ULX-D, QLX-D, Axient)'], ['manual', 'Not connected: any brand (who has which mic)'], ['simulator', 'Simulated (for testing)']], d.type || 'shure')}</select>`)}
        <div class="f-row" data-when="shure">
          ${field('Model', `<select name="model">${opt(SHURE_MODELS.map(([v, l]) => [v, l]), d.id && d.type === 'shure' ? d.model || '' : 'SLXD4D')}</select>`)}
        </div>
        <div data-when="manual">
          <div class="f-row">
            ${field('Brand', `${input('brand', d.brand, 'list="mic-brands" placeholder="Pick or type"')}<datalist id="mic-brands">${MIC_BRANDS.map((b) => `<option value="${esc(b)}">`).join('')}</datalist>`)}
            ${field('Model (optional)', input('manualModel', d.type === 'manual' ? d.model : '', 'placeholder="e.g. EW-D, System 10, DWX"'))}
          </div>
          <p class="muted small">Its mics show up everywhere (Green Room, mic boards, each service's mic plan) so everyone knows who has which one. The dashboard can't read their batteries or signal, so there are no battery or "no signal" alerts for them.</p>
        </div>
        <div class="f-row" data-when="shure">
          ${field('IP address', input('host', d.host, 'placeholder="e.g. 192.168.1.101" inputmode="decimal"'), `Shown on the receiver: Menu → Network. ${IP_HINT}`)}
          ${field('Port', input('port', d.port || 2202, 'inputmode="numeric"'))}
        </div>
        <div class="f"><span>Channels</span><div class="ch-list">${channelRows(chans)}</div>
          <div class="row-btns"><button type="button" class="btn small" data-ch-add>${icon('plus')} Channel</button><button type="button" class="btn small" data-ch-del>Remove last</button></div></div>`;
    }
    case 'switcher':
      return `
        ${field('Name', input('name', d.name, 'placeholder="e.g. ATEM Constellation" required'))}
        <div class="f-row">
          ${field('Type', `<select name="type">${opt([['atem', 'Blackmagic ATEM'], ['vmix', 'vMix'], ['simulator', 'Simulated (for testing)']], d.type || 'atem')}</select>`)}
          ${field('IP address', input('host', d.host, 'placeholder="e.g. 192.168.1.240" inputmode="decimal"'), `ATEM Setup → Network. ${IP_HINT}`)}
        </div>
        <div class="f-row">
          ${field('Default M/E', `<input type="number" name="me" min="1" max="4" value="${esc(d.me || 1)}">`, 'Used for tally overlays')}
          ${field('vMix port', input('port', d.port || 8088, 'inputmode="numeric"'))}
        </div>
        ${field('M/E names (optional)', input('meNames', (d.meNames || []).join(', '), 'placeholder="Program, Stream, IMAG, Lobby"'), 'Comma-separated, in order')}
        ${field('Aux names (optional)', input('auxNames', Object.entries(d.auxNames || {}).sort((a, b) => a[0] - b[0]).map(([, v]) => v).join(', '), 'placeholder="Stream, Record, IMAG L, IMAG R"'), 'Comma-separated: Aux 1, Aux 2, …')}`;
    case 'propresenter':
      return `
        ${field('Name', input('name', d.name, 'placeholder="e.g. ProPresenter – Main" required'))}
        <div class="f-row">
          ${field('Type', `<select name="type">${opt([['propresenter', 'ProPresenter 7'], ['simulator', 'Simulated (for testing)']], d.type || 'propresenter')}</select>`)}
          ${field('IP address', input('host', d.host, 'placeholder="e.g. 192.168.1.20" inputmode="decimal"'), IP_HINT)}
          ${field('Port', input('port', d.port || 1025, 'inputmode="numeric"'), 'ProPresenter → Settings → Network')}
        </div>`;
    case 'video':
      return `
        ${field('Name', input('label', d.label, 'placeholder="e.g. Program, Multiview" required'))}
        ${field('Type', `<select name="type">${opt([
          ['capture', 'Capture card on the viewing computer'], ['webrtc', 'WebRTC / WHEP (MediaMTX)'], ['hls', 'HLS stream (.m3u8)'], ['mjpeg', 'MJPEG / snapshot URL'], ['iframe', 'Web page'],
        ], d.type || 'webrtc')}</select>`)}
        <div data-when="capture">${field('Device name contains', input('device', d.device, 'placeholder="UltraStudio, Magewell, Cam Link"'), 'You can also pick the device on the tile itself')}</div>
        <div data-when="url">${field('URL', input('url', d.url, 'placeholder="http://192.168.1.10:8889/program/whep"'))}</div>
        ${field('Show tally from', `<select name="switcher">${opt([['', 'None'], ...(ctx.switchers || []).map((s) => [s.id, s.name])], d.switcher || '')}</select>`)}`;
    case 'stream':
      return `
        ${field('Name', input('name', d.name, 'placeholder="e.g. YouTube, Facebook – Grace Church" required'))}
        ${field('Platform', `<select name="platform">${opt([['youtube', 'YouTube Live'], ['facebook', 'Facebook Live'], ['simulator', 'Simulated (for testing)']], d.platform || 'youtube')}</select>`)}
        <div data-when="youtube" class="form">
          ${field('Channel', input('channel', d.channel, 'placeholder="@gracechurch, a channel link, or a video link"'), 'Your channel finds the live video by itself each week. A video link pins one specific stream.')}
          ${field('YouTube API key', input('apiKey', d.apiKey, 'autocomplete="off" placeholder="AIza…"'), `Free. <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">Google Cloud</a> → create a project → enable <b>YouTube Data API v3</b> → Credentials → <b>Create API key</b>.`)}
        </div>
        <div data-when="facebook" class="form">
          ${field('Facebook Page ID', input('pageId', d.pageId, 'placeholder="e.g. 102938475610293"'), 'Your Page → About → Page transparency (or Settings) shows the Page ID.')}
          ${field('Page access token', input('token', d.token, 'autocomplete="off"'), `Needs a Facebook app with <b>pages_read_engagement</b> and <b>pages_read_user_content</b>. In <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noopener">Graph API Explorer</a>, pick your app and Page, add those permissions, generate a token, then make it long-lived (Access Token Debugger → Extend). See the README for step by step.`)}
        </div>
        <div data-when="simulator">${field('Looks like', `<select name="simPlatform">${opt([['youtube', 'YouTube'], ['facebook', 'Facebook']], d.simPlatform || 'youtube')}</select>`)}</div>`;
    case 'planningCenter':
      return `
        <p class="muted small">Create a Personal Access Token at <a href="https://api.planningcenteronline.com/oauth/applications" target="_blank" rel="noopener">api.planningcenteronline.com/oauth/applications</a> → Personal Access Tokens, then paste both parts here.</p>
        ${field('Application ID', input('appId', d.appId, 'autocomplete="off"'))}
        ${field('Secret', `<input type="password" name="secret" value="${esc(d.secret || '')}" autocomplete="off">`)}`;
    default: return '';
  }
}

/** Wire up dynamic bits (show/hide by type, channel add/remove, model → channel count). */
export function enhanceForm(kind, root) {
  const type = root.querySelector('[name=type]') || root.querySelector('[name=platform]');
  const sync = () => {
    const t = type?.value;
    root.querySelectorAll('[data-when]').forEach((el) => {
      const w = el.dataset.when;
      const show = w === t || (w === 'url' && t && t !== 'capture') || (w === 'shure' && t === 'shure');
      el.classList.toggle('hidden', !show);
    });
    const port = root.querySelector('[name=port]');
    if (kind === 'switcher' && port) port.closest('.f').classList.toggle('hidden', t !== 'vmix');
  };
  type?.addEventListener('change', sync);
  sync();
  if (kind !== 'receiver') return;
  const list = root.querySelector('.ch-list');
  const rows = () => [...list.querySelectorAll('[data-ch]')].map((r) => ({ label: r.querySelector('[name=ch-label]').value, kind: r.querySelector('[name=ch-kind]').value, hidden: r.querySelector('[name=ch-hidden]').checked }));
  const setCount = (n) => {
    const cur = rows();
    const next = Array.from({ length: n }, (_, i) => cur[i] || { label: `HH ${i + 1}`, kind: 'handheld' });
    list.innerHTML = channelRows(next);
  };
  root.querySelector('[data-ch-add]').onclick = () => setCount(Math.min(type?.value === 'manual' ? 16 : 8, rows().length + 1));
  root.querySelector('[data-ch-del]').onclick = () => setCount(Math.max(1, rows().length - 1));
  root.querySelector('[name=model]').onchange = (e) => {
    const m = SHURE_MODELS.find(([v]) => v === e.target.value);
    if (m && m[0]) setCount(m[2]);
  };
}

/** Read a device form back into a settings object (keeps the id of an existing device). */
export function readForm(kind, root, existing = {}) {
  const v = (n) => root.querySelector(`[name="${n}"]`)?.value.trim() ?? '';
  switch (kind) {
    case 'receiver':
      return {
        ...existing, name: v('name'), type: v('type'), model: (v('type') === 'manual' ? v('manualModel') : v('model')) || undefined, brand: v('brand') || undefined, host: v('host'), port: Number(v('port')) || 2202,
        channels: [...root.querySelectorAll('[data-ch]')].map((r) => ({ label: r.querySelector('[name=ch-label]').value.trim(), kind: r.querySelector('[name=ch-kind]').value, ...(r.querySelector('[name=ch-hidden]').checked ? { hidden: true } : {}) })),
      };
    case 'switcher': {
      const auxNames = {};
      v('auxNames').split(',').map((x) => x.trim()).forEach((n, i) => { if (n) auxNames[i + 1] = n; });
      return { ...existing, name: v('name'), type: v('type'), host: v('host'), port: Number(v('port')) || 8088, me: Number(v('me')) || 1, meNames: v('meNames').split(',').map((x) => x.trim()).filter(Boolean), auxNames };
    }
    case 'propresenter':
      return { ...existing, name: v('name'), type: v('type'), host: v('host'), port: Number(v('port')) || 1025 };
    case 'video':
      return { ...existing, label: v('label'), type: v('type'), url: v('url'), device: v('device'), switcher: v('switcher') || undefined };
    case 'stream':
      return { ...existing, name: v('name'), platform: v('platform'), channel: v('channel'), apiKey: v('apiKey'), pageId: v('pageId'), token: v('token'), simPlatform: v('simPlatform') };
    case 'planningCenter':
      return { ...existing, appId: v('appId'), secret: root.querySelector('[name=secret]').value };
    default: return existing;
  }
}

/** Run the server-side connection test; shows the result in `out`. */
export async function runTest(kind, device, out) {
  out.className = 'test-result busy';
  out.textContent = 'Testing…';
  try {
    const r = await api('POST', '/api/settings/test', { kind, device });
    out.className = `test-result ${r.ok ? 'ok' : 'bad'}`;
    out.innerHTML = `${icon(r.ok ? 'check' : 'x')} ${esc(r.detail)}`;
    return r;
  } catch (err) {
    out.className = 'test-result bad';
    out.textContent = err.message;
    return { ok: false };
  }
}
