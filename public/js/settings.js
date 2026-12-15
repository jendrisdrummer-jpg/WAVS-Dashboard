// Settings for the active organization: branding, PIN, Planning Center, alerts, organizations.
import { start, store, esc, api, apiFetch, toast, icon, confirmBox, askText, ask } from './common.js';
import { deviceForm, readForm, runTest } from './forms.js';
import { installUpdate } from './updates.js';

await start({ page: 'settings' });

let s = await api('GET', '/api/settings');
const cfg = store.config;
document.getElementById('sub').textContent = `For ${cfg.org.name}`;

const COLORS = ['#3b82f6', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#d97706', '#16a34a', '#0891b2', '#475569'];

async function save(patch, msg = 'Saved') {
  try {
    s = await api('PUT', '/api/settings', patch);
    toast(msg);
  } catch (err) { toast(err.message, true); }
}

// ---------------------------------------------------------------- organization
const orgForm = document.getElementById('org-form');
orgForm.elements.name.value = s.org.name;
orgForm.elements.serviceName.value = s.org.serviceName || '';
let accent = s.org.theme.accent;
const sw = document.getElementById('swatches');
const drawSwatches = () => {
  sw.innerHTML = [...new Set([...COLORS, accent])].map((c) => `<button type="button" class="swatch-btn ${c === accent ? 'on' : ''}" style="background:${c}" data-c="${c}" aria-label="Colour ${c}"></button>`).join('')
    + `<label class="swatch-btn custom" title="Custom colour"><input type="color" value="${accent}"></label>`;
};
drawSwatches();
sw.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) { accent = b.dataset.c; drawSwatches(); } });
sw.addEventListener('change', (e) => { if (e.target.type === 'color') { accent = e.target.value; drawSwatches(); } });
orgForm.onsubmit = (e) => {
  e.preventDefault();
  save({ org: { ...s.org, name: orgForm.elements.name.value, serviceName: orgForm.elements.serviceName.value, theme: { ...s.org.theme, accent } } });
};

const preview = document.getElementById('logo-preview');
preview.innerHTML = cfg.org.logo ? `<img src="/logo?${Date.now()}" alt="">` : '<span class="muted small">No logo</span>';
document.getElementById('logo-file').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const fd = new FormData();
  fd.set('logo', f);
  try { await api('POST', '/api/settings/logo', fd); } catch (err) { toast(err.message, true); }
};
document.getElementById('logo-remove').onclick = () => api('DELETE', '/api/settings/logo').catch((err) => toast(err.message, true));

// ---------------------------------------------------------------- PIN
const pinForm = document.getElementById('pin-form');
document.getElementById('pin-state').textContent = s.security.hasPin ? 'A PIN is set.' : 'No PIN: anyone on the network can change things.';
pinForm.onsubmit = (e) => {
  e.preventDefault();
  const pin = pinForm.elements.pin.value.trim();
  if (pin.length < 4) return toast('Use at least 4 digits', true);
  save({ security: { adminPin: pin } }, 'PIN set').then(() => { try { localStorage.setItem('wavs-pin', pin); } catch { /* ignore */ } });
};
document.getElementById('pin-remove').onclick = async () => { if (await confirmBox('Remove the PIN?')) save({ security: { adminPin: '' } }, 'PIN removed'); };

// ---------------------------------------------------------------- Planning Center
const pcoFields = document.getElementById('pco-fields');
const pcoOut = document.getElementById('pco-test');
const typesEl = document.getElementById('pco-types');
pcoFields.innerHTML = deviceForm('planningCenter', s.planningCenter || {});
const drawTypes = (types) => {
  const chosen = s.planningCenter?.serviceTypes || [];
  typesEl.innerHTML = types.length ? `<div class="f"><span>Service types to follow (none ticked = all)</span><div class="mic-picks">${types.map((t) => `
    <label class="cb"><input type="checkbox" data-st="${esc(t.id)}" ${chosen.includes(String(t.id)) ? 'checked' : ''}> ${esc(t.name)}</label>`).join('')}</div></div>` : '';
};
document.getElementById('pco-testbtn').onclick = async () => {
  const r = await runTest('planningCenter', readForm('planningCenter', pcoFields), pcoOut);
  if (r.serviceTypes) drawTypes(r.serviceTypes);
};
document.getElementById('pco-form').onsubmit = (e) => {
  e.preventDefault();
  const pco = readForm('planningCenter', pcoFields);
  const picked = [...typesEl.querySelectorAll('[data-st]:checked')].map((c) => c.dataset.st);
  save({ planningCenter: { ...pco, serviceTypes: typesEl.innerHTML ? picked : s.planningCenter?.serviceTypes || [] } }, 'Planning Center saved');
};
document.getElementById('pco-remove').onclick = async () => { if (await confirmBox('Disconnect Planning Center?')) save({ planningCenter: null }, 'Planning Center disconnected'); };

// ---------------------------------------------------------------- alerts & automation
const beh = document.getElementById('beh-form').elements;
beh.batteryMinutes.value = s.alerts.batteryMinutes;
beh.batteryBars.value = s.alerts.batteryBars;
beh.rfLowDbm.value = s.alerts.rfLowDbm;
beh.sound.checked = s.alerts.sound;
beh.followProPresenter.checked = s.service.followProPresenter;
beh.stage.checked = s.control.propresenterStageMessage;
beh.pushNames.checked = s.control.pushNamesToReceivers;
document.getElementById('beh-form').onsubmit = (e) => {
  e.preventDefault();
  save({
    alerts: { ...s.alerts, batteryMinutes: Number(beh.batteryMinutes.value), batteryBars: Number(beh.batteryBars.value), rfLowDbm: Number(beh.rfLowDbm.value), sound: beh.sound.checked },
    service: { followProPresenter: beh.followProPresenter.checked },
    control: { propresenterStageMessage: beh.stage.checked, pushNamesToReceivers: beh.pushNames.checked },
  });
};

