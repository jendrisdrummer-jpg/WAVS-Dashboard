// Shared client: live connection, state, helpers and reusable bits of UI.

export const store = {
  config: null,
  state: { receivers: {}, mics: {}, propresenter: {}, switchers: {}, streams: {} },
  streams: { comments: [], pinned: null, history: [], peak: 0 },
  slots: [],
  greenroom: { service: {}, people: [], assignments: {} },
  service: { plan: null, current: null, actuals: {}, upcoming: [], pco: {} },
  board: { notes: {}, checklists: {} },
  dashboards: [],
  schedule: { services: [], events: [], templates: [], liveId: null, nextId: null, auto: true },
  comms: { engine: false, channels: [], members: [] },
  alerts: [],
  connected: false,
  ready: false,
};

const renderers = new Set();
const meterListeners = new Set();
let scheduled = false;

/** Register a render function. Called (batched per animation frame) whenever state changes. */
export function onRender(fn) {
  renderers.add(fn);
  // A page that registers after loading more data still draws now, even when nothing live is
  // coming in (e.g. on the website with no gear connected).
  if (store.ready) requestRender();
}
export function onMeters(fn) { meterListeners.add(fn); }

export function requestRender() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    for (const fn of renderers) fn(store);
  });
}

export async function start({ page }) {
  const res = await fetch('/api/config');
  if (res.status === 401) { location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); await new Promise(() => {}); }
  store.config = await res.json();
  // Website, signed in, not on any organization's team yet: start one.
  if (store.config.noOrg) { await firstOrg(); await new Promise(() => {}); }
  // Pages for a higher role than this account has: back to Home (the server enforces it anyway).
  const need = PAGE_ROLE[page];
  if (need && !can(need)) {
    location.replace(store.config.auth?.user ? '/' : `/login?next=${encodeURIComponent(location.pathname)}`);
    await new Promise(() => {});
  }
  // A new organization goes through the setup wizard first (only admins can run it). Not TVs and
  // kiosk screens: they keep showing their dashboard (and stay in kiosk mode).
  const kiosk = new URLSearchParams(location.search).get('kiosk') === '1' || location.pathname.startsWith('/tv/');
  if (!store.config.setupComplete && can('admin') && !['welcome', 'settings', 'gear'].includes(page) && !kiosk) {
    location.replace('/welcome');
    await new Promise(() => {});
  }
  applyTheme(store.config);
  // ?kiosk=1 (and TV links, /tv/...) hide the header (TVs, confidence monitors); alerts stay visible.
  if (kiosk) document.body.classList.add('kiosk');
  renderHeader(page);
  watchFaces();
  connect();
  setInterval(tickClock, 1000);
  tickClock();
  // Wait for the first snapshot so pages can build from real data.
  await new Promise((resolve) => {
    const check = () => (store.ready ? resolve() : setTimeout(check, 50));
    check();
  });
  setTimeout(requestRender); // pages register their renderers right after start() resolves
}

