/* ==========================================================================
   Área do motorista
   ========================================================================== */
(function () {
  'use strict';
  const F = window.Fleet;
  const { icon, esc, api, toast, confirmDialog } = F;
  const $ = (id) => document.getElementById(id);

  const state = {
    user: null,
    role: '',
    trip: null,
    availableVehicles: [],
    form: { tiresOk: true, hasBodyDamage: false },
    checklistType: null,
    minEndOdo: 0,
    elapsedTimer: null,
    locationTimer: null,
    locationInflight: false,
    assignedRoutes: [],
    fines: [],
    reportCtx: null,
    reportFiles: []
  };

  /* ---------- helpers de UI ---------- */
  function setLoading(btn, on) {
    if (!btn) return;
    btn.classList.toggle('is-loading', !!on);
    btn.disabled = !!on;
  }
  function showAlert(el, message, type) {
    el.className = 'alert' + (type ? ' ' + type : '');
    el.innerHTML = icon(type === 'ok' ? 'check-circle' : (type === 'info' ? 'info' : 'alert-circle')) + '<span>' + esc(message) + '</span>';
  }
  function hideAlert(el) { el.className = 'alert hidden'; el.innerHTML = ''; }
  function emptyState(iconName, title, text) {
    return '<div class="empty-state"><div class="ico">' + icon(iconName) + '</div><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p></div>';
  }
  function stepsHtml(current) {
    const labels = [['01', 'Veículo'], ['02', 'Saída'], ['03', 'Rota'], ['04', 'Retorno']];
    return '<div class="steps" aria-label="Etapas da jornada">' + labels.map((l, i) => {
      const cls = i < current ? 'done' : (i === current ? 'current' : '');
      return '<div class="stp ' + cls + '"><small>' + l[0] + '</small>' + l[1] + '</div>';
    }).join('') + '</div>';
  }
  function vehicleHero(extra) {
    if (!extra) return '';
    return '<div class="veh-hero"><div class="veh-ico">' + icon('truck') + '</div><div class="veh-copy"><strong>' + esc(extra.plate) + '</strong><span>' + esc(extra.brand) + ' ' + esc(extra.model) + (extra.year ? ' · ' + esc(extra.year) : '') + '</span></div></div>';
  }
  function updatePeekIcon() {
    const input = $('password'), btn = $('togglePass');
    if (!input || !btn) return;
    const visible = input.type === 'text';
    btn.innerHTML = icon(visible ? 'eye-off' : 'eye');
    btn.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
  }

  /* ======================================================================
     SESSÃO / LOGIN / CADASTRO
     ====================================================================== */
  function showLoginPanel() {
    $('registerBox').classList.add('hidden');
    $('loginBox').classList.remove('hidden');
    hideAlert($('loginMsg'));
    hideAlert($('registerMsg'));
  }
  function showLogin() {
    stopRouteTimers();
    closeDrawer();
    closeUserMenu();
    F.closeOverlay($('occModal'));
    $('driverAlerts').classList.add('hidden');
    $('appView').classList.add('hidden');
    $('loginView').classList.remove('hidden');
    showLoginPanel();
    $('password').value = '';
  }
  function logout() {
    stopRouteTimers();
    F.stopRefreshLoop();
    F.clearSession();
    state.user = null; state.role = ''; state.trip = null;
    window.location.href = '/index.html';
  }
  function handleUnauthorized() {
    stopRouteTimers();
    state.user = null; state.role = ''; state.trip = null; state.assignedRoutes = []; state.fines = [];
    closeDrawer();
    F.closeOverlay($('occModal'));
    $('driverAlerts').classList.add('hidden');
    $('appView').classList.add('hidden');
    $('loginView').classList.remove('hidden');
    showLoginPanel();
    toast('Sua sessão expirou. Entre novamente.', 'warning');
  }

  async function doLogin(e) {
    if (e) e.preventDefault();
    const email = $('email').value.trim(), password = $('password').value;
    const msg = $('loginMsg');
    hideAlert(msg);
    if (!email || !password) { showAlert(msg, 'Preencha e-mail e senha.'); return; }
    const btn = $('loginBtn');
    setLoading(btn, true);
    const r = await api('/auth/login', { method: 'POST', body: { email, password } });
    setLoading(btn, false);
    if (!r.ok) { showAlert(msg, r.data.error || 'Falha no login.'); return; }
    F.setSession(r.data);
    state.user = r.data.user;
    state.role = r.data.role;
    $('password').value = '';
    F.scheduleRefresh();
    enterApp();
  }

  async function doRegister(e) {
    if (e) e.preventDefault();
    const msg = $('registerMsg');
    hideAlert(msg);
    const name = $('regName').value.trim(), email = $('regEmail').value.trim();
    const password = $('regPass').value, phone = $('regPhone').value.trim(), license = $('regLicense').value.trim();
    const licenseExpiry = $('regLicenseExpiry') ? ($('regLicenseExpiry').value || null) : null;
    if (name.length < 2) { showAlert(msg, 'Informe seu nome completo.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAlert(msg, 'Informe um e-mail válido.'); return; }
    if (password.length < 6) { showAlert(msg, 'A senha deve ter ao menos 6 caracteres.'); return; }
    const btn = $('registerBtn');
    setLoading(btn, true);
    const r = await api('/auth/register', { method: 'POST', body: { name, email, password, phone: phone || null, license_number: license || null, license_expiry: licenseExpiry } });
    setLoading(btn, false);
    if (!r.ok) { showAlert(msg, r.data.error || 'Não foi possível enviar o cadastro.'); return; }
    showAlert(msg, 'Cadastro enviado! Aguarde a aprovação do administrador para fazer login.', 'ok');
    toast('Cadastro enviado com sucesso.', 'success');
    $('registerForm').reset();
  }

  async function enterApp() {
    if (state.role && state.role !== 'DRIVER') {
      const label = F.roleLabel(state.role);
      confirmDialog({
        title: 'Trocar de área',
        message: 'Você está logado como ' + label + '. Esta é a área do Motorista. Deseja sair da conta atual?',
        confirmText: 'Sair da conta', cancelText: 'Voltar ao painel'
      }).then((ok) => {
        if (ok) { F.clearSession(); }
        window.location.href = '/index.html';
      });
      return;
    }
    updateDriverIdentity();
    $('loginView').classList.add('hidden');
    $('appView').classList.remove('hidden');
    closeDrawer();
    await loadAlerts();
    loadState();
  }

  async function boot() {
    F.initTheme();
    wireEvents();
    updatePeekIcon();
    if (F.getToken()) {
      const r = await api('/auth/me');
      if (r.ok && r.data.user) {
        state.user = r.data.user;
        state.role = r.data.user.role;
        if (r.data.user.role === 'DRIVER') F.scheduleRefresh();
        enterApp();
        return;
      }
      if (r.status === 401 || r.status === 403) F.clearSession();
    } else {
      F.clearSession();
    }
    showLogin();
  }

  function updateDriverIdentity() {
    const user = state.user || F.getUser() || {};
    const name = user.name || user.email || 'Motorista';
    F.applyAvatar($('driverAvatar'), user);
    F.applyAvatar($('drawerAvatar'), user);
    $('drawerName').textContent = name;
    $('drawerEmail').textContent = user.email || '';
    if ($('driverMenuName')) $('driverMenuName').textContent = name;
    if ($('driverMenuEmail')) $('driverMenuEmail').textContent = user.email || '';
    $('userLine').textContent = name + ' · ' + F.roleLabel('DRIVER');
  }
  function openUserMenu() {
    $('driverUserMenu').classList.remove('hidden');
    $('driverUserBtn').setAttribute('aria-expanded', 'true');
  }
  function closeUserMenu() {
    const m = $('driverUserMenu');
    if (!m) return;
    m.classList.add('hidden');
    $('driverUserBtn').setAttribute('aria-expanded', 'false');
  }

  /* ---------- drawer ---------- */
  function openDrawer() {
    $('menuDrawer').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closeDrawer() {
    $('menuDrawer').classList.add('hidden');
    if (!F.topOverlay()) document.body.style.overflow = '';
  }
  function goArea(area) {
    if (area === 'theme') { F.toggleTheme(); return; }
    closeDrawer();
    const loggedIn = !$('appView').classList.contains('hidden');
    if (area === 'sair') { logout(); return; }
    if (area === 'motorista') return;
    if (!loggedIn) { window.location.href = '/index.html'; return; }
    const alvo = area === 'admin' ? 'Administrativo' : 'Revisor';
    confirmDialog({
      title: 'Trocar de área',
      message: 'Você está logado como Motorista. Para acessar a área de ' + alvo + ' é necessário sair da conta atual. Deseja sair agora?',
      confirmText: 'Sair e trocar', cancelText: 'Cancelar'
    }).then((ok) => {
      if (!ok) return;
      F.stopRefreshLoop();
      F.clearSession();
      window.location.href = '/index.html';
    });
  }

  /* ======================================================================
     ESTADO PRINCIPAL
     ====================================================================== */
  function stopRouteTimers() {
    if (state.elapsedTimer) { clearInterval(state.elapsedTimer); state.elapsedTimer = null; }
    if (state.locationTimer) { clearInterval(state.locationTimer); state.locationTimer = null; }
  }

  async function loadState() {
    stopRouteTimers();
    state.trip = null;
    loadAlerts();
    $('content').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Carregando…</span></div>';
    const r = await api('/trips/active');
    if (r.status === 401) return;
    if (!r.ok) {
      $('content').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', r.data.error || 'Não foi possível obter seu estado atual.') +
        '<div class="drv-actions" style="margin-top:16px"><button class="btn btn-lg btn-block" id="retryState" type="button">' + icon('refresh') + ' Tentar novamente</button></div>';
      const b = $('retryState'); if (b) b.addEventListener('click', loadState);
      return;
    }
    const trip = r.data.trip;
    state.trip = trip;
    if (!trip) return showVehicles();
    if (!trip.hasDeparture) return showChecklist(trip, 'DEPARTURE');
    return showInRoute(trip);
  }

  /* ---------- 1) escolher veículo ---------- */
  async function showVehicles() {
    stopRouteTimers();
    $('content').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Buscando veículos…</span></div>';
    const r = await api('/vehicles/available');
    if (r.status === 401) return;
    if (!r.ok) {
      $('content').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', r.data.error || 'Não foi possível listar os veículos.');
      return;
    }
    state.availableVehicles = r.data.vehicles || [];
    let body = stepsHtml(0) + routeCardHtml() + '<h2>Iniciar rota</h2><p class="sub">Selecione o veículo disponível para ver os detalhes e fazer o check-in.</p>';
    if (!state.availableVehicles.length) {
      body += emptyState('truck', 'Nenhum veículo disponível', 'Aguarde a liberação de um veículo pelo revisor ou administrador e tente novamente.');
    } else {
      body += '<div class="vlist">' + state.availableVehicles.map((v) =>
        '<button type="button" class="vitem" data-vehicle-id="' + esc(v.id) + '">' +
          '<span class="vitem-ico">' + icon('truck') + '</span>' +
          '<span class="vitem-copy"><span class="plate" style="display:block">' + esc(v.plate) + '</span>' +
          '<span class="model" style="display:block">' + esc(v.brand) + ' ' + esc(v.model) + ' · ' + esc(v.year) + '</span>' +
          '<span class="odo">' + icon('gauge', 'i-sm') + ' ' + F.fmtKm(v.current_odometer) + '</span></span>' +
          icon('chevron-right') +
        '</button>'
      ).join('') + '</div>';
    }
    $('content').innerHTML = '<div class="drv-view">' + body + '</div>';
  }

  function showVehicleDetail(v) {
    $('content').innerHTML = '<div class="drv-view">' + stepsHtml(0) +
      '<button class="drv-back" type="button" data-nav="vehicles">' + icon('arrow-left') + ' Escolher outro veículo</button>' +
      '<h2>Confirmar veículo</h2><p class="sub">Revise as informações antes de iniciar a rota.</p>' +
      '<div class="trip-card"><span class="trip-plate">' + esc(v.plate) + '</span>' +
        '<div class="model">' + esc(v.brand) + ' ' + esc(v.model) + ' · ' + esc(v.year) + '</div>' +
        '<div style="display:inline-flex;align-items:center;gap:6px;color:var(--muted);font-size:13px;margin-top:8px">' + icon('gauge', 'i-sm') + ' ' + F.fmtKm(v.current_odometer) + '</div>' +
      '</div>' +
      '<div class="hist">' +
        '<div class="row"><span class="ico">' + icon('user') + '</span><div><div class="lbl">Último motorista</div><div class="who">' + (v.last_driver ? esc(v.last_driver) : '—') + '</div><div class="when">' + (v.last_driver ? F.fmtDate(v.last_driver_at) : 'sem registro') + '</div></div></div>' +
        '<div class="row"><span class="ico">' + icon('wrench') + '</span><div><div class="lbl">Último revisor</div><div class="who">' + (v.last_reviewer ? esc(v.last_reviewer) : '—') + '</div><div class="when">' + (v.last_reviewer ? F.fmtDate(v.last_reviewer_at) : 'sem registro') + '</div></div></div>' +
      '</div>' +
      (state.assignedRoutes.length ? '<div class="route-note">' + icon('route') + ' <span>Esta saída será vinculada à rota determinada: <b>' + esc(state.assignedRoutes[0].title) + '</b>.</span></div>' : '') +
      '<div class="drv-actions">' +
        '<button class="btn btn-lg btn-block" id="confirmCheckin" type="button">' + icon('check-circle') + ' Fazer check-in</button>' +
        '<button class="btn btn-secondary btn-lg btn-block" id="reportIssueBtn" type="button">' + icon('alert-triangle') + ' Relatar problema</button>' +
        '<button class="btn btn-ghost btn-lg btn-block" id="backToList" type="button">Voltar</button>' +
      '</div></div>';
    const btn = $('confirmCheckin');
    btn.addEventListener('click', () => checkin(v.id, btn));
    $('backToList').addEventListener('click', showVehicles);
    $('reportIssueBtn').addEventListener('click', () => openOccurrenceModal({ vehicleId: v.id, plate: v.plate, tripId: null }));
  }

  async function checkin(vehicleId, btn) {
    setLoading(btn, true);
    const r = await api('/trips/check-in', { method: 'POST', body: { vehicleId } });
    if (r.status === 401) return;
    if (!r.ok) {
      setLoading(btn, false);
      toast(r.data.error || 'Erro no check-in.', 'error');
      return;
    }
    toast('Check-in realizado. Faça o checklist de saída.', 'success');
    loadState();
    loadAlerts();
  }

  /* ---------- 2 e 3) checklist (saída ou retorno) ---------- */
  function setupToggle(id, cb) {
    const box = $(id);
    if (!box) return;
    box.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        box.querySelectorAll('button').forEach((x) => { x.className = ''; });
        const yes = b.getAttribute('data-v') === '1';
        b.className = yes ? 'on-yes' : 'on-no';
        cb(yes);
      });
    });
  }
  function paintFuel(value) {
    const el = $('fuel');
    if (!el) return;
    const v = Math.max(0, Math.min(100, Number(value) || 0));
    el.style.background = 'linear-gradient(90deg, var(--accent) 0%, var(--accent) ' + v + '%, var(--surface-3) ' + v + '%, var(--surface-3) 100%)';
  }

  function showChecklist(trip, type) {
    stopRouteTimers();
    state.form = { tiresOk: true, hasBodyDamage: false };
    state.checklistType = type;
    const isReturn = type === 'RETURN';
    const title = isReturn ? 'Checklist de retorno' : 'Checklist de saída';
    const subt = isReturn ? 'Confira o veículo antes de devolver e informe o odômetro final.' : 'Confira o veículo antes de sair. Se algo estiver errado, a rota não será iniciada.';
    const minOdo = Math.max(Number(trip.start_odometer) || 0, Number(trip.current_odometer) || 0);
    state.minEndOdo = minOdo;

    let html = '<div class="drv-view">' + stepsHtml(isReturn ? 3 : 1) +
      '<h2>' + title + '</h2><p class="sub">' + subt + '</p>' +
      vehicleHero(trip) +
      '<div class="drv-field">' +
        '<label for="fuel">Nível de combustível <span class="fuel-val" id="fuelVal">50%</span></label>' +
        '<input type="range" id="fuel" class="fuel-range" min="0" max="100" step="5" value="50" aria-label="Nível de combustível">' +
        '<div class="fuel-scale"><span>Vazio</span><span>Meio tanque</span><span>Cheio</span></div>' +
      '</div>' +
      '<div class="drv-field"><label>Pneus em bom estado?</label>' +
        '<div class="toggle" id="tgTires">' +
          '<button type="button" data-v="1" class="on-yes">' + icon('check') + ' Sim</button>' +
          '<button type="button" data-v="0">' + icon('x') + ' Não</button>' +
        '</div>' +
      '</div>' +
      '<div class="drv-field"><label>Há avarias na carroceria?</label>' +
        '<div class="toggle" id="tgDamage">' +
          '<button type="button" data-v="1">' + icon('alert-triangle') + ' Sim</button>' +
          '<button type="button" data-v="0" class="on-no">' + icon('check') + ' Não</button>' +
        '</div>' +
      '</div>';

    if (isReturn) {
      html += '<div class="drv-field"><label for="endOdo">Odômetro final (km)</label>' +
        '<input type="number" id="endOdo" inputmode="numeric" min="' + minOdo + '" step="1" value="' + minOdo + '">' +
        '<div class="field-hint">Deve ser igual ou maior que ' + F.fmtKm(minOdo) + '.</div></div>';
    }

    html += '<div class="drv-field"><label for="notes">Observações (opcional)</label>' +
      '<textarea id="notes" maxlength="1000" placeholder="Ex.: arranhão na porta direita"></textarea></div>';

    if (isReturn) {
      const rd = trip.route_distance_km != null ? String(trip.route_distance_km)
        : (trip.route_total_km != null ? String(trip.route_total_km) : '');
      const dep = trip.departure_time ? String(trip.departure_time).slice(0, 5)
        : (timePart(trip.route_planned_departure_at) || trip.route_departure_time || F.fmtTime(trip.started_at));
      const ret = trip.return_time ? String(trip.return_time).slice(0, 5)
        : (timePart(trip.route_planned_return_at) || trip.route_return_time || '');
      html += '<div class="route-data"><div class="rd-title">' + icon('route') + ' Dados da rota <span>(opcional)</span></div>' +
        '<div class="rd-grid">' +
          '<div class="drv-field"><label for="endRouteDistance">Quilometragem da rota / distância (km)</label><input type="number" id="endRouteDistance" step="0.1" min="0" inputmode="decimal" value="' + esc(rd) + '" placeholder="Ex.: 120,5"></div>' +
          '<div class="drv-field"><label for="endDeparture">Horário de saída</label><input type="time" id="endDeparture" value="' + esc(dep) + '"></div>' +
          '<div class="drv-field"><label for="endReturn">Horário de retorno</label><input type="time" id="endReturn" value="' + esc(ret) + '"></div>' +
        '</div>' +
        '<div class="field-hint">Opcional — se ficar em branco, o relatório usa os horários reais de início e término.</div>' +
      '</div>';
    }

    html += '<div id="chkMsg" class="alert hidden" role="alert"></div>' +
      '<div class="drv-actions" style="margin-top:16px">' +
        '<button class="btn btn-lg btn-block" id="submitChk" type="button">' + icon(isReturn ? 'check-circle' : 'route') + ' ' + (isReturn ? 'Finalizar rota' : 'Confirmar saída') + '</button>' +
        '<button class="btn btn-secondary btn-lg btn-block" id="reportIssueBtn" type="button">' + icon('alert-triangle') + ' Relatar problema</button>' +
      '</div></div>';

    $('content').innerHTML = html;
    const reportBtn = $('reportIssueBtn');
    if (reportBtn) reportBtn.addEventListener('click', () => openOccurrenceModal({ vehicleId: trip.vehicle_id, plate: trip.plate, tripId: trip.id }));
    paintFuel(50);
    $('fuel').addEventListener('input', (e) => {
      $('fuelVal').textContent = e.target.value + '%';
      paintFuel(e.target.value);
    });
    setupToggle('tgTires', (v) => { state.form.tiresOk = !!v; });
    setupToggle('tgDamage', (v) => { state.form.hasBodyDamage = !!v; });
    $('submitChk').addEventListener('click', () => submitChecklist(trip, type));
  }

  async function submitChecklist(trip, type) {
    const btn = $('submitChk'), m = $('chkMsg');
    hideAlert(m);
    const payload = {
      type,
      fuelLevel: Number($('fuel').value),
      tiresOk: !!state.form.tiresOk,
      hasBodyDamage: !!state.form.hasBodyDamage,
      notes: $('notes').value.trim() || null
    };
    if (type === 'RETURN') {
      const raw = $('endOdo').value;
      const endOdo = Number(raw);
      if (raw === '' || !Number.isInteger(endOdo) || endOdo < 0) { showAlert(m, 'Informe um odômetro final válido.'); return; }
      if (endOdo < state.minEndOdo) { showAlert(m, 'O odômetro final não pode ser menor que ' + F.fmtKm(state.minEndOdo) + '.'); return; }
      payload.endOdometer = endOdo;
      const distRaw = ($('endRouteDistance') ? $('endRouteDistance').value : '').trim();
      if (distRaw !== '') {
        const n = Number(distRaw.replace(',', '.'));
        if (!isFinite(n) || n < 0 || n > 100000) { showAlert(m, 'Distância da rota inválida (use um valor entre 0 e 100.000 km).'); return; }
        payload.routeDistanceKm = Math.round(n * 100) / 100;
      } else {
        payload.routeDistanceKm = null;
      }
      payload.departureTime = ($('endDeparture') && $('endDeparture').value) || null;
      payload.returnTime = ($('endReturn') && $('endReturn').value) || null;
    }
    setLoading(btn, true);
    const r = await api('/trips/' + trip.id + '/checklist', { method: 'POST', body: payload });
    if (r.status === 401) return;
    if (!r.ok) {
      setLoading(btn, false);
      showAlert(m, r.data.error || 'Erro ao enviar o checklist.');
      return;
    }
    if (type === 'DEPARTURE') {
      if (r.data.vehicleStatus === 'MAINTENANCE') {
        return showResult('alert-triangle', 'bad', 'Veículo bloqueado', 'O checklist apontou um problema. O veículo foi enviado para manutenção e a rota não foi iniciada.');
      }
      toast('Saída confirmada. Boa viagem!', 'success');
      loadState();
    } else {
      if (r.data.vehicleStatus === 'MAINTENANCE') return showResult('wrench', 'bad', 'Rota finalizada', 'O veículo foi enviado para manutenção pelo checklist de retorno.');
      if (r.data.vehicleStatus === 'AWAITING_REVISION') return showResult('clock', 'warn', 'Rota finalizada', 'O veículo atingiu a quilometragem de revisão e ficará aguardando o revisor.');
      showResult('check-circle', '', 'Rota finalizada', 'Veículo devolvido e disponível novamente. Bom trabalho!');
    }
  }

  /* ---------- 3) em rota ---------- */
  function fmtElapsed(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  }
  function mapMsg(text) {
    const box = $('mapState');
    if (box) box.outerHTML = '<div class="mapstate" id="mapState">' + text + '</div>';
  }
  function renderMap(lat, lng) {
    const box = $('mapState');
    if (!box) return;
    const src = 'https://maps.google.com/maps?q=' + encodeURIComponent(lat + ',' + lng) + '&z=16&output=embed';
    box.outerHTML = '<iframe id="mapState" title="Localização atual do veículo" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="' + src + '"></iframe>';
  }
  async function sendLocation(tripId, lat, lng, speedMs) {
    if (state.locationInflight) return;
    state.locationInflight = true;
    const body = { lat: Number(Number(lat).toFixed(7)), lng: Number(Number(lng).toFixed(7)) };
    if (speedMs != null && isFinite(speedMs) && speedMs >= 0) body.speed = Math.round(speedMs * 3.6 * 100) / 100;
    const r = await api('/trips/' + tripId + '/location', { method: 'POST', body });
    state.locationInflight = false;
    if (r.ok) {
      const hint = $('mapHint');
      if (hint) hint.textContent = 'Localização compartilhada com a equipe às ' + F.fmtTime(new Date()) + '.';
    }
  }
  function locateDriver(trip) {
    if (!('geolocation' in navigator)) { mapMsg('Este dispositivo não suporta localização.'); return; }
    mapMsg('<div class="spinner"></div>Obtendo sua localização…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (!state.trip || state.trip.id !== trip.id || !$('mapState')) return;
        renderMap(p.coords.latitude, p.coords.longitude);
        sendLocation(trip.id, p.coords.latitude, p.coords.longitude, p.coords.speed);
      },
      (err) => {
        if (!state.trip || state.trip.id !== trip.id) return;
        if (err.code === 1) mapMsg('Permissão de localização negada.<br>Libere o acesso à localização no navegador e toque em <b>Atualizar</b>.');
        else if (err.code === 3) mapMsg('Tempo esgotado ao obter a localização. Toque em <b>Atualizar</b>.');
        else mapMsg('Não foi possível obter a localização. Toque em <b>Atualizar</b>.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }

  async function saveTripRouteInfo(trip, btn) {
    const distRaw = ($('routeDistance') ? $('routeDistance').value : '').trim();
    const dep = ($('routeDeparture') ? $('routeDeparture').value : '').trim();
    const ret = ($('routeReturn') ? $('routeReturn').value : '').trim();
    let dist = null;
    if (distRaw !== '') {
      const n = Number(distRaw.replace(',', '.'));
      if (!isFinite(n) || n < 0 || n > 100000) { toast('Distância da rota inválida (0 a 100.000 km).', 'error'); return; }
      dist = Math.round(n * 100) / 100;
    }
    setLoading(btn, true);
    const r = await api('/trips/' + trip.id + '/route-info', { method: 'PATCH', body: { routeDistanceKm: dist, departureTime: dep || null, returnTime: ret || null } });
    setLoading(btn, false);
    if (r.status === 401) return;
    if (!r.ok) { toast(r.data.error || 'Não foi possível salvar os dados da rota.', 'error'); return; }
    trip.route_distance_km = r.data.route_distance_km;
    trip.departure_time = r.data.departure_time;
    trip.return_time = r.data.return_time;
    if ($('routeDistance')) $('routeDistance').value = r.data.route_distance_km != null ? r.data.route_distance_km : '';
    if ($('routeDeparture')) $('routeDeparture').value = r.data.departure_time || '';
    if ($('routeReturn')) $('routeReturn').value = r.data.return_time || '';
    toast('Dados da rota salvos.', 'success');
  }

  function showInRoute(trip) {
    stopRouteTimers();
    const started = F.parseDate(trip.started_at);
    $('content').innerHTML = '<div class="drv-view">' + stepsHtml(2) +
      '<h2>Em rota</h2><p class="sub">Você está dirigindo este veículo. A localização é compartilhada com a equipe enquanto a rota estiver ativa.</p>' +
      (trip.route_id ? '<div class="route-assigned"><div class="ra-head">' + icon('route') + ' Rota determinada</div><strong>' + esc(trip.route_title) + '</strong><div class="ra-path"><span>' + esc(trip.route_origin) + '</span>' + icon('arrow-right', 'ra-arrow') + '<span>' + esc(trip.route_destination) + '</span></div>' + routeTotalHtml(trip.route_total_km) + routeTimesHtml(trip.route_planned_departure_at, trip.route_planned_return_at, trip.route_departure_time, trip.route_return_time) + (trip.route_notes ? '<p>' + esc(trip.route_notes) + '</p>' : '') + '</div>' : '') +
      '<div class="trip-card"><span class="trip-plate">' + esc(trip.plate) + '</span>' +
        '<div class="model">' + esc(trip.brand) + ' ' + esc(trip.model) + '</div>' +
        '<div><span class="tag">Em rota</span></div>' +
      '</div>' +
      '<div class="route-info">' +
        '<div class="ri-box"><div class="lbl">Tempo em rota</div><div class="val" id="elapsedTime">00:00</div></div>' +
        '<div class="ri-box"><div class="lbl">Odômetro inicial</div><div class="val">' + F.fmtKm(trip.start_odometer) + '</div></div>' +
      '</div>' +
      '<div class="route-data"><div class="rd-title">' + icon('route') + ' Dados da rota <span>(opcional)</span></div>' +
        '<div class="rd-grid">' +
          '<div class="drv-field"><label for="routeDistance">Quilometragem da rota / distância (km)</label><input type="number" id="routeDistance" step="0.1" min="0" inputmode="decimal" value="' + esc(trip.route_distance_km != null ? trip.route_distance_km : (trip.route_total_km != null ? trip.route_total_km : '')) + '" placeholder="Ex.: 120,5"></div>' +
          '<div class="drv-field"><label for="routeDeparture">Horário de saída</label><input type="time" id="routeDeparture" value="' + esc(trip.departure_time ? String(trip.departure_time).slice(0, 5) : (timePart(trip.route_planned_departure_at) || trip.route_departure_time || F.fmtTime(trip.started_at))) + '"></div>' +
          '<div class="drv-field"><label for="routeReturn">Horário de retorno</label><input type="time" id="routeReturn" value="' + esc(trip.return_time ? String(trip.return_time).slice(0, 5) : (timePart(trip.route_planned_return_at) || trip.route_return_time || '')) + '"></div>' +
        '</div>' +
        '<div class="field-hint">Opcional — usado nos relatórios de motoristas por horário e quilometragem.</div>' +
        '<button class="btn btn-secondary btn-block" id="saveRouteInfo" type="button">' + icon('check', 'i-sm') + ' Salvar dados da rota</button>' +
      '</div>' +
      '<div class="mapbox">' +
        '<div class="maphead"><span class="lbl">' + icon('map-pin') + ' Localização atual</span><button class="btn btn-secondary" id="mapRefresh" type="button">' + icon('refresh', 'i-sm') + ' Atualizar</button></div>' +
        '<div class="mapstate" id="mapState">Obtendo sua localização…</div>' +
        '<div class="field-hint" id="mapHint" style="padding:8px 14px;margin:0;border-top:1px solid var(--line)"></div>' +
      '</div>' +
      '<div class="drv-actions">' +
        '<button class="btn btn-lg btn-block" id="finishBtn" type="button">' + icon('check-circle') + ' Finalizar rota</button>' +
        '<button class="btn btn-secondary btn-lg btn-block" id="reportIssueBtn" type="button">' + icon('alert-triangle') + ' Relatar problema</button>' +
      '</div></div>';

    $('finishBtn').addEventListener('click', () => showChecklist(trip, 'RETURN'));
    $('mapRefresh').addEventListener('click', () => locateDriver(trip));
    $('reportIssueBtn').addEventListener('click', () => openOccurrenceModal({ vehicleId: trip.vehicle_id, plate: trip.plate, tripId: trip.id }));
    $('saveRouteInfo').addEventListener('click', (e) => saveTripRouteInfo(trip, e.currentTarget));

    const updateElapsed = () => {
      const el = $('elapsedTime');
      if (!el) return;
      const base = started ? started.getTime() : Date.now();
      el.textContent = fmtElapsed(Date.now() - base);
    };
    updateElapsed();
    state.elapsedTimer = setInterval(updateElapsed, 1000);

    locateDriver(trip);
    state.locationTimer = setInterval(() => {
      if (document.hidden) return;
      if (state.trip && state.trip.id === trip.id && $('mapState')) locateDriver(trip);
    }, 30000);
  }

  /* ---------- resultado ---------- */
  function showResult(iconName, tone, title, text) {
    stopRouteTimers();
    $('content').innerHTML = '<div class="result drv-view">' +
      '<div class="icon ' + (tone || '') + '">' + icon(iconName) + '</div>' +
      '<h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' +
      '<div class="drv-actions"><button class="btn btn-lg btn-block" id="backHome" type="button">Voltar ao início</button></div>' +
      '</div>';
    $('backHome').addEventListener('click', loadState);
  }

  /* ======================================================================
     ALERTAS: CNH, MULTAS E ROTAS DETERMINADAS
     ====================================================================== */
  function cnhStatus(dateStr) {
    if (!dateStr) return null;
    const d = F.parseDate(String(dateStr).slice(0, 10) + 'T00:00:00');
    if (!d) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((d.getTime() - today.getTime()) / 86400000);
    if (days < 0) return { status: 'expired', days, date: dateStr, label: 'CNH vencida' };
    if (days === 0) return { status: 'soon', days, date: dateStr, label: 'CNH vence hoje' };
    if (days <= 30) return { status: 'soon', days, date: dateStr, label: 'CNH vence em ' + days + (days === 1 ? ' dia' : ' dias') };
    return { status: 'ok', days, date: dateStr, label: 'CNH válida' };
  }

  async function loadAlerts() {
    if (state.role && state.role !== 'DRIVER') return;
    try {
      const [finesRes, routesRes] = await Promise.all([api('/fines'), api('/routes/my')]);
      if (finesRes.ok && finesRes.data) state.fines = finesRes.data.fines || [];
      if (routesRes.ok && routesRes.data) state.assignedRoutes = routesRes.data.routes || [];
    } catch (e) { /* mantém os dados anteriores */ }
    renderAlerts();
  }

  function renderAlerts() {
    const box = $('driverAlerts');
    if (!box) return;
    const parts = [];
    const user = state.user || F.getUser() || {};
    const cnh = cnhStatus(user.license_expiry);
    if (cnh && cnh.status === 'expired') {
      parts.push('<div class="drv-alert danger">' + icon('alert-triangle') +
        '<div><strong>CNH vencida</strong><span>Vencimento em ' + esc(F.fmtDate(cnh.date)) + '. Regularize sua CNH para continuar dirigindo.</span></div></div>');
    } else if (cnh && cnh.status === 'soon') {
      parts.push('<div class="drv-alert warning">' + icon('clock') +
        '<div><strong>' + esc(cnh.label) + '</strong><span>Vencimento da CNH em ' + esc(F.fmtDate(cnh.date)) + '. Programe a renovação.</span></div></div>');
    }
    const ACT_LABELS = { ATIVO: 'Ativo', EM_ATIVIDADE: 'Em atividade', FOLGA: 'Folga', FERIAS_AFASTAMENTO: 'Férias / afastamento', IMPEDIDO: 'Impedido', SUSPENSO: 'Suspenso' };
    const act = user.activity_status || 'ATIVO';
    if (act !== 'ATIVO' && act !== 'EM_ATIVIDADE') {
      const actLbl = ACT_LABELS[act] || act;
      const danger = act === 'SUSPENSO' || act === 'IMPEDIDO';
      parts.push('<div class="drv-alert ' + (danger ? 'danger' : 'warning') + '">' + icon('user') +
        '<div><strong>Status: ' + esc(actLbl) + '</strong><span>Você está com status "' + esc(actLbl) + '" e não pode iniciar viagens até que o administrativo atualize seu status.</span></div></div>');
    }
    const pendingFines = (state.fines || []).filter((f) => !f.acknowledged_at);
    pendingFines.forEach((f) => {
      const amount = (f.amount !== null && f.amount !== undefined && f.amount !== '')
        ? ' · ' + Number(f.amount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        : '';
      parts.push('<div class="drv-alert danger fine-alert">' + icon('alert-triangle') +
        '<div class="fine-body"><strong>Alerta de multa</strong><span>' + esc(f.description) + '</span>' +
        '<div class="fine-meta">' + icon('calendar') + ' ' + esc(F.fmtDateTime(f.fine_date)) + ' ' + icon('map-pin') + ' ' + esc(f.location) + esc(amount) + '</div>' +
        '<button class="btn btn-secondary btn-sm" type="button" data-fine-ack="' + esc(f.id) + '">' + icon('check', 'i-sm') + ' Estou ciente</button></div></div>');
    });
    if (!parts.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    box.innerHTML = parts.join('');
  }

  function timePart(dt) {
    const m = String(dt || '').match(/[ T](\d{2}:\d{2})/);
    return m ? m[1] : '';
  }
  function routeTimesHtml(plannedDep, plannedRet, timeDep, timeRet) {
    const depTxt = plannedDep ? F.fmtDateTime(plannedDep) : (timeDep || '');
    const retTxt = plannedRet ? F.fmtDateTime(plannedRet) : (timeRet || '');
    if (!depTxt && !retTxt) return '';
    let txt = '';
    if (depTxt) txt += 'Saída prevista: <b>' + esc(depTxt) + '</b>';
    if (retTxt) txt += (txt ? ' · ' : '') + 'Retorno previsto: <b>' + esc(retTxt) + '</b>';
    return '<div class="ra-times">' + icon('clock') + ' ' + txt + '</div>';
  }
  function routeTotalHtml(km) {
    if (km === null || km === undefined || km === '') return '';
    return '<div class="ra-times">' + icon('gauge') + ' Percurso total: <b>' + esc(F.fmtKmExact(km)) + '</b></div>';
  }

  function routeCardHtml() {
    const list = state.assignedRoutes || [];
    if (!list.length) return '';
    const r = list[0];
    return '<div class="route-assigned"><div class="ra-head">' + icon('route') + ' Rota determinada pelo administrativo</div>' +
      '<strong>' + esc(r.title) + '</strong>' +
      '<div class="ra-path"><span>' + esc(r.origin) + '</span>' + icon('arrow-right', 'ra-arrow') + '<span>' + esc(r.destination) + '</span></div>' +
      routeTotalHtml(r.total_distance_km) +
      routeTimesHtml(r.planned_departure_at, r.planned_return_at, r.departure_time, r.return_time) +
      (r.notes ? '<p>' + esc(r.notes) + '</p>' : '') +
      (list.length > 1 ? '<small>+ ' + (list.length - 1) + ' rota(s) determinada(s) em sequência</small>' : '') +
    '</div>';
  }

  /* ======================================================================
     RELATO DE PROBLEMA COM FOTOS/VÍDEOS
     ====================================================================== */
  function openOccurrenceModal(ctx) {
    state.reportCtx = ctx;
    state.reportFiles = [];
    $('occSub').textContent = 'Veículo ' + ctx.plate + ' — descreva o problema e anexe fotos ou vídeos curtos.';
    $('occDesc').value = '';
    $('occFiles').value = '';
    $('occFilesPreview').innerHTML = '';
    hideAlert($('occMsg'));
    F.openOverlay($('occModal'));
  }
  function closeOccurrenceModal() {
    F.closeOverlay($('occModal'));
    state.reportCtx = null;
    state.reportFiles = [];
  }
  function updateOccFilesPreview() {
    const input = $('occFiles');
    const files = input && input.files ? Array.from(input.files) : [];
    state.reportFiles = files;
    const box = $('occFilesPreview');
    if (!files.length) { box.innerHTML = ''; return; }
    box.innerHTML = files.map((f) => {
      const isVideo = /^video\//.test(f.type);
      const sizeKb = f.size / 1024;
      const size = sizeKb >= 1024 ? (sizeKb / 1024).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(sizeKb)) + ' KB';
      const limit = isVideo ? 30 * 1024 * 1024 : 8 * 1024 * 1024;
      const bad = f.size > limit || !/^(image|video)\//.test(f.type);
      return '<div class="occ-file">' + icon(isVideo ? 'video' : 'image') + '<b>' + esc(f.name) + '</b><span>' + esc(size) + '</span>' + (bad ? '<span class="bad">inválido</span>' : '') + '</div>';
    }).join('');
  }
  async function submitOccurrence(e) {
    if (e) e.preventDefault();
    const ctx = state.reportCtx;
    if (!ctx) return;
    const msg = $('occMsg');
    hideAlert(msg);
    const desc = $('occDesc').value.trim();
    const files = $('occFiles').files ? Array.from($('occFiles').files) : [];
    if (desc.length < 3) { showAlert(msg, 'Descreva o problema com pelo menos 3 caracteres.'); return; }
    if (files.length > 4) { showAlert(msg, 'Envie no máximo 4 arquivos.'); return; }
    const fd = new FormData();
    fd.append('vehicleId', ctx.vehicleId);
    if (ctx.tripId) fd.append('tripId', ctx.tripId);
    fd.append('description', desc);
    files.forEach((f) => fd.append('media[]', f));
    const btn = $('occSend');
    setLoading(btn, true);
    const r = await api('/occurrences', { method: 'POST', body: fd });
    setLoading(btn, false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || 'Não foi possível enviar o relato.'); return; }
    closeOccurrenceModal();
    toast('Problema relatado com sucesso. Obrigado!', 'success');
  }

  /* ======================================================================
     EVENTOS
     ====================================================================== */
  function wireEvents() {
    // login / cadastro
    $('loginForm').addEventListener('submit', doLogin);
    $('registerForm').addEventListener('submit', doRegister);
    $('togglePass').addEventListener('click', () => {
      const input = $('password');
      input.type = input.type === 'password' ? 'text' : 'password';
      updatePeekIcon();
    });
    $('showRegister').addEventListener('click', () => {
      $('loginBox').classList.add('hidden');
      $('registerBox').classList.remove('hidden');
      hideAlert($('registerMsg'));
      try { $('regName').focus(); } catch (e) {}
    });
    $('showLogin').addEventListener('click', () => {
      showLoginPanel();
      try { $('email').focus(); } catch (e) {}
    });
    $('backToAreas').addEventListener('click', () => { window.location.href = '/index.html'; });

    // menu do usuário (Perfil / Sair)
    $('driverUserBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if ($('driverUserMenu').classList.contains('hidden')) openUserMenu(); else closeUserMenu();
    });
    $('driverUserMenu').addEventListener('click', (e) => {
      const item = e.target.closest('[data-user-action]');
      if (!item) return;
      const action = item.getAttribute('data-user-action');
      closeUserMenu();
      if (action === 'profile') {
        F.openProfile({
          user: state.user || F.getUser(),
          onUpdated: (user) => {
            state.user = Object.assign({}, state.user, user);
            updateDriverIdentity();
            renderAlerts();
          }
        });
      } else if (action === 'logout') {
        logout();
      }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('.drv-user-wrap')) closeUserMenu(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeUserMenu(); });

    // app
    $('menuBtn').addEventListener('click', openDrawer);
    $('drawerBg').addEventListener('click', closeDrawer);
    $('menuDrawer').addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (b) goArea(b.getAttribute('data-go'));
    });

    // delegação dentro do conteúdo dinâmico
    $('content').addEventListener('click', (e) => {
      const veh = e.target.closest('[data-vehicle-id]');
      if (veh) {
        const v = state.availableVehicles.find((x) => x.id === veh.getAttribute('data-vehicle-id'));
        if (v) showVehicleDetail(v);
        return;
      }
      const back = e.target.closest('[data-nav="vehicles"]');
      if (back) showVehicles();
    });

    // alertas (CNH / multas)
    $('driverAlerts').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-fine-ack]');
      if (!btn) return;
      const id = btn.getAttribute('data-fine-ack');
      btn.disabled = true;
      const r = await api('/fines/' + id + '/acknowledge', { method: 'PATCH' });
      if (r.status === 401) return;
      if (!r.ok) { btn.disabled = false; toast(r.data.error || 'Erro ao confirmar ciência.', 'error'); return; }
      const fine = state.fines.find((f) => f.id === id);
      if (fine) fine.acknowledged_at = r.data.acknowledged_at || new Date().toISOString();
      toast('Ciência da multa registrada.', 'success');
      renderAlerts();
    });

    // modal de relato de problema
    $('occModal').addEventListener('click', (e) => { if (e.target === $('occModal')) closeOccurrenceModal(); });
    $('occModal').addEventListener('overlay-close', closeOccurrenceModal);
    $('occClose').addEventListener('click', closeOccurrenceModal);
    $('occCancel').addEventListener('click', closeOccurrenceModal);
    $('occForm').addEventListener('submit', submitOccurrence);
    $('occFiles').addEventListener('change', updateOccFilesPreview);
  }

  F.onUnauthorized(handleUnauthorized);
  let booted = false;
  function start() { if (booted) return; booted = true; boot(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