// ---------------------------------------------------------------- organizations
document.getElementById('data-dir').textContent = store.config.dataDir || '';
const list = document.getElementById('org-list');
list.innerHTML = cfg.orgs.map((o) => `<div class="org-row ${o.id === cfg.orgId ? 'cur' : ''}">
  <span class="org-dot" style="background:${esc(o.color)}"></span><b>${esc(o.name)}</b>
  ${o.id === cfg.orgId ? '<span class="chip good">Active</span>' : `<button class="btn small" data-switch="${esc(o.id)}">${icon('swap')} Switch to</button><button class="btn small danger" data-del="${esc(o.id)}">Delete</button>`}
</div>`).join('');
list.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const o = cfg.orgs.find((x) => x.id === (b.dataset.switch || b.dataset.del));
  try {
    if (b.dataset.switch && (cfg.hosted || await confirmBox(`Switch every screen to ${o.name}?`))) {
      await api('POST', '/api/orgs/active', { id: o.id });
      if (cfg.hosted) location.reload();
    }
    if (b.dataset.del && await confirmBox(`Delete ${o.name}? Its gear, people, photos, dashboards and plans are removed for good.`)) {
      await api('DELETE', `/api/orgs/${encodeURIComponent(o.id)}`);
      if (cfg.hosted) location.reload();
    }
  } catch (err) { toast(err.message, true); }
});
document.getElementById('org-add').onclick = async () => {
  const name = await askText('Name of the new organization (e.g. "Acme Productions")');
  if (!name?.trim()) return;
  if (!cfg.hosted && !await confirmBox(`Every screen will change to ${name.trim()}, which starts with no gear or people and needs setting up. You can switch back from the organization menu.`, { title: `Add and switch to ${name.trim()}?`, ok: 'Add and switch', danger: false })) return;
  try { await api('POST', '/api/orgs', { name: name.trim() }); if (cfg.hosted) location.replace('/welcome'); } catch (err) { toast(err.message, true); }
};

// The website: no computer to manage here, sign-in is always required, and each browser picks its organization.
if (cfg.hosted) {
  for (const id of ['computer', 'security']) document.getElementById(id).classList.add('hidden');
  document.querySelector('#orgs .panel-body > p.muted').textContent = 'Each organization has its own gear, people, dashboards, plans and branding. Switching only changes this browser.';
  document.getElementById('data-dir').closest('p').classList.add('hidden');
  list.querySelectorAll('.org-row.cur .chip').forEach((c) => { c.textContent = 'Open'; });
  list.querySelectorAll('[data-switch]').forEach((b) => { b.lastChild.textContent = ' Open'; });
}

if (location.hash) document.querySelector(location.hash)?.scrollIntoView();

// ---------------------------------------------------------------- accounts & sign-in
const ROLE_LABEL = { crew: 'Crew', producer: 'Producer', admin: 'Admin' };
const ROLE_HELP = {
  crew: 'Green room hand-offs, notes and checklists',
  producer: 'Service plan, people & mics, dashboards, comms control',
  admin: 'Everything, including gear, settings and accounts',
};
const acct = document.getElementById('acct-body');
let lastInvite = null;

if (!cfg.auth?.enabled) {
  acct.innerHTML = `<p>Give everyone their own sign-in instead of sharing a PIN. Start by creating the <b>owner</b> account (that's you); then invite your team with links.</p>
    <a class="btn primary" href="/login">Create the admin account</a>`;
} else {
  document.getElementById('security').classList.add('hidden'); // accounts replace the PIN
  drawAccounts();
}

