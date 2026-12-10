(function () {
  'use strict';

  const TOKEN_KEY = 'recytech_admin_token';

  const state = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    me: null,
    catalog: null,
    activeTab: 'dashboard',
    endpoints: [],
  };

  const TAB_META = {
    dashboard: { title: 'Visão Geral', subtitle: 'Monitoramento completo da operação RecyTech' },
    pedidos: { title: 'Coletas / Chamadas', subtitle: 'Acompanhamento e controle de todas as solicitações' },
    usuarios: { title: 'Moradores', subtitle: 'Contas e endereços dos geradores de resíduos' },
    catadores: { title: 'Catadores', subtitle: 'Parceiros coletores e frota cadastrada' },
    'tipos-lixo': { title: 'Tipos de Lixo', subtitle: 'Categorias de materiais recicláveis aceitas' },
    administradores: { title: 'Administradores & Permissões', subtitle: 'Governança, níveis hierárquicos e acessos' },
    endpoints: { title: 'Console de Endpoints', subtitle: 'Acesso direto a todos os endpoints da API (OpenAPI)' },
    perfil: { title: 'Minha Conta', subtitle: 'Dados pessoais e nível de acesso atual' },
  };

  const LEVEL_LABELS = {
    super_admin: 'Super Admin (Owner)',
    admin: 'Administrador',
    operador: 'Operador',
    visualizador: 'Visualizador',
  };

  const LEVEL_BADGE_CLASS = {
    super_admin: 'badge-super',
    admin: 'badge-admin',
    operador: 'badge-operador',
    visualizador: 'badge-visualizador',
  };

  const STATUS_BADGE_CLASS = {
    pendente: 'badge-warn',
    aceito: 'badge-info',
    a_caminho: 'badge-info',
    em_coleta: 'badge-info',
    concluido: 'badge-ok',
    cancelado: 'badge-danger',
  };

  function el(id) {
    return document.getElementById(id);
  }

  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('pt-BR');
  }

  function showToast(message, isError) {
    const container = el('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast' + (isError ? ' error' : '');
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3500);
  }

  function isSuperAdmin() {
    return state.me && state.me.nivel === 'super_admin';
  }

  function hasPerm(perm) {
    if (!perm) return true;
    if (isSuperAdmin()) return true;
    return Array.isArray(state.me?.permissoes) && state.me.permissoes.includes(perm);
  }

  async function apiRequest(path, options) {
    const opts = options || {};
    const headers = Object.assign({}, opts.headers || {});
    if (state.token) {
      headers.Authorization = 'Bearer ' + state.token;
    }
    if (opts.body && typeof opts.body !== 'string') {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }

    const res = await fetch(path, {
      method: opts.method || 'GET',
      headers,
      body: opts.body,
    });

    if (res.status === 401 && path !== '/auth/login/admin') {
      logout(true);
      throw new Error('Sessão expirada. Faça login novamente.');
    }

    if (res.status === 204) {
      return null;
    }

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (!res.ok) {
      const msg =
        (data && Array.isArray(data.message) ? data.message.join(', ') : data?.message) ||
        'Erro na requisição (' + res.status + ')';
      throw new Error(msg);
    }

    return data;
  }

  function openModal(title, htmlContent) {
    el('modal-title').textContent = title;
    el('modal-body').innerHTML = htmlContent;
    el('modal-backdrop').classList.remove('hidden');
  }

  function closeModal() {
    el('modal-backdrop').classList.add('hidden');
    el('modal-body').innerHTML = '';
  }

  function logout(silent) {
    state.token = '';
    state.me = null;
    state.catalog = null;
    localStorage.removeItem(TOKEN_KEY);
    el('app-shell').classList.add('hidden');
    el('login-view').classList.remove('hidden');
    if (!silent) {
      showToast('Sessão encerrada.');
    }
  }

  async function bootApp() {
    if (!state.token) {
      el('login-view').classList.remove('hidden');
      el('app-shell').classList.add('hidden');
      return;
    }

    try {
      const [me, catalog] = await Promise.all([
        apiRequest('/admin/api/me'),
        apiRequest('/admin/api/permissoes'),
      ]);
      state.me = me;
      state.catalog = catalog;

      el('login-view').classList.add('hidden');
      el('app-shell').classList.remove('hidden');
      renderUserHeader();
      applyNavigationPermissions();
      const firstAllowed = findFirstAllowedTab();
      switchTab(firstAllowed);
    } catch (err) {
      showToast(err.message, true);
      logout(true);
    }
  }

  function renderUserHeader() {
    const nome = state.me?.nomeCompleto || 'Administrador';
    const nivel = state.me?.nivel || 'visualizador';
    el('user-avatar').textContent = nome.charAt(0).toUpperCase();
    el('sidebar-user-name').textContent = nome;
    const roleBadge = el('sidebar-user-role');
    roleBadge.textContent = LEVEL_LABELS[nivel] || nivel;
    roleBadge.className = 'badge ' + (LEVEL_BADGE_CLASS[nivel] || 'badge-neutral');
  }

  function applyNavigationPermissions() {
    const navButtons = document.querySelectorAll('#sidebar-nav .nav-item');
    navButtons.forEach((btn) => {
      const perm = btn.getAttribute('data-perm');
      if (perm && !hasPerm(perm)) {
        btn.classList.add('hidden');
      } else {
        btn.classList.remove('hidden');
      }
    });

    el('new-tipo-lixo-btn').classList.toggle('hidden', !hasPerm('tipos_lixo:gerenciar'));
    el('new-admin-btn').classList.toggle('hidden', !hasPerm('admins:gerenciar'));
  }

  function findFirstAllowedTab() {
    const navButtons = Array.from(document.querySelectorAll('#sidebar-nav .nav-item'));
    const visible = navButtons.find((b) => !b.classList.contains('hidden'));
    return visible ? visible.getAttribute('data-tab') : 'perfil';
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      const isTarget = panel.id === 'tab-' + tabName;
      panel.classList.toggle('hidden', !isTarget);
      panel.classList.toggle('active', isTarget);
    });

    const meta = TAB_META[tabName] || { title: tabName, subtitle: '' };
    el('page-title').textContent = meta.title;
    el('page-subtitle').textContent = meta.subtitle;

    loadActiveTab();
  }

  function loadActiveTab() {
    switch (state.activeTab) {
      case 'dashboard':
        return loadDashboard();
      case 'pedidos':
        return loadPedidos();
      case 'usuarios':
        return loadUsuarios();
      case 'catadores':
        return loadCatadores();
      case 'tipos-lixo':
        return loadTiposLixo();
      case 'administradores':
        return loadAdmins();
      case 'endpoints':
        return loadEndpointsCatalog();
      case 'perfil':
        return loadProfile();
      default:
        return Promise.resolve();
    }
  }

  async function loadDashboard() {
    if (!hasPerm('dashboard:ver')) return;
    try {
      const data = await apiRequest('/admin/api/dashboard');
      const t = data.totais;
      el('dashboard-kpis').innerHTML = [
        { label: 'Total de Coletas', value: t.pedidosTotal },
        { label: 'Moradores', value: t.usuarios },
        { label: 'Catadores', value: t.catadores },
        { label: 'Veículos', value: t.veiculos },
        { label: 'Tipos de Lixo Ativos', value: t.tiposLixoAtivos + ' / ' + t.tiposLixoTotal },
        { label: 'Administradores Ativos', value: t.administradoresAtivos + ' / ' + t.administradoresTotal },
      ]
        .map(
          (k) =>
            '<div class="kpi-card"><span>' +
            escapeHtml(k.label) +
            '</span><strong>' +
            escapeHtml(k.value) +
            '</strong></div>',
        )
        .join('');

      const statusRows = Object.entries(data.pedidosPorStatus || {})
        .map(([status, total]) => {
          return (
            '<div class="status-row"><span class="badge ' +
            (STATUS_BADGE_CLASS[status] || 'badge-neutral') +
            '">' +
            escapeHtml(status) +
            '</span><strong>' +
            escapeHtml(total) +
            '</strong></div>'
          );
        })
        .join('');
      el('status-breakdown').innerHTML = statusRows;

      const perms = isSuperAdmin()
        ? ['Acesso irrestrito (Super Admin / Owner)']
        : state.me?.permissoes || [];
      el('governance-summary').innerHTML =
        '<p><strong>Conta:</strong> ' +
        escapeHtml(state.me?.nomeCompleto) +
        ' (' +
        escapeHtml(state.me?.email) +
        ')</p>' +
        '<p><strong>Nível:</strong> <span class="badge ' +
        (LEVEL_BADGE_CLASS[state.me?.nivel] || 'badge-neutral') +
        '">' +
        escapeHtml(LEVEL_LABELS[state.me?.nivel] || state.me?.nivel) +
        '</span></p>' +
        '<p><strong>Endereços registrados:</strong> ' +
        escapeHtml(t.enderecos) +
        '</p>' +
        '<div class="perm-pill-list">' +
        perms.map((p) => '<span class="perm-pill">' + escapeHtml(p) + '</span>').join('') +
        '</div>';

      const recentBody = el('recent-pedidos-body');
      if (!data.ultimosPedidos.length) {
        recentBody.innerHTML = '<tr><td colspan="7" class="muted">Nenhuma coleta registrada ainda.</td></tr>';
      } else {
        recentBody.innerHTML = data.ultimosPedidos
          .map(
            (p) =>
              '<tr>' +
              '<td>#' +
              escapeHtml(p.id) +
              '</td>' +
              '<td><span class="badge ' +
              (STATUS_BADGE_CLASS[p.status] || 'badge-neutral') +
              '">' +
              escapeHtml(p.status) +
              '</span></td>' +
              '<td>' +
              escapeHtml(p.usuario?.nomeCompleto || '—') +
              '</td>' +
              '<td>' +
              escapeHtml(p.catador?.nomeCompleto || 'Aguardando') +
              '</td>' +
              '<td>' +
              escapeHtml((p.endereco?.cidade || '') + ' - ' + (p.endereco?.bairro || '')) +
              '</td>' +
              '<td>' +
              escapeHtml(formatDate(p.criadoEm)) +
              '</td>' +
              '<td><button class="btn btn-sm btn-outline" data-action="view-pedido" data-id="' +
              escapeHtml(p.id) +
              '">Detalhes</button></td>' +
              '</tr>',
          )
          .join('');
      }
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function loadPedidos() {
    if (!hasPerm('pedidos:ver')) return;
    try {
      const status = el('filter-pedido-status').value;
      const query = status ? '?status=' + encodeURIComponent(status) : '';
      const pedidos = await apiRequest('/admin/api/pedidos' + query);
      const tbody = el('pedidos-table-body');
      if (!pedidos.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="muted">Nenhuma coleta encontrada.</td></tr>';
        return;
      }

      const canManage = hasPerm('pedidos:gerenciar');
      tbody.innerHTML = pedidos
        .map((p) => {
          const itensTxt = (p.itens || [])
            .map((i) => (i.tipoLixo?.nome || 'Item') + ' (' + i.quantidade + ')')
            .join(', ');
          return (
            '<tr>' +
            '<td>#' +
            escapeHtml(p.id) +
            '</td>' +
            '<td><span class="badge ' +
            (STATUS_BADGE_CLASS[p.status] || 'badge-neutral') +
            '">' +
            escapeHtml(p.status) +
            '</span></td>' +
            '<td>' +
            escapeHtml(p.usuario?.nomeCompleto || '—') +
            '</td>' +
            '<td>' +
            escapeHtml(p.catador?.nomeCompleto || 'Sem catador') +
            '</td>' +
            '<td>' +
            escapeHtml(
              p.endereco
                ? p.endereco.logradouro + ', ' + p.endereco.numero + ' - ' + p.endereco.bairro
                : '—',
            ) +
            '</td>' +
            '<td>' +
            escapeHtml(itensTxt || '—') +
            '</td>' +
            '<td>' +
            escapeHtml(formatDate(p.criadoEm)) +
            '</td>' +
            '<td class="actions-cell">' +
            '<button class="btn btn-sm btn-outline" data-action="view-pedido" data-id="' +
            escapeHtml(p.id) +
            '">Ver</button>' +
            (canManage
              ? '<button class="btn btn-sm btn-secondary" data-action="edit-pedido-status" data-id="' +
                escapeHtml(p.id) +
                '" data-status="' +
                escapeHtml(p.status) +
                '">Status</button>'
              : '') +
            '</td>' +
            '</tr>'
          );
        })
        .join('');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function loadUsuarios() {
    if (!hasPerm('usuarios:ver')) return;
    try {
      const busca = el('search-usuarios').value.trim();
      const query = busca ? '?busca=' + encodeURIComponent(busca) : '';
      const usuarios = await apiRequest('/admin/api/usuarios' + query);
      const tbody = el('usuarios-table-body');
      if (!usuarios.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="muted">Nenhum morador encontrado.</td></tr>';
        return;
      }

      const canManage = hasPerm('usuarios:gerenciar');
      tbody.innerHTML = usuarios
        .map(
          (u) =>
            '<tr>' +
            '<td>#' +
            escapeHtml(u.id) +
            '</td>' +
            '<td>' +
            escapeHtml(u.nomeCompleto) +
            '</td>' +
            '<td>@' +
            escapeHtml(u.nomeUsuario) +
            '</td>' +
            '<td>' +
            escapeHtml(u.dadosUsuario?.emailUsuario || '—') +
            '</td>' +
            '<td>' +
            escapeHtml(u.dadosUsuario?.telefone || '—') +
            '</td>' +
            '<td>' +
            escapeHtml((u.enderecos || []).length) +
            '</td>' +
            '<td class="actions-cell">' +
            '<button class="btn btn-sm btn-outline" data-action="view-usuario" data-id="' +
            escapeHtml(u.id) +
            '">Ver</button>' +
            (canManage
              ? '<button class="btn btn-sm btn-secondary" data-action="edit-usuario" data-id="' +
                escapeHtml(u.id) +
                '">Editar</button>' +
                '<button class="btn btn-sm btn-danger" data-action="delete-usuario" data-id="' +
                escapeHtml(u.id) +
                '">Excluir</button>'
              : '') +
            '</td>' +
            '</tr>',
        )
        .join('');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function loadCatadores() {
    if (!hasPerm('catadores:ver')) return;
    try {
      const busca = el('search-catadores').value.trim();
      const query = busca ? '?busca=' + encodeURIComponent(busca) : '';
      const catadores = await apiRequest('/admin/api/catadores' + query);
      const tbody = el('catadores-table-body');
      if (!catadores.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="muted">Nenhum catador encontrado.</td></tr>';
        return;
      }

      const canManage = hasPerm('catadores:gerenciar');
      tbody.innerHTML = catadores
        .map(
          (c) =>
            '<tr>' +
            '<td>#' +
            escapeHtml(c.id) +
            '</td>' +
            '<td>' +
            escapeHtml(c.nomeCompleto) +
            '</td>' +
            '<td>@' +
            escapeHtml(c.nomeUsuario) +
            '</td>' +
            '<td>' +
            escapeHtml(c.dadosCatador?.email || '—') +
            '</td>' +
            '<td>' +
            escapeHtml(c.dadosCatador?.telefone || '—') +
            '</td>' +
            '<td>' +
            escapeHtml((c.veiculos || []).length) +
            '</td>' +
            '<td class="actions-cell">' +
            '<button class="btn btn-sm btn-outline" data-action="view-catador" data-id="' +
            escapeHtml(c.id) +
            '">Ver</button>' +
            (canManage
              ? '<button class="btn btn-sm btn-secondary" data-action="edit-catador" data-id="' +
                escapeHtml(c.id) +
                '">Editar</button>' +
                '<button class="btn btn-sm btn-danger" data-action="delete-catador" data-id="' +
                escapeHtml(c.id) +
                '">Excluir</button>'
              : '') +
            '</td>' +
            '</tr>',
        )
        .join('');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function loadTiposLixo() {
    if (!hasPerm('tipos_lixo:ver')) return;
    try {
      const tipos = await apiRequest('/admin/api/tipos-lixo');
      const tbody = el('tipos-lixo-table-body');
      const canManage = hasPerm('tipos_lixo:gerenciar');
      tbody.innerHTML = tipos
        .map(
          (t) =>
            '<tr>' +
            '<td>#' +
            escapeHtml(t.id) +
            '</td>' +
            '<td><strong>' +
            escapeHtml(t.nome) +
            '</strong></td>' +
            '<td>' +
            escapeHtml(t.descricao || '—') +
            '</td>' +
            '<td><span class="badge ' +
            (t.ativo ? 'badge-ok' : 'badge-danger') +
            '">' +
            (t.ativo ? 'Ativo' : 'Inativo') +
            '</span></td>' +
            '<td class="actions-cell">' +
            (canManage
              ? '<button class="btn btn-sm btn-secondary" data-action="edit-tipo-lixo" data-id="' +
                escapeHtml(t.id) +
                '" data-nome="' +
                escapeHtml(t.nome) +
                '" data-desc="' +
                escapeHtml(t.descricao || '') +
                '" data-ativo="' +
                escapeHtml(t.ativo) +
                '">Editar</button>' +
                '<button class="btn btn-sm btn-danger" data-action="delete-tipo-lixo" data-id="' +
                escapeHtml(t.id) +
                '">Excluir</button>'
              : '<span class="muted">Somente leitura</span>') +
            '</td>' +
            '</tr>',
        )
        .join('');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function loadAdmins() {
    if (!hasPerm('admins:ver')) return;
    try {
      const admins = await apiRequest('/admin/api/administradores');
      const tbody = el('admins-table-body');
      const canManage = hasPerm('admins:gerenciar');
      const rankMap = { super_admin: 100, admin: 50, operador: 30, visualizador: 10 };
      const myRank = rankMap[state.me?.nivel] || 0;

      tbody.innerHTML = admins
        .map((a) => {
          const isTargetSuper = a.nivel === 'super_admin';
          const canEditTarget =
            canManage && !isTargetSuper && a.id !== state.me?.id && (rankMap[a.nivel] || 0) < myRank;
          const permsText = isTargetSuper
            ? '<span class="badge badge-super">Poder Absoluto (Todas)</span>'
            : escapeHtml((a.permissoes || []).length + ' permissões');

          return (
            '<tr>' +
            '<td>#' +
            escapeHtml(a.id) +
            '</td>' +
            '<td><strong>' +
            escapeHtml(a.nomeCompleto) +
            '</strong></td>' +
            '<td>' +
            escapeHtml(a.email) +
            '</td>' +
            '<td><span class="badge ' +
            (LEVEL_BADGE_CLASS[a.nivel] || 'badge-neutral') +
            '">' +
            escapeHtml(LEVEL_LABELS[a.nivel] || a.nivel) +
            '</span></td>' +
            '<td>' +
            permsText +
            '</td>' +
            '<td><span class="badge ' +
            (a.ativo ? 'badge-ok' : 'badge-danger') +
            '">' +
            (a.ativo ? 'Ativo' : 'Inativo') +
            '</span></td>' +
            '<td class="actions-cell">' +
            (isTargetSuper
              ? '<span class="muted">Protegido (Owner)</span>'
              : canEditTarget
              ? '<button class="btn btn-sm btn-secondary" data-action="edit-admin" data-id="' +
                escapeHtml(a.id) +
                '">Editar</button>' +
                '<button class="btn btn-sm btn-danger" data-action="delete-admin" data-id="' +
                escapeHtml(a.id) +
                '">Remover</button>'
              : '<span class="muted">Sem ação</span>') +
            '</td>' +
            '</tr>'
          );
        })
        .join('');
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function loadEndpointsCatalog() {
    try {
      if (!state.endpoints.length) {
        const doc = await apiRequest('/api-json');
        const list = [];
        Object.entries(doc.paths || {}).forEach(([path, methods]) => {
          Object.entries(methods || {}).forEach(([method, meta]) => {
            list.push({
              method: method.toUpperCase(),
              path,
              summary: meta.summary || '',
              tag: (meta.tags && meta.tags[0]) || 'Geral',
            });
          });
        });
        state.endpoints = list;
      }
      renderEndpointsList();
    } catch (err) {
      showToast('Erro ao carregar OpenAPI: ' + err.message, true);
    }
  }

  function renderEndpointsList() {
    const term = (el('endpoint-search').value || '').trim().toLowerCase();
    const filtered = state.endpoints.filter(
      (e) =>
        !term ||
        e.path.toLowerCase().includes(term) ||
        e.method.toLowerCase().includes(term) ||
        e.summary.toLowerCase().includes(term),
    );
    el('endpoints-catalog').innerHTML = filtered
      .map(
        (e) =>
          '<button type="button" class="endpoint-item" data-action="select-endpoint" data-method="' +
          escapeHtml(e.method) +
          '" data-path="' +
          escapeHtml(e.path) +
          '">' +
          '<div class="endpoint-item-top"><strong>' +
          escapeHtml(e.method) +
          '</strong><span>' +
          escapeHtml(e.path) +
          '</span></div>' +
          '<small class="muted">' +
          escapeHtml(e.tag + (e.summary ? ' — ' + e.summary : '')) +
          '</small>' +
          '</button>',
      )
      .join('');
  }

  function loadProfile() {
    if (!state.me) return;
    el('profile-nome').value = state.me.nomeCompleto || '';
    el('profile-email').value = state.me.email || '';
    el('profile-senha').value = '';
    const perms = isSuperAdmin() ? ['Todas (Poder Absoluto)'] : state.me.permissoes || [];
    el('profile-permissions-info').innerHTML =
      '<p><strong>Nível hierárquico:</strong> <span class="badge ' +
      (LEVEL_BADGE_CLASS[state.me.nivel] || 'badge-neutral') +
      '">' +
      escapeHtml(LEVEL_LABELS[state.me.nivel] || state.me.nivel) +
      '</span></p>' +
      '<p><strong>Status:</strong> ' +
      (state.me.ativo ? 'Ativo' : 'Inativo') +
      '</p>' +
      '<div class="perm-pill-list">' +
      perms.map((p) => '<span class="perm-pill">' + escapeHtml(p) + '</span>').join('') +
      '</div>';
  }

  function buildAdminFormModal(existingAdmin) {
    const isEdit = Boolean(existingAdmin);
    const levels = state.catalog?.assignableLevels || [];
    const catalog = state.catalog?.catalog || [];
    const defaults = state.catalog?.defaultPermissionsByLevel || {};
    const initialLevel = existingAdmin?.nivel || levels[0] || 'visualizador';
    const initialPerms = new Set(existingAdmin?.permissoes || defaults[initialLevel] || []);

    const groups = {};
    catalog.forEach((item) => {
      if (!groups[item.category]) groups[item.category] = [];
      groups[item.category].push(item);
    });

    const permsHtml = Object.entries(groups)
      .map(
        ([category, items]) =>
          '<div class="perm-group"><h4>' +
          escapeHtml(category) +
          '</h4>' +
          items
            .map(
              (item) =>
                '<label class="perm-check">' +
                '<input type="checkbox" name="perm" value="' +
                escapeHtml(item.key) +
                '" ' +
                (initialPerms.has(item.key) ? 'checked' : '') +
                ' />' +
                '<span><strong>' +
                escapeHtml(item.label) +
                '</strong> <small class="muted">(' +
                escapeHtml(item.description) +
                ')</small></span></label>',
            )
            .join('') +
          '</div>',
      )
      .join('');

    const html =
      '<form id="modal-admin-form" class="stack-form">' +
      '<div class="field"><label>Nome completo</label><input id="adm-nome" type="text" value="' +
      escapeHtml(existingAdmin?.nomeCompleto || '') +
      '" required minlength="3" /></div>' +
      '<div class="field"><label>E-mail</label><input id="adm-email" type="email" value="' +
      escapeHtml(existingAdmin?.email || '') +
      '" required /></div>' +
      '<div class="field"><label>Senha ' +
      (isEdit ? '(deixe em branco para manter)' : '') +
      '</label><input id="adm-senha" type="password" ' +
      (isEdit ? '' : 'required ') +
      'minlength="6" /></div>' +
      '<div class="field"><label>Nível Hierárquico</label><select id="adm-nivel">' +
      levels
        .map(
          (lvl) =>
            '<option value="' +
            escapeHtml(lvl) +
            '" ' +
            (lvl === initialLevel ? 'selected' : '') +
            '>' +
            escapeHtml(LEVEL_LABELS[lvl] || lvl) +
            '</option>',
        )
        .join('') +
      '</select></div>' +
      (isEdit
        ? '<label class="perm-check"><input type="checkbox" id="adm-ativo" ' +
          (existingAdmin.ativo ? 'checked' : '') +
          ' /><span>Conta ativa</span></label>'
        : '') +
      '<div class="field"><label>Permissões do Administrador</label>' +
      permsHtml +
      '</div>' +
      '<button type="submit" class="btn btn-primary">' +
      (isEdit ? 'Salvar Alterações' : 'Criar Administrador') +
      '</button></form>';

    openModal(isEdit ? 'Editar Administrador #' + existingAdmin.id : 'Novo Administrador', html);

    if (!isEdit) {
      el('adm-nivel').addEventListener('change', (e) => {
        const preset = new Set(defaults[e.target.value] || []);
        document.querySelectorAll('#modal-admin-form input[name="perm"]').forEach((cb) => {
          cb.checked = preset.has(cb.value);
        });
      });
    }

    el('modal-admin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const permissoes = Array.from(
        document.querySelectorAll('#modal-admin-form input[name="perm"]:checked'),
      ).map((cb) => cb.value);

      const payload = {
        nomeCompleto: el('adm-nome').value.trim(),
        email: el('adm-email').value.trim(),
        nivel: el('adm-nivel').value,
        permissoes,
      };
      const senha = el('adm-senha').value;
      if (senha) payload.senha = senha;
      if (isEdit) {
        payload.ativo = el('adm-ativo').checked;
      }

      try {
        if (isEdit) {
          await apiRequest('/admin/api/administradores/' + existingAdmin.id, {
            method: 'PATCH',
            body: payload,
          });
          showToast('Administrador atualizado com sucesso.');
        } else {
          await apiRequest('/admin/api/administradores', {
            method: 'POST',
            body: payload,
          });
          showToast('Administrador cadastrado com sucesso.');
        }
        closeModal();
        loadAdmins();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  async function handleTableAction(action, btn) {
    const id = btn.getAttribute('data-id');

    if (action === 'view-pedido') {
      try {
        const p = await apiRequest('/admin/api/pedidos/' + id);
        const itens = (p.itens || [])
          .map((i) => '<li>' + escapeHtml(i.tipoLixo?.nome) + ' — Qtd: ' + escapeHtml(i.quantidade) + '</li>')
          .join('');
        openModal(
          'Detalhes da Coleta #' + p.id,
          '<div class="stack-info">' +
            '<p><strong>Status:</strong> <span class="badge ' +
            (STATUS_BADGE_CLASS[p.status] || 'badge-neutral') +
            '">' +
            escapeHtml(p.status) +
            '</span></p>' +
            '<p><strong>Morador:</strong> ' +
            escapeHtml(p.usuario?.nomeCompleto + ' (' + (p.usuario?.dadosUsuario?.emailUsuario || '') + ')') +
            '</p>' +
            '<p><strong>Catador:</strong> ' +
            escapeHtml(
              p.catador
                ? p.catador.nomeCompleto + ' (' + (p.catador.dadosCatador?.email || '') + ')'
                : 'Aguardando aceite',
            ) +
            '</p>' +
            '<p><strong>Endereço:</strong> ' +
            escapeHtml(
              p.endereco
                ? p.endereco.logradouro + ', ' + p.endereco.numero + ' - ' + p.endereco.bairro + ', ' + p.endereco.cidade + '/' + p.endereco.estado
                : '—',
            ) +
            '</p>' +
            '<p><strong>Observação:</strong> ' +
            escapeHtml(p.observacao || 'Nenhuma') +
            '</p>' +
            (p.motivoCancelamento
              ? '<p><strong>Motivo Cancelamento:</strong> ' + escapeHtml(p.motivoCancelamento) + '</p>'
              : '') +
            '<p><strong>Materiais:</strong></p><ul>' +
            (itens || '<li>Sem itens</li>') +
            '</ul></div>',
        );
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'edit-pedido-status') {
      const currentStatus = btn.getAttribute('data-status');
      const statuses = ['pendente', 'aceito', 'a_caminho', 'em_coleta', 'concluido', 'cancelado'];
      openModal(
        'Alterar Status da Coleta #' + id,
        '<form id="modal-status-form" class="stack-form">' +
          '<div class="field"><label>Novo Status</label><select id="ped-status">' +
          statuses
            .map(
              (s) =>
                '<option value="' + s + '" ' + (s === currentStatus ? 'selected' : '') + '>' + s + '</option>',
            )
            .join('') +
          '</select></div>' +
          '<div class="field"><label>Motivo (se cancelado)</label><input id="ped-motivo" type="text" maxlength="300" /></div>' +
          '<button type="submit" class="btn btn-primary">Atualizar Status</button></form>',
      );
      el('modal-status-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await apiRequest('/admin/api/pedidos/' + id + '/status', {
            method: 'PATCH',
            body: {
              status: el('ped-status').value,
              motivoCancelamento: el('ped-motivo').value.trim() || undefined,
            },
          });
          showToast('Status da coleta atualizado.');
          closeModal();
          loadPedidos();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    } else if (action === 'view-usuario') {
      try {
        const u = await apiRequest('/admin/api/usuarios/' + id);
        const enderecos = (u.enderecos || [])
          .map((e) => '<li>' + escapeHtml(e.logradouro + ', ' + e.numero + ' - ' + e.bairro + ', ' + e.cidade) + '</li>')
          .join('');
        openModal(
          'Morador #' + u.id,
          '<div class="stack-info">' +
            '<p><strong>Nome:</strong> ' + escapeHtml(u.nomeCompleto) + '</p>' +
            '<p><strong>Usuário:</strong> @' + escapeHtml(u.nomeUsuario) + '</p>' +
            '<p><strong>E-mail:</strong> ' + escapeHtml(u.dadosUsuario?.emailUsuario || '—') + '</p>' +
            '<p><strong>Telefone:</strong> ' + escapeHtml(u.dadosUsuario?.telefone || '—') + '</p>' +
            '<p><strong>Pedidos realizados:</strong> ' + escapeHtml((u.pedidos || []).length) + '</p>' +
            '<p><strong>Endereços:</strong></p><ul>' + (enderecos || '<li>Nenhum endereço</li>') + '</ul>' +
            '</div>',
        );
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'edit-usuario') {
      try {
        const u = await apiRequest('/admin/api/usuarios/' + id);
        openModal(
          'Editar Morador #' + u.id,
          '<form id="modal-usuario-form" class="stack-form">' +
            '<div class="field"><label>Nome completo</label><input id="usr-nome" value="' + escapeHtml(u.nomeCompleto) + '" required /></div>' +
            '<div class="field"><label>Usuário</label><input id="usr-user" value="' + escapeHtml(u.nomeUsuario) + '" required /></div>' +
            '<div class="field"><label>E-mail</label><input id="usr-email" type="email" value="' + escapeHtml(u.dadosUsuario?.emailUsuario || '') + '" /></div>' +
            '<div class="field"><label>Telefone</label><input id="usr-tel" value="' + escapeHtml(u.dadosUsuario?.telefone || '') + '" /></div>' +
            '<button type="submit" class="btn btn-primary">Salvar</button></form>',
        );
        el('modal-usuario-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await apiRequest('/admin/api/usuarios/' + id, {
              method: 'PATCH',
              body: {
                nomeCompleto: el('usr-nome').value.trim(),
                nomeUsuario: el('usr-user').value.trim(),
                email: el('usr-email').value.trim() || undefined,
                telefone: el('usr-tel').value.trim(),
              },
            });
            showToast('Morador atualizado.');
            closeModal();
            loadUsuarios();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'delete-usuario') {
      if (!confirm('Deseja realmente excluir este morador?')) return;
      try {
        await apiRequest('/admin/api/usuarios/' + id, { method: 'DELETE' });
        showToast('Morador removido.');
        loadUsuarios();
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'view-catador') {
      try {
        const c = await apiRequest('/admin/api/catadores/' + id);
        const veiculos = (c.veiculos || [])
          .map((v) => '<li>' + escapeHtml(v.modelo + ' (' + v.placa + ') — Porte: ' + v.porte) + '</li>')
          .join('');
        openModal(
          'Catador #' + c.id,
          '<div class="stack-info">' +
            '<p><strong>Nome:</strong> ' + escapeHtml(c.nomeCompleto) + '</p>' +
            '<p><strong>Usuário:</strong> @' + escapeHtml(c.nomeUsuario) + '</p>' +
            '<p><strong>E-mail:</strong> ' + escapeHtml(c.dadosCatador?.email || '—') + '</p>' +
            '<p><strong>Telefone:</strong> ' + escapeHtml(c.dadosCatador?.telefone || '—') + '</p>' +
            '<p><strong>Coletas vinculadas:</strong> ' + escapeHtml((c.pedidos || []).length) + '</p>' +
            '<p><strong>Veículos:</strong></p><ul>' + (veiculos || '<li>Nenhum veículo</li>') + '</ul>' +
            '</div>',
        );
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'edit-catador') {
      try {
        const c = await apiRequest('/admin/api/catadores/' + id);
        openModal(
          'Editar Catador #' + c.id,
          '<form id="modal-catador-form" class="stack-form">' +
            '<div class="field"><label>Nome completo</label><input id="cat-nome" value="' + escapeHtml(c.nomeCompleto) + '" required /></div>' +
            '<div class="field"><label>Usuário</label><input id="cat-user" value="' + escapeHtml(c.nomeUsuario) + '" required /></div>' +
            '<div class="field"><label>E-mail</label><input id="cat-email" type="email" value="' + escapeHtml(c.dadosCatador?.email || '') + '" /></div>' +
            '<div class="field"><label>Telefone</label><input id="cat-tel" value="' + escapeHtml(c.dadosCatador?.telefone || '') + '" /></div>' +
            '<button type="submit" class="btn btn-primary">Salvar</button></form>',
        );
        el('modal-catador-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await apiRequest('/admin/api/catadores/' + id, {
              method: 'PATCH',
              body: {
                nomeCompleto: el('cat-nome').value.trim(),
                nomeUsuario: el('cat-user').value.trim(),
                email: el('cat-email').value.trim() || undefined,
                telefone: el('cat-tel').value.trim(),
              },
            });
            showToast('Catador atualizado.');
            closeModal();
            loadCatadores();
          } catch (err) {
            showToast(err.message, true);
          }
        });
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'delete-catador') {
      if (!confirm('Deseja realmente excluir este catador?')) return;
      try {
        await apiRequest('/admin/api/catadores/' + id, { method: 'DELETE' });
        showToast('Catador removido.');
        loadCatadores();
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'edit-tipo-lixo') {
      const nome = btn.getAttribute('data-nome') || '';
      const desc = btn.getAttribute('data-desc') || '';
      const ativo = btn.getAttribute('data-ativo') === 'true';
      openModal(
        'Editar Tipo de Lixo #' + id,
        '<form id="modal-tipo-form" class="stack-form">' +
          '<div class="field"><label>Nome</label><input id="tipo-nome" value="' + escapeHtml(nome) + '" required /></div>' +
          '<div class="field"><label>Descrição</label><input id="tipo-desc" value="' + escapeHtml(desc) + '" /></div>' +
          '<label class="perm-check"><input type="checkbox" id="tipo-ativo" ' + (ativo ? 'checked' : '') + ' /><span>Ativo para novos pedidos</span></label>' +
          '<button type="submit" class="btn btn-primary">Salvar</button></form>',
      );
      el('modal-tipo-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await apiRequest('/admin/api/tipos-lixo/' + id, {
            method: 'PATCH',
            body: {
              nome: el('tipo-nome').value.trim(),
              descricao: el('tipo-desc').value.trim(),
              ativo: el('tipo-ativo').checked,
            },
          });
          showToast('Tipo de lixo atualizado.');
          closeModal();
          loadTiposLixo();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    } else if (action === 'delete-tipo-lixo') {
      if (!confirm('Deseja excluir esta categoria de lixo?')) return;
      try {
        await apiRequest('/admin/api/tipos-lixo/' + id, { method: 'DELETE' });
        showToast('Categoria removida.');
        loadTiposLixo();
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'edit-admin') {
      try {
        const admins = await apiRequest('/admin/api/administradores');
        const found = admins.find((a) => String(a.id) === String(id));
        if (found) buildAdminFormModal(found);
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'delete-admin') {
      if (!confirm('Deseja realmente remover este administrador?')) return;
      try {
        await apiRequest('/admin/api/administradores/' + id, { method: 'DELETE' });
        showToast('Administrador removido.');
        loadAdmins();
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'select-endpoint') {
      const method = btn.getAttribute('data-method');
      const path = btn.getAttribute('data-path');
      el('runner-method').value = method;
      el('runner-path').value = path;
      el('selected-endpoint-badge').textContent = method + ' ' + path;
    }
  }

  function bindEvents() {
    el('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      el('login-error').classList.add('hidden');
      try {
        const res = await apiRequest('/auth/login/admin', {
          method: 'POST',
          body: {
            email: el('login-email').value.trim(),
            senha: el('login-senha').value,
          },
        });
        state.token = res.access_token;
        localStorage.setItem(TOKEN_KEY, state.token);
        showToast('Bem-vindo(a), ' + res.administrador.nomeCompleto + '!');
        await bootApp();
      } catch (err) {
        el('login-error').textContent = err.message;
        el('login-error').classList.remove('hidden');
      }
    });

    el('logout-btn').addEventListener('click', () => logout(false));
    el('refresh-btn').addEventListener('click', () => loadActiveTab());
    el('modal-close-btn').addEventListener('click', closeModal);
    el('modal-backdrop').addEventListener('click', (e) => {
      if (e.target === el('modal-backdrop')) closeModal();
    });

    el('sidebar-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-item');
      if (!btn) return;
      switchTab(btn.getAttribute('data-tab'));
    });

    el('filter-pedido-status').addEventListener('change', loadPedidos);
    el('search-usuarios').addEventListener('input', loadUsuarios);
    el('search-catadores').addEventListener('input', loadCatadores);
    el('endpoint-search').addEventListener('input', renderEndpointsList);

    el('new-tipo-lixo-btn').addEventListener('click', () => {
      openModal(
        'Nova Categoria de Lixo',
        '<form id="modal-new-tipo-form" class="stack-form">' +
          '<div class="field"><label>Nome</label><input id="new-tipo-nome" required /></div>' +
          '<div class="field"><label>Descrição</label><input id="new-tipo-desc" /></div>' +
          '<button type="submit" class="btn btn-primary">Cadastrar</button></form>',
      );
      el('modal-new-tipo-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await apiRequest('/admin/api/tipos-lixo', {
            method: 'POST',
            body: {
              nome: el('new-tipo-nome').value.trim(),
              descricao: el('new-tipo-desc').value.trim() || undefined,
            },
          });
          showToast('Categoria criada com sucesso.');
          closeModal();
          loadTiposLixo();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    el('new-admin-btn').addEventListener('click', () => buildAdminFormModal(null));

    el('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = { nomeCompleto: el('profile-nome').value.trim() };
      const senha = el('profile-senha').value;
      if (senha) payload.senha = senha;
      try {
        const updated = await apiRequest('/admin/api/me', { method: 'PATCH', body: payload });
        state.me = updated;
        renderUserHeader();
        loadProfile();
        showToast('Perfil atualizado.');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    el('endpoint-runner-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const method = el('runner-method').value;
      const path = el('runner-path').value.trim();
      const rawBody = el('runner-body').value.trim();
      const badge = el('runner-status-badge');
      const output = el('runner-output');

      let body = undefined;
      if (rawBody && ['POST', 'PATCH', 'PUT'].includes(method)) {
        try {
          body = JSON.parse(rawBody);
        } catch {
          showToast('JSON inválido no corpo da requisição.', true);
          return;
        }
      }

      try {
        const res = await fetch(path, {
          method,
          headers: Object.assign(
            { Authorization: 'Bearer ' + state.token },
            body ? { 'Content-Type': 'application/json' } : {},
          ),
          body: body ? JSON.stringify(body) : undefined,
        });
        badge.textContent = 'HTTP ' + res.status;
        badge.className = 'badge ' + (res.ok ? 'badge-ok' : 'badge-danger');
        const txt = await res.text();
        try {
          output.textContent = txt ? JSON.stringify(JSON.parse(txt), null, 2) : '(Sem conteúdo)';
        } catch {
          output.textContent = txt || '(Sem conteúdo)';
        }
      } catch (err) {
        badge.textContent = 'Erro';
        badge.className = 'badge badge-danger';
        output.textContent = err.message;
      }
    });

    el('tab-content').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      handleTableAction(btn.getAttribute('data-action'), btn);
    });
  }

  bindEvents();
  bootApp();
})();