async function firstOrg() {
  document.body.innerHTML = '<main class="auth-page"></main>';
  if (store.config.station) {
    // A base station shows the website's organizations once it has reached the website.
    document.body.innerHTML = `<main class="auth-page"><div class="auth-card"><h1>${store.config.station.online ? 'No organizations yet' : 'Connecting to the website…'}</h1>
      <p class="muted">${store.config.station.online
    ? `This account isn't an admin of any organization on <a href="${esc(store.config.station.url)}">${esc(store.config.station.url)}</a>. Create one there (or ask its admin), and it shows up here by itself.`
    : `This computer is a base station for ${esc(store.config.station.url)}. Its organizations appear once it connects (the first time needs internet).`}</p>
      <p class="small"><button class="btn small" id="unlink" type="button">Unlink this computer</button> <span class="muted">(back to its own setup)</span></p></div></main>`;
    document.getElementById('unlink').onclick = async () => {
      if (!await confirmBox('Unlink this computer from the website? It goes back to its own setup and accounts (the dashboard restarts).', { ok: 'Unlink', danger: true })) return;
      try { await api('DELETE', '/api/station'); toast('Unlinked. Restart the dashboard if it doesn\'t come back by itself.'); } catch (err) { toast(err.message, true); }
    };
    setTimeout(() => location.reload(), 15000);
    return;
  }
  for (;;) {
    const r = await ask({
      title: `Welcome${store.config.auth?.user ? `, ${store.config.auth.user.name}` : ''}`,
      message: "You're not on any organization's team yet. Create one for your church or company, or ask its admin for an invite link.",
      fields: [{ name: 'name', label: 'Organization name', placeholder: 'e.g. Grace Church', required: true, maxlength: 60 }],
      ok: 'Create',
    });
    if (!r) { await fetch('/api/auth/logout', { method: 'POST' }); location.replace('/login'); return; }
    try { await api('POST', '/api/orgs', { name: r.name }); location.replace('/welcome'); return; } catch (err) { toast(err.message, true); }
  }
}

function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { store.connected = true; requestRender(); };
  ws.onclose = () => {
    store.connected = false;
    requestRender();
    setTimeout(connect, 2000);
  };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    switch (msg.type) {
      case 'snapshot':
        // The dashboard restarted with a new version (e.g. after "Update now"): load it.
        if (store.boot && msg.boot && store.boot !== msg.boot && !store.holdReload) { location.reload(); return; }
        store.boot = msg.boot;
        Object.assign(store, {
          state: msg.state, slots: msg.slots, greenroom: msg.greenroom,
          service: msg.service, board: msg.board, dashboards: msg.dashboards, comms: msg.comms || store.comms, streams: msg.streams || store.streams, schedule: msg.schedule || store.schedule, ready: true,
        });
        setAlerts(msg.alerts);
        break;
      case 'reload': if (!store.holdReload) location.reload(); return; // organization switched or gear changed
      case 'station': if (store.config.station) store.config.station.online = msg.online; break; // base station: website reachable?
      case 'service': store.service = msg.service; break;
      case 'board': store.board = msg.board; break;
      case 'schedule': store.schedule = msg.schedule; break;
      case 'comms': store.comms = msg.comms; break;
      case 'stream-comments': store.streams.comments = [...store.streams.comments, ...msg.add].slice(-300); break;
      case 'stream-pin': store.streams.pinned = msg.pinned; break;
      case 'stream-hide': store.streams.comments = store.streams.comments.filter((c) => c.id !== msg.id); break;
      case 'stream-history': store.streams.history = msg.history; store.streams.peak = msg.peak; break;
      case 'dashboards': store.dashboards = msg.dashboards; break;
      case 'update':
        if (msg.data) store.state[msg.section][msg.id] = msg.data;
        else delete store.state[msg.section][msg.id];
        break;
      case 'greenroom': store.greenroom = msg.greenroom; break;
      case 'alerts': setAlerts(msg.alerts); break;
      case 'meters':
        for (const [id, v] of Object.entries(msg.meters)) Object.assign(store.state.mics[id] ||= {}, v);
        for (const fn of meterListeners) fn(msg.meters);
        return; // meters don't trigger a full render
    }
    requestRender();
  };
}

// ---------------------------------------------------------------- alerts + chime

const seenCritical = new Set();
/** Alerts that aren't snoozed (snoozed ones come back by themselves). */
export const activeAlerts = () => store.alerts.filter((a) => !a.snoozedUntil);

function setAlerts(alerts) {
  // Chime for new critical alerts, including ones coming back from a snooze.
  const active = alerts.filter((a) => !a.snoozedUntil);
  const fresh = active.filter((a) => a.level === 'critical' && !seenCritical.has(a.key));
  if (fresh.length && store.alerts !== undefined && store.config?.alerts?.sound && store.connected) chime();
  seenCritical.clear();
  active.filter((a) => a.level === 'critical').forEach((a) => seenCritical.add(a.key));
  store.alerts = alerts;
  const bar = document.querySelector('.alertbar');
  // Only touch the bar when it changes, so a Snooze button isn't replaced mid-tap.
  if (bar) setHTML(bar, alertChips(alerts));
}

/**
 * Alert chips with a 💤 button (snooze 10 minutes for every screen), plus one chip listing what's
 * snoozed (click to bring them back now). Used by the alert bar, Home and the alerts widget.
 */
export function alertChips(alerts = store.alerts, { empty = '' } = {}) {
  const canSnooze = can('crew') && !document.body.classList.contains('kiosk');
  const active = alerts.filter((a) => !a.snoozedUntil);
  const snoozed = alerts.filter((a) => a.snoozedUntil);
  const mins = (a) => Math.max(1, Math.ceil((new Date(a.snoozedUntil) - Date.now()) / 60000));
  const chips = active.map((a) => `<span class="alert ${a.level}">${esc(a.text)}${canSnooze ? `<button class="alert-snooze" data-snooze="${esc(a.key)}" title="Snooze 10 minutes on every screen (it comes back by itself)" >💤 Snooze</button>` : ''}</span>`);
  if (snoozed.length) {
    chips.push(`<button class="alert snoozed" ${canSnooze ? 'data-wake-all' : ''} title="${esc(snoozed.map((a) => `${a.text} (back in ${mins(a)} min)`).join('\n'))}${canSnooze ? '\nClick to bring them back now' : ''}">💤 ${snoozed.length} snoozed · back in ${Math.min(...snoozed.map(mins))} min</button>`);
  }
  return chips.join('') || empty;
}

// Keep "back in N min" current in the alert bar.
setInterval(() => { const bar = document.querySelector('.alertbar'); if (bar && store.alerts.some((a) => a.snoozedUntil)) setHTML(bar, alertChips(store.alerts)); }, 30000);

document.addEventListener('click', async (e) => {
  const s = e.target.closest('[data-snooze]');
  const w = e.target.closest('[data-wake-all]');
  if (!s && !w) return;
  e.preventDefault();
  try {
    if (s) { await api('POST', '/api/alerts/snooze', { key: s.dataset.snooze, minutes: 10 }); toast('Snoozed for 10 minutes on every screen'); }
    else for (const a of store.alerts.filter((x) => x.snoozedUntil)) await api('POST', '/api/alerts/snooze', { key: a.key, minutes: 0 });
  } catch (err) { toast(err.message, true); }
});

let audioCtx;
function chime() {
  try {
    audioCtx ||= new AudioContext();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + 0.5);
  } catch { /* audio blocked until the user interacts with the page */ }
}

// ---------------------------------------------------------------- header

function applyTheme(cfg) {
  const t = cfg.org?.theme || {};
  const root = document.documentElement.style;
  if (t.accent) root.setProperty('--accent', t.accent);
  if (t.background) root.setProperty('--bg', t.background);
  if (t.panel) root.setProperty('--panel', t.panel);
}

/** Small line icons (24px grid) for the menu and pages. */
export const ICONS = {
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M8 3v4"/><path d="M16 3v4"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  grid: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v4"/>',
  rf: '<path d="M4.9 19.1a10 10 0 0 1 0-14.2"/><path d="M19.1 4.9a10 10 0 0 1 0 14.2"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4"/><circle cx="12" cy="12" r="2"/>',
  plug: '<path d="M9 2v6"/><path d="M15 2v6"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v5"/>',
  list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  headset: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2" y="14" width="5" height="7" rx="2"/><rect x="17" y="14" width="5" height="7" rx="2"/><path d="M20 21a4 4 0 0 1-4 2h-3"/>',
  swap: '<path d="M7 4L3 8l4 4"/><path d="M3 8h14"/><path d="M17 20l4-4-4-4"/><path d="M21 16H7"/>',
};
export const icon = (name, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/** What the current account may do: 'crew' < 'producer' < 'admin'. Without accounts everyone is admin. */
const RANKS = { crew: 1, producer: 2, admin: 3 };
export function can(role) {
  const a = store.config?.auth;
  if (!a?.enabled) return true;
  return (RANKS[a.role] || 0) >= RANKS[role];
}
const PAGE_ROLE = { gear: 'admin', settings: 'admin', welcome: 'admin', admin: 'producer', schedule: 'producer', people: 'producer' };
// Comms control also opens for comms leads on their phones (checked by the comms server), so it's only hidden from the menu.
const NAV_ROLE = { ...PAGE_ROLE, comms: 'producer' };

export const NAV = [
  ['/', 'Home', 'home', 'home'],
  ['/dashboards', 'Dashboards', 'dash', 'grid'],
  ['/greenroom', 'Green Room', 'greenroom', 'mic'],
  ['/rf', 'RF', 'rf', 'rf'],
  ['/gear', 'Gear', 'gear', 'plug'],
  ['/schedule', 'Schedule', 'schedule', 'calendar'],
  ['/admin', 'Live service', 'admin', 'list'],
  ['/people', 'People', 'people', 'users'],
  ['/comms/control', 'Comms', 'comms', 'headset'],
  ['/settings', 'Settings', 'settings', 'settings'],
];

function renderHeader(page) {
  const cfg = store.config;
  const header = document.createElement('header');
  const badge = cfg.org.logo ? '<img src="/logo" alt="">' : `<span class="org-mark">${esc(initials(cfg.org.name))}</span>`;
  header.innerHTML = `
    <div class="topbar">
      <div class="org-wrap">
        <button class="org-btn" type="button" aria-haspopup="menu" aria-expanded="false" title="Organization: switch or add">
          ${badge}<span class="org-text"><b>${esc(cfg.org.name)}</b><small data-service></small></span><span class="caret">▾</span>
        </button>
        <div class="org-menu hidden" role="menu">
          <div class="org-menu-head">Organization</div>
          ${cfg.orgs.map((o) => `<button role="menuitem" data-org="${esc(o.id)}" class="${o.id === cfg.orgId ? 'cur' : ''}">
            <span class="org-dot" style="background:${esc(o.color)}"></span>${esc(o.name)}${o.id === cfg.orgId ? icon('check') : ''}</button>`).join('')}
          ${can('admin') || cfg.site?.canCreateOrg ? `<hr><button role="menuitem" data-org-add>${icon('plus')} Add organization</button>` : ''}
          ${can('admin') ? `<a role="menuitem" href="/settings">${icon('settings')} Organization settings</a>` : ''}
        </div>
      </div>
      <div data-slot class="slot"></div>
      <div class="spacer"></div>
      <div data-slot-right class="slot"></div>
      ${accountChip()}
      ${cfg.station ? `<a class="chip station-chip" data-station href="/settings#computer" title="This computer is a base station for ${esc(cfg.station.url)}"></a>` : ''}
      <span class="conn" data-conn>Offline</span>
      <span class="clock" data-clock></span>
    </div>
    <div class="alertbar" role="status" aria-live="polite"></div>`;
  document.body.prepend(header);
  renderRail(page);

  const btn = header.querySelector('.org-btn');
  const menu = header.querySelector('.org-menu');
  const toggle = (open) => { menu.classList.toggle('hidden', !open); btn.setAttribute('aria-expanded', String(open)); };
  btn.onclick = (e) => { e.stopPropagation(); toggle(menu.classList.contains('hidden')); };
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) toggle(false); });
  menu.addEventListener('click', async (e) => {
    const sw = e.target.closest('[data-org]');
    if (sw && sw.dataset.org !== cfg.orgId) {
      const name = cfg.orgs.find((o) => o.id === sw.dataset.org)?.name;
      // Website: only this browser switches. Host computer: every screen follows.
      if (!cfg.hosted && !await confirmBox(`Every screen will change to ${name}'s gear, people and dashboards.`, { title: `Switch to ${name}?`, ok: 'Switch', danger: false })) return;
      try { await api('POST', '/api/orgs/active', { id: sw.dataset.org }); if (cfg.hosted) location.replace('/'); } catch (err) { toast(err.message, true); }
    }
    if (e.target.closest('[data-org-add]')) {
      const name = await askText('Name', '', { title: 'New organization', ok: 'Add' });
      if (!name?.trim()) return;
      if (!cfg.hosted && !await confirmBox(`Every screen will change to ${name.trim()}, which starts with no gear or people and needs setting up. You can switch back from this menu.`, { title: `Add and switch to ${name.trim()}?`, ok: 'Add and switch', danger: false })) return;
      try { await api('POST', '/api/orgs', { name: name.trim() }); if (cfg.hosted) location.replace('/welcome'); } catch (err) { toast(err.message, true); }
    }
  });

  onRender(() => {
    const conn = header.querySelector('[data-conn]');
    conn.classList.toggle('ok', store.connected);
    conn.textContent = store.connected ? 'Connected' : 'Reconnecting…';
    const st = header.querySelector('[data-station]');
    if (st) {
      st.classList.toggle('good', cfg.station.online);
      st.textContent = cfg.station.online ? '☁ Synced' : '☁ Offline: working from this computer';
    }
    header.querySelector('[data-service]').textContent = store.greenroom.service?.name || cfg.org.serviceName || '';
  });
}