async function drawAccounts() {
  if (cfg.station) {
    // A base station uses the website's accounts.
    acct.innerHTML = `<p>People sign in here with their <b>website accounts</b>. Invite your team, change roles and reset passwords on <a href="${esc(cfg.station.url)}/settings#accounts" target="_blank">the website</a>; it updates here by itself.</p>
      <small class="muted">Offline, people who have signed in on this computer before can still sign in.</small>`;
    return;
  }
  let d;
  try { d = await api('GET', '/api/users'); } catch (err) { acct.innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
  const me = cfg.auth.user;
  const roleSel = (u) => (u.owner ? '<span class="chip on">Owner</span>'
    : `<select data-role="${esc(u.id)}" ${u.id === me.id ? 'disabled' : ''} aria-label="Role for ${esc(u.name)}">
        <option value="">No access</option>${Object.entries(ROLE_LABEL).map(([v, l]) => `<option value="${v}" ${u.role === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`);
  acct.innerHTML = `
    ${cfg.hosted ? '<small class="muted">Everyone signs in to the website. TVs use their TV link (Dashboards → Copy TV link), and the comms phone page never needs an account.</small>' : `<label class="cb"><input type="checkbox" id="require-login" ${d.requireLogin ? 'checked' : ''}> Require sign-in to view dashboards</label>
    <small class="muted">Off: anyone on your network can <i>view</i> (handy for TVs); changes always need an account. On: everyone signs in first. The comms phone page never needs an account.</small>`}

    <h3 class="sub-h">Invite people to ${esc(cfg.org.name)}</h3>
    <form class="acct-invite" id="invite-form">
      <select name="role" aria-label="Role">${Object.entries(ROLE_LABEL).map(([v, l]) => `<option value="${v}" ${v === 'crew' ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input type="text" name="label" maxlength="60" placeholder="Label (optional), e.g. Sunday volunteers" aria-label="Label">
      <select name="days" aria-label="Valid for"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option></select>
      <button class="btn primary">Create invite link</button>
    </form>
    <small class="muted" id="role-help">${ROLE_HELP.crew}</small>
    <div id="invite-out">${lastInvite ? inviteBox(lastInvite) : ''}</div>
    ${d.invites.length ? `<div class="acct-invites">${d.invites.map((i) => `<div class="acct-row">
        <span class="chip">${ROLE_LABEL[i.role]}</span><span>${esc(i.label || 'Invite link')}</span>
        <small class="muted">used ${i.used}× · expires ${new Date(i.expires).toLocaleDateString()}</small>
        <button class="btn small" data-copy="${esc(i.anywhereUrl || i.url)}">Copy link</button><button class="btn small" data-show="${esc(i.code)}">QR</button>
        <button class="btn small danger" data-revoke="${esc(i.code)}">Cancel</button></div>`).join('')}</div>` : ''}

    <h3 class="sub-h">Accounts</h3>
    <div class="acct-list">${d.users.map((u) => `<div class="acct-row">
        <span class="acct-mark">${esc(u.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase())}</span>
        <span><b>${esc(u.name)}</b>${u.id === me.id ? ' <small class="muted">(you)</small>' : ''}<br><small class="muted">${esc(u.username)}${u.lastSeen ? ` · last signed in ${new Date(u.lastSeen).toLocaleDateString()}` : ''}</small></span>
        ${roleSel(u)}
        ${u.id === me.id ? '' : `<button class="btn small" data-reset="${esc(u.id)}">Reset password</button>`}
        ${me.owner && !u.owner ? `<button class="btn small danger" data-delete="${esc(u.id)}" aria-label="Delete account">Delete</button>` : ''}
      </div>`).join('')}</div>
    <small class="muted">Roles are per organization: the same person can be crew at the church and a producer for the company.</small>`;
  acct._invites = d.invites;
}

// The "anywhere" link (through the off-site connection) works on mobile data too, so it's the one to share.
const inviteBox = (i) => `<div class="acct-newinvite">
    <img class="cc-qr" src="/api/comms/qr.svg?url=${encodeURIComponent(i.anywhereUrl || i.url)}" alt="QR code for the invite link">
    <div><b>${ROLE_LABEL[i.role]} invite${i.label ? ` · ${esc(i.label)}` : ''}</b>
      ${i.anywhereUrl ? `<small class="ok">Works anywhere (Wi-Fi or mobile data)</small>
        <a class="mono cc-url" href="${esc(i.anywhereUrl)}" target="_blank">${esc(i.anywhereUrl)}</a>
        <small class="muted">Same Wi-Fi only: <span class="mono">${esc(i.url)}</span></small>`
        : `<a class="mono cc-url" href="${esc(i.url)}" target="_blank">${esc(i.url)}</a>
        <small class="warn-text">Only works on the same Wi-Fi as this computer. For phones on mobile data, turn on <b>Use from anywhere</b> under This computer below.</small>`}
      <div class="row-btns"><button class="btn small" data-copy="${esc(i.anywhereUrl || i.url)}">Copy link</button></div>
      <small class="muted">Send it by text or email, or let people scan it. Anyone with the link can create an account until it expires, so share it only with your team.</small></div></div>`;

acct.addEventListener('change', async (e) => {
  if (e.target.id === 'require-login') {
    try { await api('PUT', '/api/auth/require-login', { on: e.target.checked }); toast(e.target.checked ? 'Sign-in now required to view' : 'Viewing open on your network'); } catch (err) { toast(err.message, true); }
  }
  if (e.target.name === 'role' && e.target.closest('#invite-form')) document.getElementById('role-help').textContent = ROLE_HELP[e.target.value];
  if (e.target.dataset.role) {
    try { await api('PUT', `/api/users/${e.target.dataset.role}/role`, { role: e.target.value || null }); toast('Role updated'); } catch (err) { toast(err.message, true); drawAccounts(); }
  }
});
acct.addEventListener('submit', async (e) => {
  if (e.target.id !== 'invite-form') return;
  e.preventDefault();
  const f = e.target.elements;
  try {
    lastInvite = await api('POST', '/api/users/invite', { role: f.role.value, label: f.label.value, days: Number(f.days.value) });
    drawAccounts();
  } catch (err) { toast(err.message, true); }
});
acct.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.copy) {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast('Link copied'); } catch { await askText('Copy this link', b.dataset.copy); }
  }
  if (b.dataset.show) { lastInvite = acct._invites.find((i) => i.code === b.dataset.show); drawAccounts(); }
  if (b.dataset.revoke && await confirmBox('Cancel this invite link? People who already joined keep their accounts.')) {
    await api('DELETE', `/api/users/invite/${b.dataset.revoke}`).catch((err) => toast(err.message, true));
    if (lastInvite?.code === b.dataset.revoke) lastInvite = null;
    drawAccounts();
  }
  if (b.dataset.reset && await confirmBox('Reset this password? They are signed out everywhere and get a temporary password from you.')) {
    try {
      const r = await api('POST', `/api/users/${b.dataset.reset}/reset`);
      await askText('Temporary password. Give it to them; they can change it from their name in the top bar.', r.password);
    } catch (err) { toast(err.message, true); }
  }
  if (b.dataset.delete && await confirmBox('Delete this account everywhere (all organizations)?')) {
    try { await api('DELETE', `/api/users/${b.dataset.delete}`); drawAccounts(); } catch (err) { toast(err.message, true); }
  }
});

// ---------------------------------------------------------------- this computer
const comp = document.getElementById('computer-body');
let sys = null;
let upd = null;
let autoUpd = null; // automatic updates: { auto, canRestart, waitingFor, … }

async function drawComputer() {
  try { sys = await api('GET', '/api/system'); } catch (err) { comp.innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
  try { db = await api('GET', '/api/system/database'); } catch { db = null; }
  try { station = await api('GET', '/api/station'); } catch { station = null; }
  try { autoUpd = await api('GET', '/api/system/updates'); } catch { autoUpd = null; }
  if (!upd && autoUpd?.checkedAt && !autoUpd.error) upd = { behind: autoUpd.behind, changes: autoUpd.changes };
  const svc = sys.service;
  const mac = svc.platform === 'darwin';
  comp.innerHTML = `
    <div class="sys-grid">
      <div><small class="muted">Open it on this network</small>
        <div>${sys.address.name ? `<a class="mono" href="${esc(sys.address.name)}">${esc(sys.address.name)}</a>` : ''}
        ${sys.address.ip ? `<div class="small muted">or <span class="mono">${esc(sys.address.ip)}</span> (some Android phones need this one)</div>` : ''}</div></div>
      <div><small class="muted">Starts by itself</small>
        <div>${svc.running ? '<b class="ok">✓ Yes</b>: running in the background, starts when this computer logs in'
          : svc.installed ? '<b>Set up</b>, but this copy was started from Terminal'
          : `<b>No</b>: it only runs while Terminal is open.<br><small class="muted">To fix that, open the dashboard folder (<span class="mono">${esc(sys.root)}</span>) and ${svc.platform === 'linux' ? 'run <span class="mono">npm run service:install</span> there once' : `double-click <b>${mac ? 'Install WAVS Dashboard (Mac).command' : 'Install WAVS Dashboard (Windows).cmd'}</b> once`}.</small>`}</div></div>
      <div><small class="muted">This computer's name</small>
        <form class="name-form" id="name-form"><input type="text" name="name" value="${esc(sys.computerName || 'wavs')}" maxlength="40" ${sys.nameFixed ? 'disabled' : ''} aria-label="Computer name"><span class="muted">.local</span>
          <button class="btn small" ${sys.nameFixed ? 'disabled' : ''}>Save</button></form>
        ${sys.nameConflict ? `<small class="over">⚠ Another device (${esc(sys.nameConflict)}) already uses this name. Pick a different one.</small>`
          : '<small class="muted">Each host computer needs its own name, e.g. <b>wavs</b> on your Mac and <b>grace</b> at church.</small>'}</div>
      <div><small class="muted">Version</small>
        <div>${sys.commit ? `<span class="mono">${esc(sys.commit)}</span> · ${esc(sys.date)}` : esc(sys.version)}</div></div>
    </div>
    <div class="sys-offsite" id="offsite">${offsiteBlock()}</div>
    <div class="sys-cloud" id="station-block">${stationBlock()}</div>
    ${station?.linked ? '' : `<div class="sys-cloud" id="cloud-db">${cloudBlock()}</div>`}
    <div class="sys-update">
      ${!sys.git ? `<p class="muted small">This copy was downloaded as a ZIP, so it can't update itself. Install it with git (see the README) to get the <b>Update now</b> button.</p>`
        : `<div class="row-btns"><button class="btn" id="check-upd" type="button">Check for updates</button>
            ${upd?.behind ? `<button class="btn primary" id="do-upd" type="button">Update now (${upd.behind} change${upd.behind > 1 ? 's' : ''})</button>` : ''}</div>
          <div id="upd-out" class="small">${updText()}</div>
          <label class="small" style="margin-top:10px;display:flex;gap:8px;align-items:center"><input type="checkbox" id="auto-upd" ${autoUpd?.auto !== false ? 'checked' : ''}>
            Install updates automatically, while no service is live or starting within 3 hours</label>
          ${autoUpd && !autoUpd.canRestart ? '<p class="muted small">This only works when the dashboard runs in the background (above), because it has to restart itself. Started from Terminal, the Home page tells you when an update is ready instead.</p>' : ''}`}
    </div>
    <p class="muted small">${sys.storage?.kind === 'mongodb' ? 'This computer\'s own files (and its copy of the cloud database) are' : 'Your setup is saved'} in <span class="mono">${esc(sys.dataDir)}</span>. Updating never touches it.</p>`;
}

// ---- base station: this computer linked to the website (one home for accounts and data)
let station = null;
let stationBusy = '';
const ago = (iso) => {
  if (!iso) return 'not yet';
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString();
};

function stationBlock() {
  if (!station) return '';
  if (station.linked) {
    const s = station;
    return `<div class="off-head"><b>Website</b> <span class="chip ${s.online ? 'good' : 'bad'}">${s.online ? 'Connected' : 'Offline'}</span></div>
      <div>This computer is a <b>base station</b> for <a href="${esc(s.url)}" target="_blank">${esc(s.url)}</a>, linked as ${esc(s.user?.name || '')} (${esc(s.user?.username || '')}). Accounts, organizations, people, schedules and dashboards come from the website, and changes go both ways.</div>
      <small class="muted">${s.online ? `Last synced ${ago(s.lastSync)}.` : 'No internet? The event carries on from this computer\'s copy, and changes are sent when it\'s back.'}
        ${s.pending ? ` <b>${s.pending} change${s.pending > 1 ? 's' : ''} waiting to be sent.</b>` : ''}
        Organizations here: ${s.orgs.length ? s.orgs.map((o) => esc(o.name)).join(', ') : 'none yet'} (the ones your account is an admin of).</small>
      ${s.error ? `<small class="over">${esc(s.error)}</small>` : ''}
      <small class="muted">People sign in with their website accounts. Manage accounts, invites and organizations on the website.</small>
      <div class="row-btns"><a class="btn small" href="${esc(s.url)}" target="_blank">Open the website</a><button class="btn small" type="button" data-station-unlink ${stationBusy ? 'disabled' : ''}>Unlink this computer…</button></div>`;
  }
  return `<div class="off-head"><b>Website</b> <span class="chip">Not linked</span></div>
    <div class="small muted">Using the dashboard website (e.g. <span class="mono">wavs-dashboard.onrender.com</span>)? Link this computer to it as a <b>base station</b>: one account and the same organizations everywhere. This computer still runs the gear and the screens at the event, and keeps going without internet.</div>
    <details class="off-own"><summary>Link to your website</summary>
      <form class="form" id="station-form">
        <label class="f"><span>Website address</span><input type="text" name="url" placeholder="https://wavs-dashboard.onrender.com" required autocapitalize="off" spellcheck="false"></label>
        <div class="f-row">
          <label class="f"><span>Your website email</span><input type="email" name="username" required autocomplete="username"></label>
          <label class="f"><span>Password</span><input type="password" name="password" required autocomplete="current-password"></label>
        </div>
        <label class="f"><span>Name for this computer</span><input type="text" name="name" maxlength="60" placeholder="e.g. Jon's MacBook"></label>
        ${station.orgs.length ? `<div class="f"><span>Bring this computer's setup to the website</span>
          ${station.orgs.map((o) => `<label class="cb"><input type="checkbox" name="upload" value="${esc(o.id)}"> Upload <b>${esc(o.name)}</b> (people, photos, dashboards, schedules, gear)</label>`).join('')}
          <small class="muted">Tick the ones that aren't on the website yet; each arrives as a new organization you're the admin of. Already there? Leave it unticked to avoid a duplicate. Accounts aren't uploaded: your team signs in with website accounts.</small></div>` : ''}
        <div class="row-btns"><button class="btn small primary" ${stationBusy ? 'disabled' : ''}>${stationBusy || 'Link this computer'}</button></div>
        <small class="muted">This computer's own setup stays here, untouched; unlinking goes back to it.</small>
      </form></details>`;
}

function redrawStation() {
  const el = document.getElementById('station-block');
  if (el) el.innerHTML = stationBlock();
}

comp.addEventListener('submit', async (e) => {
  if (e.target.id !== 'station-form') return;
  e.preventDefault();
  const f = new FormData(e.target);
  const body = { url: f.get('url'), username: f.get('username'), password: f.get('password'), name: f.get('name'), upload: f.getAll('upload') };
  stationBusy = body.upload.length ? 'Linking and uploading…' : 'Linking…';
  redrawStation();
  try {
    const r = await api('POST', '/api/station/link', body);
    stationBusy = '';
    const up = r.imported?.length ? ` Uploaded ${r.imported.map((i) => i.name).join(', ')}.` : '';
    await afterSwitch(r, `Linked to the website as ${r.user.name}.${up}`);
  } catch (err) { stationBusy = ''; toast(err.message, true); redrawStation(); }
});
comp.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-station-unlink]')) return;
  if (!await confirmBox('Unlink this computer from the website? It goes back to its own setup and accounts from before it was linked. The website keeps everything. (The dashboard restarts.)', { title: 'Unlink', ok: 'Unlink', danger: true })) return;
  stationBusy = 'Unlinking…';
  redrawStation();
  try { await afterSwitch(await api('DELETE', '/api/station'), 'Unlinked.'); } catch (err) { stationBusy = ''; toast(err.message, true); redrawStation(); }
});

// ---- where everything is saved: this computer, or a cloud database (MongoDB Atlas)
let db = null;
let dbTest = null; // { uri, result } after "Test"
let dbBusy = '';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const copiedText = (c) => `Copied ${plural(c.docs, 'document', 'documents')} and ${plural(c.files, 'photo or logo', 'photos and logos')}`;

function cloudBlock() {
  if (!db) return '';
  const cloud = db.kind === 'mongodb';
  const chip = cloud
    ? `<span class="chip ${db.offline || db.error ? 'bad' : 'good'}">${db.offline ? 'Offline: using the copy here' : db.error ? 'Problem' : 'Cloud database'}</span>`
    : '<span class="chip">This computer</span>';
  const where = cloud
    ? `<div>Saved in MongoDB at <span class="mono">${esc(db.where)}</span> (database <span class="mono">${esc(db.db)}</span>). This computer keeps a copy, so a service still runs if the internet drops; changes made meanwhile are sent when it's back.${db.pending ? ` <b>${db.pending} change${db.pending > 1 ? 's' : ''} waiting to be sent.</b>` : ''}</div>`
    : '<div class="small muted">People, photos, dashboards, schedules, comms and accounts are saved in this computer\'s data folder. Connect a cloud database to keep them online instead: any host computer (and the website, coming next) can then use the same setup, and nothing is lost if this computer dies.</div>';
  const t = dbTest?.result;
  const tested = t ? `<div class="test-result ok small">✓ Connected to <span class="mono">${esc(t.host)}</span> (database <span class="mono">${esc(t.db)}</span>).
      ${t.orgs.length ? `It already holds: <b>${t.orgs.map(esc).join(', ')}</b>.` : t.empty ? 'It\'s empty.' : 'It has data, but no organizations.'}</div>
    <div class="row-btns">
      <button class="btn small primary" type="button" data-db-switch="upload" ${dbBusy ? 'disabled' : ''}>Move this computer's setup there</button>
      ${t.orgs.length ? `<button class="btn small" type="button" data-db-switch="use" ${dbBusy ? 'disabled' : ''}>Use what's there instead</button>` : ''}
    </div>` : '';
  // Switched, but this copy was started from Terminal and hasn't restarted yet.
  const pending = db.configured !== cloud && !db.problem && !db.fromEnv
    ? `<small class="warn-text">Restart the dashboard to finish: ${db.configured ? 'it starts using the cloud database' : 'it goes back to this computer\'s folder'} then. Until then, changes go to the old place.</small>` : '';
  return `<div class="off-head"><b>Where everything is saved</b> ${chip}</div>
    ${where}${pending}
    ${db.problem ? `<small class="over">${esc(db.problem)}</small>` : db.error && !db.offline ? `<small class="over">${esc(db.error)}</small>` : ''}
    ${db.fromEnv ? '<small class="muted">Set by <span class="mono">MONGODB_URI</span> on this computer; change it there.</small>'
      : cloud && !db.configured ? ''
      : db.configured ? `<div class="row-btns"><button class="btn small" type="button" data-db-off ${dbBusy ? 'disabled' : ''}>Stop using the cloud database…</button></div>`
      : `<details class="off-own" ${dbTest ? 'open' : ''}><summary>Connect a cloud database (MongoDB Atlas, free)</summary>
      <form class="form" id="db-form">
        <ol class="small muted db-steps">
          <li>Make a free account at <a href="https://www.mongodb.com/cloud/atlas/register" target="_blank" rel="noopener">mongodb.com/atlas</a> and create a <b>free cluster</b>.</li>
          <li><b>Database Access</b>: add a database user with a password.</li>
          <li><b>Network Access</b>: add <span class="mono">0.0.0.0/0</span> (anywhere), or this building's internet address.</li>
          <li><b>Connect → Drivers</b>: copy the connection string and put your password in it.</li>
        </ol>
        <label class="f"><span>Connection string</span><input type="password" name="uri" value="${esc(dbTest?.uri || '')}" placeholder="mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/" autocomplete="off" spellcheck="false"></label>
        <div class="row-btns"><button class="btn small" ${dbBusy ? 'disabled' : ''}>${dbBusy === 'test' ? 'Testing…' : 'Test'}</button></div>
        ${tested}
        ${dbBusy && dbBusy !== 'test' ? `<small class="muted">${esc(dbBusy)}</small>` : ''}
        <small class="muted">Only the owner can change this. The connection string is saved on this computer only.</small>
      </form></details>`}`;
}

function redrawCloud() {
  const el = document.getElementById('cloud-db');
  if (el) el.innerHTML = cloudBlock();
}

/** The dashboard restarts with the new storage: wait for it, then reload. */
async function afterSwitch(r, what) {
  if (!r.restarting) {
    dbBusy = '';
    await confirmBox(`${what} Restart the dashboard to finish: close Terminal and start it again (or restart this computer).`, { title: 'Almost done', ok: 'OK', danger: false });
    drawComputer();
    return;
  }
  store.holdReload = true;
  dbBusy = 'Restarting…';
  redrawCloud();
  await new Promise((r2) => setTimeout(r2, 2500));
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch('/api/auth/status', { cache: 'no-store' })).ok) { location.reload(); return; } } catch { /* still restarting */ }
    await new Promise((r2) => setTimeout(r2, 1000));
  }
  toast('It is taking longer than expected. Reload this page in a minute.', true);
}

comp.addEventListener('submit', async (e) => {
  if (e.target.id !== 'db-form') return;
  e.preventDefault();
  const uri = new FormData(e.target).get('uri').trim();
  if (!uri) return toast('Paste the connection string first', true);
  dbBusy = 'test';
  dbTest = { uri, result: null };
  redrawCloud();
  try { dbTest.result = await api('POST', '/api/system/database/test', { uri }); } catch (err) { toast(err.message, true); }
  dbBusy = '';
  redrawCloud();
});
comp.addEventListener('click', async (e) => {
  const sw = e.target.closest('[data-db-switch]');
  if (sw && dbTest?.result) {
    const t = dbTest.result;
    const up = sw.dataset.dbSwitch === 'upload';
    const msg = up
      ? `Copy ${t.here.length ? t.here.join(', ') : 'this computer\'s setup'} (people, photos, dashboards, schedules, comms and accounts) to the cloud database and save there from now on?${t.orgs.length || !t.empty ? `\n\nWhat's in that database now${t.orgs.length ? ` (${t.orgs.join(', ')})` : ''} is replaced.` : ''}\n\nThe dashboard restarts (about 10 seconds). Avoid doing this during a live event.`
      : `Use the setup that's in the cloud database (${t.orgs.join(', ')}) from now on? This computer's own setup stays in its folder, unused.\n\nThe dashboard restarts (about 10 seconds).`;
    if (!await confirmBox(msg, { title: up ? 'Move to the cloud database' : 'Use the cloud database', ok: up ? 'Move it' : 'Use it', danger: !up || t.orgs.length > 0 })) return;
    dbBusy = up ? 'Copying everything to the cloud database…' : 'Switching…';
    redrawCloud();
    try {
      const r = await api('POST', '/api/system/database', { uri: dbTest.uri, mode: up ? 'upload' : 'use' });
      dbTest = null;
      await afterSwitch(r, up ? `${copiedText(r.copied)}.` : 'Switched to the cloud database.');
    } catch (err) { dbBusy = ''; toast(err.message, true); redrawCloud(); }
    return;
  }
  if (e.target.closest('[data-db-off]')) {
    const r = await ask({
      title: 'Stop using the cloud database',
      message: 'This computer goes back to saving everything in its own folder. The cloud database keeps its copy.',
      fields: [{ name: 'copy', label: 'This computer starts with', type: 'select', value: 'yes', options: [['yes', 'A copy of the cloud database as it is now (recommended)'], ['no', 'What it had before it was connected']] }],
      ok: 'Stop using it',
      danger: true,
    });
    if (!r) return;
    dbBusy = 'Switching…';
    redrawCloud();
    try {
      const out = await api('DELETE', '/api/system/database', { copyBack: r.copy === 'yes' });
      await afterSwitch(out, out.copied ? `${copiedText(out.copied)} to this computer.` : 'Back to this computer\'s own folder.');
    } catch (err) { dbBusy = ''; toast(err.message, true); redrawCloud(); }
  }
});

// ---- use from anywhere (mobile data): the Cloudflare link
let remote = null;
let remoteEdit = false;
async function loadRemote() {
  try { remote = await api('GET', '/api/remote'); } catch { remote = null; }
  const el = document.getElementById('offsite');
  if (el && !remoteEdit) el.innerHTML = offsiteBlock();
}
setInterval(() => { if (remote?.enabled && remote.status !== 'on') loadRemote(); }, 3000);

function offsiteBlock() {
  if (!remote) return '<small class="muted">Loading…</small>';
  const st = { off: 'Off', installing: 'Setting up (first time only)…', starting: 'Connecting…', on: 'On', error: 'Problem' }[remote.status] || remote.status;
  const named = remote.mode === 'named';
  return `<div class="off-head"><b>Use from anywhere</b> <span class="chip ${remote.status === 'on' ? 'good' : remote.status === 'error' ? 'bad' : ''}">${remote.enabled ? esc(st) : 'Off'}</span>
      <button class="btn small ${remote.enabled ? '' : 'primary'}" type="button" data-off="${remote.enabled ? 'off' : 'on'}">${remote.enabled ? 'Turn off' : 'Turn on'}</button></div>
    <small class="muted">Phones and computers on <b>any</b> network (mobile data, a hotspot, home Wi-Fi) can open the dashboard and comms through a secure Cloudflare link. Everyone must sign in with their account. Video feeds from this building's network (capture cards, local streams) only show here.</small>
    ${!remote.accounts ? '<small class="warn-text">Create accounts first (above): off-site, everyone signs in. Until then only the comms page works off-site.</small>' : ''}
    ${remote.status === 'error' ? `<small class="over">${esc(remote.error || '')}</small>` : ''}
    ${remote.url ? `<div class="off-link"><img class="cc-qr" src="/api/comms/qr.svg?url=${encodeURIComponent(remote.url)}" alt="QR code for the off-site address">
        <div><a class="mono cc-url" href="${esc(remote.url)}" target="_blank">${esc(remote.url)}</a>
        <div class="row-btns"><button class="btn small" type="button" data-copy-off="${esc(remote.url)}">Copy</button></div>
        ${named ? '' : '<small class="muted">This free address changes whenever this computer restarts. For an address that never changes, use your own below.</small>'}</div></div>` : ''}
    <details class="off-own" ${named ? 'open' : ''}><summary>${named ? 'Your own address' : 'Use your own address (never changes)'}</summary>
      <form class="form" id="off-form">
        <small class="muted">Needs a domain on a free Cloudflare account (e.g. <b>dashboard.yourchurch.org</b>).
          In Cloudflare: <b>Zero Trust → Networks → Tunnels → Create a tunnel</b> (Cloudflared), copy its <b>token</b>, then add a <b>public hostname</b> pointing to <span class="mono">http://localhost:${esc(String(remote.port || 8090))}</span>.</small>
        <label class="f"><span>Address</span><input type="text" name="hostname" value="${esc(remote.hostname || '')}" placeholder="dashboard.yourchurch.org"></label>
        <label class="f"><span>Tunnel token</span><input type="password" name="token" placeholder="${remote.hasToken ? '•••••••• (saved)' : 'eyJh…'}" autocomplete="off"></label>
        <div class="row-btns"><button class="btn small primary">Use my address</button>${named ? '<button class="btn small" type="button" data-off-quick>Switch back to the free address</button>' : ''}</div>
      </form></details>`;
}

comp.addEventListener('focusin', (e) => { if (e.target.closest('#off-form')) remoteEdit = true; });
comp.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-off],[data-copy-off],[data-off-quick]');
  if (!t) return;
  try {
    if (t.dataset.off) {
      if (t.dataset.off === 'on' && !await confirmBox('Turn on access from anywhere?\n\nThe dashboard gets a secure web address that works on mobile data. Everyone must sign in with their account.')) return;
      await api('POST', '/api/comms/remote', { on: t.dataset.off === 'on' });
    }
    if (t.dataset.copyOff) { try { await navigator.clipboard.writeText(t.dataset.copyOff); toast('Copied'); } catch { await askText('Copy this address', t.dataset.copyOff); } }
    if (t.hasAttribute('data-off-quick')) await api('POST', '/api/comms/remote', { mode: 'quick' });
  } catch (err) { toast(err.message, true); }
  remoteEdit = false;
  loadRemote();
});
comp.addEventListener('submit', async (e) => {
  if (e.target.id !== 'off-form') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const f = e.target.elements;
  try {
    await api('POST', '/api/comms/remote', { mode: 'named', hostname: f.hostname.value, token: f.token.value, on: true });
    toast('Connecting to your address…');
  } catch (err) { toast(err.message, true); }
  remoteEdit = false;
  loadRemote();
}, true);

function updText() {
  if (!upd) return '';
  if (upd.error) return `<span class="over">${esc(upd.error)}</span>`;
  if (upd.busy) return esc(upd.busy);
  if (!upd.behind) return '<span class="ok">✓ You have the latest version.</span>';
  return `<b>What's new:</b><ul class="upd-list">${upd.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    ${sys.service.running ? '' : '<span class="muted">After updating, restart the dashboard (in Terminal: Control + C, then npm start).</span>'}`;
}

comp.addEventListener('change', async (e) => {
  if (e.target.id !== 'auto-upd') return;
  try {
    autoUpd = await api('PUT', '/api/system/updates', { auto: e.target.checked });
    toast(autoUpd.auto ? 'Updates install by themselves while no service is live' : 'Automatic updates off. The Home page says when one is ready.');
  } catch (err) { toast(err.message, true); }
});

comp.addEventListener('submit', async (e) => {
  if (e.target.id !== 'name-form') return;
  e.preventDefault();
  try {
    const r = await api('PUT', '/api/system/name', { name: e.target.elements.name.value });
    toast(r.conflict ? `Saved, but another device already uses ${r.name}.local` : `This computer is now http://${r.name}.local`, Boolean(r.conflict));
    drawComputer();
  } catch (err) { toast(err.message, true); }
});

comp.addEventListener('click', async (e) => {
  if (e.target.id === 'check-upd') {
    upd = { busy: 'Checking…' };
    drawComputer();
    try { upd = await api('POST', '/api/system/check'); } catch (err) { upd = { error: err.message }; }
    drawComputer();
  }
  if (e.target.id === 'do-upd') {
    const before = upd;
    const ok = await installUpdate((t) => { upd = { ...before, busy: t }; const out = document.getElementById('upd-out'); if (out) out.textContent = t; }, { live: Boolean(autoUpd?.waitingFor) });
    if (!store.holdReload) { upd = ok ? { behind: 0, changes: [] } : before; drawComputer(); }
  }
});
if (!cfg.hosted) { drawComputer(); loadRemote(); }

// ---------------------------------------------------------------- the website: sign-ups (site owner)
async function drawSite() {
  const body = document.getElementById('site-body');
  let d;
  try { d = await api('GET', '/api/site'); } catch (err) { body.innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
  const link = `${location.origin}/signup`;
  body.innerHTML = `
    <label class="f"><span>Who can create an account</span><select id="site-signups">
      <option value="code" ${d.signups === 'code' ? 'selected' : ''}>People with the beta code</option>
      <option value="open" ${d.signups === 'open' ? 'selected' : ''}>Anyone</option>
      <option value="closed" ${d.signups === 'closed' ? 'selected' : ''}>Nobody (invite links to a team still work)</option></select></label>
    <div class="site-share">
      <div><small class="muted">Sign-up page</small><div><a class="mono" href="${esc(link)}" target="_blank">${esc(link)}</a></div></div>
      ${d.signups === 'code' ? `<div><small class="muted">Beta code</small><div class="mono site-code">${esc(d.code)}</div></div>` : ''}
    </div>
    <div class="row-btns"><button class="btn small" type="button" data-site-copy>Copy invitation</button>${d.signups === 'code' ? '<button class="btn small" type="button" data-site-renew>New code</button>' : ''}</div>
    <small class="muted">Each new account gets its own organization. ${d.accounts} account${d.accounts === 1 ? '' : 's'}, ${d.orgs.length} organization${d.orgs.length === 1 ? '' : 's'}.</small>
    ${d.orgs.length ? `<details><summary class="small">Organizations</summary><ul class="site-orgs small">${d.orgs.map((o) => `<li>${esc(o.name)} <span class="muted">· ${o.people} on the team${o.running ? ' · open now' : ''}</span></li>`).join('')}</ul></details>` : ''}`;
  body.dataset.invite = `You're invited to try WAVS Dashboard. Create your account at ${link}${d.signups === 'code' ? ` with the beta code ${d.code}` : ''}.`;
}
// The website: base stations (laptops at events) linked with this account.
async function drawStations() {
  const el = document.getElementById('stations-body');
  let d;
  try { d = await api('GET', '/api/stations'); } catch (err) { el.innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
  el.innerHTML = `<p class="small muted">A <b>base station</b> is a computer at an event (e.g. your laptop) that runs the gear and the screens in the room, and works without internet. Link one from its own Settings → This computer → Website, with your website account.</p>
    ${d.stations.length ? `<div class="org-list">${d.stations.map((s) => `<div class="org-row"><span class="org-dot" style="background:${s.online ? 'var(--good)' : 'var(--line)'}"></span><b>${esc(s.name)}</b>
      <span class="chip ${s.online ? 'good' : ''}">${s.online ? 'Connected' : `Last seen ${esc(ago(s.lastSeen))}`}</span>
      <button class="btn small danger" data-st-del="${esc(s.id)}">Remove</button></div>`).join('')}</div>` : '<p class="muted small">None linked yet.</p>'}`;
}
if (cfg.hosted) {
  document.getElementById('stations').classList.remove('hidden');
  drawStations();
  setInterval(drawStations, 15000);
  document.getElementById('stations-body').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-st-del]');
    if (!b || !await confirmBox('Remove this base station? It stops syncing right away and keeps working only from its own copy until it\'s linked again.', { ok: 'Remove', danger: true })) return;
    try { await api('DELETE', `/api/stations/${encodeURIComponent(b.dataset.stDel)}`); drawStations(); } catch (err) { toast(err.message, true); }
  });
}

