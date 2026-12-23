/* ==========================================================================
   Painel administrativo / revisor
   ========================================================================== */
(function () {
  'use strict';
  const F = window.Fleet;
  const { icon, esc, api, toast, confirmDialog } = F;
  const $ = (id) => document.getElementById(id);

  /* ---------- constantes ---------- */
  const STATUS = { AVAILABLE: 'Disponível', IN_ROUTE: 'Em rota', MAINTENANCE: 'Em manutenção', AWAITING_REVISION: 'Aguardando revisão', INACTIVE: 'Inativo' };
  const DSTATUS = { PENDING: 'Pendente', ACTIVE: 'Ativo', INACTIVE: 'Inativo' };
  const ACTIVITY_LABELS = {
    ATIVO: 'Ativo', IMPEDIDO: 'Impedido', SUSPENSO: 'Suspenso',
    FERIAS_AFASTAMENTO: 'Férias / afastamento', FOLGA: 'Folga'
  };
  const ACTIVITY_HELP = {
    ATIVO: 'Conta ativa: o motorista fica Livre para receber rotas e iniciar viagens; com rota vigente escolhida ou marcada no calendário (dentro dos dias e horários marcados) aparece como Ocupado (ou Em Atividade em viagem sem rota vigente).',
    IMPEDIDO: 'Conta impedida temporariamente (ex.: CNH vencida, documento irregular, restrição de saúde). Status de atividade: Bloqueado (Impedido). Informe motivo e prazo.',
    SUSPENSO: 'Conta suspensa (disciplinar/administrativa). Status de atividade: Bloqueado (Suspenso). Informe motivo, processo e prazo.',
    FERIAS_AFASTAMENTO: 'Férias ou afastamento temporário (atestado, licença). Status de atividade: Ausente (não disponível). Informe motivo e retorno/término.',
    FOLGA: 'Folga programada. Status de atividade: Ausente (não disponível). Informe motivo e período.'
  };
  const CSTATUS = { SUBMITTED: 'A validar', APPROVED: 'Aprovado', REJECTED: 'Reprovado' };
  const VST = { AVAILABLE: 'Disponível', IN_ROUTE: 'Em rota', MAINTENANCE: 'Manutenção', AWAITING_REVISION: 'Aguard. revisão', INACTIVE: 'Inativo' };
  const TST = { ACTIVE: 'Em andamento', COMPLETED: 'Concluída', ABORTED: 'Abortada' };
  const TAB_TITLES = { fleet: 'Dashboard', vehicles: 'Veículos', drivers: 'Motoristas', reviewers: 'Revisores', maint: 'Manutenção', routes: 'Rotas', occurrences: 'Ocorrências', reports: 'Relatórios' };
  const ROUTE_STATUS = { ASSIGNED: 'Vinculada', IN_PROGRESS: 'Em andamento', COMPLETED: 'Concluída', CANCELED: 'Cancelada', SUSPENDED: 'Suspensa' };
  const OCC_STATUS = { OPEN: 'Aberta', RESOLVED: 'Resolvida' };
  const ROLE_INTENT = {
    ADMIN: { label: 'Área Administrativa', icon: 'chart', sub: 'Acesso restrito ao administrador.' },
    REVIEWER: { label: 'Área do Revisor', icon: 'wrench', sub: 'Acesso restrito ao revisor.' }
  };
  const CHECKUP = [
    { group: 'Segurança', items: ['Freios', 'Pneus e estepe', 'Cintos de segurança', 'Suspensão e direção'] },
    { group: 'Iluminação e sinalização', items: ['Faróis (alto e baixo)', 'Lanternas e setas', 'Buzina'] },
    { group: 'Mecânica e fluidos', items: ['Motor / parte mecânica', 'Parte elétrica', 'Níveis (óleo, água, fluidos)', 'Vazamentos'] },
    { group: 'Visibilidade', items: ['Para-brisa e vidros', 'Retrovisores', 'Limpadores / palhetas'] },
    { group: 'Equipamentos e documentação', items: ['Extintor (validade)', 'Kit de emergência (triângulo, macaco, chave)', 'Documentação (CRLV / licenciamento)'] }
  ];
  const REPORTS = [
    { k: 'summary', label: 'Resumo geral', icon: 'chart' },
    { k: 'by-driver', label: 'Todos os motoristas', icon: 'users' },
    { k: 'driver-ranking', label: 'Ranking de quilometragem', icon: 'award' },
    { k: 'driver-hours', label: 'Motoristas por horário', icon: 'clock' },
    { k: 'fines', label: 'Multas', icon: 'alert-triangle' },
    { k: 'by-vehicle', label: 'Todos os veículos', icon: 'truck' },
    { k: 'period', label: 'Por período', icon: 'calendar', period: true },
    { k: 'revisions', label: 'Revisões', icon: 'shield' },
    { k: 'driver-vehicle', label: 'Motorista × Veículo', icon: 'route' },
    { k: 'driver-detail', label: 'Motoristas', icon: 'user', entity: 'DRIVER' },
    { k: 'vehicle-detail', label: 'Veículos', icon: 'car', entity: 'VEHICLE' },
    { k: 'reviewer-detail', label: 'Revisores', icon: 'wrench', entity: 'REVIEWER' }
  ];
  const ENTITY_LABELS = { DRIVER: 'Motorista', REVIEWER: 'Revisor', VEHICLE: 'Veículo' };

  /* ---------- estado ---------- */
  const state = {
    user: null, role: '', tab: 'fleet', loginIntent: null,
    vehicles: [], fleetLoaded: false,
    vehVehicles: [], vehLoaded: false, vehDetailId: null,
    queue: [], queueLoaded: false,
    editingId: null,
    userRole: 'DRIVER', userMode: 'new', editUserId: null, userCache: {},
    drivers: [], driversLoaded: false,
    reviewers: [], reviewersLoaded: false,
    userPreselect: null,
    inspectId: null, checkup: {}, inspectNotes: '',
    routes: [], routesLoaded: false, routeEditingId: null,
    occurrences: [], occurrencesLoaded: false,
    overview: null,
    fineDriverId: null,
    statusDrivers: [], statusDriverId: null,
    activityDrivers: [], activityVehicles: [], activityRoutes: [], activityDriverId: null, activityPreferredVehicleId: null,
    resolveOccurrenceId: null,
    reportsInited: false, activeReport: 'summary', entityCache: {},
    pollTimer: null, refreshing: false
  };

  /* ---------- helpers de UI ---------- */
  function emptyState(iconName, title, text) {
    return '<div class="empty-state"><div class="ico">' + icon(iconName) + '</div><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p></div>';
  }
  function showAlert(el, message, type) {
    el.className = 'alert' + (type ? ' ' + type : '');
    el.innerHTML = icon(type === 'ok' ? 'check-circle' : (type === 'info' ? 'info' : 'alert-circle')) + '<span>' + esc(message) + '</span>';
  }
  function hideAlert(el) { el.className = 'alert hidden'; el.innerHTML = ''; }
  function setLoading(btn, on) {
    if (!btn) return;
    btn.classList.toggle('is-loading', !!on);
    btn.disabled = !!on;
  }
  function normalize(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  const truthy = (v) => v === 1 || v === '1' || v === true;

  /* ======================================================================
     SESSÃO / LOGIN
     ====================================================================== */
  function showLogin() {
    $('appView').classList.add('hidden');
    $('loginView').classList.remove('hidden');
    backToRoles();
  }

  function backToRoles() {
    $('loginForm').classList.add('hidden');
    $('roleSelect').classList.remove('hidden');
    $('loginSub').textContent = 'Escolha seu perfil para continuar.';
    hideAlert($('loginMsg'));
    $('email').value = '';
    $('password').value = '';
    state.loginIntent = null;
  }

  function chooseRole(intent) {
    if (intent === 'DRIVER') { window.location.href = '/motorista.html'; return; }
    const info = ROLE_INTENT[intent];
    if (!info) return;
    state.loginIntent = intent;
    $('roleSelect').classList.add('hidden');
    $('loginForm').classList.remove('hidden');
    $('loginSub').textContent = info.sub;
    $('areaTag').innerHTML = icon(info.icon) + ' ' + esc(info.label);
    hideAlert($('loginMsg'));
    try { $('email').focus(); } catch (e) {}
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
    if (state.loginIntent && state.loginIntent !== r.data.role && r.data.role !== 'DRIVER') {
      toast('Você entrou como ' + F.roleLabel(r.data.role) + '.', 'info');
    }
    $('password').value = '';
    F.scheduleRefresh();
    enterApp();
  }

  function logout(nextIntent) {
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
    F.stopRefreshLoop();
    F.clearSession();
    [ $('vehicleModal'), $('userModal'), $('inspectModal'), $('routeModal'), $('fineModal'), $('statusModal'), $('activityModal'), $('vehDetailModal'), $('occResolveModal') ].forEach((m) => F.closeOverlay(m));
    state.user = null; state.role = ''; state.vehicles = []; state.fleetLoaded = false;
    state.vehVehicles = []; state.vehLoaded = false; state.vehDetailId = null;
    state.queue = []; state.queueLoaded = false; state.drivers = []; state.driversLoaded = false;
    state.reviewers = []; state.reviewersLoaded = false; state.userPreselect = null;
    state.routes = []; state.routesLoaded = false; state.occurrences = []; state.occurrencesLoaded = false; state.overview = null;
    state.activityDrivers = []; state.activityVehicles = []; state.activityRoutes = []; state.activityDriverId = null; state.activityPreferredVehicleId = null;
    state.editingId = null; state.inspectId = null; state.checkup = {}; state.inspectNotes = '';
    state.reportsInited = false; state.activeReport = 'summary'; state.entityCache = {};
    closeUserMenu();
    closeSidebar();
    showLogin();
    if (nextIntent === 'ADMIN' || nextIntent === 'REVIEWER') chooseRole(nextIntent);
    window.scrollTo(0, 0);
  }

  function handleUnauthorized() {
    const inApp = !$('appView').classList.contains('hidden');
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
    state.user = null; state.role = '';
    [ $('vehicleModal'), $('userModal'), $('inspectModal'), $('routeModal'), $('fineModal'), $('statusModal'), $('activityModal'), $('vehDetailModal'), $('occResolveModal') ].forEach((m) => F.closeOverlay(m));
    closeSidebar();
    $('appView').classList.add('hidden');
    $('loginView').classList.remove('hidden');
    backToRoles();
    if (inApp) toast('Sua sessão expirou. Entre novamente.', 'warning');
  }

  function applyRoleVisibility() {
    const isAdmin = state.role === 'ADMIN', isReviewer = state.role === 'REVIEWER';
    document.querySelectorAll('.adminOnly').forEach((el) => el.classList.toggle('hidden', !isAdmin));
    document.querySelectorAll('.reviewerOnly').forEach((el) => el.classList.toggle('hidden', !isReviewer));
    const user = state.user || {};
    const name = user.name || user.email || 'Usuário';
    $('userName').textContent = name;
    $('sideUserName').textContent = name;
    $('sideUserEmail').textContent = user.email || '';
    if ($('userMenuName')) $('userMenuName').textContent = name;
    if ($('userMenuEmail')) $('userMenuEmail').textContent = user.email || '';
    F.applyAvatar($('userAvatar'), user);
    F.applyAvatar($('sideAvatar'), user);
    $('roleTag').textContent = F.roleLabel(state.role);
  }

  function openUserMenu() {
    $('userMenu').classList.remove('hidden');
    $('userMenuBtn').setAttribute('aria-expanded', 'true');
  }
  function closeUserMenu() {
    const menu = $('userMenu');
    if (!menu) return;
    menu.classList.add('hidden');
    $('userMenuBtn').setAttribute('aria-expanded', 'false');
  }

  function enterApp() {
    if (state.role === 'DRIVER') {
      confirmDialog({
        title: 'Você está na área da equipe',
        message: 'Você está logado como Motorista. Esta é a área da Equipe (Administrativo/Revisor). Deseja sair da conta de Motorista?',
        confirmText: 'Sair da conta', cancelText: 'Ir para área do Motorista'
      }).then((ok) => {
        if (ok) logout();
        else window.location.href = '/motorista.html';
      });
      return;
    }
    $('loginView').classList.add('hidden');
    $('appView').classList.remove('hidden');
    applyRoleVisibility();
    if (state.role === 'ADMIN') loadRoutes(true);
    loadOccurrences(true);
    if (!state.pollTimer) {
      state.pollTimer = setInterval(() => {
        if (document.hidden || !$('appView') || $('appView').classList.contains('hidden')) return;
        if (F.topOverlay()) return;
        if (state.tab === 'fleet') { loadFleet(true); loadOverview(true); }
        else if (state.tab === 'vehicles') loadVehiclesScreen(true);
        else if (state.tab === 'maint') loadQueue(true);
        else if (state.tab === 'occurrences') loadOccurrences(true);
      }, 20000);
    }
    showTab(state.role === 'REVIEWER' ? 'maint' : 'fleet');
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
        F.scheduleRefresh();
        enterApp();
        return;
      }
      if (r.status === 401 || r.status === 403) F.clearSession();
    } else {
      F.clearSession();
    }
    showLogin();
  }

  /* ======================================================================
     NAVEGAÇÃO
     ====================================================================== */
  function openSidebar() {
    $('sidebar').classList.add('open');
    $('sidebarBackdrop').classList.remove('hidden');
  }
  function closeSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebarBackdrop').classList.add('hidden');
  }

  function showTab(tab) {
    if ((tab === 'drivers' || tab === 'reviewers' || tab === 'reports' || tab === 'routes') && state.role !== 'ADMIN') tab = 'fleet';
    if (tab === 'maint' && state.role !== 'REVIEWER') tab = 'fleet';
    state.tab = tab;
    ['fleet', 'vehicles', 'drivers', 'reviewers', 'maint', 'routes', 'occurrences', 'reports'].forEach((k) => {
      const v = $(k + 'View');
      if (v) v.classList.toggle('hidden', k !== tab);
    });
    document.querySelectorAll('#sideNav [data-tab]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === tab));
    $('pageTitle').textContent = TAB_TITLES[tab] || 'Painel';
    closeSidebar();
    if (tab === 'fleet') { loadFleet(); loadOverview(); }
    else if (tab === 'vehicles') loadVehiclesScreen();
    else if (tab === 'drivers') loadDrivers();
    else if (tab === 'reviewers') loadReviewers();
    else if (tab === 'maint') loadQueue();
    else if (tab === 'routes') loadRoutes();
    else if (tab === 'occurrences') loadOccurrences();
    else if (tab === 'reports') initReports();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function goArea(area) {
    closeSidebar();
    const cur = state.role === 'ADMIN' ? 'admin' : (state.role === 'REVIEWER' ? 'revisor' : '');
    if (area === cur) {
      if (area === 'admin') showTab('fleet');
      else if (area === 'revisor') showTab('maint');
      return;
    }
    const target = area === 'motorista' ? 'Motorista' : (area === 'admin' ? 'Administrativo' : 'Revisor');
    confirmDialog({
      title: 'Trocar de área',
      message: 'Você está logado como ' + F.roleLabel(state.role) + '. Para acessar a área de ' + target + ' é necessário sair da conta atual. Deseja sair agora?',
      confirmText: 'Sair e trocar', cancelText: 'Cancelar'
    }).then((ok) => {
      if (!ok) return;
      if (area === 'motorista') {
        F.stopRefreshLoop(); F.clearSession();
        window.location.href = '/motorista.html';
      } else {
        logout(area === 'admin' ? 'ADMIN' : 'REVIEWER');
      }
    });
  }

  /* ======================================================================
     FROTA
     ====================================================================== */
  async function loadFleet(silent) {
    if (!silent) {
      if (!state.fleetLoaded) $('fleet').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Carregando frota…</span></div>';
    }
    const r = await api('/vehicles');
    if (r.status === 401) return;
    if (r.status === 403) {
      $('summary').innerHTML = '';
      $('fleet').innerHTML = emptyState('shield', 'Sem permissão', 'Seu perfil não tem acesso à frota.');
      return;
    }
    if (!r.ok) {
      if (!silent) toast(r.data.error || 'Erro ao carregar a frota.', 'error');
      if (!state.fleetLoaded) $('fleet').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', 'Não foi possível obter a lista de veículos.');
      return;
    }
    state.vehicles = r.data.vehicles || [];
    state.fleetLoaded = true;
    renderSummary();
    renderFleetList();
    $('updatedAt').textContent = 'Atualizado às ' + F.fmtTime(new Date());
  }

  function renderSummary() {
    const vs = state.vehicles;
    const c = { AVAILABLE: 0, IN_ROUTE: 0, MAINTENANCE: 0, AWAITING_REVISION: 0, INACTIVE: 0 };
    vs.forEach((v) => { if (c[v.status] !== undefined) c[v.status]++; });
    const active = $('fleetStatus').value;
    const items = [
      { key: 'AVAILABLE', cls: 'ok', ico: 'check-circle', n: c.AVAILABLE, label: 'Disponíveis' },
      { key: 'IN_ROUTE', cls: 'route', ico: 'navigation', n: c.IN_ROUTE, label: 'Em rota' },
      { key: 'MAINTENANCE', cls: 'maint', ico: 'wrench', n: c.MAINTENANCE, label: 'Em manutenção' },
      { key: 'AWAITING_REVISION', cls: 'rev', ico: 'clock', n: c.AWAITING_REVISION, label: 'Aguardando revisão' },
      { key: '', cls: '', ico: 'truck', n: vs.length, label: 'Total de veículos', total: true }
    ];
    $('summary').innerHTML = items.map((it) =>
      '<button type="button" class="stat ' + it.cls + (it.total ? ' total' : '') + (active === it.key ? ' active' : '') + '" data-status="' + it.key + '" aria-pressed="' + (active === it.key) + '">' +
        '<span class="stat-top"><span class="stat-ico">' + icon(it.ico) + '</span></span>' +
        '<span class="stat-n">' + it.n + '</span>' +
        '<span class="stat-l">' + it.label + '</span>' +
      '</button>'
    ).join('');
  }

  function filteredFleet() {
    const q = normalize($('fleetSearch').value.trim());
    const st = $('fleetStatus').value;
    return state.vehicles.filter((v) => {
      if (st && v.status !== st) return false;
      if (!q) return true;
      return normalize([v.plate, v.brand, v.model, v.year].join(' ')).includes(q);
    });
  }

  function renderFleetList() {
    if (!state.fleetLoaded) return;
    const total = state.vehicles.length;
    const list = filteredFleet();
    $('fleetCount').textContent = list.length + ' de ' + total + (total === 1 ? ' veículo' : ' veículos');
    if (!total) {
      $('fleet').innerHTML = emptyState('truck', 'Sua frota começa aqui', 'Cadastre o primeiro veículo para acompanhar disponibilidade, quilometragem e revisões.');
      return;
    }
    if (!list.length) {
      $('fleet').innerHTML = emptyState('search', 'Nenhum veículo encontrado', 'Ajuste a busca ou o filtro de situação para ver outros veículos.');
      return;
    }
    $('fleet').innerHTML = '<div class="grid">' + list.map(vehicleCard).join('') + '</div>';
  }

  function vehicleCard(v) {
    const cur = Number(v.current_odometer) || 0;
    const last = Number(v.last_revision_odometer) || 0;
    const thr = Math.max(1, Number(v.revision_threshold_km) || 10000);
    const rem = last + thr - cur;
    const used = Math.max(0, Math.min(1, (cur - last) / thr));
    const pct = Math.round(used * 100);
    const due = rem <= 0;
    const warn = !due && pct >= 80;
    const meterCls = due ? ' due' : (warn ? ' warn' : '');
    const revLabel = due ? 'Revisão vencida' : 'Próxima revisão em ' + F.fmtKm(rem);

    const admin = state.role === 'ADMIN';
    const canReview = (admin || state.role === 'REVIEWER') && v.status === 'AVAILABLE';
    let actions = '';
    if (admin) {
      actions += '<button class="btn btn-secondary btn-sm" type="button" data-action="edit" data-id="' + esc(v.id) + '">' + icon('edit', 'i-sm') + ' Editar</button>';
      if (v.status === 'INACTIVE') {
        actions += '<button class="btn btn-secondary btn-sm" type="button" data-action="activate" data-id="' + esc(v.id) + '">' + icon('rotate-ccw', 'i-sm') + ' Reativar</button>';
      } else if (v.status === 'AVAILABLE') {
        actions += '<button class="btn btn-danger-soft btn-sm" type="button" data-action="inactivate" data-id="' + esc(v.id) + '">' + icon('power', 'i-sm') + ' Inativar</button>';
      }
    }
    if (canReview) {
      actions += '<button class="btn btn-secondary btn-sm" type="button" data-action="review" data-id="' + esc(v.id) + '">' + icon('shield', 'i-sm') + ' Revisão</button>';
    }

    let locRow = '';
    if (v.last_lat != null && v.last_lng != null) {
      const url = 'https://www.google.com/maps?q=' + encodeURIComponent(v.last_lat + ',' + v.last_lng);
      locRow = '<div class="info-row">' + icon('map-pin') + '<span>Localização</span><a href="' + url + '" target="_blank" rel="noopener">' + esc(F.fmtTime(v.last_location_at)) + ' ' + icon('external', 'i-sm') + '</a></div>';
    }

    return '<article class="vcard s-' + esc(v.status) + '">' +
      '<div class="vcard-top">' +
        '<span class="plate-box"><span class="plate-country">BRASIL</span>' + esc(v.plate) + '</span>' +
        '<span class="badge ' + esc(v.status) + '">' + esc(STATUS[v.status] || v.status) + '</span>' +
      '</div>' +
      '<div class="vcard-model">' + esc(v.brand) + ' ' + esc(v.model) + ' · ' + esc(v.year) + '</div>' +
      '<div class="vcard-metrics">' +
        '<div><div class="metric-label">' + icon('gauge', 'i-sm') + ' Hodômetro</div><div class="metric-value">' + F.fmtInt(cur) + ' <small>km</small></div></div>' +
        '<div><div class="rev-line' + (due ? ' due' : '') + '"><span>' + esc(revLabel) + '</span><b>' + pct + '%</b></div>' +
        '<div class="meter' + meterCls + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="Progresso até a próxima revisão"><span style="width:' + pct + '%"></span></div></div>' +
      '</div>' +
      '<div class="vcard-info">' +
        '<div class="info-row">' + icon('user') + '<span>Últ. motorista</span><b>' + (v.last_driver ? esc(v.last_driver) : '—') + '</b></div>' +
        '<div class="info-row">' + icon('wrench') + '<span>Últ. revisor</span><b>' + (v.last_reviewer ? esc(v.last_reviewer) : '—') + '</b></div>' +
        (v.current_route ? '<div class="info-row">' + icon('route') + '<span>Rota atual</span><b>' + esc(v.current_route) + '</b></div>' : '') +
        locRow +
      '</div>' +
      (actions ? '<div class="vcard-actions">' + actions + '</div>' : '') +
    '</article>';
  }

  function findVehicle(id) {
    return state.vehicles.find((v) => v.id === id) || state.vehVehicles.find((v) => v.id === id);
  }
  function refreshVehicleViews() {
    loadFleet(true);
    if (state.vehLoaded || state.tab === 'vehicles') loadVehiclesScreen(true);
    loadOverview(true);
  }

  async function deleteVehicle(id) {
    const v = findVehicle(id);
    if (!v) return;
    const ok = await confirmDialog({
      title: 'Apagar veículo',
      message: 'Atenção: apagar definitivamente o veículo ' + v.plate + ' (' + v.brand + ' ' + v.model + ')? Esta ação remove o veículo do cadastro e não pode ser desfeita. Veículos com histórico, viagens, rotas, ocorrências ou motorista vinculado não podem ser apagados.',
      confirmText: 'Apagar veículo', cancelText: 'Cancelar', danger: true
    });
    if (!ok) return;
    const r = await api('/vehicles/' + id, { method: 'DELETE' });
    if (r.status === 401) return;
    if (!r.ok) return toast(r.data.error || 'Erro ao apagar veículo.', 'error');
    toast('Veículo ' + (r.data.plate || v.plate) + ' apagado.', 'success');
    if (state.vehDetailId === id) closeVehicleDetail();
    refreshVehicleViews();
  }

  async function onFleetAction(action, id) {
    const v = findVehicle(id);
    if (!v) return;
    if (action === 'edit') { openVehicleModal(v); return; }
    if (action === 'review') {
      const ok = await confirmDialog({
        title: 'Enviar para revisão',
        message: 'Enviar ' + v.plate + ' para revisão? Ele sairá de circulação até o revisor concluir a inspeção.',
        confirmText: 'Enviar para revisão'
      });
      if (!ok) return;
      const r = await api('/vehicles/' + id + '/send-to-review', { method: 'PATCH' });
      if (r.status === 401) return;
      if (!r.ok) return toast(r.data.error || 'Erro ao enviar para revisão.', 'error');
      toast(v.plate + ' enviado para revisão.', 'success');
      refreshVehicleViews();
      return;
    }
    if (action === 'inactivate') {
      const ok = await confirmDialog({
        title: 'Inativar veículo',
        message: 'Inativar ' + v.plate + '? Ele deixará de aparecer para check-in dos motoristas.',
        confirmText: 'Inativar', danger: true
      });
      if (!ok) return;
      const r = await api('/vehicles/' + id + '/inactivate', { method: 'PATCH' });
      if (r.status === 401) return;
      if (!r.ok) return toast(r.data.error || 'Erro ao inativar veículo.', 'error');
      toast(v.plate + ' inativado.', 'success');
      refreshVehicleViews();
      return;
    }
    if (action === 'activate') {
      const r = await api('/vehicles/' + id + '/activate', { method: 'PATCH' });
      if (r.status === 401) return;
      if (!r.ok) return toast(r.data.error || 'Erro ao reativar veículo.', 'error');
      const st = r.data.status;
      toast(v.plate + (st === 'AVAILABLE' ? ' reativado e disponível.' : ' reativado como ' + (STATUS[st] || st) + '.'), 'success');
      refreshVehicleViews();
    }
  }

  /* ---------- modal de veículo ---------- */
  function openVehicleModal(v) {
    state.editingId = v ? v.id : null;
    $('vmTitle').textContent = v ? 'Editar veículo' : 'Cadastrar veículo';
    $('vmSub').textContent = v ? 'A placa não pode ser alterada.' : 'Preencha os dados do veículo.';
    hideAlert($('vmMsg'));
    $('vmPlate').value = v ? v.plate : '';
    $('vmPlate').disabled = !!v;
    $('vmBrand').value = v ? v.brand : '';
    $('vmModel').value = v ? v.model : '';
    $('vmYear').value = v ? v.year : '';
    $('vmOdo').value = v ? v.current_odometer : '';
    $('vmThreshold').value = v ? v.revision_threshold_km : '10000';
    $('vmSave').textContent = v ? 'Salvar alterações' : 'Cadastrar veículo';
    F.openOverlay($('vehicleModal'));
  }
  function closeVehicleModal() { F.closeOverlay($('vehicleModal')); state.editingId = null; }

  async function saveVehicle(e) {
    if (e) e.preventDefault();
    const msg = $('vmMsg');
    hideAlert(msg);
    const plate = $('vmPlate').value.trim().toUpperCase();
    const brand = $('vmBrand').value.trim(), model = $('vmModel').value.trim();
    const year = Number($('vmYear').value), odo = Number($('vmOdo').value === '' ? 0 : $('vmOdo').value);
    const thr = Number($('vmThreshold').value === '' ? 10000 : $('vmThreshold').value);

    if (!state.editingId && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(plate.replace(/[^A-Za-z0-9]/g, ''))) {
      showAlert(msg, 'Placa inválida. Use o formato ABC1234 ou ABC1D23.'); return;
    }
    if (brand.length < 2) { showAlert(msg, 'Informe a marca do veículo.'); return; }
    if (!model) { showAlert(msg, 'Informe o modelo do veículo.'); return; }
    if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) { showAlert(msg, 'Informe um ano válido.'); return; }
    if (!Number.isInteger(odo) || odo < 0) { showAlert(msg, 'Informe um hodômetro válido (número inteiro não negativo).'); return; }
    if (!Number.isInteger(thr) || thr < 100 || thr > 1000000) { showAlert(msg, 'O intervalo de revisão deve ficar entre 100 e 1.000.000 km.'); return; }

    const payload = { brand, model, year, currentOdometer: odo, revisionThresholdKm: thr };
    setLoading($('vmSave'), true);
    let r;
    if (state.editingId) r = await api('/vehicles/' + state.editingId, { method: 'PATCH', body: payload });
    else { payload.plate = plate; r = await api('/vehicles', { method: 'POST', body: payload }); }
    setLoading($('vmSave'), false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || 'Erro ao salvar veículo.'); return; }
    const wasEdit = !!state.editingId;
    closeVehicleModal();
    toast(wasEdit ? 'Veículo atualizado com sucesso.' : 'Veículo cadastrado com sucesso.', 'success');
    refreshVehicleViews();
  }

  /* ======================================================================
     TELA VEÍCULOS (estilo área do motorista: lista em cartões + detalhe)
     ====================================================================== */
  async function loadVehiclesScreen(silent) {
    if (!silent && !state.vehLoaded) $('vehiclesList').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Carregando veículos…</span></div>';
    const r = await api('/vehicles');
    if (r.status === 401) return;
    if (!r.ok) {
      if (!silent || !state.vehLoaded) $('vehiclesList').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', r.data.error || 'Não foi possível obter a lista de veículos.');
      return;
    }
    state.vehVehicles = r.data.vehicles || [];
    state.vehLoaded = true;
    renderVehiclesScreen();
  }

  function renderVehiclesScreen() {
    const total = state.vehVehicles.length;
    const q = normalize(($('vehSearch') && $('vehSearch').value || '').trim());
    const st = $('vehStatus') ? $('vehStatus').value : '';
    const list = state.vehVehicles.filter((v) => {
      const stKey = v.activity_state_key || v.status;
      if (st && stKey !== st) return false;
      if (!q) return true;
      return normalize([v.plate, v.brand, v.model, v.year, v.assigned_driver_name || ''].join(' ')).includes(q);
    });
    $('vehCount').textContent = total + (total === 1 ? ' veículo' : ' veículos');
    $('vehFilterCount').textContent = list.length + ' de ' + total + (total === 1 ? ' veículo' : ' veículos');
    if (!total) {
      $('vehiclesList').innerHTML = emptyState('truck', 'Nenhum veículo cadastrado', 'Use o botão “Cadastrar Veículos” para cadastrar o primeiro veículo da frota.');
      return;
    }
    if (!list.length) {
      $('vehiclesList').innerHTML = emptyState('search', 'Nenhum veículo encontrado', 'Ajuste a busca ou o filtro de situação para ver outros veículos.');
      return;
    }
    $('vehiclesList').innerHTML = '<div class="veh-list">' + list.map(vehListItem).join('') + '</div>';
  }

  function vehicleActivityBadge(v) {
    if (!v.activity_state_key || !v.activity_state) return '';
    return '<span class="badge ' + esc(v.activity_state_key) + '" title="Status de atividade">' + esc(v.activity_state) + '</span>';
  }

  function vehStatusInfo(v) {
    const key = v.activity_state_key || v.status;
    const label = v.activity_state || STATUS[v.status] || v.status;
    return { key: key, label: label };
  }

  function vehListItem(v) {
    const cur = Number(v.current_odometer) || 0;
    const linked = v.assigned_driver_name
      ? '<span>' + icon('user') + ' ' + esc(v.assigned_driver_name) + '</span>' : '';
    const route = v.current_route
      ? '<span>' + icon('route') + ' ' + esc(v.current_route) + '</span>' : '';
    const st = vehStatusInfo(v);
    const admin = state.role === 'ADMIN';
    const cardActions = admin
      ? '<span class="veh-card-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-veh-card-action="activity" data-id="' + esc(v.id) + '" title="Atividade do motorista">' + icon('car', 'i-sm') + ' Atividade</button>' +
          '<button type="button" class="btn btn-danger-soft btn-sm" data-veh-card-action="delete" data-id="' + esc(v.id) + '" title="Apagar veículo">' + icon('trash', 'i-sm') + ' Apagar</button>' +
        '</span>'
      : '';
    return '<div class="veh-item" data-veh-id="' + esc(v.id) + '">' +
      '<button type="button" class="veh-item-main" data-veh-open="' + esc(v.id) + '">' +
        '<span class="veh-item-ico">' + icon('truck') + '</span>' +
        '<span class="veh-item-copy">' +
          '<span class="veh-item-top"><span class="veh-plate">' + esc(v.plate) + '</span>' +
          '<span class="badge ' + esc(st.key) + '">' + esc(st.label) + '</span></span>' +
          '<span class="veh-model" style="display:block">' + esc(v.brand) + ' ' + esc(v.model) + ' · ' + esc(v.year) + '</span>' +
          '<span class="veh-meta"><span>' + icon('gauge', 'i-sm') + ' ' + F.fmtKm(cur) + '</span>' + linked + route + '</span>' +
        '</span>' + icon('chevron-right', 'veh-chev') +
      '</button>' + cardActions + '</div>';
  }

  function openVehicleDetail(v) {
    if (!v) return;
    state.vehDetailId = v.id;
    const cur = Number(v.current_odometer) || 0;
    const last = Number(v.last_revision_odometer) || 0;
    const thr = Math.max(1, Number(v.revision_threshold_km) || 10000);
    const rem = last + thr - cur;
    const due = rem <= 0;
    const pct = Math.round(Math.max(0, Math.min(1, (cur - last) / thr)) * 100);
    const warn = !due && pct >= 80;
    const meterCls = due ? ' due' : (warn ? ' warn' : '');
    const revLabel = due ? 'Revisão vencida' : 'Próxima revisão em ' + F.fmtKm(rem);
    const st = vehStatusInfo(v);
    $('vehDetailTitle').textContent = 'Veículo ' + v.plate;
    $('vehDetailSub').innerHTML = esc(v.brand) + ' ' + esc(v.model) + ' · ' + esc(v.year) +
      ' · <span class="badge ' + esc(st.key) + '">' + esc(st.label) + '</span>';
    let locHtml = '<span class="val">—</span>';
    if (v.last_lat != null && v.last_lng != null) {
      const url = 'https://www.google.com/maps?q=' + encodeURIComponent(v.last_lat + ',' + v.last_lng);
      locHtml = '<span class="val"><a href="' + url + '" target="_blank" rel="noopener">Abrir no mapa ' + icon('external', 'i-sm') + '</a><small>' + esc(F.fmtDateTime(v.last_location_at)) + '</small></span>';
    }
    const box = (ico, label, val) => '<div class="veh-detail-box"><div class="lbl">' + icon(ico) + ' ' + label + '</div>' + val + '</div>';
    $('vehDetailBody').innerHTML =
      '<div class="veh-detail-hero"><span class="plate-box"><span class="plate-country">BRASIL</span>' + esc(v.plate) + '</span>' +
        '<div class="veh-detail-model">' + esc(v.brand) + ' ' + esc(v.model) + ' · ' + esc(v.year) + '</div>' +
        '<div class="veh-detail-status-row">' +
          '<span class="veh-status-item"><small>Status</small><span class="badge ' + esc(st.key) + '">' + esc(st.label) + '</span></span>' +
        '</div>' +
        '<div class="veh-detail-odo">' + icon('gauge') + ' ' + F.fmtInt(cur) + ' <small>km</small></div>' +
      '</div>' +
      '<div class="veh-detail-rev"><div class="rev-line' + (due ? ' due' : '') + '"><span>' + esc(revLabel) + '</span><b>' + pct + '%</b></div>' +
      '<div class="meter' + meterCls + '"><span style="width:' + pct + '%"></span></div></div>' +
      '<div class="veh-detail-grid">' +
        box('user', 'Últ. motorista', '<span class="val">' + (v.last_driver ? esc(v.last_driver) : '—') + '</span>') +
        box('wrench', 'Últ. revisor', '<span class="val">' + (v.last_reviewer ? esc(v.last_reviewer) : '—') + '</span>') +
        box('user-check', 'Motorista vinculado', '<span class="val">' + (v.assigned_driver_name ? esc(v.assigned_driver_name) : '—') + '</span>') +
        box('route', 'Rota atual', '<span class="val">' + (v.current_route ? esc(v.current_route) : '—') + '</span>') +
        box('map-pin', 'Última localização', locHtml) +
        box('clock', 'Marco de revisão', '<span class="val">' + F.fmtKm(last) + '<small>Intervalo: ' + F.fmtKm(thr) + '</small></span>') +
      '</div>';
    const admin = state.role === 'ADMIN';
    const canReview = (admin || state.role === 'REVIEWER') && v.status === 'AVAILABLE' && v.activity_state_key !== 'EM_TRANSITO';
    let actions = '';
    if (admin) actions += '<button class="btn btn-highlight" type="button" data-veh-action="activity" data-id="' + esc(v.id) + '" title="Atividade do motorista">' + icon('car', 'i-sm') + ' Atividade</button>';
    if (admin) actions += '<button class="btn btn-secondary" type="button" data-veh-action="edit" data-id="' + esc(v.id) + '">' + icon('edit', 'i-sm') + ' Editar veículo</button>';
    if (canReview) actions += '<button class="btn btn-secondary" type="button" data-veh-action="review" data-id="' + esc(v.id) + '" title="Enviar veículo para revisão (Revisor)">' + icon('shield', 'i-sm') + ' Revisão</button>';
    if (admin && v.status === 'AVAILABLE') actions += '<button class="btn btn-danger-soft" type="button" data-veh-action="inactivate" data-id="' + esc(v.id) + '">' + icon('power', 'i-sm') + ' Inativar veículo</button>';
    if (admin && v.status === 'INACTIVE') actions += '<button class="btn btn-secondary" type="button" data-veh-action="activate" data-id="' + esc(v.id) + '">' + icon('rotate-ccw', 'i-sm') + ' Reativar veículo</button>';
    if (admin) actions += '<button class="btn btn-danger-soft" type="button" data-veh-action="delete" data-id="' + esc(v.id) + '" title="Apagar veículo definitivamente">' + icon('trash', 'i-sm') + ' Apagar</button>';
    actions += '<button class="btn btn-secondary" type="button" data-veh-action="close">' + icon('arrow-left', 'i-sm') + ' Voltar à lista</button>';
    $('vehDetailFoot').innerHTML = '<div class="veh-detail-actions">' + actions + '</div>';
    F.openOverlay($('vehDetailModal'));
  }
  function closeVehicleDetail() {
    F.closeOverlay($('vehDetailModal'));
    state.vehDetailId = null;
  }

  /* ======================================================================
     REVISORES (tela própria no menu)
     ====================================================================== */
  async function loadReviewers(silent) {
    if (!silent && !state.reviewersLoaded) $('reviewers').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Carregando revisores…</span></div>';
    const r = await api('/users?role=REVIEWER');
    if (r.status === 401) return;
    if (!r.ok) {
      if (!silent || !state.reviewersLoaded) $('reviewers').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', r.data.error || 'Não foi possível obter a lista de revisores.');
      return;
    }
    state.reviewers = r.data.users || [];
    state.reviewersLoaded = true;
    renderReviewers();
  }

  function renderReviewers() {
    const list = state.reviewers;
    $('reviewerCount').textContent = list.length + (list.length === 1 ? ' revisor' : ' revisores');
    if (!list.length) {
      $('reviewers').innerHTML = emptyState('wrench', 'Nenhum revisor cadastrado', 'Use o botão “Revisor” para cadastrar o primeiro revisor da equipe.');
      return;
    }
    const rows = list.map((u) => '<tr>' +
      '<td><div class="td-user"><span class="avatar">' + esc(F.initials(u.name)) + '</span><div><strong>' + esc(u.name) + '</strong><span>' + esc(u.email) + '</span></div></div></td>' +
      '<td>' + esc(u.phone || '—') + '</td>' +
      '<td><span class="badge ' + esc(u.status || 'ACTIVE') + '">' + esc(DSTATUS[u.status] || u.status || 'Ativo') + '</span></td>' +
      '<td><div class="td-actions"><button class="btn btn-secondary btn-sm" type="button" data-reviewer-action="edit" data-id="' + esc(u.id) + '">' + icon('edit', 'i-sm') + ' Editar</button></div></td>' +
    '</tr>').join('');
    $('reviewers').innerHTML = '<div class="table-wrap"><table class="data"><thead><tr><th>Revisor</th><th>Telefone</th><th>Status</th><th>Ações</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  /* ======================================================================
     USUÁRIOS (motoristas / revisores)
     ====================================================================== */
  function openUserModal(roleVal, mode, preselectId) {
    state.userRole = roleVal;
    state.userPreselect = preselectId || null;
    $('umTitle').textContent = roleVal === 'DRIVER' ? 'Motoristas' : 'Revisores';
    $('umSub').textContent = roleVal === 'DRIVER' ? 'Cadastre ou edite motoristas da equipe.' : 'Cadastre ou edite revisores da equipe.';
    $('umLicenseWrap').classList.toggle('hidden', roleVal !== 'DRIVER');
    $('umPick').innerHTML = '<option value="">— selecione —</option>';
    setUserMode(mode === 'edit' ? 'edit' : 'new');
    F.openOverlay($('userModal'));
  }
  function closeUserModal() { F.closeOverlay($('userModal')); }
  function clearUserForm() {
    $('umName').value = ''; $('umEmail').value = ''; $('umPass').value = '';
    $('umPhone').value = ''; $('umLicense').value = ''; $('umLicenseExpiry').value = '';
  }
  function setUserMode(m) {
    state.userMode = m; state.editUserId = null; state.userCache = {};
    document.querySelectorAll('#umMode button').forEach((b) => b.classList.toggle('sel', b.getAttribute('data-m') === m));
    $('umPickWrap').classList.toggle('hidden', m !== 'edit');
    $('umEmail').disabled = (m === 'edit');
    $('umPassLabel').textContent = m === 'edit' ? 'Nova senha (em branco = manter)' : 'Senha inicial';
    $('umSave').textContent = m === 'edit' ? 'Salvar alterações' : 'Cadastrar';
    hideAlert($('umMsg'));
    clearUserForm();
    updateUmToggleActive();
    if (m === 'edit') loadUserOptions();
  }
  function updateUmToggleActive() {
    const btn = $('umToggleActive');
    if (!btn) return;
    const u = (state.userMode === 'edit' && state.editUserId) ? state.userCache[state.editUserId] : null;
    if (!u || state.userRole !== 'DRIVER' || (u.status !== 'ACTIVE' && u.status !== 'INACTIVE')) {
      btn.classList.add('hidden');
      btn.dataset.next = '';
      return;
    }
    const deactivating = u.status === 'ACTIVE';
    btn.dataset.next = deactivating ? 'deactivate' : 'activate';
    btn.textContent = deactivating ? 'Desativar motorista' : 'Reativar motorista';
    btn.className = 'btn ' + (deactivating ? 'btn-danger-soft' : 'btn-secondary');
  }
  async function loadUserOptions() {
    const r = await api('/users?role=' + state.userRole);
    if (r.status === 401) return;
    if (!r.ok) { toast(r.data.error || 'Erro ao carregar cadastros.', 'error'); return; }
    const us = r.data.users || [];
    state.userCache = {};
    us.forEach((u) => { state.userCache[u.id] = u; });
    $('umPick').innerHTML = '<option value="">— selecione —</option>' + us.map((u) => '<option value="' + esc(u.id) + '">' + esc(u.name) + ' (' + esc(u.email) + ')</option>').join('');
    if (!us.length) $('umPick').innerHTML = '<option value="">(nenhum cadastrado)</option>';
    if (state.userPreselect && us.some((u) => u.id === state.userPreselect)) {
      $('umPick').value = state.userPreselect;
      state.userPreselect = null;
      onPickUser();
    }
  }
  function onPickUser() {
    state.editUserId = $('umPick').value || null;
    if (!state.editUserId) { clearUserForm(); updateUmToggleActive(); return; }
    const u = state.userCache[state.editUserId];
    if (!u) { updateUmToggleActive(); return; }
    $('umName').value = u.name || ''; $('umEmail').value = u.email || '';
    $('umPhone').value = u.phone || ''; $('umLicense').value = u.license_number || '';
    $('umLicenseExpiry').value = u.license_expiry || '';
    $('umPass').value = '';
    updateUmToggleActive();
  }
  async function saveUser(e) {
    if (e) e.preventDefault();
    const msg = $('umMsg');
    hideAlert(msg);
    const name = $('umName').value.trim(), email = $('umEmail').value.trim();
    const pass = $('umPass').value, phone = $('umPhone').value.trim(), license = $('umLicense').value.trim();
    const licenseExpiry = $('umLicenseExpiry').value || null;

    if (state.userMode === 'edit') {
      if (!state.editUserId) { showAlert(msg, 'Selecione um cadastro para editar.'); return; }
      if (name.length < 2) { showAlert(msg, 'Informe o nome completo.'); return; }
      if (pass && (pass.length < 6 || pass.length > 72)) { showAlert(msg, 'A senha deve ter entre 6 e 72 caracteres.'); return; }
      const payload = { name, phone: phone || null };
      if (state.userRole === 'DRIVER') { payload.license_number = license || null; payload.license_expiry = licenseExpiry; }
      if (pass) payload.password = pass;
      setLoading($('umSave'), true);
      const r = await api('/users/' + state.editUserId, { method: 'PATCH', body: payload });
      setLoading($('umSave'), false);
      if (r.status === 401) return;
      if (!r.ok) { showAlert(msg, r.data.error || 'Erro ao salvar.'); return; }
      closeUserModal();
      toast('Cadastro atualizado.', 'success');
      if (state.userRole === 'DRIVER' && state.tab === 'drivers') loadDrivers();
      if (state.userRole === 'REVIEWER' && (state.tab === 'reviewers' || state.reviewersLoaded)) loadReviewers(true);
      return;
    }

    if (name.length < 2) { showAlert(msg, 'Informe o nome completo.'); return; }
    if (!email) { showAlert(msg, 'Informe o e-mail.'); return; }
    if (!pass || pass.length < 6) { showAlert(msg, 'A senha inicial deve ter ao menos 6 caracteres.'); return; }
    const payload = { name, email, password: pass, role: state.userRole, phone: phone || null };
    if (state.userRole === 'DRIVER') { payload.license_number = license || null; payload.license_expiry = licenseExpiry; }
    setLoading($('umSave'), true);
    const r = await api('/users', { method: 'POST', body: payload });
    setLoading($('umSave'), false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || 'Erro ao cadastrar.'); return; }
    closeUserModal();
    toast((state.userRole === 'DRIVER' ? 'Motorista' : 'Revisor') + ' cadastrado e ativo.', 'success');
    if (state.userRole === 'DRIVER' && state.tab === 'drivers') loadDrivers();
    if (state.userRole === 'REVIEWER' && (state.tab === 'reviewers' || state.reviewersLoaded)) loadReviewers(true);
  }

  /* ======================================================================
     MOTORISTAS (visão admin)
     ====================================================================== */
  async function loadDrivers() {
    if (!state.driversLoaded) $('drivers').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Carregando motoristas…</span></div>';
    const r = await api('/drivers');
    if (r.status === 401) return;
    if (!r.ok) {
      if (!state.driversLoaded) $('drivers').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', 'Não foi possível obter a lista de motoristas.');
      else toast(r.data.error || 'Erro ao carregar motoristas.', 'error');
      return;
    }
    state.drivers = r.data.drivers || [];
    state.driversLoaded = true;
    renderDrivers();
  }

  function renderDrivers() {
    const ds = state.drivers;
    $('driverCount').textContent = ds.length + (ds.length === 1 ? ' motorista' : ' motoristas');
    if (!ds.length) {
      $('drivers').innerHTML = emptyState('users', 'Nenhum motorista cadastrado', 'Cadastre um motorista pelo botão “Motorista” na visão da frota ou aprove um cadastro enviado pela área do motorista.');
      return;
    }
    const rows = ds.map((d) => {
      const statusAction = '<button class="btn btn-secondary btn-sm" type="button" data-driver-action="status" data-id="' + esc(d.id) + '">' + icon('user-check', 'i-sm') + ' Status</button>';
      const activityAction = '<button class="btn btn-secondary btn-sm" type="button" data-driver-action="activity" data-id="' + esc(d.id) + '">' + icon('car', 'i-sm') + ' Atividade</button>';
      let actions = statusAction + activityAction;
      if (d.status === 'PENDING') {
        actions += '<button class="btn btn-success btn-sm" type="button" data-driver-action="approve" data-id="' + esc(d.id) + '">' + icon('user-check', 'i-sm') + ' Aprovar</button>' +
          '<button class="btn btn-danger-soft btn-sm" type="button" data-driver-action="reject" data-id="' + esc(d.id) + '">' + icon('x', 'i-sm') + ' Rejeitar</button>';
      } else if (d.status === 'ACTIVE') {
        actions += '<button class="btn btn-secondary btn-sm" type="button" data-driver-action="fines" data-id="' + esc(d.id) + '">' + icon('alert-triangle', 'i-sm') + ' Multa</button>';
      } else {
        actions += '<button class="btn btn-secondary btn-sm" type="button" data-driver-action="approve" data-id="' + esc(d.id) + '">' + icon('rotate-ccw', 'i-sm') + ' Reativar</button>';
      }
      const cnh = cnhInfo(d.license_expiry);
      const pending = Number(d.pending_fines) || 0;
      const cnhLine = cnh
        ? '<span class="cnh-line' + (cnh.status === 'expired' ? ' danger' : (cnh.status === 'soon' ? ' warn' : '')) + '">' + esc(cnh.label) + '</span>'
        : '<span class="cnh-line">Validade da CNH não informada</span>';
      const stateKey = d.activity_state_key || 'LIVRE';
      const stateLabel = d.activity_state || 'Livre';
      const actMetaParts = [];
      if (d.status_reason) {
        actMetaParts.push(esc(d.status_reason));
        if (d.status_end_date) actMetaParts.push('retorno ' + esc(F.fmtDateTime(d.status_end_date)));
        else if (d.status_start_date) actMetaParts.push('desde ' + esc(F.fmtDateTime(d.status_start_date)));
      }
      const actMeta = actMetaParts.length ? '<span class="status-meta">' + actMetaParts.join(' · ') + '</span>' : '';
      const linkedLine = d.assigned_plate
        ? '<span class="cnh-line">Veículo vinculado: <b>' + esc(d.assigned_plate) + '</b></span>'
        : '';
      return '<tr>' +
        '<td><div class="td-user"><span class="avatar">' + esc(F.initials(d.name)) + '</span><div><strong>' + esc(d.name) + (pending ? ' <span class="pill bad" style="vertical-align:middle">' + pending + ' multa' + (pending > 1 ? 's' : '') + ' pendente' + (pending > 1 ? 's' : '') + '</span>' : '') + '</strong><span>' + esc(d.email) + '</span>' + linkedLine + '</div></div></td>' +
        '<td>' + esc(d.phone || '—') + '</td>' +
        '<td>' + esc(d.license_number || '—') + cnhLine + '</td>' +
        '<td><span class="badge ' + esc(d.status) + '">' + esc(DSTATUS[d.status] || d.status) + '</span></td>' +
        '<td><div class="status-cell"><span class="badge ' + esc(stateKey) + '">' + esc(stateLabel) + '</span>' + actMeta + '</div></td>' +
        '<td><div class="td-actions">' + actions + '</div></td>' +
      '</tr>';
    }).join('');
    $('drivers').innerHTML = '<div class="table-wrap"><table class="data"><thead><tr><th>Motorista</th><th>Telefone</th><th>CNH</th><th>Acesso</th><th>Status de atividade</th><th>Ações</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  async function onDriverAction(action, id) {
    const d = state.drivers.find((x) => x.id === id);
    if (!d) return;
    if (action === 'fines') { openFineModal(d); return; }
    if (action === 'status') { openStatusModal(d); return; }
    if (action === 'activity') { openActivityModal(d); return; }
    if (action === 'approve') {
      const r = await api('/drivers/' + id + '/approve', { method: 'PATCH' });
      if (r.status === 401) return;
      if (!r.ok) return toast(r.data.error || 'Erro ao aprovar motorista.', 'error');
      toast(d.name + (d.status === 'INACTIVE' ? ' reativado.' : ' aprovado e ativo.'), 'success');
      loadDrivers();
      return;
    }
    if (action === 'reject') {
      const pending = d.status === 'PENDING';
      const ok = await confirmDialog({
        title: pending ? 'Rejeitar cadastro' : 'Desativar motorista',
        message: pending ? 'Rejeitar o cadastro de ' + d.name + '?' : 'Desativar ' + d.name + '? O acesso dele será encerrado.',
        confirmText: pending ? 'Rejeitar' : 'Desativar', danger: true
      });
      if (!ok) return;
      const r = await api('/drivers/' + id + '/reject', { method: 'PATCH' });
      if (r.status === 401) return;
      if (!r.ok) return toast(r.data.error || 'Erro ao atualizar motorista.', 'error');
      toast(pending ? 'Cadastro rejeitado.' : d.name + ' desativado.', 'success');
      loadDrivers();
    }
  }

  /* ======================================================================
     MANUTENÇÃO / INSPEÇÃO
     ====================================================================== */
  async function loadQueue(silent) {
    if (!silent && !state.queueLoaded) $('maint').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Carregando fila…</span></div>';
    const r = await api('/maintenance/queue');
    if (r.status === 401) return;
    if (!r.ok) {
      if (!silent || !state.queueLoaded) $('maint').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', 'Não foi possível obter a fila de manutenção.');
      return;
    }
    state.queue = r.data.vehicles || [];
    state.queueLoaded = true;
    const badge = $('maintBadge');
    if (badge) { badge.textContent = state.queue.length; badge.classList.toggle('hidden', !state.queue.length); }
    $('maintCount').textContent = state.queue.length ? state.queue.length + (state.queue.length === 1 ? ' veículo aguardando' : ' veículos aguardando') : '';
    if (!state.queue.length) {
      $('maint').innerHTML = emptyState('check-circle', 'Tudo em ordem', 'Nenhum veículo aguardando manutenção ou revisão neste momento.');
      return;
    }
    $('maint').innerHTML = '<div class="grid">' + state.queue.map((v) => {
      const cur = Number(v.current_odometer) || 0;
      const last = Number(v.last_revision_odometer) || 0;
      const thr = Math.max(1, Number(v.revision_threshold_km) || 10000);
      const rem = last + thr - cur;
      const pct = Math.round(Math.max(0, Math.min(1, (cur - last) / thr)) * 100);
      const due = rem <= 0;
      const revLine = v.status === 'AWAITING_REVISION'
        ? '<div class="rev-line' + (due ? ' due' : '') + '"><span>' + (due ? 'Revisão vencida' : 'Revisão em ' + F.fmtKm(rem)) + '</span><b>' + F.fmtKm(cur) + '</b></div><div class="meter' + (due ? ' due' : '') + '"><span style="width:' + pct + '%"></span></div>'
        : (v.maintenance_reason ? '<div class="info-row" style="margin-top:2px">' + icon('alert-triangle') + '<span>' + esc(v.maintenance_reason) + '</span></div>' : '');
      return '<article class="vcard queue-card s-' + esc(v.status) + '">' +
        '<div class="vcard-top"><span class="plate-box"><span class="plate-country">BRASIL</span>' + esc(v.plate) + '</span><span class="badge ' + esc(v.status) + '">' + esc(STATUS[v.status] || v.status) + '</span></div>' +
        '<div class="vcard-model">' + esc(v.brand) + ' ' + esc(v.model) + (v.year ? ' · ' + esc(v.year) : '') + '</div>' +
        '<div class="metric-label">' + icon('gauge', 'i-sm') + ' Hodômetro</div><div class="metric-value">' + F.fmtInt(cur) + ' <small>km</small></div>' +
        '<div style="margin-top:12px">' + revLine + '</div>' +
        (v.updated_at ? '<div class="info-row" style="margin-top:14px">' + icon('clock') + '<span>Na fila desde</span><b>' + esc(F.fmtDateTime(v.updated_at)) + '</b></div>' : '') +
        '<div class="vcard-actions"><button class="btn btn-sm" type="button" data-action="inspect" data-id="' + esc(v.id) + '">' + icon('shield', 'i-sm') + ' Inspecionar veículo</button></div>' +
      '</article>';
    }).join('') + '</div>';
  }

  async function openInspection(id) {
    state.inspectId = id;
    state.checkup = {};
    state.inspectNotes = '';
    const r = await api('/vehicles/' + id + '/inspection');
    if (r.status === 401) return;
    if (!r.ok) return toast(r.data.error || 'Erro ao abrir inspeção.', 'error');
    renderInspection(r.data);
    F.openOverlay($('inspectModal'));
  }

  async function refreshInspection() {
    if (!state.inspectId) return;
    const r = await api('/vehicles/' + state.inspectId + '/inspection');
    if (r.status === 401) return;
    if (!r.ok) return toast(r.data.error || 'Erro ao atualizar inspeção.', 'error');
    renderInspection(r.data);
  }

  function updateCheckupProgress() {
    const el = $('checkupProgress');
    if (!el) return;
    const vals = Object.values(state.checkup);
    const ok = vals.filter((v) => v === 'OK').length;
    const nok = vals.filter((v) => v === 'NOK').length;
    const na = vals.filter((v) => v === 'NA').length;
    el.innerHTML = '<span>' + vals.length + ' itens avaliados</span>' +
      '<span class="cp-pill ok">' + ok + ' OK</span>' +
      '<span class="cp-pill nok">' + nok + ' não conf.</span>' +
      '<span class="cp-pill na">' + na + ' N/A</span>';
  }

  function renderInspection(data) {
    const v = data.vehicle, chks = data.checklists || [], mos = data.maintenance || [];
    $('inspTitle').textContent = 'Inspeção — ' + v.plate;
    $('inspSub').innerHTML = esc(v.brand + ' ' + v.model + ' · ' + v.year) + ' · <span class="badge ' + esc(v.status) + '">' + esc(STATUS[v.status] || v.status) + '</span>';

    let html = '<div class="inspect-head">' +
      '<div class="ih-copy"><strong><span class="plate-box">' + esc(v.plate) + '</span> ' + esc(v.brand) + ' ' + esc(v.model) + '</strong>' +
      '<span>Hodômetro: ' + F.fmtKm(v.current_odometer) + ' · Marco de revisão: ' + F.fmtKm(v.last_revision_odometer) + ' · Intervalo: ' + F.fmtKm(v.revision_threshold_km) + '</span></div>' +
      '<span class="badge ' + esc(v.status) + '">' + esc(STATUS[v.status] || v.status) + '</span>' +
    '</div>';

    if (mos.length) {
      html += '<h4 class="sec">' + icon('alert-triangle') + ' Motivos em aberto <span class="count">' + mos.length + '</span></h4>' +
        mos.map((m) => '<div class="reason">' + icon('alert-triangle') + '<span>' + esc(m.reason) + ' <small style="opacity:.75">· ' + esc(F.fmtDateTime(m.created_at)) + '</small></span></div>').join('');
    }

    const occs = data.occurrences || [];
    if (occs.length) {
      html += '<h4 class="sec">' + icon('alert-triangle') + ' Ocorrências relatadas <span class="count">' + occs.length + '</span></h4>' +
        occs.map((o) =>
          '<div class="inspect-occ"><div class="io-head"><span><b>' + esc(o.reporter_name) + '</b> · ' + esc(F.roleLabel(o.reporter_role)) + ' · ' + esc(F.fmtDateTime(o.created_at)) + '</span>' +
          '<span class="badge ' + esc(o.status) + '">' + esc(OCC_STATUS[o.status] || o.status) + '</span></div>' +
          '<p>' + esc(o.description) + '</p>' + mediaGridHtml(o.media) + '</div>'
        ).join('');
    }

    html += '<h4 class="sec">' + icon('clipboard') + ' Checklists do motorista <span class="count">' + chks.length + '</span></h4>';
    if (!chks.length) {
      html += '<p class="muted" style="font-size:13px">Nenhum checklist registrado para este veículo.</p>';
    } else {
      html += chks.map((c) => {
        const tipo = c.type === 'RETURN' ? 'Retorno' : 'Saída';
        const pneu = truthy(c.tires_ok) ? '<span class="pill good">Pneus OK</span>' : '<span class="pill bad">Pneus com problema</span>';
        const avaria = truthy(c.has_body_damage) ? '<span class="pill bad">Com avaria</span>' : '<span class="pill good">Sem avaria</span>';
        const acts = c.status === 'SUBMITTED'
          ? '<div class="chk-acts"><button class="btn btn-success btn-sm" type="button" data-chk-action="approve" data-id="' + esc(c.id) + '">' + icon('check', 'i-sm') + ' Aprovar</button>' +
            '<button class="btn btn-danger-soft btn-sm" type="button" data-chk-action="reject" data-id="' + esc(c.id) + '">' + icon('x', 'i-sm') + ' Reprovar</button></div>'
          : '';
        return '<div class="chk"><div class="chk-head"><b>Checklist de ' + tipo + '</b><span class="badge ' + esc(c.status) + '">' + esc(CSTATUS[c.status] || c.status) + '</span></div>' +
          '<div class="chk-det"><span>Combustível: <b>' + (+c.fuel_level) + '%</b></span>' + pneu + avaria + '<span>· ' + esc(F.fmtDateTime(c.created_at)) + '</span></div>' +
          (c.notes ? '<div class="chk-notes">Obs.: ' + esc(c.notes) + '</div>' : '') + acts + '</div>';
      }).join('');
    }

    html += '<h4 class="sec">' + icon('shield') + ' Check-up técnico do revisor</h4>' +
      '<p class="muted" style="font-size:12.5px;margin-bottom:10px">Marque cada item. Qualquer “Não conf.” impede a liberação do veículo.</p>' +
      '<div class="checkup-progress" id="checkupProgress"></div>';

    CHECKUP.forEach((g) => {
      html += '<div class="cgroup">' + esc(g.group) + '</div>';
      g.items.forEach((it) => {
        if (!Object.prototype.hasOwnProperty.call(state.checkup, it)) state.checkup[it] = 'OK';
        const cur = state.checkup[it];
        html += '<div class="ci"><span class="ci-l">' + esc(it) + '</span><div class="ci-btns" data-item="' + esc(it) + '">' +
          [['OK', 'OK', 'sel-ok'], ['NOK', 'Não conf.', 'sel-nok'], ['NA', 'N/A', 'sel-na']].map((o) =>
            '<button type="button" data-s="' + o[0] + '" class="' + (cur === o[0] ? o[2] : '') + '">' + o[1] + '</button>'
          ).join('') +
        '</div></div>';
      });
    });

    html += '<div class="field" style="margin-top:16px"><label for="inspNotes">Observações da inspeção</label>' +
      '<textarea id="inspNotes" placeholder="Descreva problemas encontrados ou observações relevantes…">' + esc(state.inspectNotes || '') + '</textarea></div>';

    html += '<div class="occ-upload"><h5>' + icon('alert-triangle') + ' Relatar problema com fotos ou vídeos curtos</h5>' +
      '<div class="field"><label for="occDesc">Descrição do problema</label><textarea id="occDesc" maxlength="1000" placeholder="Descreva o problema encontrado neste veículo…"></textarea></div>' +
      '<div class="field" style="margin-bottom:10px"><label for="occFiles">Fotos ou vídeos curtos</label><input type="file" id="occFiles" accept="image/*,video/*" multiple>' +
      '<div class="field-hint">Até 4 arquivos: fotos (JPG, PNG, WEBP, GIF — até 8 MB) ou vídeos (MP4, WEBM, MOV — até 30 MB).</div></div>' +
      '<div id="occMsg" class="alert hidden" role="alert"></div>' +
      '<button class="btn btn-secondary" type="button" id="occSubmit">' + icon('plus', 'i-sm') + ' Enviar ocorrência</button></div>';

    $('inspectBody').innerHTML = html;
    updateCheckupProgress();
    const occBtn = $('occSubmit');
    if (occBtn) occBtn.addEventListener('click', submitInspectionOccurrence);
  }

  async function submitInspectionOccurrence() {
    if (!state.inspectId) return;
    const msg = $('occMsg');
    hideAlert(msg);
    const descEl = $('occDesc'), filesEl = $('occFiles');
    const desc = descEl ? descEl.value.trim() : '';
    const files = filesEl && filesEl.files ? Array.from(filesEl.files) : [];
    if (desc.length < 3) { showAlert(msg, 'Descreva o problema com pelo menos 3 caracteres.'); return; }
    if (files.length > 4) { showAlert(msg, 'Envie no máximo 4 arquivos.'); return; }
    const fd = new FormData();
    fd.append('vehicleId', state.inspectId);
    fd.append('description', desc);
    files.forEach((f) => fd.append('media[]', f));
    const btn = $('occSubmit');
    setLoading(btn, true);
    const r = await api('/occurrences', { method: 'POST', body: fd });
    setLoading(btn, false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || 'Erro ao enviar ocorrência.'); return; }
    toast('Ocorrência registrada com sucesso.', 'success');
    await refreshInspection();
    loadOccurrences(true);
  }

  async function validateChecklist(cid, approve) {
    setLoading($('inspRelease'), false);
    const r = await api('/checklists/' + cid + '/validate', { method: 'PATCH', body: { approve: !!approve } });
    if (r.status === 401) return;
    if (!r.ok) return toast(r.data.error || 'Erro ao validar checklist.', 'error');
    toast(approve ? 'Checklist aprovado.' : 'Checklist reprovado. Veículo mantido em manutenção.', approve ? 'success' : 'warning');
    await refreshInspection();
    loadQueue(true);
  }

  async function releaseVehicle() {
    if (!state.inspectId) return;
    const notesEl = $('inspNotes');
    const notes = notesEl ? notesEl.value.trim() : '';
    const nok = Object.keys(state.checkup).filter((k) => state.checkup[k] === 'NOK');
    let ok;
    if (nok.length) {
      ok = await confirmDialog({
        title: 'Itens não conformes',
        message: 'Há ' + nok.length + ' item(ns) não conforme(s):\n• ' + nok.join('\n• ') + '\n\nO veículo NÃO será liberado e permanece em manutenção. Registrar a inspeção assim mesmo?',
        confirmText: 'Registrar inspeção', danger: true
      });
    } else {
      ok = await confirmDialog({
        title: 'Liberar veículo',
        message: 'Todos os itens estão conformes. Liberar o veículo para uso?',
        confirmText: 'Liberar veículo'
      });
    }
    if (!ok) return;
    const btn = $('inspRelease');
    setLoading(btn, true);
    const r = await api('/vehicles/' + state.inspectId + '/release', { method: 'PATCH', body: { items: state.checkup, notes } });
    setLoading(btn, false);
    if (r.status === 401) return;
    if (!r.ok) return toast(r.data.error || 'Erro ao registrar inspeção.', 'error');
    F.closeOverlay($('inspectModal'));
    state.inspectId = null;
    if (!r.data.released) {
      if (r.data.status === 'AWAITING_REVISION') toast('Inspeção concluída. O veículo segue aguardando revisão por quilometragem.', 'info');
      else toast('Inspeção registrada. Veículo mantido em manutenção pelos itens não conformes.', 'warning');
    } else {
      toast('Inspeção aprovada. Veículo liberado e disponível para uso.', 'success');
    }
    loadQueue(true);
    refreshVehicleViews();
  }

  /* ======================================================================
     CNH / PANORAMA EM TEMPO REAL
     ====================================================================== */
  function cnhInfo(dateStr) {
    if (!dateStr) return null;
    const d = F.parseDate(String(dateStr).slice(0, 10) + 'T00:00:00');
    if (!d) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((d.getTime() - today.getTime()) / 86400000);
    if (days < 0) return { status: 'expired', days, label: 'CNH vencida em ' + d.toLocaleDateString('pt-BR') };
    if (days === 0) return { status: 'soon', days, label: 'CNH vence hoje (' + d.toLocaleDateString('pt-BR') + ')' };
    if (days <= 30) return { status: 'soon', days, label: 'CNH vence em ' + days + (days === 1 ? ' dia' : ' dias') };
    return { status: 'ok', days, label: 'CNH válida até ' + d.toLocaleDateString('pt-BR') };
  }

  async function loadOverview(silent) {
    if (!state.overview && !silent) renderPanorama();
    const r = await api('/dashboard/overview');
    if (r.status === 401) return;
    if (!r.ok) {
      if (!silent) $('panorama').innerHTML = '<div class="empty-state" style="grid-column:1/-1;padding:24px"><p>Não foi possível carregar o panorama.</p></div>';
      return;
    }
    state.overview = r.data;
    renderPanorama();
  }

  function renderPanorama() {
    const el = $('panorama');
    if (!el) return;
    const d = state.overview;
    if (!d) {
      el.innerHTML = '<div class="loading-block" style="grid-column:1/-1"><div class="spinner"></div><span>Carregando panorama…</span></div>';
      return;
    }
    const c = d.counts || {};
    const listHtml = (items, renderItem) => {
      if (!items || !items.length) return '<div class="pano-empty">Ninguém nesta situação.</div>';
      const more = items.length > 4 ? '<div class="pano-more">+ ' + (items.length - 4) + ' outro(s)</div>' : '';
      return '<ul class="pano-list">' + items.slice(0, 4).map(renderItem).join('') + '</ul>' + more;
    };
    const card = (cls, icoName, title, n, body) =>
      '<div class="pano-card ' + cls + '"><div class="pano-head"><span class="pano-ico">' + icon(icoName) + '</span><span class="pano-title">' + title + '</span></div>' +
      '<div class="pano-n">' + (+n || 0) + '</div>' + body + '</div>';

    const moving = listHtml(d.moving, (it) =>
      '<li><strong>' + esc(it.driver_name) + '</strong><span>· ' + esc(it.plate) + (it.route_title ? ' · ' + esc(it.route_title) : '') + (it.speed != null ? ' · ' + Math.round(it.speed) + ' km/h' : '') + '</span></li>');
    const stopped = listHtml(d.stopped_with_vehicle, (it) => {
      let extra;
      if (it.linked_only) extra = ' · vinculado (sem rota)';
      else extra = (it.has_signal ? '' : ' · sem sinal') + (it.last_location_at ? ' · ' + esc(F.fmtTime(it.last_location_at)) : '');
      return '<li><strong>' + esc(it.driver_name) + '</strong><span>· ' + esc(it.plate) + extra + '</span></li>';
    });
    const without = listHtml(d.without_vehicle, (it) => {
      let extra = '';
      const act = it.activity_status || 'ATIVO';
      if (act !== 'ATIVO' && act !== 'EM_ATIVIDADE') extra += ' · ' + (ACTIVITY_LABELS[act] || act);
      const cnh = cnhInfo(it.license_expiry);
      if (cnh && (cnh.status === 'expired' || cnh.status === 'soon')) extra += ' · CNH ' + (cnh.status === 'expired' ? 'vencida' : 'vence em ' + cnh.days + 'd');
      return '<li><strong>' + esc(it.name) + '</strong><span>' + esc(extra) + '</span></li>';
    });
    const cars = listHtml(d.vehicles_without_driver, (it) =>
      '<li><strong>' + esc(it.plate) + '</strong><span>· ' + esc(it.brand) + ' ' + esc(it.model) + '</span></li>');

    el.innerHTML =
      card('moving', 'navigation', 'Motorista em movimento', c.moving, moving) +
      card('stopped', 'car', 'Motorista com o carro parado', c.stopped_with_vehicle, stopped) +
      card('without', 'user', 'Motoristas sem carro', c.without_vehicle, without) +
      card('cars', 'truck', 'Carros sem motorista', c.vehicles_without_driver, cars);
    $('panoramaAt').textContent = 'Atualizado às ' + F.fmtTime(new Date());
  }

  /* ======================================================================
     ROTAS DETERMINADAS PELO ADMINISTRATIVO
     ====================================================================== */
  async function loadRoutes(silent) {
    if (!silent && !state.routesLoaded) $('routes').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Carregando rotas…</span></div>';
    const r = await api('/routes');
    if (r.status === 401) return;
    if (!r.ok) {
      if (!silent || !state.routesLoaded) $('routes').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', r.data.error || 'Não foi possível obter as rotas.');
      return;
    }
    state.routes = r.data.routes || [];
    state.routesLoaded = true;
    updateRoutesBadge();
    if (state.tab === 'routes') renderRoutes();
  }

  function updateRoutesBadge() {
    const pending = state.routes.filter((x) => x.status === 'ASSIGNED').length;
    const badge = $('routesBadge');
    if (badge) { badge.textContent = pending; badge.classList.toggle('hidden', !pending); }
  }

  const ROUTE_MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function routeMonthLabel(ym) {
    const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return '';
    const idx = Number(m[2]) - 1;
    if (idx < 0 || idx > 11) return '';
    const name = ROUTE_MONTHS[idx];
    return name.charAt(0).toUpperCase() + name.slice(1) + ' de ' + m[1];
  }

  function routeDriverText(r) {
    return r.driver_id && r.driver_name ? esc(r.driver_name) : 'Sem motorista';
  }

  function renderRoutes() {
    const list = state.routes;
    $('routesCount').textContent = list.length ? list.length + (list.length === 1 ? ' rota' : ' rotas') : '';
    if (!list.length) {
      $('routes').innerHTML = emptyState('route', 'Nenhuma rota vinculada', 'Use “Nova rota” para criar uma rota e vincular a um motorista ou deixá-la disponível. No check-in o motorista assume a rota vinculada mais antiga.');
      return;
    }
    $('routes').innerHTML = '<div class="route-list">' + list.map((r) => {
      const id = esc(r.id);
      const editable = r.status === 'ASSIGNED' || r.status === 'SUSPENDED';
      const canSuspend = r.status === 'ASSIGNED' || r.status === 'SUSPENDED';
      const canDelete = r.status !== 'IN_PROGRESS';
      let side = '';
      if (editable) side += '<button class="btn btn-secondary btn-sm" type="button" data-route-action="edit" data-id="' + id + '">' + icon('edit', 'i-sm') + ' Editar</button>';
      if (canSuspend) {
        side += r.status === 'ASSIGNED'
          ? '<button class="btn btn-secondary btn-sm" type="button" data-route-action="suspend" data-id="' + id + '">' + icon('circle-slash', 'i-sm') + ' Suspender</button>'
          : '<button class="btn btn-secondary btn-sm" type="button" data-route-action="suspend" data-id="' + id + '">' + icon('undo', 'i-sm') + ' Reativar</button>';
      }
      if (canDelete) side += '<button class="btn btn-danger-soft btn-sm" type="button" data-route-action="delete" data-id="' + id + '">' + icon('trash', 'i-sm') + ' Apagar</button>';
      const unassigned = !(r.driver_id && r.driver_name);
      const statusLabel = (r.status === 'ASSIGNED' && unassigned) ? 'Disponível' : (ROUTE_STATUS[r.status] || r.status);
      const statusCls = (r.status === 'ASSIGNED' && unassigned) ? 'LIVRE' : r.status;
      return '<article class="route-item"><div class="route-ico">' + icon('route') + '</div><div class="route-main">' +
        '<div class="route-top"><strong>' + esc(r.title) + '</strong><span class="badge ' + esc(statusCls) + '">' + esc(statusLabel) + '</span></div>' +
        '<div class="route-path">' + icon('map-pin') + esc(r.origin) + icon('arrow-right') + icon('map-pin') + esc(r.destination) + '</div>' +
        '<div class="route-meta">' +
          '<span>' + icon('user') + ' Motorista: <b>' + routeDriverText(r) + '</b></span>' +
          (r.plate ? '<span>' + icon('truck') + ' Veículo: <b>' + esc(r.plate) + '</b></span>' : '') +
          (r.total_distance_km != null ? '<span>' + icon('gauge') + ' Percurso total: <b>' + esc(F.fmtKmExact(r.total_distance_km)) + '</b></span>' : '') +
          (r.route_month
            ? '<span>' + icon('calendar') + ' Mês inteiro: <b>' + esc(routeMonthLabel(r.route_month) || r.route_month) + '</b></span>'
            : (Array.isArray(r.route_days) && r.route_days.length
              ? '<span>' + icon('calendar') + ' Dias marcados: <b>' + esc(r.route_days.slice(0, 8).map(ymdBrShort).join(', ') + (r.route_days.length > 8 ? ' +' + (r.route_days.length - 8) : '')) + '</b></span>'
              : '')) +
          ((r.planned_departure_at || r.departure_time) ? '<span>' + icon('clock') + ' Saída prevista: <b>' + esc(r.planned_departure_at ? F.fmtDateTime(r.planned_departure_at) : r.departure_time) + '</b></span>' : '') +
          ((r.planned_return_at || r.return_time) ? '<span>' + icon('clock') + ' Retorno previsto: <b>' + esc(r.planned_return_at ? F.fmtDateTime(r.planned_return_at) : r.return_time) + '</b></span>' : '') +
          '<span>' + icon('calendar') + ' Vinculada em ' + esc(F.fmtDateTime(r.created_at)) + '</span>' +
          (r.started_at ? '<span>' + icon('clock') + ' Iniciada em ' + esc(F.fmtDateTime(r.started_at)) + '</span>' : '') +
          (r.completed_at ? '<span>' + icon('check-circle') + ' Concluída em ' + esc(F.fmtDateTime(r.completed_at)) + '</span>' : '') +
        '</div>' +
        (r.notes ? '<div class="route-notes"><b>Observações:</b> ' + esc(r.notes) + '</div>' : '') +
      '</div>' + (side ? '<div class="route-side">' + side + '</div>' : '') + '</article>';
    }).join('') + '</div>';
  }

  function routeDateParts(v) {
    const m = String(v || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
    return m ? { date: m[1], time: m[2] } : { date: '', time: '' };
  }
  function routeDateInput(v) {
    if (!v) return '';
    const m = String(v).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
    return m ? m[1] + 'T' + m[2] : '';
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function ymdToday() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function ymdBr(ymd) {
    const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : ymd;
  }
  function ymdBrShort(ymd) {
    const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? m[3] + '/' + m[2] : ymd;
  }
  function timeOneHourLater(hm) {
    if (!/^\d{2}:\d{2}$/.test(hm || '')) return '01:00';
    const [h, m] = hm.split(':').map(Number);
    const total = h * 60 + m + 60;
    if (total >= 24 * 60) return '23:59';
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
  }
  function defaultRouteCalTimes() {
    const d = new Date();
    const dep = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return { dep: dep, ret: timeOneHourLater(dep) };
  }
  function daysInMonthOf(ym) {
    const [y, m] = String(ym || '').split('-').map(Number);
    if (!y || !m) return [];
    const total = new Date(y, m, 0).getDate();
    const out = [];
    for (let d = 1; d <= total; d++) out.push(ym + '-' + pad2(d));
    return out;
  }
  let routeCalView = null;
  const routeCal = { mode: 'manual', selected: new Set() };
  const ROUTE_CAL_NOTE_PREFIX = 'Rota marcada:';

  function routeMonthOfDate(v) {
    const m = String(v || '').match(/^(\d{4})-(\d{2})/);
    return m ? m[1] + '-' + m[2] : '';
  }
  function routeCalSelectedDays() { return Array.from(routeCal.selected).sort(); }
  function routeCalFullMonth() {
    const days = routeCalSelectedDays();
    if (!days.length) return '';
    const ym = days[0].slice(0, 7);
    if (!days.every((d) => d.slice(0, 7) === ym)) return '';
    return days.length === daysInMonthOf(ym).length ? ym : '';
  }
  function setRouteCalNote(line) {
    const el = $('rtNotes');
    if (!el) return;
    const lines = String(el.value || '').split('\n').filter((l) => !l.trim().startsWith(ROUTE_CAL_NOTE_PREFIX));
    if (line) lines.unshift(line);
    el.value = lines.join('\n').trim();
  }
  function updateRouteCalModeUI() {
    const isManual = routeCal.mode === 'manual';
    if ($('rtCalendar')) $('rtCalendar').classList.toggle('cal-neutral', isManual);
    ['rtManualDates', 'rtManualReturn'].forEach((id) => { if ($(id)) $(id).classList.toggle('cal-neutral', !isManual); });
    if ($('rtCalHint')) $('rtCalHint').textContent = isManual
      ? 'Datas e horários informados manualmente: o calendário está neutralizado (clique em um dia para usar o calendário).'
      : 'Calendário ativo: os campos de data e horário acima estão neutralizados. Clique nos dias para marcar quantos dias quiser (ou use “Marcar mês inteiro”).';
  }
  function activateManualMode() {
    if (routeCal.mode === 'manual') return;
    routeCal.mode = 'manual';
    routeCal.selected.clear();
    $('rtMonth').value = '';
    setRouteCalNote('');
    updateRouteCalModeUI();
    renderRouteCalendar();
  }
  function activateCalendarMode() {
    if (routeCal.mode === 'calendar') return;
    routeCal.mode = 'calendar';
    ['rtDepartureDate', 'rtDepartureTime', 'rtReturnDate', 'rtReturnTime'].forEach((id) => { if ($(id)) $(id).value = ''; });
    updateRouteCalModeUI();
  }
  function routeCalSummaryLine(days) {
    const depT = $('rtCalDepTime').value || defaultRouteCalTimes().dep;
    const retT = $('rtCalRetTime').value || defaultRouteCalTimes().ret;
    const list = days.map(ymdBr).join(', ');
    return ROUTE_CAL_NOTE_PREFIX + ' ' + list + ' (' + days.length + (days.length === 1 ? ' dia' : ' dias') + ') · Horário: ' + depT + ' às ' + retT;
  }
  function syncRouteCalendar() {
    const days = routeCalSelectedDays();
    $('rtMonth').value = routeCalFullMonth();
    const pickedEl = $('rtCalPicked');
    if (pickedEl) {
      pickedEl.textContent = days.length ? (days.length + (days.length === 1 ? ' dia marcado' : ' dias marcados')) : 'Nenhum dia marcado';
      pickedEl.classList.toggle('on', days.length > 0);
    }
    if (routeCal.mode === 'calendar') setRouteCalNote(days.length ? routeCalSummaryLine(days) : '');
    renderRouteCalendar();
  }
  function ensureRouteCalView() {
    if (routeCalView && routeCalView.year) return;
    const firstDay = routeCalSelectedDays()[0] || '';
    const base = (firstDay ? firstDay.slice(0, 7) : '') || $('rtMonth').value || routeMonthOfDate($('rtDepartureDate').value) || new Date().toISOString().slice(0, 7);
    const [by, bm] = base.split('-').map(Number);
    routeCalView = { year: by, month: bm || (new Date().getMonth() + 1) };
  }
  function renderRouteCalendar() {
    const daysEl = $('rtCalDays');
    if (!daysEl) return;
    ensureRouteCalView();
    const y = routeCalView.year, m = routeCalView.month;
    const curYm = y + '-' + pad2(m);
    $('rtCalTitle').textContent = routeMonthLabel(curYm);
    const today = ymdToday();
    const firstDay = new Date(y, m - 1, 1).getDay();
    const total = new Date(y, m, 0).getDate();
    let html = '';
    for (let i = 0; i < firstDay; i++) html += '<span class="route-cal-day empty" aria-hidden="true"></span>';
    for (let d = 1; d <= total; d++) {
      const ymd = curYm + '-' + pad2(d);
      const marked = routeCal.selected.has(ymd);
      html += '<button type="button" class="route-cal-day' + (marked ? ' marked' : '') + (ymd === today ? ' today' : '') + '" data-date="' + ymd + '" aria-pressed="' + (marked ? 'true' : 'false') + '" title="' + ymdBr(ymd) + '">' + d + '</button>';
    }
    daysEl.innerHTML = html;
  }
  function shiftRouteCalendar(delta) {
    ensureRouteCalView();
    let m = routeCalView.month + delta, y = routeCalView.year;
    if (m < 1) { m = 12; y -= 1; } else if (m > 12) { m = 1; y += 1; }
    routeCalView = { year: y, month: m };
    renderRouteCalendar();
  }
  function toggleRouteCalDay(ymd) {
    activateCalendarMode();
    if (routeCal.selected.has(ymd)) routeCal.selected.delete(ymd);
    else routeCal.selected.add(ymd);
    syncRouteCalendar();
  }
  function markRouteMonthSelection() {
    ensureRouteCalView();
    activateCalendarMode();
    const ym = routeCalView.year + '-' + pad2(routeCalView.month);
    const all = daysInMonthOf(ym);
    const hasAll = all.every((d) => routeCal.selected.has(d));
    if (hasAll) all.forEach((d) => routeCal.selected.delete(d));
    else all.forEach((d) => routeCal.selected.add(d));
    syncRouteCalendar();
  }
  function clearRouteCalSelection() {
    if (routeCal.mode !== 'calendar') return;
    routeCal.selected.clear();
    syncRouteCalendar();
  }
  function onRouteCalTimeInput() {
    activateCalendarMode();
    if (!routeCal.selected.size) routeCal.selected.add(ymdToday());
    syncRouteCalendar();
  }
  function onManualRouteInput() {
    activateManualMode();
  }

  async function openRouteModal(route) {
    const editing = !!route;
    state.routeEditingId = editing ? route.id : null;
    state.routeDrivers = [];
    hideAlert($('rtMsg'));
    $('routeTitle').textContent = editing ? 'Editar rota' : 'Nova rota';
    $('rtSub').textContent = editing
      ? 'Altere os dados da rota e o motorista vinculado (ou deixe sem motorista).'
      : 'Vincule a rota a um motorista ou deixe-a disponível para ser assumida no check-in.';
    $('rtSave').textContent = editing ? 'Salvar alterações' : 'Salvar rota';
    $('rtTitle').value = editing ? (route.title || '') : '';
    $('rtOrigin').value = editing ? (route.origin || '') : '';
    $('rtDestination').value = editing ? (route.destination || '') : '';
    $('rtTotalKm').value = editing && route.total_distance_km != null ? Number(route.total_distance_km) : '';
    const depParts = editing ? routeDateParts(route.planned_departure_at) : { date: '', time: '' };
    const retParts = editing ? routeDateParts(route.planned_return_at) : { date: '', time: '' };
    $('rtDepartureDate').value = depParts.date;
    $('rtDepartureTime').value = depParts.time;
    $('rtReturnDate').value = retParts.date;
    $('rtReturnTime').value = retParts.time;
    $('rtNotes').value = editing ? (route.notes || '') : '';
    $('rtMonth').value = '';
    routeCal.selected.clear();
    routeCalView = null;
    const defTimes = defaultRouteCalTimes();
    $('rtCalDepTime').value = depParts.time || defTimes.dep;
    $('rtCalRetTime').value = retParts.time || defTimes.ret;
    let calDays = [];
    if (editing && Array.isArray(route.route_days) && route.route_days.length) calDays = route.route_days.slice();
    else if (editing && route.route_month) calDays = daysInMonthOf(route.route_month);
    const manualHasDates = !!(depParts.date || retParts.date);
    if (calDays.length) {
      calDays.forEach((d) => routeCal.selected.add(d));
      routeCal.mode = 'calendar';
      ['rtDepartureDate', 'rtDepartureTime', 'rtReturnDate', 'rtReturnTime'].forEach((fid) => { $(fid).value = ''; });
      const first = calDays.slice().sort()[0];
      const [fy, fm] = first.split('-').map(Number);
      routeCalView = { year: fy, month: fm };
      updateRouteCalModeUI();
      syncRouteCalendar();
    } else if (editing && manualHasDates) {
      routeCal.mode = 'manual';
      updateRouteCalModeUI();
      renderRouteCalendar();
    } else {
      const today = ymdToday();
      routeCal.selected.add(today);
      const [ty, tm] = today.split('-').map(Number);
      routeCalView = { year: ty, month: tm };
      const t = defaultRouteCalTimes();
      $('rtCalDepTime').value = t.dep;
      $('rtCalRetTime').value = t.ret;
      routeCal.mode = 'calendar';
      ['rtDepartureDate', 'rtDepartureTime', 'rtReturnDate', 'rtReturnTime'].forEach((fid) => { $(fid).value = ''; });
      updateRouteCalModeUI();
      syncRouteCalendar();
    }
    const currentDriverId = editing && route.driver_id ? route.driver_id : '';
    $('rtDriver').innerHTML = '<option value="">Sem motorista vinculado</option><option value="">Carregando motoristas…</option>';
    F.openOverlay($('routeModal'));
    const r = await api('/users?role=DRIVER');
    if (r.status === 401) return;
    if (!r.ok) {
      if (currentDriverId) $('rtDriver').innerHTML = '<option value="">Sem motorista vinculado</option><option value="' + esc(currentDriverId) + '" selected>' + esc(route.driver_name || 'Motorista atual') + '</option>';
      else $('rtDriver').innerHTML = '<option value="">Sem motorista vinculado</option><option value="">(erro ao carregar motoristas)</option>';
      return;
    }
    const all = (r.data && r.data.users) || [];
    const active = all.filter((d) => d.status === 'ACTIVE');
    let opts = '<option value="">Sem motorista vinculado</option>' +
      active.map((d) => '<option value="' + esc(d.id) + '">' + esc(d.name) + ' (' + esc(d.email) + ')</option>').join('');
    if (currentDriverId && !active.some((d) => d.id === currentDriverId)) {
      const cur = all.find((d) => d.id === currentDriverId);
      opts += '<option value="' + esc(currentDriverId) + '">' + esc(cur ? cur.name + ' (' + (DSTATUS[cur.status] || cur.status || 'inativo') + ')' : (route.driver_name || 'Motorista atual')) + '</option>';
    }
    if (!active.length && !currentDriverId) opts += '<option value="" disabled>(nenhum motorista ativo)</option>';
    $('rtDriver').innerHTML = opts;
    $('rtDriver').value = currentDriverId || '';
  }
  function closeRouteModal() { state.routeEditingId = null; F.closeOverlay($('routeModal')); }

  async function saveRoute(e) {
    if (e) e.preventDefault();
    const msg = $('rtMsg');
    hideAlert(msg);
    const editingId = state.routeEditingId;
    const driverId = $('rtDriver').value || null;
    const title = $('rtTitle').value.trim(), origin = $('rtOrigin').value.trim(), destination = $('rtDestination').value.trim();
    const totalKmRaw = ($('rtTotalKm').value || '').trim();
    let plannedDepartureAt = null, plannedReturnAt = null, routeMonth = null, routeDays = null;
    if (routeCal.mode === 'calendar') {
      const days = routeCalSelectedDays();
      const depT = $('rtCalDepTime').value || defaultRouteCalTimes().dep;
      const retT = $('rtCalRetTime').value || defaultRouteCalTimes().ret;
      routeDays = days.length ? days : null;
      routeMonth = routeCalFullMonth() || null;
      plannedDepartureAt = days.length ? days[0] + 'T' + depT : null;
      plannedReturnAt = days.length ? days[days.length - 1] + 'T' + retT : null;
      setRouteCalNote(days.length ? routeCalSummaryLine(days) : '');
    } else {
      const depDate = $('rtDepartureDate').value || '';
      const depTime = $('rtDepartureTime').value || '00:00';
      const retDate = $('rtReturnDate').value || '';
      const retTime = $('rtReturnTime').value || '23:59';
      plannedDepartureAt = depDate ? depDate + 'T' + depTime : null;
      plannedReturnAt = retDate ? retDate + 'T' + retTime : null;
    }
    const notes = $('rtNotes').value.trim();
    if (title.length < 2) { showAlert(msg, 'Informe um título para a rota.'); return; }
    if (origin.length < 2) { showAlert(msg, 'Informe a origem da rota.'); return; }
    if (destination.length < 2) { showAlert(msg, 'Informe o destino da rota.'); return; }
    let totalDistanceKm = null;
    if (totalKmRaw !== '') {
      const n = Number(totalKmRaw.replace(',', '.'));
      if (!isFinite(n) || n < 0 || n > 100000) { showAlert(msg, 'Percurso total inválido (use um valor entre 0 e 100.000 km).'); return; }
      totalDistanceKm = Math.round(n * 100) / 100;
    }
    if (plannedDepartureAt && plannedReturnAt && plannedReturnAt < plannedDepartureAt) {
      showAlert(msg, 'A data/hora de retorno não pode ser anterior à data/hora de saída.'); return;
    }
    setLoading($('rtSave'), true);
    const r = await api(editingId ? '/routes/' + editingId : '/routes', {
      method: editingId ? 'PATCH' : 'POST',
      body: {
        driver_id: driverId, title, origin, destination,
        totalDistanceKm, routeMonth, routeDays,
        plannedDepartureAt, plannedReturnAt,
        notes: notes || null
      }
    });
    setLoading($('rtSave'), false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || (editingId ? 'Erro ao atualizar rota.' : 'Erro ao salvar rota.')); return; }
    closeRouteModal();
    if (editingId) toast('Rota atualizada.', 'success');
    else if (driverId) toast('Rota vinculada ao motorista.', 'success');
    else toast('Rota criada sem motorista vinculado.', 'success');
    loadRoutes(true);
  }

  async function suspendRoute(id) {
    const route = state.routes.find((x) => x.id === id);
    if (!route) return;
    const suspending = route.status === 'ASSIGNED';
    const ok = await confirmDialog({
      title: suspending ? 'Suspender rota' : 'Reativar rota',
      message: suspending
        ? 'Suspender a rota “' + route.title + '”? Ela não será assumida no check-in enquanto estiver suspensa.'
        : 'Reativar a rota “' + route.title + '”? Ela volta a ficar vinculada para check-in.',
      confirmText: suspending ? 'Suspender' : 'Reativar'
    });
    if (!ok) return;
    const r = await api('/routes/' + id + '/suspend', { method: 'PATCH' });
    if (r.status === 401) return;
    if (!r.ok) return toast(r.data.error || 'Erro ao alterar suspensão da rota.', 'error');
    toast(r.data.status === 'SUSPENDED' ? 'Rota suspensa.' : 'Rota reativada.', 'success');
    loadRoutes(true);
  }

  async function deleteRoute(id) {
    const route = state.routes.find((x) => x.id === id);
    if (!route) return;
    const ok = await confirmDialog({
      title: 'Apagar rota',
      message: 'Apagar definitivamente a rota “' + route.title + '” (' + (route.driver_id && route.driver_name ? 'motorista ' + route.driver_name : 'sem motorista') + ')? Esta ação não pode ser desfeita.',
      confirmText: 'Apagar', cancelText: 'Manter', danger: true
    });
    if (!ok) return;
    const r = await api('/routes/' + id, { method: 'DELETE' });
    if (r.status === 401) return;
    if (!r.ok) return toast(r.data.error || 'Erro ao apagar rota.', 'error');
    toast('Rota apagada.', 'success');
    loadRoutes(true);
  }

  /* ======================================================================
     MULTAS (registro pelo administrativo)
     ====================================================================== */
  function openFineModal(driver) {
    state.fineDriverId = driver.id;
    $('fineSub').textContent = 'Motorista: ' + driver.name + ' — o alerta aparecerá na área do motorista com data, hora e local.';
    hideAlert($('fineMsg'));
    const now = new Date();
    const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, '0'), day = String(now.getDate()).padStart(2, '0');
    $('fineDate').value = y + '-' + m + '-' + day;
    $('fineTime').value = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    $('fineLocation').value = '';
    $('fineDescription').value = '';
    $('fineAmount').value = '';
    F.openOverlay($('fineModal'));
  }
  function closeFineModal() { F.closeOverlay($('fineModal')); state.fineDriverId = null; }

  async function saveFine(e) {
    if (e) e.preventDefault();
    const msg = $('fineMsg');
    hideAlert(msg);
    if (!state.fineDriverId) return;
    const date = $('fineDate').value, time = $('fineTime').value;
    const location = $('fineLocation').value.trim(), description = $('fineDescription').value.trim();
    const amountRaw = $('fineAmount').value.trim();
    if (!date) { showAlert(msg, 'Informe a data da multa.'); return; }
    if (!time) { showAlert(msg, 'Informe a hora da multa.'); return; }
    if (location.length < 2) { showAlert(msg, 'Informe o local da multa.'); return; }
    if (description.length < 2) { showAlert(msg, 'Informe a descrição da infração.'); return; }
    if (amountRaw !== '' && (!isFinite(Number(amountRaw)) || Number(amountRaw) < 0)) { showAlert(msg, 'Valor inválido.'); return; }
    setLoading($('fineSave'), true);
    const r = await api('/fines', {
      method: 'POST',
      body: { driver_id: state.fineDriverId, date, time, location, description, amount: amountRaw === '' ? null : Number(amountRaw) }
    });
    setLoading($('fineSave'), false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || 'Erro ao registrar multa.'); return; }
    closeFineModal();
    toast('Multa registrada. O motorista receberá o alerta.', 'success');
    loadDrivers();
  }

  /* ======================================================================
     STATUS DE ATIVIDADE DO MOTORISTA (com embasamento e histórico)
     ====================================================================== */
  function closeStatusModal() { F.closeOverlay($('statusModal')); }
  function currentStatusDriver() {
    return state.statusDrivers.find((d) => d.id === $('stDriver').value) || null;
  }
  function updateStatusHelp() {
    const v = $('stStatus').value;
    $('stHelp').textContent = ACTIVITY_HELP[v] || 'Selecione o novo status para ver a orientação de embasamento.';
  }
  function updateStatusCurrent() {
    const d = currentStatusDriver();
    const box = $('stCurrent');
    if (!d) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const act = d.activity_status || 'ATIVO';
    const label = ACTIVITY_LABELS[act] || act;
    const stateKey = d.activity_state_key || 'LIVRE';
    const stateLabel = d.activity_state || 'Livre';
    let meta = '';
    if (d.status_reason) meta = ' · ' + esc(d.status_reason) + (d.status_end_date ? ' (retorno ' + esc(F.fmtDateTime(d.status_end_date)) + ')' : '');
    box.classList.remove('hidden');
    box.innerHTML = '<span>Status da conta:</span><span class="badge ' + esc(act) + '">' + esc(label) + '</span>' +
      '<span>· Status de atividade:</span><span class="badge ' + esc(stateKey) + '">' + esc(stateLabel) + '</span>' +
      (meta ? '<span>' + meta + '</span>' : '');
  }
  async function loadStatusHistory() {
    const id = $('stDriver').value;
    const wrap = $('stHistoryWrap'), box = $('stHistory');
    if (!id) { wrap.classList.add('hidden'); box.innerHTML = ''; return; }
    const r = await api('/drivers/' + id + '/status-history');
    if (r.status === 401) return;
    if (!r.ok) { wrap.classList.add('hidden'); return; }
    const hist = r.data.history || [];
    wrap.classList.remove('hidden');
    if (!hist.length) { box.innerHTML = '<div class="sh-empty">Nenhum registro de status ainda.</div>'; return; }
    box.innerHTML = hist.slice(0, 8).map((h) => {
      const newLbl = h.new_status_label || ACTIVITY_LABELS[h.new_status] || h.new_status;
      const period = [];
      if (h.start_date) period.push('Início: ' + F.fmtDateTime(h.start_date));
      if (h.end_date) period.push('Retorno / término: ' + F.fmtDateTime(h.end_date));
      const prevLbl = h.previous_status_label || ACTIVITY_LABELS[h.previous_status] || h.previous_status;
      const prev = (h.previous_status && h.previous_status !== h.new_status)
        ? '<span class="muted" style="font-size:11px">← ' + esc(prevLbl) + '</span>' : '';
      const extraParts = [];
      if (period.length) extraParts.push(period.join(' · '));
      if (h.notes) extraParts.push('Obs.: ' + h.notes);
      return '<div class="sh-item"><div class="sh-head"><span class="badge ' + esc(h.new_status) + '">' + esc(newLbl) + '</span>' + prev +
        '<span class="sh-meta">' + esc(F.fmtDateTime(h.created_at)) + (h.changed_by_name ? ' · ' + esc(h.changed_by_name) : '') + '</span></div>' +
        '<div class="sh-reason">' + esc(h.reason) + '</div>' +
        (extraParts.length ? '<div class="sh-extra">' + esc(extraParts.join(' · ')) + '</div>' : '') +
      '</div>';
    }).join('');
  }
  async function onStatusDriverChange() {
    state.statusDriverId = $('stDriver').value || null;
    updateStatusCurrent();
    const d = currentStatusDriver();
    $('stStatus').value = d ? (d.activity_status || 'ATIVO') : '';
    updateStatusHelp();
    await loadStatusHistory();
  }
  async function openStatusModal(driver) {
    state.statusDriverId = driver ? driver.id : null;
    hideAlert($('stMsg'));
    $('stDriver').innerHTML = '<option value="">Carregando motoristas…</option>';
    $('stCurrent').classList.add('hidden'); $('stCurrent').innerHTML = '';
    $('stStatus').value = '';
    $('stReason').value = ''; $('stNotes').value = '';
    const now = new Date();
    $('stStart').value = ymdLocal(now) + 'T' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    $('stEnd').value = '';
    updateStatusHelp();
    $('stHistoryWrap').classList.add('hidden'); $('stHistory').innerHTML = '';
    F.openOverlay($('statusModal'));
    const r = await api('/drivers');
    if (r.status === 401) return;
    if (!r.ok) { showAlert($('stMsg'), r.data.error || 'Erro ao carregar motoristas.'); return; }
    state.statusDrivers = r.data.drivers || [];
    if (!state.statusDrivers.length) {
      $('stDriver').innerHTML = '<option value="">(nenhum motorista cadastrado)</option>';
      return;
    }
    $('stDriver').innerHTML = '<option value="">— selecione —</option>' + state.statusDrivers.map((d) =>
      '<option value="' + esc(d.id) + '">' + esc(d.name) + ' (' + esc(d.email) + ')</option>'
    ).join('');
    const chosen = state.statusDriverId || (state.statusDrivers.length === 1 ? state.statusDrivers[0].id : '');
    if (chosen) { $('stDriver').value = chosen; await onStatusDriverChange(); }
  }
  async function saveStatus(e) {
    if (e) e.preventDefault();
    const msg = $('stMsg');
    hideAlert(msg);
    const driverId = $('stDriver').value;
    if (!driverId) { showAlert(msg, 'Selecione o motorista.'); return; }
    const statusVal = $('stStatus').value;
    if (!statusVal) { showAlert(msg, 'Selecione o status da conta.'); return; }
    const reason = $('stReason').value.trim();
    if (reason.length < 3) { showAlert(msg, 'Informe o motivo/embasamento (mínimo 3 caracteres).'); return; }
    const startDate = $('stStart').value || null;
    const endDate = $('stEnd').value || null;
    if (startDate && endDate && endDate < startDate) { showAlert(msg, 'Retorno / término não pode ser anterior à data/hora de início.'); return; }
    const notes = $('stNotes').value.trim();
    setLoading($('stSave'), true);
    const r = await api('/drivers/' + driverId + '/status', {
      method: 'PATCH',
      body: { activity_status: statusVal, reason, start_date: startDate, end_date: endDate, notes: notes || null }
    });
    setLoading($('stSave'), false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || 'Erro ao salvar status.'); return; }
    closeStatusModal();
    toast('Status da conta atualizado para ' + (ACTIVITY_LABELS[statusVal] || statusVal) + '.', 'success');
    if (state.tab === 'drivers') loadDrivers();
    loadOverview(true);
  }

  /* ---------- modal de atividade (motorista x veículo, rota criada, saída e previsão de retorno) ---------- */
  function closeActivityModal() { F.closeOverlay($('activityModal')); }
  function currentActivityDriver() {
    return state.activityDrivers.find((d) => d.id === $('atDriver').value) || null;
  }
  function onActivityRouteChange() {
    const r = (state.activityRoutes || []).find((x) => x.id === $('atRoute').value);
    if (!r) return;
    $('atDepartureAt').value = routeDateInput(r.planned_departure_at);
    $('atReturnAt').value = routeDateInput(r.planned_return_at);
  }
  function onActivityDriverChange() {
    const d = currentActivityDriver();
    const box = $('atCurrent');
    if (!d) {
      box.classList.add('hidden'); box.innerHTML = '';
      $('atVehicle').innerHTML = '<option value="">— selecione um motorista —</option>';
      $('atRoute').innerHTML = '<option value="">— selecione um motorista —</option>';
      $('atDepartureAt').value = ''; $('atReturnAt').value = '';
      $('atUnlink').classList.add('hidden');
      return;
    }
    const act = d.activity_status || 'ATIVO';
    const actLabel = ACTIVITY_LABELS[act] || act;
    const stateKey = d.activity_state_key || 'LIVRE';
    const stateLabel = d.activity_state || 'Livre';
    box.classList.remove('hidden');

    const linkedVehicleId = d.assigned_vehicle_id || '';
    let curId = linkedVehicleId;
    if (state.activityPreferredVehicleId) {
      const prefId = state.activityPreferredVehicleId;
      const pv = state.activityVehicles.find((x) => x.id === prefId);
      if (pv) {
        const linkedToOther = pv.assigned_driver_name && pv.assigned_driver_name !== d.name;
        const allowed = pv.id === linkedVehicleId || (pv.status === 'AVAILABLE' && !linkedToOther);
        if (allowed) curId = prefId;
      }
      state.activityPreferredVehicleId = null;
    }
    const opts = ['<option value="">— Sem veículo vinculado —</option>'];
    state.activityVehicles.forEach((v) => {
      const linkedToOther = v.assigned_driver_name && v.assigned_driver_name !== d.name;
      const allowed = v.id === linkedVehicleId || (v.status === 'AVAILABLE' && !linkedToOther);
      let suffix = '';
      if (v.id === linkedVehicleId) suffix = ' (vinculado)';
      else if (linkedToOther) suffix = ' — vinculado a ' + v.assigned_driver_name;
      else if (v.status !== 'AVAILABLE') suffix = ' — ' + (STATUS[v.status] || v.status);
      opts.push('<option value="' + esc(v.id) + '"' + (allowed ? '' : ' disabled') + '>' + esc(v.plate + ' ' + v.brand + ' ' + v.model + suffix) + '</option>');
    });
    $('atVehicle').innerHTML = opts.join('');
    $('atVehicle').value = curId;
    $('atUnlink').classList.toggle('hidden', !linkedVehicleId);

    // Rota vinculada: usa a rota da atividade ou, se ainda não definida, a rota determinada do motorista.
    const routes = state.activityRoutes || [];
    let curRoute = routes.find((r) => r.id === (d.activity_route_id || '')) || null;
    if (!curRoute) {
      const own = routes.filter((r) => r.driver_id === d.id && r.status === 'ASSIGNED')
        .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
      curRoute = own[0] || null;
    }
    const curRouteId = curRoute ? curRoute.id : '';
    const storedDep = d.activity_route_id && d.activity_route_id === curRouteId ? d.activity_departure_at : null;
    const storedRet = d.activity_route_id && d.activity_route_id === curRouteId ? d.activity_return_at : null;
    const depVal = storedDep || (curRoute ? curRoute.planned_departure_at : null);
    const retVal = storedRet || (curRoute ? curRoute.planned_return_at : null);
    const rOpts = ['<option value="">— Sem rota vinculada —</option>'];
    routes.forEach((r) => {
      const isCur = r.id === curRouteId;
      const linkable = r.status === 'ASSIGNED' || r.status === 'SUSPENDED';
      const allowed = isCur || linkable;
      let suffix = '';
      if (isCur && curRouteId) suffix = ' (atual)';
      else if (r.driver_id && r.driver_id !== d.id) suffix = ' — motorista: ' + (r.driver_name || 'outro');
      else if (r.driver_id === d.id) suffix = ' (vinculada ao motorista)';
      if (!linkable) suffix += ' — ' + (ROUTE_STATUS[r.status] || r.status);
      rOpts.push('<option value="' + esc(r.id) + '"' + (allowed ? '' : ' disabled') + '>' + esc(r.title + ' · ' + r.origin + ' → ' + r.destination + suffix) + '</option>');
    });
    if (!routes.length) rOpts.push('<option value="" disabled>(nenhuma rota criada)</option>');
    $('atRoute').innerHTML = rOpts.join('');
    $('atRoute').value = curRouteId;
    $('atDepartureAt').value = routeDateInput(depVal);
    $('atReturnAt').value = routeDateInput(retVal);

    box.innerHTML = '<span>Status da conta:</span><span class="badge ' + esc(act) + '">' + esc(actLabel) + '</span>' +
      '<span>· Status de atividade:</span><span class="badge ' + esc(stateKey) + '">' + esc(stateLabel) + '</span>' +
      (d.assigned_plate ? '<span>· Veículo vinculado: <b>' + esc(d.assigned_plate) + '</b></span>' : '<span>· Sem veículo vinculado</span>') +
      (curRoute ? '<span>· Rota: <b>' + esc(curRoute.title) + '</b></span>' : '<span>· Sem rota vinculada</span>') +
      (depVal || retVal ? '<span>· Saída: <b>' + esc(depVal ? F.fmtDateTime(depVal) : '—') + '</b> · Previsão retorno: <b>' + esc(retVal ? F.fmtDateTime(retVal) : '—') + '</b></span>' : '');
  }
  async function openActivityModal(driver, opts) {
    state.activityDriverId = driver ? driver.id : null;
    state.activityPreferredVehicleId = opts && opts.vehicleId ? opts.vehicleId : null;
    hideAlert($('atMsg'));
    $('atDriver').innerHTML = '<option value="">Carregando…</option>';
    $('atVehicle').innerHTML = '<option value="">Carregando…</option>';
    $('atRoute').innerHTML = '<option value="">Carregando…</option>';
    $('atDepartureAt').value = ''; $('atReturnAt').value = '';
    $('atCurrent').classList.add('hidden'); $('atCurrent').innerHTML = '';
    $('atUnlink').classList.add('hidden');
    F.openOverlay($('activityModal'));
    const [dr, vr, rr] = await Promise.all([api('/drivers'), api('/vehicles'), api('/routes')]);
    if (dr.status === 401) return;
    if (!dr.ok) { showAlert($('atMsg'), dr.data.error || 'Erro ao carregar motoristas.'); return; }
    if (!vr.ok) { showAlert($('atMsg'), vr.data.error || 'Erro ao carregar veículos.'); return; }
    if (!rr.ok) { showAlert($('atMsg'), rr.data.error || 'Erro ao carregar rotas.'); return; }
    state.activityDrivers = dr.data.drivers || [];
    state.activityVehicles = vr.data.vehicles || [];
    state.activityRoutes = rr.data.routes || [];
    if (!state.activityDrivers.length) { $('atDriver').innerHTML = '<option value="">(nenhum motorista cadastrado)</option>'; return; }
    $('atDriver').innerHTML = '<option value="">— selecione —</option>' + state.activityDrivers.map((d) =>
      '<option value="' + esc(d.id) + '">' + esc(d.name) + ' (' + esc(d.email) + ')</option>'
    ).join('');
    const chosen = state.activityDriverId || (state.activityDrivers.length === 1 ? state.activityDrivers[0].id : '');
    if (chosen) { $('atDriver').value = chosen; onActivityDriverChange(); }
  }
  async function persistActivity(overrideVehicleId) {
    const msg = $('atMsg');
    hideAlert(msg);
    const d = currentActivityDriver();
    if (!d) { showAlert(msg, 'Selecione o motorista.'); return; }
    const vehicleId = overrideVehicleId === undefined ? ($('atVehicle').value || null) : (overrideVehicleId || null);
    const routeId = $('atRoute').value || null;
    const departureAt = $('atDepartureAt').value || null;
    const returnAt = $('atReturnAt').value || null;
    if (departureAt && returnAt && returnAt < departureAt) {
      showAlert(msg, 'A previsão de retorno não pode ser anterior à saída.'); return;
    }
    const btn = $('atSave');
    setLoading(btn, true);
    const r = await api('/drivers/' + d.id + '/activity', {
      method: 'PATCH',
      body: { vehicle_id: vehicleId, route_id: routeId, departure_at: departureAt, return_at: returnAt }
    });
    setLoading(btn, false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || 'Erro ao salvar atividade.'); return; }
    closeActivityModal();
    const plate = r.data.plate || '';
    const routeTitle = r.data.route_title || '';
    if (!routeId && !departureAt && !returnAt) {
      toast(vehicleId ? 'Veículo ' + plate + ' vinculado ao motorista.' : 'Vínculo de veículo removido.', 'success');
    } else {
      const parts = [];
      if (routeTitle) parts.push('rota “' + routeTitle + '”');
      if (plate) parts.push('veículo ' + plate);
      if (departureAt) parts.push('saída ' + F.fmtDateTime(departureAt));
      if (returnAt) parts.push('retorno previsto ' + F.fmtDateTime(returnAt));
      toast('Atividade salva: ' + parts.join(' · ') + '.', 'success');
    }
    if (state.tab === 'drivers') loadDrivers();
    if (state.role === 'ADMIN') loadRoutes(true);
    refreshVehicleViews();
  }
  async function saveActivity(e) {
    if (e) e.preventDefault();
    await persistActivity();
  }

  /* ======================================================================
     OCORRÊNCIAS (fotos e vídeos curtos)
     ====================================================================== */
  function mediaGridHtml(media) {
    if (!media || !media.length) return '';
    return '<div class="occ-media-grid">' + media.map((m) => {
      const url = '/' + String(m.file_name || '').replace(/^\/+/, '');
      if (m.kind === 'VIDEO') return '<video class="occ-media" controls preload="metadata" src="' + esc(url) + '"></video>';
      return '<a class="occ-media-link" href="' + esc(url) + '" target="_blank" rel="noopener"><img class="occ-media" src="' + esc(url) + '" alt="Foto do problema" loading="lazy"></a>';
    }).join('') + '</div>';
  }

  function updateOccBadge() {
    const open = state.occurrences.filter((o) => o.status === 'OPEN').length;
    const b = $('occBadge');
    if (b) { b.textContent = open; b.classList.toggle('hidden', !open); }
  }

  async function loadOccurrences(silent) {
    if (!silent && !state.occurrencesLoaded) $('occurrences').innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Carregando ocorrências…</span></div>';
    const r = await api('/occurrences');
    if (r.status === 401) return;
    if (!r.ok) {
      if (!silent || !state.occurrencesLoaded) $('occurrences').innerHTML = emptyState('alert-triangle', 'Erro ao carregar', r.data.error || 'Não foi possível obter as ocorrências.');
      return;
    }
    state.occurrences = r.data.occurrences || [];
    state.occurrencesLoaded = true;
    updateOccBadge();
    if (state.tab === 'occurrences') renderOccurrences();
  }

  function renderOccurrences() {
    const list = state.occurrences;
    $('occCount').textContent = list.length ? list.length + (list.length === 1 ? ' ocorrência' : ' ocorrências') : '';
    if (!list.length) {
      $('occurrences').innerHTML = emptyState('shield', 'Nenhuma ocorrência relatada', 'Problemas enviados por motoristas e revisores, com fotos e vídeos curtos, aparecerão aqui.');
      return;
    }
    $('occurrences').innerHTML = '<div class="occ-list">' + list.map((o) => {
      const media = mediaGridHtml(o.media);
      const footInfo = o.status === 'RESOLVED' && o.resolved_at
        ? 'Resolvida em ' + F.fmtDateTime(o.resolved_at) + (o.resolved_by_name ? ' por ' + o.resolved_by_name : '')
        : (o.media && o.media.length ? o.media.length + ' arquivo(s) anexado(s)' : 'Sem mídia anexada');
      const resNotes = o.status === 'RESOLVED' && o.resolution_notes
        ? '<div class="occ-res-notes"><b>Observações:</b> ' + esc(o.resolution_notes) + '</div>' : '';
      return '<article class="occ-card">' +
        '<div class="occ-head"><div class="occ-who"><span class="avatar">' + esc(F.initials(o.reporter_name)) + '</span><div>' +
          '<strong>' + esc(o.reporter_name) + ' <span class="muted" style="font-weight:500">· ' + esc(F.roleLabel(o.reporter_role)) + '</span></strong>' +
          '<span>' + esc(o.plate) + ' · ' + esc(((o.brand || '') + ' ' + (o.model || '')).trim()) + ' · ' + esc(F.fmtDateTime(o.created_at)) + '</span>' +
        '</div></div><span class="badge ' + esc(o.status) + '">' + esc(OCC_STATUS[o.status] || o.status) + '</span></div>' +
        '<div class="occ-desc">' + esc(o.description) + '</div>' + media + resNotes +
        '<div class="occ-foot"><span>' + esc(footInfo) + '</span>' +
          (o.status === 'OPEN' ? '<button class="btn btn-success btn-sm" type="button" data-occ-action="resolve" data-id="' + esc(o.id) + '">' + icon('check', 'i-sm') + ' Marcar como resolvida</button>' : '') +
        '</div></article>';
    }).join('') + '</div>';
  }

  function openOccurrenceResolveModal(id) {
    const o = state.occurrences.find((x) => x.id === id);
    if (!o) return;
    state.resolveOccurrenceId = id;
    hideAlert($('occResolveMsg'));
    $('occResolveNotes').value = '';
    $('occResolveSub').textContent = 'Descreva a solução aplicada para a ocorrência de ' + o.plate + '. O campo Observações é obrigatório.';
    F.openOverlay($('occResolveModal'));
    setTimeout(() => { try { $('occResolveNotes').focus(); } catch (e) {} }, 60);
  }
  function closeOccurrenceResolveModal() {
    state.resolveOccurrenceId = null;
    F.closeOverlay($('occResolveModal'));
  }
  async function saveOccurrenceResolve(e) {
    if (e) e.preventDefault();
    const msg = $('occResolveMsg');
    hideAlert(msg);
    const id = state.resolveOccurrenceId;
    if (!id) return;
    const notes = $('occResolveNotes').value.trim();
    if (notes.length < 3) {
      showAlert(msg, 'Informe as observações da resolução (obrigatório, mínimo 3 caracteres).');
      $('occResolveNotes').focus();
      return;
    }
    const btn = $('occResolveSave');
    setLoading(btn, true);
    const r = await api('/occurrences/' + id + '/resolve', { method: 'PATCH', body: { notes } });
    setLoading(btn, false);
    if (r.status === 401) return;
    if (!r.ok) { showAlert(msg, r.data.error || 'Erro ao resolver ocorrência.'); return; }
    closeOccurrenceResolveModal();
    toast('Ocorrência marcada como resolvida.', 'success');
    loadOccurrences(true);
  }

  /* ======================================================================
     RELATÓRIOS
     ====================================================================== */
  function initReports() {
    if (state.reportsInited) { runReport(); return; }
    state.reportsInited = true;
    $('repChips').innerHTML = REPORTS.map((r) =>
      '<button class="rep-chip" type="button" role="tab" data-k="' + r.k + '">' + icon(r.icon) + ' ' + esc(r.label) + '</button>'
    ).join('');
    selectReport('summary');
  }

  async function selectReport(k) {
    state.activeReport = k;
    const def = REPORTS.find((r) => r.k === k) || {};
    if (def.entity) {
      await fillEntity(def.entity);
      $('repEntityWrap').classList.remove('hidden');
      $('repEntityWrap').firstChild.textContent = 'Selecione ' + (ENTITY_LABELS[def.entity] || '') + ' ';
    } else {
      $('repEntityWrap').classList.add('hidden');
    }
    $('repPeriodWrap').classList.toggle('hidden', !def.period);
    $('repFineStatusWrap').classList.toggle('hidden', k !== 'fines');
    runReport();
  }

  async function fillEntity(type) {
    let list = state.entityCache[type];
    if (!list) {
      if (type === 'DRIVER' || type === 'REVIEWER') {
        const r = await api('/users?role=' + type);
        if (r.status === 401) return;
        list = ((r.data && r.data.users) || []).map((u) => ({ id: u.id, label: u.name + ' (' + u.email + ')' }));
      } else {
        const r = await api('/vehicles');
        if (r.status === 401) return;
        list = ((r.data && r.data.vehicles) || []).map((v) => ({ id: v.id, label: v.plate + ' — ' + (v.brand || '') + ' ' + (v.model || '') }));
      }
      state.entityCache[type] = list;
    }
    $('repEntity').innerHTML = list.length
      ? list.map((o) => '<option value="' + esc(o.id) + '">' + esc(o.label) + '</option>').join('')
      : '<option value="">(nenhum cadastrado)</option>';
  }

  function ymdLocal(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function applyQuickPreset(preset) {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const from = new Date(now);
    const to = new Date(now);
    if (preset === '7d') from.setDate(now.getDate() - 6);
    else if (preset === '30d') from.setDate(now.getDate() - 29);
    else if (preset === 'month') from.setTime(new Date(now.getFullYear(), now.getMonth(), 1).getTime());
    else if (preset === 'year') from.setTime(new Date(now.getFullYear(), 0, 1).getTime());
    $('repFrom').value = ymdLocal(from);
    $('repTo').value = ymdLocal(to);
    document.querySelectorAll('.rep-preset').forEach((b) => b.classList.toggle('on', b.getAttribute('data-preset') === preset));
    runReport();
  }
  function clearPresetHighlight() {
    document.querySelectorAll('.rep-preset').forEach((b) => b.classList.remove('on'));
  }

  function reportPeriodText() {
    const def = REPORTS.find((r) => r.k === state.activeReport) || {};
    let title = def.label || state.activeReport;
    if (def.period) {
      const s = $('repGran');
      const g = s.options[s.selectedIndex];
      if (g) title += ' — ' + g.text;
    }
    let per = 'todo o período';
    const f = $('repFrom').value, t = $('repTo').value;
    if (f && t) per = 'de ' + F.fmtDate(f) + ' a ' + F.fmtDate(t);
    else if (f) per = 'a partir de ' + F.fmtDate(f);
    else if (t) per = 'até ' + F.fmtDate(t);
    return { title, period: per };
  }

  function printHead() {
    const def = REPORTS.find((r) => r.k === state.activeReport) || { label: state.activeReport };
    let title = def.label || state.activeReport;
    if (def.period) {
      const s = $('repGran');
      const g = s.options[s.selectedIndex];
      if (g) title += ' — ' + g.text;
    }
    const per = reportPeriodText().period;
    return '<div class="rep-printhead"><div class="ph-title">Controle de Frota — ' + esc(title) + '</div>' +
      '<div class="ph-sub">Período: ' + esc(per) + ' · Gerado em ' + esc(new Date().toLocaleString('pt-BR')) + '</div></div>';
  }

  async function runReport() {
    const area = $('reportArea');
    area.innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Gerando relatório…</span></div>';
    document.querySelectorAll('.rep-chip').forEach((b) => b.classList.toggle('on', b.getAttribute('data-k') === state.activeReport));
    const def = REPORTS.find((r) => r.k === state.activeReport) || {};
    const endpoint = def.period ? $('repGran').value : state.activeReport;
    const qs = [];
    if ($('repFrom').value) qs.push('from=' + encodeURIComponent($('repFrom').value));
    if ($('repTo').value) qs.push('to=' + encodeURIComponent($('repTo').value));
    if (def.entity) {
      const id = $('repEntity').value;
      if (!id) {
        area.innerHTML = emptyState('users', 'Nenhum cadastro disponível', 'Não há ' + (ENTITY_LABELS[def.entity] || 'cadastro').toLowerCase() + ' para este relatório.');
        return;
      }
      qs.push('id=' + encodeURIComponent(id));
    }
    if (state.activeReport === 'fines') {
      const st = $('repFineStatus').value;
      if (st) qs.push('status=' + encodeURIComponent(st));
    }
    const r = await api('/reports/' + endpoint + (qs.length ? '?' + qs.join('&') : ''));
    if (r.status === 401) return;
    if (!r.ok) {
      area.innerHTML = emptyState('alert-triangle', 'Erro ao gerar o relatório', r.data.error || 'Tente novamente em instantes.');
      return;
    }
    const info = reportPeriodText();
    const screenHead = '<div class="report-head"><div class="report-title"><h3>' + esc(info.title) + '</h3><span class="report-sub">Período: ' + esc(info.period) + '</span></div></div>';
    area.innerHTML = printHead() + screenHead + renderReport(r.data);
  }

  function cards(list) {
    return '<div class="rep-cards">' + list.map((c) =>
      '<div class="rep-card"><div class="v">' + esc(String(c[1])) + '</div><div class="l">' + esc(c[0]) + '</div></div>'
    ).join('') + '</div>';
  }

  function repTable(headers, rows) {
    if (!rows.length) return '<div class="empty-state" style="padding:30px 18px"><p>Sem dados para o período selecionado.</p></div>';
    return '<div class="rep-tablewrap"><table class="rep-table"><thead><tr>' +
      headers.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map((r) => '<tr>' + r.map((c) => '<td>' + (c == null ? '' : esc(String(c))) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table></div>';
  }

  function barChart(items, opts) {
    // items: [{ label, value, title }]
    if (!items.length) return '';
    const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
    if (max <= 0) return '';
    const cols = items.map((it) => {
      const h = Math.max(3, Math.round(((Number(it.value) || 0) / max) * 100));
      return '<div class="chart-col" title="' + esc(it.title || (it.label + ': ' + it.value)) + '"><span class="bar" style="height:' + h + '%"></span><span class="lbl">' + esc(it.label) + '</span></div>';
    }).join('');
    return '<div class="chart-wrap"><div class="chart-title">' + esc(opts.title) + '</div><div class="chart-bars' + (opts.cls ? ' ' + opts.cls : '') + '">' + cols + '</div></div>';
  }

  function hBarChart(items, title) {
    const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
    if (!items.length || max <= 0) return '';
    return '<div class="chart-wrap"><div class="chart-title">' + esc(title) + '</div><div class="chart-list">' +
      items.map((it) => '<div class="chart-row"><span class="name" title="' + esc(it.label) + '">' + esc(it.label) + '</span><span class="track"><span style="width:' + Math.max(2, Math.round(((Number(it.value) || 0) / max) * 100)) + '%"></span></span><span class="val">' + esc(String(it.value)) + '</span></div>').join('') +
    '</div></div>';
  }

  function renderReport(d) {
    if (d.type === 'summary') {
      const t = d.trips || {}, vs = d.vehiclesByStatus || {}, ins = d.inspections || {};
      let html = cards([
        ['Viagens (total)', (+t.total_trips || 0)], ['Concluídas', (+t.completed || 0)], ['Em andamento', (+t.active || 0)],
        ['Abortadas', (+t.aborted || 0)], ['Km rodados', F.fmtKm(t.total_km)], ['Tempo em rota', F.fmtMin(t.total_min)],
        ['Motoristas ativos', (+d.activeDrivers || 0)], ['Revisores ativos', (+d.activeReviewers || 0)],
        ['Inspeções', (+ins.total || 0) + ' (' + (+ins.approved || 0) + ' aprov.)'], ['Manutenções abertas', (+d.openMaintenance || 0)]
      ]);
      const stat = Object.keys(vs);
      if (stat.length) {
        html += '<h3 class="rep-h">Frota por status</h3>' + repTable(['Status', 'Veículos'], stat.map((s) => [VST[s] || s, vs[s]]));
      }
      return html;
    }
    if (d.type === 'by-driver') {
      return repTable(['Motorista', 'Viagens', 'Km rodados', 'Dist. rotas', 'Tempo', 'Última viagem'], (d.rows || []).map((r) => [r.name, r.trips, F.fmtKm(r.km), F.fmtKmExact(r.route_km), F.fmtMin(r.minutes), F.fmtDate(r.last_trip)]));
    }
    if (d.type === 'driver-ranking') {
      const rows = d.rows || [];
      const tt = d.totals || {};
      let html = cards([
        ['Motoristas no ranking', (+tt.drivers || 0)], ['Viagens', (+tt.trips || 0)], ['Km rodados', F.fmtKm(tt.km)],
        ['Dist. rotas informada', F.fmtKmExact(tt.route_km)], ['Tempo em rota', F.fmtMin(tt.minutes)]
      ]);
      const chartItems = rows.slice(0, 10).map((r) => ({ label: r.name, value: Number(r.km) || Number(r.route_km) || 0 }));
      html += hBarChart(chartItems, 'Top motoristas por quilometragem');
      html += repTable(
        ['#', 'Motorista', 'Viagens', 'Km rodados', 'Dist. rotas', 'Média km/viagem', 'Tempo em rota', 'Última viagem'],
        rows.map((r, i) => [
          i + 1, r.name, r.trips, F.fmtKm(r.km), F.fmtKmExact(r.route_km),
          (Number(r.avg_km) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km',
          F.fmtMin(r.minutes), F.fmtDate(r.last_trip)
        ])
      );
      return html;
    }
    if (d.type === 'driver-hours') {
      const rows = d.rows || [];
      const tt = d.totals || {};
      const drivers = new Set(rows.map((r) => r.driver)).size;
      let html = cards([
        ['Viagens no período', (+tt.trips || 0)], ['Motoristas', drivers], ['Km rodados', F.fmtKm(tt.km)],
        ['Dist. rotas informada', F.fmtKmExact(tt.route_km)], ['Tempo em rota', F.fmtMin(tt.minutes)]
      ]);
      const byHour = d.byHour || [];
      html += barChart(byHour.map((r) => ({ label: r.hour.slice(0, 2), value: +r.trips, title: r.hour + ' · ' + r.trips + ' viagem(ns)' })), { title: 'Viagens por horário de saída', cls: 'chart-hours' });
      html += repTable(
        ['Motorista', 'Data', 'Saída', 'Retorno', 'Veículo', 'Status', 'Km rodados', 'Dist. rota'],
        rows.map((r) => [
          r.driver, F.fmtDate(r.trip_date), r.departure_time || '—', r.return_time || '—',
          ((r.plate || '') + ' ' + (r.model || '')).trim(), TST[r.status] || r.status,
          r.km == null ? '—' : F.fmtKm(r.km), r.route_distance_km == null ? '—' : F.fmtKmExact(r.route_distance_km)
        ])
      );
      return html;
    }
    if (d.type === 'fines') {
      const rows = d.rows || [];
      const tt = d.totals || {};
      let html = cards([
        ['Multas no período', (+tt.count || 0)], ['Valor total', F.fmtBRL(tt.amount)],
        ['Pendentes de ciência', (+tt.pending || 0)], ['Cientes', (+tt.acknowledged || 0)],
        ['Motoristas multados', (+tt.drivers || 0)]
      ]);
      const chartItems = (d.byDriver || []).slice(0, 10).map((x) => ({
        label: x.driver, value: Number(x.count) || 0,
        title: x.driver + ' · ' + x.count + ' multa(s) · ' + F.fmtBRL(x.amount)
      }));
      html += hBarChart(chartItems, 'Multas por motorista (quantidade)');
      html += repTable(
        ['Data/hora', 'Motorista', 'Veículo', 'Local', 'Descrição', 'Valor', 'Ciência'],
        rows.map((r) => [
          F.fmtDateTime(r.fine_date), r.driver,
          r.plate ? ((r.plate || '') + ' ' + (r.model || '')).trim() : '—',
          r.location, r.description,
          r.amount == null ? '—' : F.fmtBRL(r.amount),
          r.acknowledged_at ? 'Ciente em ' + F.fmtDateTime(r.acknowledged_at) : 'Pendente'
        ])
      );
      return html;
    }
    if (d.type === 'by-vehicle') {
      return repTable(['Placa', 'Modelo', 'Status', 'Viagens', 'Km', 'Tempo', 'Manut.', 'Hodômetro'], (d.rows || []).map((r) => [r.plate, ((r.brand || '') + ' ' + (r.model || '')).trim(), VST[r.status] || r.status, r.trips, F.fmtKm(r.km), F.fmtMin(r.minutes), r.maint_total, F.fmtKm(r.current_odometer)]));
    }
    if (d.type === 'by-hour') {
      const rows = d.rows || [];
      const chart = barChart(rows.map((r) => ({ label: r.hour.slice(0, 2), value: +r.trips, title: r.hour + ' · ' + r.trips + ' viagem(ns)' })), { title: 'Viagens iniciadas por horário', cls: 'chart-hours' });
      return chart + repTable(['Horário', 'Viagens iniciadas'], rows.map((r) => [r.hour, r.trips]));
    }
    if (d.type === 'by-day') {
      const rows = d.rows || [];
      const chrono = rows.slice(0, 14).reverse();
      const chart = barChart(chrono.map((r) => ({ label: F.fmtDate(r.d).slice(0, 5), value: +r.trips, title: F.fmtDate(r.d) + ' · ' + r.trips + ' viagem(ns) · ' + F.fmtKm(r.km) })), { title: 'Viagens por dia (últimos dias com movimento)' });
      return chart + repTable(['Dia', 'Viagens', 'Km'], rows.map((r) => [F.fmtDate(r.d), r.trips, F.fmtKm(r.km)]));
    }
    if (d.type === 'by-week') {
      const rows = d.rows || [];
      const chrono = rows.slice(0, 12).reverse();
      const chart = hBarChart(chrono.map((r) => ({ label: 'Sem ' + r.wk, value: +r.trips })), 'Viagens por semana');
      return chart + repTable(['Semana', 'Início', 'Fim', 'Viagens', 'Km'], rows.map((r) => [r.wk, F.fmtDate(r.ini), F.fmtDate(r.fim), r.trips, F.fmtKm(r.km)]));
    }
    if (d.type === 'by-month') {
      const rows = d.rows || [];
      const chrono = rows.slice(0, 12).reverse();
      const fmtYm = (ym) => { const p = String(ym || '').split('-'); return p.length === 2 ? p[1] + '/' + p[0] : ym; };
      const chart = hBarChart(chrono.map((r) => ({ label: fmtYm(r.ym), value: +r.trips })), 'Viagens por mês');
      return chart + repTable(['Mês', 'Viagens', 'Km'], rows.map((r) => [r.ym, r.trips, F.fmtKm(r.km)]));
    }
    if (d.type === 'revisions') {
      const m = d.maintenance || {};
      let html = cards([['Ordens de manutenção', (+m.total || 0)], ['Abertas', (+m.open || 0)], ['Fechadas', (+m.closed || 0)]]);
      html += '<h3 class="rep-h">Inspeções por revisor</h3>' + repTable(['Revisor', 'Total', 'Aprovadas', 'Reprovadas', 'Última'], (d.byReviewer || []).map((r) => [r.reviewer, r.total, r.approved, r.reproved, F.fmtDate(r.last_at)]));
      return html;
    }
    if (d.type === 'driver-vehicle') {
      return repTable(['Motorista', 'Placa', 'Modelo', 'Viagens', 'Km'], (d.rows || []).map((r) => [r.driver, r.plate, r.model, r.trips, F.fmtKm(r.km)]));
    }
    if (d.type === 'driver-detail') {
      const u = d.driver || {}, tt = d.totals || {};
      let html = '<h3 class="rep-h">' + esc(u.name || '') + ' <span class="rep-mut">· ' + esc(u.email || '') + (u.license_number ? ' · CNH ' + esc(u.license_number) : '') + '</span></h3>';
      html += cards([['Viagens', (+tt.trips || 0)], ['Concluídas', (+tt.completed || 0)], ['Km rodados', F.fmtKm(tt.km)], ['Dist. rotas', F.fmtKmExact(tt.route_km)], ['Tempo em rota', F.fmtMin(tt.minutes)]]);
      html += '<h3 class="rep-h">Viagens</h3>' + repTable(
        ['Início', 'Saída', 'Retorno', 'Veículo', 'Status', 'Km rodados', 'Dist. rota', 'Tempo'],
        (d.trips || []).map((t) => [
          F.fmtDateTime(t.started_at), t.departure_time || '—', t.return_time || '—', t.plate + ' ' + (t.model || ''),
          TST[t.status] || t.status, t.km == null ? '—' : F.fmtKm(t.km),
          t.route_distance_km == null ? '—' : F.fmtKmExact(t.route_distance_km), t.minutes == null ? '—' : F.fmtMin(t.minutes)
        ])
      );
      return html;
    }
    if (d.type === 'vehicle-detail') {
      const v = d.vehicle || {}, tt = d.totals || {};
      let html = '<h3 class="rep-h">' + esc(v.plate || '') + ' <span class="rep-mut">· ' + esc(((v.brand || '') + ' ' + (v.model || '')).trim()) + ' ' + esc(String(v.year || '')) + ' · ' + esc(VST[v.status] || v.status || '') + '</span></h3>';
      html += cards([['Viagens', (+tt.trips || 0)], ['Km rodados', F.fmtKm(tt.km)], ['Tempo em rota', F.fmtMin(tt.minutes)], ['Hodômetro', F.fmtKm(v.current_odometer)], ['Última revisão (km)', F.fmtKm(v.last_revision_odometer)]]);
      html += '<h3 class="rep-h">Viagens</h3>' + repTable(['Início', 'Motorista', 'Status', 'Km', 'Tempo'], (d.trips || []).map((t) => [F.fmtDateTime(t.started_at), t.driver, TST[t.status] || t.status, t.km == null ? '—' : F.fmtKm(t.km), t.minutes == null ? '—' : F.fmtMin(t.minutes)]));
      html += '<h3 class="rep-h">Inspeções</h3>' + repTable(['Data', 'Revisor', 'Resultado'], (d.inspections || []).map((i) => [F.fmtDateTime(i.created_at), i.reviewer, (+i.approved === 1 ? 'Aprovado' : 'Reprovado')]));
      html += '<h3 class="rep-h">Manutenções</h3>' + repTable(['Aberta em', 'Motivo', 'Situação', 'Fechada em'], (d.maintenance || []).map((m) => [F.fmtDateTime(m.created_at), m.reason, (+m.is_open === 1 ? 'Aberta' : 'Fechada'), F.fmtDateTime(m.closed_at)]));
      return html;
    }
    if (d.type === 'reviewer-detail') {
      const u = d.reviewer || {}, tt = d.totals || {};
      let html = '<h3 class="rep-h">' + esc(u.name || '') + ' <span class="rep-mut">· ' + esc(u.email || '') + '</span></h3>';
      html += cards([['Inspeções', (+tt.total || 0)], ['Aprovadas', (+tt.approved || 0)], ['Reprovadas', (+tt.reproved || 0)]]);
      html += '<h3 class="rep-h">Inspeções realizadas</h3>' + repTable(['Data', 'Veículo', 'Resultado', 'Observações'], (d.inspections || []).map((i) => [F.fmtDateTime(i.created_at), i.plate + ' ' + (i.model || ''), (+i.approved === 1 ? 'Aprovado' : 'Reprovado'), (i.notes || '—')]));
      return html;
    }
    return emptyState('info', 'Relatório não reconhecido', 'Escolha outro tipo de relatório.');
  }

  function exportCSV() {
    const area = $('reportArea');
    const tables = area.querySelectorAll('table');
    if (!tables.length) {
      toast('Não há tabela para exportar neste relatório.', 'info');
      return;
    }
    const def = REPORTS.find((r) => r.k === state.activeReport) || { label: 'relatorio' };
    const info = reportPeriodText();
    const csvEsc = (v) => {
      v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
      return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    const sections = [];
    sections.push(csvEsc('Relatório: ' + info.title));
    sections.push(csvEsc('Período: ' + info.period));
    sections.push(csvEsc('Gerado em: ' + new Date().toLocaleString('pt-BR')));
    const cardEls = area.querySelectorAll('.rep-card');
    if (cardEls.length) {
      const cardsRows = ['Indicador;Valor'];
      cardEls.forEach((c) => {
        cardsRows.push(csvEsc((c.querySelector('.l') || {}).textContent || '') + ';' + csvEsc((c.querySelector('.v') || {}).textContent || ''));
      });
      sections.push(cardsRows.join('\r\n'));
    }
    tables.forEach((t) => {
      const rows = [];
      t.querySelectorAll('tr').forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('th,td')).map((td) => csvEsc(td.textContent));
        if (cells.length) rows.push(cells.join(';'));
      });
      if (rows.length) sections.push(rows.join('\r\n'));
    });
    const content = '\uFEFF' + sections.join('\r\n\r\n') + '\r\n';
    const stamp = new Date().toISOString().slice(0, 10);
    F.downloadFile('relatorio-' + state.activeReport + '-' + stamp + '.csv', content, 'text/csv;charset=utf-8');
    toast('Arquivo CSV gerado com sucesso.', 'success');
  }

  /* ======================================================================
     EVENTOS
     ====================================================================== */
  function updatePeekIcon() {
    const input = $('password'), btn = $('togglePass');
    if (!input || !btn) return;
    const visible = input.type === 'text';
    btn.innerHTML = icon(visible ? 'eye-off' : 'eye');
    btn.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
  }

  function wireEvents() {
    // login
    $('roleMotorista').addEventListener('click', () => chooseRole('DRIVER'));
    $('roleRevisor').addEventListener('click', () => chooseRole('REVIEWER'));
    $('roleAdmin').addEventListener('click', () => chooseRole('ADMIN'));
    $('backToRoles').addEventListener('click', backToRoles);
    $('loginForm').addEventListener('submit', doLogin);
    $('togglePass').addEventListener('click', () => {
      const input = $('password');
      input.type = input.type === 'password' ? 'text' : 'password';
      updatePeekIcon();
    });

    // menu do usuário (Perfil / Sair)
    $('userMenuBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if ($('userMenu').classList.contains('hidden')) openUserMenu(); else closeUserMenu();
    });
    $('userMenu').addEventListener('click', (e) => {
      const item = e.target.closest('[data-user-action]');
      if (!item) return;
      const action = item.getAttribute('data-user-action');
      closeUserMenu();
      if (action === 'profile') {
        F.openProfile({
          user: state.user || F.getUser(),
          onUpdated: (user) => {
            state.user = user;
            applyRoleVisibility();
            if (state.tab === 'drivers') loadDrivers();
          }
        });
      } else if (action === 'logout') {
        logout();
      }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('#userMenuWrap')) closeUserMenu(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeUserMenu(); });

    // sidebar / navegação
    $('menuBtn').addEventListener('click', openSidebar);
    $('sidebarClose').addEventListener('click', closeSidebar);
    $('sidebarBackdrop').addEventListener('click', closeSidebar);
    $('sidebar').addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-tab]');
      if (tabBtn) { showTab(tabBtn.getAttribute('data-tab')); return; }
      const areaBtn = e.target.closest('[data-area]');
      if (areaBtn) { goArea(areaBtn.getAttribute('data-area')); return; }
      if (e.target.closest('#logoutBtn')) logout();
    });

    // frota
    $('refreshBtn').addEventListener('click', () => loadFleet());
    $('dashboardActivityBtn').addEventListener('click', () => openActivityModal(null));
    $('newDriverBtn').addEventListener('click', () => openUserModal('DRIVER'));
    $('newReviewerBtn').addEventListener('click', () => openUserModal('REVIEWER'));
    $('fleetSearch').addEventListener('input', F.debounce(renderFleetList, 180));
    $('fleetStatus').addEventListener('change', () => { renderSummary(); renderFleetList(); });
    $('summary').addEventListener('click', (e) => {
      const btn = e.target.closest('button.stat');
      if (!btn) return;
      $('fleetStatus').value = btn.getAttribute('data-status') || '';
      renderSummary();
      renderFleetList();
    });
    $('fleet').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      onFleetAction(btn.getAttribute('data-action'), btn.getAttribute('data-id'));
    });

    // tela Veículos (lista em cartões estilo motorista + detalhe)
    $('vehNewBtn').addEventListener('click', () => openVehicleModal(null));
    $('vehActivityBtn').addEventListener('click', () => openActivityModal(null));
    $('vehShowListBtn').addEventListener('click', () => {
      $('vehSearch').value = '';
      $('vehStatus').value = '';
      loadVehiclesScreen();
      const target = $('vehiclesList');
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('vehSearch').addEventListener('input', F.debounce(renderVehiclesScreen, 180));
    $('vehStatus').addEventListener('change', renderVehiclesScreen);
    $('vehiclesList').addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-veh-card-action]');
      if (actionBtn) {
        e.stopPropagation();
        const action = actionBtn.getAttribute('data-veh-card-action');
        const id = actionBtn.getAttribute('data-id');
        const v = state.vehVehicles.find((x) => x.id === id) || findVehicle(id);
        if (!v) return;
        if (action === 'activity') {
          openActivityModal(v.assigned_driver_id ? { id: v.assigned_driver_id } : null, { vehicleId: v.id });
        } else if (action === 'delete') {
          deleteVehicle(id);
        }
        return;
      }
      const item = e.target.closest('[data-veh-open]') || e.target.closest('[data-veh-id]');
      if (!item) return;
      const id = item.getAttribute('data-veh-open') || item.getAttribute('data-veh-id');
      const v = state.vehVehicles.find((x) => x.id === id);
      if (v) openVehicleDetail(v);
    });
    $('vehDetailModal').addEventListener('click', (e) => { if (e.target === $('vehDetailModal')) closeVehicleDetail(); });
    $('vehDetailModal').addEventListener('overlay-close', closeVehicleDetail);
    $('vehDetailCloseX').addEventListener('click', closeVehicleDetail);
    $('vehDetailFoot').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-veh-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-veh-action');
      const id = btn.getAttribute('data-id') || state.vehDetailId;
      if (action === 'close') { closeVehicleDetail(); return; }
      const v = state.vehVehicles.find((x) => x.id === id) || findVehicle(id);
      if (!v) return;
      if (action === 'edit') { closeVehicleDetail(); openVehicleModal(v); return; }
      if (action === 'activity') {
        closeVehicleDetail();
        openActivityModal(v.assigned_driver_id ? { id: v.assigned_driver_id } : null, { vehicleId: v.id });
        return;
      }
      if (action === 'delete') { await deleteVehicle(id); return; }
      closeVehicleDetail();
      await onFleetAction(action, id);
    });

    // motoristas
    $('refreshDriversBtn').addEventListener('click', () => loadDrivers());
    // revisores (tela própria)
    $('refreshReviewersBtn').addEventListener('click', () => loadReviewers());
    $('editReviewerPageBtn').addEventListener('click', () => openUserModal('REVIEWER', 'edit'));
    $('reviewers').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-reviewer-action="edit"]');
      if (btn) openUserModal('REVIEWER', 'edit', btn.getAttribute('data-id'));
    });
    $('newDriverPageBtn').addEventListener('click', () => openUserModal('DRIVER', 'new'));
    $('editDriverPageBtn').addEventListener('click', () => openUserModal('DRIVER', 'edit'));
    $('statusPageBtn').addEventListener('click', () => openStatusModal(null));
    $('dashboardStatusBtn').addEventListener('click', () => openStatusModal(null));
    $('activityPageBtn').addEventListener('click', () => openActivityModal(null));
    $('stDriver').addEventListener('change', onStatusDriverChange);
    $('stStatus').addEventListener('change', updateStatusHelp);
    $('statusModal').addEventListener('click', (e) => { if (e.target === $('statusModal')) closeStatusModal(); });
    $('statusModal').addEventListener('overlay-close', closeStatusModal);
    $('stClose').addEventListener('click', closeStatusModal);
    $('stCancel').addEventListener('click', closeStatusModal);
    $('statusForm').addEventListener('submit', saveStatus);
    $('stActivitiesBtn').addEventListener('click', () => {
      const d = currentStatusDriver();
      if (!d) { showAlert($('stMsg'), 'Selecione um motorista para abrir Atividades.'); return; }
      closeStatusModal();
      openActivityModal(d);
    });
    $('activityModal').addEventListener('click', (e) => { if (e.target === $('activityModal')) closeActivityModal(); });
    $('activityModal').addEventListener('overlay-close', closeActivityModal);
    $('atClose').addEventListener('click', closeActivityModal);
    $('atCancel').addEventListener('click', closeActivityModal);
    $('atDriver').addEventListener('change', onActivityDriverChange);
    $('atRoute').addEventListener('change', onActivityRouteChange);
    $('activityForm').addEventListener('submit', saveActivity);
    $('atUnlink').addEventListener('click', () => persistActivity(null));
    $('drivers').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-driver-action]');
      if (!btn) return;
      onDriverAction(btn.getAttribute('data-driver-action'), btn.getAttribute('data-id'));
    });

    // manutenção
    $('refreshMaintBtn').addEventListener('click', () => loadQueue());
    $('maint').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="inspect"]');
      if (btn) openInspection(btn.getAttribute('data-id'));
    });
    $('inspectBody').addEventListener('click', (e) => {
      const chkBtn = e.target.closest('[data-chk-action]');
      if (chkBtn) { validateChecklist(chkBtn.getAttribute('data-id'), chkBtn.getAttribute('data-chk-action') === 'approve'); return; }
      const seg = e.target.closest('.ci-btns button');
      if (!seg) return;
      const box = seg.closest('.ci-btns');
      const item = box.getAttribute('data-item');
      const s = seg.getAttribute('data-s');
      box.querySelectorAll('button').forEach((x) => { x.className = ''; });
      seg.className = s === 'OK' ? 'sel-ok' : (s === 'NOK' ? 'sel-nok' : 'sel-na');
      state.checkup[item] = s;
      updateCheckupProgress();
    });
    $('inspectBody').addEventListener('input', (e) => {
      if (e.target && e.target.id === 'inspNotes') state.inspectNotes = e.target.value;
    });

    // modais
    $('vehicleModal').addEventListener('click', (e) => { if (e.target === $('vehicleModal')) closeVehicleModal(); });
    $('vehicleModal').addEventListener('overlay-close', closeVehicleModal);
    $('vmClose').addEventListener('click', closeVehicleModal);
    $('vmCancel').addEventListener('click', closeVehicleModal);
    $('vehicleForm').addEventListener('submit', saveVehicle);
    $('vmPlate').addEventListener('input', () => { $('vmPlate').value = $('vmPlate').value.toUpperCase().replace(/[^A-Za-z0-9]/g, ''); });

    $('userModal').addEventListener('click', (e) => { if (e.target === $('userModal')) closeUserModal(); });
    $('userModal').addEventListener('overlay-close', closeUserModal);
    $('umClose').addEventListener('click', closeUserModal);
    $('umCancel').addEventListener('click', closeUserModal);
    $('userForm').addEventListener('submit', saveUser);
    $('umMode').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-m]');
      if (b) { state.userPreselect = null; setUserMode(b.getAttribute('data-m')); }
    });
    $('umPick').addEventListener('change', onPickUser);
    $('umToggleActive').addEventListener('click', async () => {
      if (!state.editUserId) return;
      const u = state.userCache[state.editUserId];
      if (!u) return;
      const btn = $('umToggleActive');
      const deactivating = btn.dataset.next === 'deactivate';
      const ok = await confirmDialog({
        title: deactivating ? 'Desativar motorista' : 'Reativar motorista',
        message: deactivating
          ? 'Desativar ' + u.name + '? O acesso ao sistema será encerrado (o histórico é mantido).'
          : 'Reativar ' + u.name + '? O acesso ao sistema será restabelecido.',
        confirmText: deactivating ? 'Desativar' : 'Reativar', danger: deactivating
      });
      if (!ok) return;
      setLoading(btn, true);
      const r = await api('/drivers/' + state.editUserId + '/' + (deactivating ? 'reject' : 'approve'), { method: 'PATCH' });
      setLoading(btn, false);
      if (r.status === 401) return;
      if (!r.ok) { toast(r.data.error || 'Erro ao atualizar motorista.', 'error'); return; }
      closeUserModal();
      toast(deactivating ? 'Motorista desativado.' : 'Motorista reativado.', 'success');
      loadDrivers();
    });

    $('inspectModal').addEventListener('click', (e) => { if (e.target === $('inspectModal')) F.closeOverlay($('inspectModal')); });
    $('inspectModal').addEventListener('overlay-close', () => F.closeOverlay($('inspectModal')));
    $('inspClose').addEventListener('click', () => F.closeOverlay($('inspectModal')));
    $('inspCloseX').addEventListener('click', () => F.closeOverlay($('inspectModal')));
    $('inspRelease').addEventListener('click', releaseVehicle);

    // rotas
    $('refreshRoutesBtn').addEventListener('click', () => loadRoutes());
    $('newRouteBtn').addEventListener('click', () => openRouteModal(null));
    $('routes').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-route-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-route-action');
      const id = btn.getAttribute('data-id');
      if (action === 'edit') {
        const route = state.routes.find((x) => x.id === id);
        if (route) openRouteModal(route);
      } else if (action === 'suspend') suspendRoute(id);
      else if (action === 'delete') deleteRoute(id);
    });
    $('routeModal').addEventListener('click', (e) => { if (e.target === $('routeModal')) closeRouteModal(); });
    $('routeModal').addEventListener('overlay-close', closeRouteModal);
    $('rtClose').addEventListener('click', closeRouteModal);
    $('rtCancel').addEventListener('click', closeRouteModal);
    $('routeForm').addEventListener('submit', saveRoute);
    $('rtCalPrev').addEventListener('click', () => shiftRouteCalendar(-1));
    $('rtCalNext').addEventListener('click', () => shiftRouteCalendar(1));
    $('rtCalMonthBtn').addEventListener('click', markRouteMonthSelection);
    $('rtCalClearBtn').addEventListener('click', clearRouteCalSelection);
    $('rtCalDepTime').addEventListener('change', onRouteCalTimeInput);
    $('rtCalRetTime').addEventListener('change', onRouteCalTimeInput);
    ['rtDepartureDate', 'rtDepartureTime', 'rtReturnDate', 'rtReturnTime'].forEach((id) => {
      $(id).addEventListener('input', onManualRouteInput);
      $(id).addEventListener('change', onManualRouteInput);
    });
    $('rtCalDays').addEventListener('click', (e) => {
      const day = e.target.closest('.route-cal-day[data-date]');
      if (day) toggleRouteCalDay(day.getAttribute('data-date'));
    });

    // multas
    $('fineModal').addEventListener('click', (e) => { if (e.target === $('fineModal')) closeFineModal(); });
    $('fineModal').addEventListener('overlay-close', closeFineModal);
    $('fineClose').addEventListener('click', closeFineModal);
    $('fineCancel').addEventListener('click', closeFineModal);
    $('fineForm').addEventListener('submit', saveFine);

    // ocorrências
    $('refreshOccBtn').addEventListener('click', () => loadOccurrences());
    $('occurrences').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-occ-action="resolve"]');
      if (btn) openOccurrenceResolveModal(btn.getAttribute('data-id'));
    });
    $('occResolveModal').addEventListener('click', (e) => { if (e.target === $('occResolveModal')) closeOccurrenceResolveModal(); });
    $('occResolveModal').addEventListener('overlay-close', closeOccurrenceResolveModal);
    $('occResolveClose').addEventListener('click', closeOccurrenceResolveModal);
    $('occResolveCancel').addEventListener('click', closeOccurrenceResolveModal);
    $('occResolveForm').addEventListener('submit', saveOccurrenceResolve);

    // relatórios
    $('repChips').addEventListener('click', (e) => {
      const b = e.target.closest('.rep-chip');
      if (b) selectReport(b.getAttribute('data-k'));
    });
    $('repApply').addEventListener('click', () => { clearPresetHighlight(); runReport(); });
    $('repClear').addEventListener('click', () => {
      $('repFrom').value = ''; $('repTo').value = '';
      $('repFineStatus').value = '';
      clearPresetHighlight();
      runReport();
    });
    $('repEntity').addEventListener('change', runReport);
    $('repGran').addEventListener('change', runReport);
    $('repFineStatus').addEventListener('change', runReport);
    $('repQuick').addEventListener('click', (e) => {
      const b = e.target.closest('.rep-preset');
      if (b) applyQuickPreset(b.getAttribute('data-preset'));
    });
    $('repPrint').addEventListener('click', () => window.print());
    $('repCsv').addEventListener('click', exportCSV);
  }

  F.onUnauthorized(handleUnauthorized);
  let booted = false;
  function start() { if (booted) return; booted = true; boot(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