// Pages that stay on the phone's bottom bar; the rest are under "More".
const PHONE_MAIN = ['home', 'dash', 'greenroom', 'schedule'];

/**
 * Navigation: a slim icon rail down the left (☰ shows the names, remembered per browser).
 * On phones it's a bottom bar with the main pages and "More" for the rest.
 */
function renderRail(page) {
  const items = NAV.filter(([, , id]) => !NAV_ROLE[id] || can(NAV_ROLE[id]));
  const link = ([href, label, id, ic]) => `<a href="${href}" data-nav="${id}" class="${id === page ? 'active' : ''} ${PHONE_MAIN.includes(id) ? 'main' : ''}" title="${label}" aria-label="${label}">${icon(ic)}<span>${label}</span></a>`;
  const rail = document.createElement('nav');
  rail.className = 'rail';
  rail.setAttribute('aria-label', 'Pages');
  rail.innerHTML = `<button class="rail-toggle" type="button" title="Show page names" aria-label="Show page names">${icon('menu')}<span>Menu</span></button>
    ${items.map(link).join('')}
    <button class="rail-more" type="button" aria-label="More pages" aria-expanded="false">${icon('menu')}<span>More</span></button>`;
  document.body.prepend(rail);
  document.body.classList.add('has-rail');
  let open = false;
  try { open = localStorage.getItem('wavs-rail') === 'open'; } catch { /* storage unavailable */ }
  const setOpen = (v) => {
    open = v;
    document.body.classList.toggle('rail-open', v);
    rail.querySelector('.rail-toggle').title = v ? 'Hide page names' : 'Show page names';
    try { localStorage.setItem('wavs-rail', v ? 'open' : 'closed'); } catch { /* ignore */ }
    window.dispatchEvent(new Event('resize')); // dashboards re-fit their grid
  };
  setOpen(open);
  rail.querySelector('.rail-toggle').onclick = () => setOpen(!open);
  // Phone "More": shows every page above the bottom bar.
  const more = rail.querySelector('.rail-more');
  more.onclick = (e) => { e.stopPropagation(); const v = !rail.classList.contains('more-open'); rail.classList.toggle('more-open', v); more.setAttribute('aria-expanded', String(v)); };
  document.addEventListener('click', (e) => { if (!rail.contains(e.target)) rail.classList.remove('more-open'); });

  // Problem dots: Gear when something is offline, Green Room when a mic needs attention.
  const MIC_ALERT = /^(tx|batt|rf|int|mute):/;
  const worst = (list) => (list.some((a) => a.level === 'critical') ? 'critical' : list.length ? 'warning' : '');
  onRender(() => {
    const active = activeAlerts();
    const dots = {
      gear: worst(active.filter((a) => /^(rx|pp|sw|ftb):/.test(a.key))),
      greenroom: worst(active.filter((a) => MIC_ALERT.test(a.key))),
    };
    for (const a of rail.querySelectorAll('[data-nav]')) {
      const d = dots[a.dataset.nav] || '';
      if ((a.dataset.dot || '') !== d) { if (d) a.dataset.dot = d; else delete a.dataset.dot; }
    }
    // Phone "More" carries a dot when a page inside it has one.
    const hidden = [...rail.querySelectorAll('[data-nav]:not(.main)')].map((a) => a.dataset.dot).filter(Boolean);
    const md = hidden.includes('critical') ? 'critical' : hidden[0] || '';
    if (md) more.dataset.dot = md; else delete more.dataset.dot;
  });
}