if (cfg.hosted && cfg.site?.owner) {
  document.getElementById('site').classList.remove('hidden');
  drawSite();
  const body = document.getElementById('site-body');
  body.addEventListener('change', async (e) => {
    if (e.target.id !== 'site-signups') return;
    try { await api('PUT', '/api/site', { signups: e.target.value }); toast('Saved'); } catch (err) { toast(err.message, true); }
    drawSite();
  });
  body.addEventListener('click', async (e) => {
    if (e.target.closest('[data-site-copy]')) {
      try { await navigator.clipboard.writeText(body.dataset.invite); toast('Copied. Paste it into a message to your testers.'); } catch { await askText('Copy this', body.dataset.invite); }
    }
    if (e.target.closest('[data-site-renew]') && await confirmBox('Make a new beta code? The old one stops working (accounts already made keep working).', { ok: 'New code', danger: false })) {
      try { await api('PUT', '/api/site', { newCode: true }); } catch (err) { toast(err.message, true); }
      drawSite();
    }
  });
}

// ---------------------------------------------------------------- move to another computer
const move = document.getElementById('move-body');
let imp = null; // { token, orgs, needsPassword, password, result }

function drawMove() {
  const mine = cfg.orgs.filter((o) => !cfg.auth?.enabled || cfg.auth.user?.owner || cfg.auth.user?.roles?.[o.id] === 'admin');
  move.innerHTML = `
    <p class="muted small">Host on a different computer (for example the church's computer instead of your Mac): download a backup here, then import it on the other computer in <b>Settings → Move to another computer</b>. It includes gear, people and photos, dashboards, plans, comms, branding and the accounts that can use them. Several computers can host at the same time, each with its own organizations and name.</p>
    <div class="move-cols">
      <form class="form" id="export-form">
        <b>1. Download a backup</b>
        <div class="move-orgs">${mine.map((o) => `<label class="cb"><input type="checkbox" name="org" value="${esc(o.id)}" ${o.id === cfg.orgId ? 'checked' : ''}> ${esc(o.name)}</label>`).join('')}</div>
        <label class="f"><span>Protect it with a password (recommended)</span><input type="password" name="password" autocomplete="new-password" placeholder="Leave empty for no password"></label>
        <small class="muted">The file holds your Planning Center key and everyone's (scrambled) passwords. Keep it private.</small>
        <div class="row-btns"><button class="btn primary">Download backup</button></div>
      </form>
      <form class="form" id="import-form">
        <b>2. Import on this computer</b>
        ${!imp ? `<label class="btn"><input type="file" id="import-file" accept=".wavsbackup,application/octet-stream" hidden>Choose backup file…</label>`
          : imp.result ? importResult()
          : imp.needsPassword ? `<label class="f"><span>This backup has a password</span><input type="password" id="import-pw" autocomplete="off"></label>
              ${imp.error ? `<small class="over">${esc(imp.error)}</small>` : ''}
              <div class="row-btns"><button class="btn primary" type="button" id="import-unlock">Open</button><button class="btn" type="button" id="import-cancel">Cancel</button></div>`
          : `<div class="move-orgs">${imp.orgs.map((o) => `<div class="move-org"><b>${esc(o.name)}</b> <small class="muted">${o.files} files</small>
                <select data-choice="${esc(o.id)}">${o.exists
                  ? `<option value="replace">Replace the one on this computer</option><option value="new">Add as a separate copy</option><option value="skip">Skip</option>`
                  : '<option value="new">Add</option><option value="skip">Skip</option>'}</select></div>`).join('')}</div>
              <small class="muted">Backup from ${new Date(imp.createdAt).toLocaleString()} · ${imp.users} account${imp.users === 1 ? '' : 's'}. Accounts that already exist here keep their password here.</small>
              <div class="row-btns"><button class="btn primary" type="button" id="import-go">Import</button><button class="btn" type="button" id="import-cancel">Cancel</button></div>`}
      </form>
    </div>`;
}

