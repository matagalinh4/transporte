/* ==========================================================================
   Frota — núcleo do frontend (compartilhado entre painel e motorista)
   Sessão com renovação automática, cliente HTTP, ícones, tema, toasts,
   diálogo de confirmação, utilitários de formatação e overlays.
   ========================================================================== */
(function () {
  'use strict';

  const KEYS = { token: 'fleet_token', role: 'fleet_role', user: 'fleet_user', theme: 'fleet_theme' };

  /* ---------- ícones (SVG inline, traço 24x24) ---------- */
  const ICONS = {
    truck: '<path d="M10 17h4V5H2v12h3"/><path d="M14 9h4l4 4v4h-2"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
    'user-check': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    menu: '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
    'alert-triangle': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    'alert-circle': '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    'map-pin': '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    navigation: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
    edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    clipboard: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    'circle-slash': '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    location: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    video: '<path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'
  };

  function icon(name, cls) {
    const body = ICONS[name] || ICONS.info;
    return '<svg class="i' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  /* ---------- utilidades ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtInt = (n) => (Number(n) || 0).toLocaleString('pt-BR');
  const fmtKm = (n) => fmtInt(Math.round(Number(n) || 0)) + ' km';
  const fmtKmExact = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' km';
  const fmtBRL = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtMin = (m) => {
    m = Math.round(Number(m) || 0);
    const h = Math.floor(m / 60), mm = m % 60;
    return h ? h + 'h ' + String(mm).padStart(2, '0') + 'min' : mm + 'min';
  };
  function parseDate(s) {
    if (!s) return null;
    if (s instanceof Date) return isNaN(s.getTime()) ? null : s;
    let str = String(s).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) str += 'T00:00:00'; // data sem hora: interpretar como local (evita dia anterior)
    else str = str.replace(' ', 'T');
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }
  const fmtDate = (s) => { const d = parseDate(s); return d ? d.toLocaleDateString('pt-BR') : '—'; };
  const fmtDateTime = (s) => {
    const d = parseDate(s);
    return d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—';
  };
  const fmtTime = (s) => { const d = parseDate(s); return d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—'; };
  const initials = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  };
  function applyAvatar(el, user) {
    if (!el) return;
    const path = user && user.avatar_path ? String(user.avatar_path).replace(/^\/+/, '') : '';
    if (path) {
      el.innerHTML = '';
      const img = document.createElement('img');
      img.src = '/' + path;
      img.alt = '';
      img.loading = 'lazy';
      el.appendChild(img);
    } else {
      el.textContent = initials(user && (user.name || user.email));
    }
  }
  const ROLE_LABELS = { ADMIN: 'Administrativo', REVIEWER: 'Revisor', DRIVER: 'Motorista' };
  const roleLabel = (r) => ROLE_LABELS[r] || r || '';
  const debounce = (fn, ms) => {
    let t;
    return function (...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), ms || 200); };
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- sessão ---------- */
  const getToken = () => localStorage.getItem(KEYS.token) || '';
  const getRole = () => localStorage.getItem(KEYS.role) || '';
  function getUser() {
    try { return JSON.parse(localStorage.getItem(KEYS.user) || 'null'); } catch (e) { return null; }
  }
  function setSession(session) {
    if (!session) return;
    if (session.accessToken) localStorage.setItem(KEYS.token, session.accessToken);
    if (session.role) localStorage.setItem(KEYS.role, session.role);
    if (session.user) localStorage.setItem(KEYS.user, JSON.stringify(session.user));
  }
  function clearSession() {
    [KEYS.token, KEYS.role, KEYS.user].forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
  }
  function decodeJwt(token) {
    try {
      const part = String(token || '').split('.')[1];
      if (!part) return null;
      const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { return null; }
  }
  const tokenExp = (token) => { const p = decodeJwt(token); return p && p.exp ? p.exp * 1000 : 0; };

  let refreshing = null;
  let unauthorizedHandler = null;
  let refreshTimer = null;

  async function rawFetch(path, opts, withAuth) {
    const headers = Object.assign({ Accept: 'application/json' }, (opts && opts.headers) || {});
    const init = Object.assign({}, opts || {});
    if (init.body !== undefined && init.body !== null && typeof init.body !== 'string' && !(init.body instanceof FormData)) {
      init.body = JSON.stringify(init.body);
    }
    if (init.body !== undefined && init.body !== null && !(init.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const token = getToken();
    if (withAuth && token) headers.Authorization = 'Bearer ' + token;
    init.headers = headers;
    let res;
    try {
      res = await fetch(path, init);
    } catch (e) {
      return { ok: false, status: 0, network: true, data: { error: 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.' } };
    }
    let data = {};
    try {
      const text = await res.text();
      if (text) { try { data = JSON.parse(text); } catch (e) { data = { error: res.ok ? '' : 'Resposta inesperada do servidor.' }; } }
    } catch (e) { data = {}; }
    if (!data || typeof data !== 'object') data = {};
    return { ok: res.ok, status: res.status, data };
  }

  async function refreshSession() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const r = await rawFetch('/auth/refresh', { method: 'POST' }, true);
      if (r.ok && r.data && r.data.accessToken) { setSession(r.data); return { ok: true }; }
      return { ok: false, status: r.status, network: !!r.network };
    })();
    try { return await refreshing; } finally { refreshing = null; }
  }

  async function api(path, opts) {
    const isAuthCall = path.indexOf('/auth/login') === 0 || path.indexOf('/auth/register') === 0 || path.indexOf('/auth/refresh') === 0;
    let r = await rawFetch(path, opts, true);
    if (r.status === 401 && !isAuthCall && getToken()) {
      const ref = await refreshSession();
      if (ref.ok) r = await rawFetch(path, opts, true);
      if (r.status === 401) {
        clearSession();
        stopRefreshLoop();
        if (unauthorizedHandler) unauthorizedHandler();
      }
    }
    return r;
  }

  function sessionExp() {
    const t = getToken();
    if (!t) return 0;
    return tokenExp(t);
  }
  function refreshLead() {
    const t = getToken();
    if (!t) return 0;
    const p = decodeJwt(t);
    const ttl = p && p.iat ? Math.max(300, p.exp - p.iat) * 1000 : 3600000;
    return Math.min(180000, Math.max(15000, ttl * 0.2));
  }
  function scheduleRefresh() {
    if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = null; }
    if (!getToken()) return;
    const exp = sessionExp();
    if (!exp) return;
    const delay = Math.max(1000, exp - refreshLead() - Date.now());
    refreshTimer = setTimeout(async () => {
      if (!getToken()) return;
      const res = await refreshSession();
      if (res.ok) { scheduleRefresh(); return; }
      if (res.status === 401 || res.status === 403) {
        clearSession(); stopRefreshLoop();
        if (unauthorizedHandler) unauthorizedHandler();
      } else {
        refreshTimer = setTimeout(scheduleRefresh, 30000);
      }
    }, delay);
  }
  function stopRefreshLoop() {
    if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = null; }
  }
  async function ensureFreshSession() {
    if (!getToken()) return;
    const exp = sessionExp();
    if (exp && exp - Date.now() < refreshLead()) {
      const res = await refreshSession();
      if (res.ok) return;
      if (res.status === 401 || res.status === 403) { clearSession(); return; }
    }
    scheduleRefresh();
  }
  function onUnauthorized(fn) { unauthorizedHandler = fn; }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && getToken()) ensureFreshSession();
  });

  /* ---------- tema ---------- */
  function applyTheme(theme) {
    const dark = theme === 'dark';
    document.documentElement.classList.toggle('dark', dark);
    document.querySelectorAll('[data-theme-label]').forEach((el) => { el.textContent = dark ? 'Modo claro' : 'Modo escuro'; });
    document.querySelectorAll('[data-theme-toggle]').forEach((el) => el.setAttribute('aria-label', dark ? 'Ativar modo claro' : 'Ativar modo escuro'));
  }
  function setTheme(theme) {
    try { localStorage.setItem(KEYS.theme, theme); } catch (e) {}
    applyTheme(theme);
  }
  function toggleTheme() { setTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark'); }
  function initTheme() {
    applyTheme(localStorage.getItem(KEYS.theme) || 'light');
    document.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('[data-theme-toggle]');
      if (btn) toggleTheme();
    });
  }

  /* ---------- toasts ---------- */
  function toastRoot() {
    let root = document.getElementById('toastRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'toastRoot';
      root.className = 'toast-container';
      root.setAttribute('aria-live', 'polite');
      document.body.appendChild(root);
    }
    return root;
  }
  function toast(message, type, title) {
    type = type || 'info';
    const root = toastRoot();
    while (root.children.length >= 4) root.removeChild(root.firstElementChild);
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    const ico = { info: 'info', success: 'check-circle', error: 'alert-circle', warning: 'alert-triangle' }[type] || 'info';
    el.innerHTML = '<span class="toast-ico">' + icon(ico) + '</span><div class="toast-body">' +
      (title ? '<strong>' + esc(title) + '</strong><span>' + esc(message) + '</span>' : '<strong>' + esc(message) + '</strong>') +
      '</div><button class="toast-x" type="button" aria-label="Fechar">' + icon('x', 'i-sm') + '</button>';
    let timer = null;
    const dismiss = () => {
      if (!el.isConnected) return;
      clearTimeout(timer);
      el.classList.add('out');
      setTimeout(() => el.remove(), 180);
    };
    el.querySelector('.toast-x').addEventListener('click', dismiss);
    root.appendChild(el);
    timer = setTimeout(dismiss, type === 'error' ? 6000 : 4200);
    return dismiss;
  }

  /* ---------- diálogo de confirmação ---------- */
  function confirmDialog(opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.style.zIndex = '400';
      overlay.innerHTML =
        '<div class="modal modal-sm" role="alertdialog" aria-modal="true">' +
          '<div class="modal-head"><div><h3></h3></div><button class="modal-close" type="button" data-act="no" aria-label="Fechar">' + icon('x') + '</button></div>' +
          '<div class="modal-body"><p class="confirm-message"></p></div>' +
          '<div class="modal-foot"><button class="btn btn-secondary" type="button" data-act="no"></button>' +
          '<button class="btn ' + (opts.danger ? 'btn-danger' : '') + '" type="button" data-act="yes"></button></div>' +
        '</div>';
      overlay.querySelector('h3').textContent = opts.title || 'Confirmar ação';
      overlay.querySelector('.confirm-message').textContent = opts.message || '';
      const noBtn = overlay.querySelector('.modal-foot [data-act="no"]');
      const yesBtn = overlay.querySelector('.modal-foot [data-act="yes"]');
      noBtn.textContent = opts.cancelText || 'Cancelar';
      yesBtn.textContent = opts.confirmText || 'Confirmar';
      let done = false;
      function finish(result) {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey, true);
        overlay.remove();
        resolve(result);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(false); }
        else if (e.key === 'Tab') {
          const els = Array.from(overlay.querySelectorAll('button')).filter((b) => !b.disabled);
          if (!els.length) return;
          const first = els[0], last = els[els.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
      document.addEventListener('keydown', onKey, true);
      overlay.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]');
        if (act) finish(act.getAttribute('data-act') === 'yes');
        else if (e.target === overlay) finish(false);
      });
      document.body.appendChild(overlay);
      setTimeout(() => { (opts.danger ? noBtn : yesBtn).focus(); }, 30);
    });
  }

  /* ---------- overlays (modais) ---------- */
  const overlayStack = [];
  function openOverlay(el) {
    if (!el || overlayStack.indexOf(el) >= 0) return;
    el.classList.remove('hidden');
    overlayStack.push(el);
    document.body.style.overflow = 'hidden';
    const focusable = el.querySelector('[data-autofocus]') || el.querySelector('input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])');
    if (focusable) setTimeout(() => { try { focusable.focus({ preventScroll: true }); } catch (e) {} }, 40);
  }
  function closeOverlay(el) {
    if (!el) return;
    el.classList.add('hidden');
    const i = overlayStack.indexOf(el);
    if (i >= 0) overlayStack.splice(i, 1);
    if (!overlayStack.length) document.body.style.overflow = '';
  }
  function topOverlay() { return overlayStack.length ? overlayStack[overlayStack.length - 1] : null; }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const el = topOverlay();
    if (!el) return;
    e.preventDefault();
    el.dispatchEvent(new Event('overlay-close'));
  });

  /* ---------- download ---------- */
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /* ---------- perfil do usuário (foto, dados e senha) ---------- */
  const profileState = { user: null, opts: null };

  function setProfileMsg(el, text, type) {
    el.className = 'alert' + (type ? ' ' + type : '');
    el.innerHTML = icon(type === 'ok' ? 'check-circle' : 'alert-circle') + '<span>' + esc(text) + '</span>';
  }
  function hideProfileMsg(el) { el.className = 'alert hidden'; el.innerHTML = ''; }
  function setBtnLoading(btn, on) { if (!btn) return; btn.classList.toggle('is-loading', !!on); btn.disabled = !!on; }

  function ensureProfileModal() {
    let overlay = document.getElementById('profileModal');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'profileModal';
    overlay.className = 'overlay hidden';
    overlay.innerHTML =
      '<div class="modal profile-modal" role="dialog" aria-modal="true" aria-labelledby="pfTitle">' +
        '<div class="modal-head">' +
          '<div><h3 id="pfTitle">Meu perfil</h3><div class="sub">Atualize sua foto, seus dados e sua senha.</div></div>' +
          '<button class="modal-close" type="button" id="pfCloseX" aria-label="Fechar">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<div class="profile-top">' +
            '<div class="avatar profile-avatar" id="pfAvatar">?</div>' +
            '<div class="profile-id">' +
              '<strong id="pfCardName">—</strong>' +
              '<span id="pfCardRole">—</span>' +
              '<span id="pfCardEmail"></span>' +
              '<div class="profile-photo-actions">' +
                '<input type="file" id="pfPhotoInput" accept="image/jpeg,image/png,image/webp,image/gif" class="sr-only">' +
                '<button class="btn btn-secondary btn-sm" type="button" id="pfPhotoBtn">' + icon('camera', 'i-sm') + ' Alterar foto</button>' +
                '<button class="btn btn-danger-soft btn-sm hidden" type="button" id="pfRemovePhoto">' + icon('trash', 'i-sm') + ' Remover foto</button>' +
              '</div>' +
              '<div class="field-hint">JPG, PNG, WEBP ou GIF — até 5 MB.</div>' +
            '</div>' +
          '</div>' +
          '<div class="profile-section">' +
            '<div class="profile-sec-title">' + icon('user') + ' Dados pessoais</div>' +
            '<div class="field"><label for="pfName">Nome completo</label><input id="pfName" type="text" maxlength="120" autocomplete="name"></div>' +
            '<div class="form-grid">' +
              '<div class="field"><label for="pfEmail">E-mail</label><input id="pfEmail" type="email" maxlength="160" autocomplete="email"></div>' +
              '<div class="field"><label for="pfPhone">Telefone (WhatsApp)</label><input id="pfPhone" type="text" maxlength="20" autocomplete="tel"></div>' +
            '</div>' +
            '<div id="pfDriverFields" class="form-grid hidden">' +
              '<div class="field"><label for="pfLicense">CNH</label><input id="pfLicense" type="text" maxlength="30" autocomplete="off"></div>' +
              '<div class="field"><label for="pfLicenseExpiry">Vencimento da CNH</label><input id="pfLicenseExpiry" type="date"></div>' +
            '</div>' +
            '<div id="pfMsgData" class="alert hidden" role="alert"></div>' +
            '<button class="btn" type="button" id="pfSaveData">' + icon('check', 'i-sm') + ' Salvar dados</button>' +
          '</div>' +
          '<div class="profile-section">' +
            '<div class="profile-sec-title">' + icon('lock') + ' Mudar senha</div>' +
            '<div class="form-grid">' +
              '<div class="field"><label for="pfCurrentPass">Senha atual</label><input id="pfCurrentPass" type="password" maxlength="72" autocomplete="current-password"></div>' +
              '<div class="field"><label for="pfNewPass">Nova senha</label><input id="pfNewPass" type="password" maxlength="72" autocomplete="new-password" placeholder="mínimo 6 caracteres"></div>' +
            '</div>' +
            '<div class="field"><label for="pfConfirmPass">Confirmar nova senha</label><input id="pfConfirmPass" type="password" maxlength="72" autocomplete="new-password"></div>' +
            '<div id="pfMsgPass" class="alert hidden" role="alert"></div>' +
            '<button class="btn btn-secondary" type="button" id="pfSavePass">' + icon('key', 'i-sm') + ' Alterar senha</button>' +
          '</div>' +
        '</div>' +
        '<div class="modal-foot"><button class="btn btn-secondary" type="button" id="pfClose">Fechar</button></div>' +
      '</div>';
    document.body.appendChild(overlay);
    const byId = (id) => document.getElementById(id);
    const close = () => closeOverlay(overlay);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.addEventListener('overlay-close', close);
    byId('pfClose').addEventListener('click', close);
    byId('pfCloseX').addEventListener('click', close);

    byId('pfPhotoBtn').addEventListener('click', () => byId('pfPhotoInput').click());
    byId('pfPhotoInput').addEventListener('change', async () => {
      const input = byId('pfPhotoInput');
      const file = input.files && input.files[0];
      if (!file) return;
      if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { toast('Formato inválido. Use JPG, PNG, WEBP ou GIF.', 'error'); input.value = ''; return; }
      if (file.size > 5 * 1024 * 1024) { toast('Foto muito grande (máximo 5 MB).', 'error'); input.value = ''; return; }
      const fd = new FormData();
      fd.append('photo', file);
      const btn = byId('pfPhotoBtn');
      setBtnLoading(btn, true);
      const r = await api('/profile/photo', { method: 'POST', body: fd });
      setBtnLoading(btn, false);
      input.value = '';
      if (r.status === 401) return;
      if (!r.ok) { toast(r.data.error || 'Erro ao enviar a foto.', 'error'); return; }
      applyProfileUpdate(r.data.user);
      toast('Foto de perfil atualizada.', 'success');
    });
    byId('pfRemovePhoto').addEventListener('click', async () => {
      const btn = byId('pfRemovePhoto');
      setBtnLoading(btn, true);
      const r = await api('/profile/photo', { method: 'DELETE' });
      setBtnLoading(btn, false);
      if (r.status === 401) return;
      if (!r.ok) { toast(r.data.error || 'Erro ao remover a foto.', 'error'); return; }
      applyProfileUpdate(r.data.user);
      toast('Foto de perfil removida.', 'success');
    });
    byId('pfSaveData').addEventListener('click', async () => {
      const msg = byId('pfMsgData');
      hideProfileMsg(msg);
      const name = byId('pfName').value.trim(), email = byId('pfEmail').value.trim();
      if (name.length < 2) { setProfileMsg(msg, 'Informe seu nome completo.'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setProfileMsg(msg, 'Informe um e-mail válido.'); return; }
      const body = { name, email, phone: byId('pfPhone').value.trim() || null };
      if (profileState.user && profileState.user.role === 'DRIVER') {
        body.license_number = byId('pfLicense').value.trim() || null;
        body.license_expiry = byId('pfLicenseExpiry').value || null;
      }
      const btn = byId('pfSaveData');
      setBtnLoading(btn, true);
      const r = await api('/profile', { method: 'PATCH', body });
      setBtnLoading(btn, false);
      if (r.status === 401) return;
      if (!r.ok) { setProfileMsg(msg, r.data.error || 'Erro ao salvar os dados.'); return; }
      applyProfileUpdate(r.data.user);
      setProfileMsg(msg, 'Dados atualizados com sucesso.', 'ok');
      toast('Perfil atualizado.', 'success');
    });
    byId('pfSavePass').addEventListener('click', async () => {
      const msg = byId('pfMsgPass');
      hideProfileMsg(msg);
      const current = byId('pfCurrentPass').value, nw = byId('pfNewPass').value, confirm = byId('pfConfirmPass').value;
      if (!current) { setProfileMsg(msg, 'Informe a senha atual.'); return; }
      if (nw.length < 6 || nw.length > 72) { setProfileMsg(msg, 'A nova senha deve ter entre 6 e 72 caracteres.'); return; }
      if (nw !== confirm) { setProfileMsg(msg, 'A confirmação não confere com a nova senha.'); return; }
      const btn = byId('pfSavePass');
      setBtnLoading(btn, true);
      const r = await api('/profile/password', { method: 'POST', body: { current_password: current, new_password: nw } });
      setBtnLoading(btn, false);
      if (r.status === 401) return;
      if (!r.ok) { setProfileMsg(msg, r.data.error || 'Erro ao alterar a senha.'); return; }
      byId('pfCurrentPass').value = ''; byId('pfNewPass').value = ''; byId('pfConfirmPass').value = '';
      setProfileMsg(msg, 'Senha alterada com sucesso.', 'ok');
      toast('Senha alterada.', 'success');
    });
    return overlay;
  }

  function renderProfileForm(user) {
    const byId = (id) => document.getElementById(id);
    profileState.user = user || {};
    applyAvatar(byId('pfAvatar'), profileState.user);
    byId('pfCardName').textContent = profileState.user.name || '—';
    byId('pfCardRole').textContent = roleLabel(profileState.user.role) || '—';
    byId('pfCardEmail').textContent = profileState.user.email || '';
    byId('pfRemovePhoto').classList.toggle('hidden', !profileState.user.avatar_path);
    byId('pfName').value = profileState.user.name || '';
    byId('pfEmail').value = profileState.user.email || '';
    byId('pfPhone').value = profileState.user.phone || '';
    const isDriver = profileState.user.role === 'DRIVER';
    byId('pfDriverFields').classList.toggle('hidden', !isDriver);
    byId('pfLicense').value = profileState.user.license_number || '';
    byId('pfLicenseExpiry').value = profileState.user.license_expiry || '';
  }

  function applyProfileUpdate(user) {
    if (!user) return;
    setSession({ user: user, role: user.role });
    renderProfileForm(user);
    if (profileState.opts && typeof profileState.opts.onUpdated === 'function') profileState.opts.onUpdated(user);
  }

  async function openProfile(opts) {
    profileState.opts = opts || {};
    const overlay = ensureProfileModal();
    ['pfMsgData', 'pfMsgPass'].forEach((id) => { const el = document.getElementById(id); if (el) hideProfileMsg(el); });
    ['pfCurrentPass', 'pfNewPass', 'pfConfirmPass'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ''; });
    renderProfileForm((opts && opts.user) || getUser() || {});
    openOverlay(overlay);
    const r = await api('/auth/me');
    if (r.ok && r.data.user && profileState.user && r.data.user.id === profileState.user.id) applyProfileUpdate(r.data.user);
  }

  window.Fleet = {
    KEYS, icon, esc, fmtInt, fmtKm, fmtKmExact, fmtBRL, fmtMin, fmtDate, fmtDateTime, fmtTime, parseDate,
    initials, applyAvatar, roleLabel, debounce, sleep, openProfile,
    getToken, getRole, getUser, setSession, clearSession, decodeJwt, tokenExp,
    api, refreshSession, scheduleRefresh, stopRefreshLoop, ensureFreshSession, onUnauthorized,
    applyTheme, setTheme, toggleTheme, initTheme,
    toast, confirmDialog, openOverlay, closeOverlay, topOverlay, downloadFile
  };
})();