function accountChip() {
  const a = store.config.auth;
  if (!a?.enabled) return '';
  if (!a.user) return `<a class="btn small acct-signin" href="/login?next=${encodeURIComponent(location.pathname)}">Sign in</a>`;
  return `<div class="acct-wrap"><button class="acct-btn" type="button" aria-haspopup="menu" title="${esc(a.user.name)}">
      <span class="acct-mark">${esc(initials(a.user.name))}</span><span class="acct-text"><b>${esc(a.user.name.split(' ')[0])}</b><small>${esc(a.role || 'no access')}</small></span></button>
    <div class="acct-menu hidden" role="menu">
      <div class="org-menu-head">${esc(a.user.username)}</div>
      ${can('admin') ? '<a role="menuitem" href="/settings#accounts">Accounts &amp; invites</a>' : ''}
      <button role="menuitem" data-acct="password">Change password</button>
      <button role="menuitem" data-acct="logout">Sign out</button>
    </div></div>`;
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('.acct-btn');
  const menu = document.querySelector('.acct-menu');
  if (!menu) return;
  if (btn) { menu.classList.toggle('hidden'); return; }
  if (!menu.contains(e.target)) { menu.classList.add('hidden'); return; }
  const act = e.target.closest('[data-acct]')?.dataset.acct;
  if (act === 'logout') {
    await fetch('/api/auth/logout', { method: 'POST' });
    location.href = '/login';
  }
  if (act === 'password') {
    const r = await ask({ title: 'Change password', ok: 'Change password', fields: [
      { name: 'current', label: 'Current password', type: 'password', required: true },
      { name: 'next', label: 'New password (at least 8 characters)', type: 'password', required: true },
    ] });
    if (!r) return;
    const { current, next } = r;
    try { await api('POST', '/api/auth/password', { current, next }); toast('Password changed'); } catch (err) { toast(err.message, true); }
  }
});