function importResult() {
  const r = imp.result;
  return `<div class="ok"><b>✓ Imported</b></div><ul class="small">${r.imported.map((o) => `<li>${esc(o.name)} (${o.mode === 'replace' ? 'replaced' : 'added'})</li>`).join('')}
      <li>${r.users.added} account${r.users.added === 1 ? '' : 's'} added, ${r.users.updated} updated</li></ul>
    <p class="small muted">Switch to it with the organization menu at the top left. The gear's IP addresses came along; if this computer is at a different venue, check the <b>Gear</b> page.</p>
    ${r.signInNeeded ? '<a class="btn primary" href="/login">Sign in with your account</a>' : '<button class="btn" type="button" id="import-cancel">Done</button>'}`;
}

move.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id !== 'export-form') return;
  const f = e.target;
  const ids = [...f.querySelectorAll('[name=org]:checked')].map((x) => x.value);
  if (!ids.length) return toast('Pick at least one organization', true);
  try {
    const res = await apiFetch('/api/backup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orgs: ids, password: f.elements.password.value }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Backup failed');
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'WAVS backup.wavsbackup';
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Backup downloaded');
  } catch (err) { toast(err.message, true); }
});

async function inspect(file, password = '') {
  const res = await apiFetch('/api/backup/inspect', { method: 'POST', headers: { 'content-type': 'application/octet-stream', ...(password ? { 'x-backup-password': password } : {}) }, body: file });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || 'Could not read that file');
  return d;
}

move.addEventListener('change', async (e) => {
  if (e.target.id !== 'import-file' || !e.target.files[0]) return;
  const file = e.target.files[0];
  try { imp = { ...(await inspect(file)), file }; } catch (err) { toast(err.message, true); imp = null; }
  drawMove();
});
move.addEventListener('click', async (e) => {
  if (e.target.id === 'import-cancel') { imp = null; drawMove(); }
  if (e.target.id === 'import-unlock') {
    const pw = document.getElementById('import-pw').value;
    try { imp = { ...(await inspect(imp.file, pw)), file: imp.file, password: pw }; } catch (err) { toast(err.message, true); }
    drawMove();
  }
  if (e.target.id === 'import-go') {
    const choices = Object.fromEntries([...move.querySelectorAll('[data-choice]')].map((s) => [s.dataset.choice, s.value]));
    if (Object.values(choices).includes('replace') && !await confirmBox('Replace the organization on this computer with the one in the backup? Its current gear, people and dashboards here are overwritten.')) return;
    store.holdReload = true;
    try {
      imp.result = await api('POST', '/api/backup/import', { token: imp.token, password: imp.password || '', choices });
    } catch (err) { toast(err.message, true); }
    drawMove();
  }
});
drawMove();