function tickClock() {
  const el = document.querySelector('[data-clock]');
  if (el) el.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// ---------------------------------------------------------------- helpers

/**
 * A random id. crypto.randomUUID() only exists on secure pages (https or localhost), and the
 * dashboard is usually opened as http://wavs.local or http://192.168…, so build one ourselves.
 */
export function uid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Titles kept with the first name ("Rev. James Wilson" → Rev. James), not shown as the name. */
const TITLES = /^(rev|reverend|pastor|ps|pr|dr|bishop|apostle|elder|deacon|minister|evangelist|prophet|prophetess|fr|father|sr|sister|br|bro|brother|mr|mrs|ms|miss|sir|lady|chaplain|overseer|cardinal)\.?$/i;

/** "Rev. James Wilson" → { title: 'Rev.', first: 'James', rest: 'Wilson' } (several titles allowed). */
export function splitName(name) {
  const words = String(name || '').split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < words.length - 1 && TITLES.test(words[i])) i++; // a lone "Rev." stays the name
  return { title: words.slice(0, i).join(' '), first: words[i] || '', rest: words.slice(i + 1).join(' ') };
}

export function initials(name) {
  const { first, rest } = splitName(name);
  return [first, rest.split(' ').pop()].filter(Boolean).map((w) => w[0].toUpperCase()).join('') || '?';
}

export function photoUrl(person) {
  return person?.photo ? `/uploads/${encodeURIComponent(person.photo)}` : null;
}

export function avatar(person, cls = 'avatar') {
  const url = photoUrl(person);
  return `<div class="${cls}"${faceAttr(person)} style="${url ? `background-image:url('${url}')` : ''}">${url ? '' : esc(person ? initials(person.name) : '—')}</div>`;
}

/**
 * Keep faces in frame: an element showing a person's photo as its background gets
 * data-face="x,y,s,ar" (from faces.js), and fitFace() places the photo for that element's shape.
 * glow: the element has a second background layer (the colour glow behind cut-out photos).
 */
export function faceAttr(person, { glow = false } = {}) {
  const f = person?.photo && person.face;
  if (!f || f.photo !== person.photo || f.none) return '';
  return ` data-face="${f.x},${f.y},${f.s},${f.ar}"${glow ? ' data-face-glow' : ''}`;
}

/**
 * Place the photo so the face sits well in this shape. Small circles and squares zoom in to head
 * and shoulders; square-ish and wide cards zoom in a little; tall strips keep the whole photo
 * (as before) and just make sure the face isn't cut off.
 */
export function fitFace(el) {
  const W = el.clientWidth;
  const H = el.clientHeight;
  const rest = el.hasAttribute('data-face-glow') ? ', cover' : '';
  const rest2 = rest ? ', center' : '';
  if (!W || !H || el.closest('.mv-fit-contain')) { el.style.backgroundSize = ''; el.style.backgroundPosition = ''; return; }
  const [x, y, s, ar] = el.dataset.face.split(',').map(Number);
  if (![x, y, s, ar].every(Number.isFinite) || !s || !ar) return;
  const cover = Math.max(H, W / ar); // photo height when it just fills the element
  const [faceH, faceY, maxZoom] = W / H < 0.7 ? [0, 0.3, 1] // tall strips
    : Math.max(W, H) < 160 ? [0.5, 0.47, 5] // avatars and small circles
      : [0.36, 0.42, 3]; // tiles and cards
  const h = faceH ? Math.min(Math.max(cover, (H * faceH) / s), cover * maxZoom) : cover;
  const w = h * ar;
  const left = Math.min(0, Math.max(W - w, W / 2 - x * w));
  const top = Math.min(0, Math.max(H - h, H * faceY - y * h));
  el.style.backgroundSize = `${w.toFixed(1)}px ${h.toFixed(1)}px${rest}`;
  el.style.backgroundPosition = `${left.toFixed(1)}px ${top.toFixed(1)}px${rest2}`;
}

let faceSizes = null;
function watchFaces() {
  faceSizes = new ResizeObserver((entries) => { for (const e of entries) fitFace(e.target); });
  const each = (node, fn) => {
    if (node.nodeType !== 1) return;
    if (node.hasAttribute('data-face')) fn(node);
    for (const el of node.querySelectorAll('[data-face]')) fn(el);
  };
  new MutationObserver((changes) => {
    for (const c of changes) {
      for (const n of c.removedNodes) each(n, (el) => faceSizes.unobserve(el));
      for (const n of c.addedNodes) each(n, (el) => faceSizes.observe(el));
    }
  }).observe(document.body, { childList: true, subtree: true });
  each(document.body, (el) => faceSizes.observe(el));
}

/** Everything about one mic slot: static config, live receiver data, assignment and person. */
export function micView(slot) {
  // A mic on a receiver that isn't connected (any brand): nothing to read, so it's never
  // "offline" or "no signal"; it just shows who has it.
  const mic = slot.manual ? { online: true, manual: true } : store.state.mics[slot.id] || {};
  const a = store.greenroom.assignments[slot.id] || null;
  const person = a ? store.greenroom.people.find((p) => p.id === a.personId) : null;
  const txOn = Boolean(mic.manual || mic.txType) || (mic.rfDbm != null && mic.rfDbm > -110);
  const alerting = activeAlerts().some((al) => al.key.endsWith(`:${slot.id}`) && al.level !== 'warning');
  return { slot, mic, a, person, txOn, alerting };
}

export const STATUS_LABEL = { assigned: 'Assigned', 'picked-up': 'Picked up', 'on-stage': 'On stage', returned: 'Returned' };
export const KIND_ICON = { handheld: '🎤', lav: '🔸', headset: '🎧', iem: '👂', instrument: '🎸' };

export function battLevel(m) {
  if (m.battBars == null && m.battMinutes == null && m.battPercent == null) return 'unknown';
  const t = store.config.alerts;
  // Same rule as the server (alerts.js): runtime wins over percent, percent over bars.
  if (m.battMinutes != null) return m.battMinutes <= t.batteryMinutes ? 'critical' : m.battMinutes <= t.batteryMinutes * 3 ? 'warning' : 'good';
  const bars = m.battPercent != null ? m.battPercent / 20 : m.battBars;
  return bars <= t.batteryBars ? 'critical' : bars <= 2 ? 'warning' : 'good';
}

export function battery(m, { showText = true } = {}) {
  const level = battLevel(m);
  const bars = m.battBars ?? (m.battPercent != null ? Math.ceil(m.battPercent / 20) : 0);
  let text = '—';
  if (m.battMinutes != null) text = m.battMinutes >= 60 ? `${Math.floor(m.battMinutes / 60)}h${String(m.battMinutes % 60).padStart(2, '0')}` : `${m.battMinutes}m`;
  else if (m.battPercent != null) text = `${m.battPercent}%`;
  else if (m.battBars != null) text = `${m.battBars}/5`;
  const label = level === 'unknown' ? 'Battery unknown' : `Battery ${text}`;
  return `<span class="batt ${level}" title="${label}" aria-label="${label}">
    <span class="cells">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= bars ? 'f' : ''}"></i>`).join('')}</span>
    ${showText ? `<span class="mono">${text}</span>` : ''}</span>`;
}

export const rfPct = (dbm) => (dbm == null ? 0 : Math.max(0, Math.min(100, ((dbm + 100) / 60) * 100)));
export const audioPct = (dbfs) => (dbfs == null ? 0 : Math.max(0, Math.min(100, ((dbfs + 60) / 60) * 100)));

/** Meter rows; they're updated in place by applyMeters() without re-rendering the card. */
export function meterRows(slot) {
  if (slot.manual) return '';
  return `<div class="row"><span class="k">RF</span><span class="bar rf" data-rf="${slot.id}"><i></i></span><span class="v mono" data-rfv="${slot.id}"></span></div>
    <div class="row"><span class="k">AF</span><span class="bar audio" data-af="${slot.id}"><i></i></span><span class="v mono" data-afv="${slot.id}"></span></div>`;
}

export function applyMeters(root = document) {
  const low = store.config.alerts.rfLowDbm;
  for (const el of root.querySelectorAll('[data-rf]')) {
    const m = store.state.mics[el.dataset.rf] || {};
    const on = Boolean(m.txType) || (m.rfDbm != null && m.rfDbm > -110);
    el.firstElementChild.style.width = `${on ? rfPct(m.rfDbm) : 0}%`;
    el.classList.toggle('low', on && m.rfDbm < low);
    const v = root.querySelector(`[data-rfv="${CSS.escape(el.dataset.rf)}"]`);
    if (v) v.textContent = on && m.rfDbm != null ? `${m.rfDbm}dBm` : '—';
  }
  for (const el of root.querySelectorAll('[data-af]')) {
    const m = store.state.mics[el.dataset.af] || {};
    const on = Boolean(m.txType) || (m.rfDbm != null && m.rfDbm > -110);
    const pct = on ? audioPct(m.audioDbfs) : 0;
    const bar = el.firstElementChild;
    bar.style.width = `${pct}%`;
    bar.style.backgroundSize = pct > 0 ? `${(100 / pct) * 100}% 100%` : '';
    const v = root.querySelector(`[data-afv="${CSS.escape(el.dataset.af)}"]`);
    if (v) v.textContent = on && m.audioDbfs != null ? `${m.audioDbfs}dB` : '—';
  }
}

// ---------------------------------------------------------------- API (with optional admin PIN)

/**
 * fetch() with the admin PIN (asks for it when needed) and the sign-in redirect. Resolves to the
 * raw response, for calls that don't send or get JSON (backup files).
 */
export async function apiFetch(url, { method = 'GET', headers = {}, body } = {}) {
  const pin = localStorage.getItem('wavs-pin');
  const res = await fetch(url, { method, headers: pin ? { ...headers, 'x-admin-pin': pin } : headers, body });
  if (res.status === 401 && store.config?.auth?.enabled) {
    location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
    await new Promise(() => {});
  }
  if (res.status === 401) {
    const entered = await askText('Admin PIN', '', { title: 'This needs the admin PIN', type: 'password' });
    if (entered == null) throw new Error('PIN required');
    localStorage.setItem('wavs-pin', entered);
    return apiFetch(url, { method, headers, body });
  }
  return res;
}

export async function api(method, url, body) {
  const json = body && !(body instanceof FormData);
  const res = await apiFetch(url, { method, headers: json ? { 'content-type': 'application/json' } : {}, body: json ? JSON.stringify(body) : body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// ---------------------------------------------------------------- in-page dialogs
// Instead of the browser's prompt() / confirm() boxes: styled, work well on phones and tablets,
// and can ask for several things at once.

/**
 * A small form. fields: [{ name, label, value, placeholder, type ('text' | 'password' | 'textarea'
 * | 'select'), options: [[value, label]], required }]. Resolves to { name: value } or null (cancelled).
 */
export function ask({ title, message = '', fields = [], ok = 'Save', danger = false } = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'dlg ask-dlg';
    const field = (f) => {
      const attrs = `name="${esc(f.name)}" ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}" ${f.maxlength ? `maxlength="${f.maxlength}"` : ''}`;
      const input = f.type === 'textarea' ? `<textarea ${attrs} rows="${f.rows || 4}">${esc(f.value ?? '')}</textarea>`
        : f.type === 'select' ? `<select ${attrs}>${(f.options || []).map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(f.value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
          : `<input type="${f.type || 'text'}" ${attrs} value="${esc(f.value ?? '')}" ${f.readonly ? 'readonly' : ''}>`;
      return `<label>${esc(f.label || '')}${input}</label>`;
    };
    dlg.innerHTML = `<form method="dialog">
      ${title ? `<h3>${esc(title)}</h3>` : ''}
      ${message ? `<p class="ask-msg">${esc(message)}</p>` : ''}
      ${fields.length ? `<div class="dlg-fields">${fields.map(field).join('')}</div>` : ''}
      <div class="ask-btns"><button type="button" value="cancel" class="btn">Cancel</button><button value="ok" class="btn ${danger ? 'danger-fill' : 'primary'}">${esc(ok)}</button></div>
    </form>`;
    document.body.append(dlg);
    const form = dlg.querySelector('form');
    let result = null;
    // Cancel isn't a submit button, so Enter in a field submits with OK (the form's first submit button).
    form.querySelector('[value=cancel]').onclick = () => dlg.close('cancel');
    form.addEventListener('submit', (e) => {
      if (e.submitter?.value !== 'ok') return;
      result = Object.fromEntries(fields.map((f) => [f.name, form.elements[f.name].value]));
    });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.showModal();
    const first = form.querySelector('input:not([readonly]), textarea, select');
    if (first) { first.focus(); first.select?.(); }
  });
}

/** Like prompt(): one text box; resolves to the text, or null if cancelled. */
export async function askText(label, value = '', { title = '', ok = 'OK', type = 'text' } = {}) {
  const r = await ask({ title, fields: [{ name: 'v', label, value, type }], ok });
  return r ? r.v : null;
}

/** Like confirm(): resolves true / false. danger: a red button for things that delete or end. */
export async function confirmBox(message, { title = '', ok, danger } = {}) {
  const verb = `${title} ${message}`.match(/\b(delete|remove|clear|stop|end|undo|sign \w+ out)\b/i)?.[1];
  const destructive = danger ?? Boolean(verb && !/^undo$/i.test(verb));
  const label = ok || (verb ? verb[0].toUpperCase() + verb.slice(1).toLowerCase() : 'OK');
  const r = await ask({ title, message, ok: label, danger: destructive });
  return Boolean(r);
}

/** Set innerHTML only when it changed (keeps focus, scroll and animations intact). */
export function setHTML(el, html) {
  if (el._html === html) return false;
  el._html = html;
  el.innerHTML = html;
  return true;
}

export const pad2 = (n) => String(n).padStart(2, '0');

/** 125 -> "2:05", -40 -> "-0:40", 3700 -> "1:01:40" */
export function fmtDuration(sec) {
  const neg = sec < 0;
  let s = Math.abs(Math.round(sec));
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  const out = h ? `${h}:${pad2(m)}:${pad2(s % 60)}` : `${m}:${pad2(s % 60)}`;
  return neg ? `-${out}` : out;
}

export function toast(text, isError = false) {
  const t = document.createElement('div');
  t.className = `toast${isError ? ' err' : ''}`;
  t.textContent = text;
  document.body.append(t);
  setTimeout(() => t.remove(), 3000);
}
