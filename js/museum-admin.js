(() => {
  'use strict';

  const API = '/api/museum/v1/admin';
  const $ = id => document.getElementById(id);

  const TAB_META = {
    overview: { label: '概览', sub: '运行态势' },
    artworks: { label: '取名与评论', sub: '图画展览会' },
    gallery: { label: '图片与排序', sub: '展馆媒体' },
    logs: { label: '斑驳日志', sub: '添加与编辑器' },
    audit: { label: '操作记录', sub: '审计追踪' },
    access: { label: '访问 IP', sub: '全站与后台记录' },
    users: { label: '管理员账号', sub: '权限控制' },
  };

  const ACCESS_ACTION_LABELS = {
    page_view: '访问页面',
    museum_session: '展馆会话',
    submit_name: '画作取名',
    submit_comment: '访客评论',
    vote: '画作投票',
    admin_login_ok: '后台登录成功',
    admin_login_fail: '后台登录失败',
    admin_logout: '后台退出',
  };

  const ACTION_LABELS = {
    login: '登录后台',
    logout: '退出登录',
    edit: '编辑内容',
    hide: '隐藏内容',
    restore: '恢复内容',
    delete: '永久删除',
    votes: '调整展示票数',
    title: '手动定名',
    title_auto: '恢复按票数选名',
    gallery_upload: '上传展馆画作',
    gallery_reorder: '保存展馆排序',
    gallery_delete: '删除展馆画作',
    log_create: '新建斑驳日志',
    log_edit: '编辑斑驳日志',
    log_rename: '变更日志日期',
    log_delete: '删除斑驳日志',
    user_create: '创建管理员',
    user_disable: '停用管理员',
    user_enable: '启用管理员',
    user_password: '重置管理员密码',
    user_password_recovery: '命令行重置密码',
  };

  const state = {
    csrf: '',
    role: '',
    username: '',
    activeTab: 'overview',
    sidebarCollapsed: false,
    overview: null,
    artworks: [],
    artworkFilter: 'all',
    selectedArtwork: null,
    artworkDetail: null,
    galleryOrderDirty: false,
    workingOrder: [],
    dragSourceId: null,
    logs: [],
    editorMode: 'split',
    logMode: 'create', // 'create' | 'save'
    loadedLogDate: null,
    loadedLogContent: '',
    logDirty: false,
    auditOffset: 0,
    accessKind: 'all',
    accessOffset: 0,
    accessEntries: [],
    accessStats: null,
    accessSearchTimer: null,
    cmdOpen: false,
    cmdFiltered: [],
    cmdActiveIndex: 0,
    toastTimer: null,
  };

  function node(tag, cls, value) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined && value !== null) el.textContent = String(value);
    return el;
  }

  function svgIcon(paths, size = 14) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.4');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const def of paths) {
      const el = document.createElementNS(ns, def.tag);
      for (const [k, v] of Object.entries(def.attrs)) el.setAttribute(k, String(v));
      svg.appendChild(el);
    }
    return svg;
  }

  function button(label, handler, cls = 'ember-btn-ghost') {
    const el = node('button', cls, label);
    el.type = 'button';
    el.addEventListener('click', handler);
    return el;
  }

  function fmtBytes(bytes) {
    const num = Number(bytes) || 0;
    if (num < 1024) return `${num} B`;
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
    return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  }

  function fmtDateDot(iso) {
    return (iso || '').replace(/-/g, '.');
  }

  function todayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function notice(message, isError = false) {
    $('notice').textContent = message || '';
    if (!message) return;
    const toast = $('ember-toast');
    const dot = $('ember-toast-dot');
    $('ember-toast-text').textContent = message;
    dot.className = `ember-dot ${isError ? 'dot-rose' : 'dot-emerald'}`;
    toast.classList.add('visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove('visible'), 2800);
  }

  const report = error => notice(error?.message || '操作失败，请重试。', true);

  async function request(path, method = 'GET', payload) {
    const options = {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    };
    if (method !== 'GET') {
      options.headers['Content-Type'] = 'application/json';
      if (state.csrf) options.headers['X-CSRF-Token'] = state.csrf;
      options.body = JSON.stringify(payload || {});
    }
    const response = await fetch(API + path, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && path !== '/login') showLogin();
      throw new Error(data.error?.message || `请求失败（${response.status}）`);
    }
    return data;
  }

  async function uploadBinary(path, file) {
    const response = await fetch(API + path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': file.type || 'application/octet-stream',
        'X-CSRF-Token': state.csrf,
      },
      body: file,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) showLogin();
      throw new Error(data.error?.message || `上传失败（${response.status}）`);
    }
    return data;
  }

  function showLogin() {
    state.csrf = '';
    state.role = '';
    state.username = '';
    $('identity').textContent = '';
    $('login-error').hidden = true;
    $('app-view').hidden = true;
    $('login-view').hidden = false;
  }

  async function showApp(session) {
    state.csrf = session.csrf;
    state.role = session.role;
    state.username = session.username;
    $('identity').textContent = `${session.username} · ${session.role === 'owner' ? '所有者' : '管理员'}`;
    $('login-view').hidden = true;
    $('app-view').hidden = false;
    $('users-tab').hidden = session.role !== 'owner';
    const initialTab = state.activeTab === 'users' && session.role !== 'owner' ? 'overview' : state.activeTab;
    await refreshAll();
    switchTab(initialTab);
  }

  async function refreshAll() {
    const [overview, galleryData, logsData] = await Promise.all([
      request('/overview'),
      request('/gallery'),
      request('/logs'),
    ]);
    state.overview = overview;
    state.artworks = galleryData.artworks || [];
    state.workingOrder = state.artworks.map(a => a.id);
    state.galleryOrderDirty = false;
    state.logs = logsData.logs || [];
    updateSidebarMetrics();
    renderOverview();
    renderArtworksList();
    renderGalleryGrid();
    populateLogMonthFilter();
    renderLogsList();
    if (state.selectedArtwork) {
      const stillExists = state.artworks.some(a => a.id === state.selectedArtwork);
      if (stillExists) await selectArtwork(state.selectedArtwork);
      else {
        state.selectedArtwork = null;
        state.artworkDetail = null;
        renderArtworkDetailEmpty();
      }
    }
    if (state.logMode === 'create' && !state.logDirty && !$('log-date-input').value) {
      startNewLog(true);
    }
  }

  function updateSidebarMetrics() {
    $('nav-count-artworks').textContent = String(state.artworks.length);
    $('nav-count-gallery').textContent = String(state.artworks.length);
    $('nav-count-logs').textContent = String(state.logs.length);
    $('nav-count-access').textContent = String(state.overview?.access?.total ?? 0);

    const list = $('sidebar-metrics-list');
    list.replaceChildren();
    if (!state.overview) return;
    const g = state.overview.gallery;
    const l = state.overview.logs;
    const a = state.overview.access || { uniqueIps: 0 };
    const metrics = [
      { label: '展馆画作', count: g.totalArtworks, dot: 'dot-amber', tab: 'gallery' },
      { label: '已定名作品', count: g.namedArtworks, dot: 'dot-emerald', tab: 'artworks' },
      { label: '斑驳日志', count: l.totalLogs, dot: 'dot-sky', tab: 'logs' },
      { label: '独立访客 IP', count: a.uniqueIps, dot: 'dot-rose', tab: 'access' },
      { label: '隐藏条目', count: g.hiddenNames + g.hiddenComments, dot: 'dot-violet', tab: 'artworks' },
    ];
    for (const m of metrics) {
      const btn = node('button', 'metric-dot-item');
      btn.type = 'button';
      const left = node('span', 'metric-dot-left');
      left.append(node('span', `ember-dot ${m.dot}`), node('span', 'sidebar-hide-on-collapse', m.label));
      const right = node('span', 'sidebar-hide-on-collapse metric-dot-val tabular-nums', m.count);
      btn.append(left, right);
      btn.addEventListener('click', () => switchTab(m.tab));
      list.append(btn);
    }
  }

  function switchTab(tab) {
    if (tab === 'users' && state.role !== 'owner') tab = 'overview';
    state.activeTab = tab;
    if (window.innerWidth < 1024) toggleMobileSidebar(false);

    document.querySelectorAll('.nav-item[data-tab]').forEach(btn => {
      btn.classList.toggle('nav-pill-active', btn.dataset.tab === tab);
    });
    for (const key of Object.keys(TAB_META)) {
      const section = $(`${key}-view`);
      if (section) section.hidden = key !== tab;
    }

    // Update topbar breadcrumb
    const crumb = $('topbar-breadcrumb');
    crumb.replaceChildren();
    const meta = TAB_META[tab] || TAB_META.overview;
    crumb.append(
      svgIcon([
        { tag: 'rect', attrs: { x: 2.2, y: 2.2, width: 4.6, height: 4.6, rx: 1.1 } },
        { tag: 'rect', attrs: { x: 9.2, y: 2.2, width: 4.6, height: 4.6, rx: 1.1 } },
        { tag: 'rect', attrs: { x: 2.2, y: 9.2, width: 4.6, height: 4.6, rx: 1.1 } },
        { tag: 'rect', attrs: { x: 9.2, y: 9.2, width: 4.6, height: 4.6, rx: 1.1 } },
      ]),
      node('span', '', meta.label),
      node('span', 'breadcrumb-sep', '/'),
      node('span', 'breadcrumb-sub', meta.sub)
    );

    if (tab === 'overview') renderOverview();
    if (tab === 'artworks' && !state.selectedArtwork && state.artworks.length) {
      selectArtwork(state.artworks[0].id).catch(report);
    }
    if (tab === 'logs' && state.logMode === 'create' && !$('log-date-input').value) {
      startNewLog(true);
    }
    if (tab === 'audit') loadAudit(false).catch(report);
    if (tab === 'access') loadAccessLogs(false).catch(report);
    if (tab === 'users') loadUsers().catch(report);
  }

  /* ==========================================================================
     VIEW: OVERVIEW
     ========================================================================== */
  function renderOverview() {
    const root = $('overview-view');
    root.replaceChildren();
    if (!state.overview) return;

    const { gallery: g, logs: l, recentAudit } = state.overview;

    // Header
    const header = node('div', 'view-header');
    const title = node('h1', 'page-title');
    title.append(node('span', '', '管理台'), node('span', 'title-muted', '概览'));
    const refreshBtn = button('刷新统计', () => refreshAll().then(() => notice('数据已刷新。')).catch(report), 'ember-btn-ghost');
    header.append(title, refreshBtn);
    root.append(header);

    // Top 2-column hero metrics row
    const heroRow = node('div', 'overview-hero-row');

    // Card 1: Exhibition Summary with stacked obsidian card visual
    const card1 = node('div', 'ember-card hero-metric-card');
    card1.append(node('div', 'hero-ambient'));
    const c1Copy = node('div', 'metric-copy');
    c1Copy.append(
      node('span', 'metric-label', '图画展览会 · 展品总数'),
      node('div', 'metric-big tabular-nums', `${g.totalArtworks} 幅`),
    );
    const c1Delta = node('div', 'metric-delta-row');
    c1Delta.append(
      node('span', 'delta-emerald', `${g.namedArtworks} 已定名`),
      node('span', 'delta-muted', `· ${g.visibleNames} 个公开名字 · ${g.totalVotes} 票`)
    );
    c1Copy.append(c1Delta);

    const stack = node('div', 'ember-stack-stage');
    const back = node('div', 'stack-back');
    back.append(node('div', 'stack-back-bar'));
    const front = node('div', 'stack-front');
    front.append(
      node('span', 'stack-tag', 'EXHIBITION'),
      node('span', 'stack-value tabular-nums', `${fmtBytes(g.totalPreviewBytes)} 预览`)
    );
    stack.append(back, front);
    card1.append(c1Copy, stack);

    // Card 2: Patch Logs Summary with architectural bars
    const card2 = node('div', 'ember-card hero-metric-card');
    const c2Copy = node('div', 'metric-copy');
    c2Copy.append(
      node('span', 'metric-label', '斑驳日志 · 归档篇数'),
      node('div', 'metric-big tabular-nums', `${l.totalLogs} 篇`),
    );
    const c2Delta = node('div', 'metric-delta-row');
    c2Delta.append(
      node('span', 'delta-amber', l.latestDate ? `最新 ${fmtDateDot(l.latestDate)}` : '暂无记录'),
      node('span', 'delta-muted', `· ${fmtBytes(l.totalBytes)}`)
    );
    c2Copy.append(c2Delta);

    const bars = node('div', 'mini-bars');
    bars.append(
      node('div', 'mini-bar mini-bar-b1'),
      node('div', 'mini-bar mini-bar-b2'),
      node('div', 'mini-bar mini-bar-b3'),
      node('div', 'mini-bar mini-bar-b4'),
      node('div', 'mini-bar mini-bar-accent')
    );
    card2.append(c2Copy, bars);
    heroRow.append(card1, card2);
    root.append(heroRow);

    // Centerpiece Card: Monthly Patch Log Curve (Ember glowing SVG)
    const chartCard = node('div', 'ember-card chart-card');
    const chartHead = node('div', 'chart-header');
    const chLeft = node('div', 'metric-copy');
    chLeft.append(
      node('span', 'metric-label', '近 6 个活跃月份日志更新曲线'),
      node('div', 'metric-big tabular-nums', `${g.visibleComments} 条公开评论`)
    );
    const chDelta = node('div', 'metric-delta-row');
    chDelta.append(
      node('span', 'delta-emerald', `原图共 ${fmtBytes(g.totalOriginalBytes)}`),
      node('span', 'delta-muted', `· 隐藏条目 ${g.hiddenNames + g.hiddenComments} 条`)
    );
    chLeft.append(chDelta);

    const legend = node('div', 'chart-legend');
    legend.append(
      node('span', 'ember-dot dot-amber'),
      node('span', '', '月度日志篇数')
    );
    chartHead.append(chLeft, legend);
    chartCard.append(chartHead, buildMonthlyCurveSvg(l.monthlyCounts || []));
    root.append(chartCard);

    // Bottom 2-column grid: Distribution bars + Recent Audit
    const bottomGrid = node('div', 'overview-bottom-grid');

    const shareCard = node('div', 'ember-card section-card');
    const scHead = node('div', 'card-head-row');
    scHead.append(node('h2', 'card-subtitle', '内容健康度与占比'), node('span', 'ember-mono-pill', '实时统计'));
    shareCard.append(scHead);

    const totalEntries = Math.max(1, g.visibleNames + g.hiddenNames + g.visibleComments + g.hiddenComments);
    const namedPct = g.totalArtworks ? Math.round((g.namedArtworks / g.totalArtworks) * 100) : 0;
    const visNamesPct = Math.round((g.visibleNames / totalEntries) * 100);
    const visCommentsPct = Math.round((g.visibleComments / totalEntries) * 100);
    const hiddenPct = Math.round(((g.hiddenNames + g.hiddenComments) / totalEntries) * 100);

    const shareList = node('div', 'share-list');
    const shares = [
      { label: '已定名画作比例', val: `${g.namedArtworks} / ${g.totalArtworks} (${namedPct}%)`, pct: namedPct, dot: 'dot-amber', fill: 'fill-amber' },
      { label: '公开候选名字', val: `${g.visibleNames} 条`, pct: visNamesPct, dot: 'dot-emerald', fill: 'fill-emerald' },
      { label: '公开访客评论', val: `${g.visibleComments} 条`, pct: visCommentsPct, dot: 'dot-sky', fill: 'fill-sky' },
      { label: '已隐藏内容', val: `${g.hiddenNames + g.hiddenComments} 条`, pct: hiddenPct, dot: 'dot-violet', fill: 'fill-violet' },
    ];
    for (const s of shares) {
      const item = node('div', 'share-item');
      const top = node('div', 'share-top');
      const left = node('span', 'share-label');
      left.append(node('span', `ember-dot ${s.dot}`), node('span', '', s.label));
      top.append(left, node('span', 'share-val tabular-nums', s.val));
      const track = node('div', 'share-track');
      const fill = node('div', `share-fill ${s.fill}`);
      fill.style.width = `${Math.max(s.pct > 0 ? 4 : 0, Math.min(100, s.pct))}%`;
      track.append(fill);
      item.append(top, track);
      shareList.append(item);
    }
    shareCard.append(shareList);

    const auditCard = node('div', 'ember-card section-card');
    const acHead = node('div', 'card-head-row');
    acHead.append(
      node('h2', 'card-subtitle', '最近管理操作'),
      button('查看全部 →', () => switchTab('audit'), 'ember-chip-btn')
    );
    auditCard.append(acHead);
    const auditWrap = node('div', 'recent-audit-list');
    if (!recentAudit.length) {
      auditWrap.append(node('p', 'empty-state', '暂无操作记录。'));
    } else {
      for (const entry of recentAudit) {
        const row = node('div', 'recent-audit-row');
        const main = node('div', 'recent-audit-main');
        const label = ACTION_LABELS[entry.action] || entry.action;
        const target = entry.artwork || entry.details?.date || (entry.targetId ? `#${entry.targetId}` : '');
        main.append(
          node('span', 'ember-dot dot-sky'),
          node('span', 'recent-audit-text', `${entry.actor} · ${label}${target ? ` (${target})` : ''}`)
        );
        row.append(main, node('span', 'recent-audit-time tabular-nums', new Date(entry.createdAt).toLocaleString('zh-CN')));
        auditWrap.append(row);
      }
    }
    auditCard.append(auditWrap);

    bottomGrid.append(shareCard, auditCard);
    root.append(bottomGrid);
  }

  function buildMonthlyCurveSvg(monthlyCounts) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 840 210');
    svg.setAttribute('class', 'overview-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', '月度斑驳日志数量走势');

    const points = monthlyCounts.length ? monthlyCounts : [{ month: '当前', count: 0 }];
    const rawMax = Math.max(4, ...points.map(p => p.count));
    const maxVal = Math.ceil(rawMax / 4) * 4;
    const xStart = 54;
    const xEnd = 804;
    const yTop = 22;
    const yBottom = 166;

    const defs = document.createElementNS(ns, 'defs');
    defs.innerHTML = `
      <filter id="ember-glow-line" filterUnits="userSpaceOnUse" x="-20" y="-20" width="880" height="250">
        <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <linearGradient id="ember-area-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fbbf24" stop-opacity="0.16" />
        <stop offset="100%" stop-color="#fbbf24" stop-opacity="0" />
      </linearGradient>
    `;
    svg.appendChild(defs);

    // Horizontal gridlines
    for (let i = 0; i <= 4; i++) {
      const y = yTop + ((yBottom - yTop) * i) / 4;
      const val = Math.round(maxVal * (1 - i / 4));
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(xStart));
      line.setAttribute('y1', y.toFixed(1));
      line.setAttribute('x2', String(xEnd));
      line.setAttribute('y2', y.toFixed(1));
      line.setAttribute('stroke', i === 4 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)');
      svg.appendChild(line);

      const label = document.createElementNS(ns, 'text');
      label.setAttribute('x', String(xStart - 12));
      label.setAttribute('y', (y + 4).toFixed(1));
      label.setAttribute('text-anchor', 'end');
      label.setAttribute('fill', '#5e5e68');
      label.setAttribute('font-size', '11');
      label.textContent = String(val);
      svg.appendChild(label);
    }

    const coords = points.map((p, idx) => {
      const x = points.length === 1 ? (xStart + xEnd) / 2 : xStart + (idx / (points.length - 1)) * (xEnd - xStart);
      const y = yBottom - (p.count / maxVal) * (yBottom - yTop);
      return { x, y, month: p.month, count: p.count };
    });

    if (coords.length > 1) {
      let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
      for (let i = 0; i < coords.length - 1; i++) {
        const cx = (coords[i].x + coords[i + 1].x) / 2;
        d += ` C ${cx.toFixed(1)} ${coords[i].y.toFixed(1)}, ${cx.toFixed(1)} ${coords[i + 1].y.toFixed(1)}, ${coords[i + 1].x.toFixed(1)} ${coords[i + 1].y.toFixed(1)}`;
      }
      const areaD = `${d} L ${coords[coords.length - 1].x.toFixed(1)} ${yBottom} L ${coords[0].x.toFixed(1)} ${yBottom} Z`;
      const area = document.createElementNS(ns, 'path');
      area.setAttribute('d', areaD);
      area.setAttribute('fill', 'url(#ember-area-fill)');
      svg.appendChild(area);

      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', '#fbbf24');
      path.setAttribute('stroke-width', '2.2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('filter', 'url(#ember-glow-line)');
      svg.appendChild(path);
    }

    for (const pt of coords) {
      const halo = document.createElementNS(ns, 'circle');
      halo.setAttribute('cx', pt.x.toFixed(1));
      halo.setAttribute('cy', pt.y.toFixed(1));
      halo.setAttribute('r', '6');
      halo.setAttribute('fill', 'rgba(251, 191, 36, 0.25)');
      svg.appendChild(halo);

      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', pt.x.toFixed(1));
      dot.setAttribute('cy', pt.y.toFixed(1));
      dot.setAttribute('r', '3.2');
      dot.setAttribute('fill', '#fbbf24');
      dot.setAttribute('stroke', '#0f0f12');
      dot.setAttribute('stroke-width', '1.2');
      svg.appendChild(dot);

      const xLbl = document.createElementNS(ns, 'text');
      xLbl.setAttribute('x', pt.x.toFixed(1));
      xLbl.setAttribute('y', String(yBottom + 22));
      xLbl.setAttribute('text-anchor', 'middle');
      xLbl.setAttribute('fill', '#72727c');
      xLbl.setAttribute('font-size', '11');
      xLbl.textContent = pt.month;
      svg.appendChild(xLbl);

      const valLbl = document.createElementNS(ns, 'text');
      valLbl.setAttribute('x', pt.x.toFixed(1));
      valLbl.setAttribute('y', (pt.y - 10).toFixed(1));
      valLbl.setAttribute('text-anchor', 'middle');
      valLbl.setAttribute('fill', '#d4d4dc');
      valLbl.setAttribute('font-size', '11');
      valLbl.textContent = `${pt.count}篇`;
      svg.appendChild(valLbl);
    }

    return svg;
  }

  /* ==========================================================================
     VIEW: ARTWORKS (Names & Comments Moderation)
     ========================================================================== */
  function artworkPreviewUrl(artwork) {
    if (artwork.preview) return `/images/gallery-preview/${encodeURIComponent(artwork.preview)}`;
    return `/images/gallery/${encodeURIComponent(artwork.id)}`;
  }

  function artworkOriginalUrl(id) {
    return `/images/gallery/${encodeURIComponent(id)}`;
  }

  function renderArtworksList() {
    const target = $('artwork-list');
    target.replaceChildren();
    const search = $('artwork-search').value.trim().toLowerCase();
    let count = 0;

    for (const art of state.artworks) {
      if (state.artworkFilter === 'unnamed' && art.title) continue;
      if (state.artworkFilter === 'manual' && art.selectedNameId === null) continue;
      if (search && !`${art.id} ${art.title || ''}`.toLowerCase().includes(search)) continue;
      count++;
      const btn = node('button', 'sidebar-row-btn');
      btn.type = 'button';
      if (state.selectedArtwork === art.id) btn.classList.add('active');
      const img = node('img', 'row-thumb');
      img.src = artworkPreviewUrl(art);
      img.alt = '';
      img.loading = 'lazy';
      const meta = node('div', 'row-meta');
      meta.append(
        node('span', 'row-title', art.id),
        node('span', 'row-sub', art.title || '暂无获选名字'),
        node('span', 'row-caption', `${art.namesCount} 名字 · ${art.commentsCount} 评论`)
      );
      btn.append(img, meta);
      btn.addEventListener('click', () => selectArtwork(art.id).catch(report));
      target.append(btn);
    }
    if (!count) target.append(node('p', 'empty-state', '没有匹配的画作。'));
  }

  function renderArtworkDetailEmpty() {
    const panel = $('detail-panel');
    panel.replaceChildren(node('p', 'empty-state', '从左侧选择一幅画作，查看候选名字、票数与访客评论。'));
  }

  async function selectArtwork(id) {
    state.selectedArtwork = id;
    renderArtworksList();
    state.artworkDetail = await request(`/artworks/${encodeURIComponent(id)}`);
    renderArtworkDetail();
  }

  async function moreArtworkDetail(offset) {
    const result = await request(`/artworks/${encodeURIComponent(state.selectedArtwork)}?offset=${offset}`);
    state.artworkDetail.names.push(...result.names);
    state.artworkDetail.comments.push(...result.comments);
    state.artworkDetail.nextNamesOffset = result.nextNamesOffset;
    state.artworkDetail.nextCommentsOffset = result.nextCommentsOffset;
    renderArtworkDetail();
  }

  function renderArtworkDetail() {
    const data = state.artworkDetail;
    if (!data) return;
    const panel = $('detail-panel');
    panel.replaceChildren();

    const meta = state.artworks.find(a => a.id === state.selectedArtwork) || { id: state.selectedArtwork };
    const head = node('div', 'detail-head');
    const thumbBtn = node('button', 'detail-thumb-btn');
    thumbBtn.type = 'button';
    thumbBtn.title = '查看大图原图';
    const img = node('img');
    img.src = artworkPreviewUrl(meta);
    img.alt = `画作 ${state.selectedArtwork}`;
    thumbBtn.append(img);
    thumbBtn.addEventListener('click', () => openLightbox(artworkOriginalUrl(state.selectedArtwork), `${state.selectedArtwork} · ${data.artwork.title || '未定名'}`));

    const info = node('div', 'detail-info');
    info.append(
      node('h2', '', state.selectedArtwork),
      node('p', 'detail-winning-title', data.artwork.title || '暂无获选名字'),
      node('p', 'detail-stats', `${data.artwork.namesCount} 个公开名字 · ${data.artwork.commentsCount} 条公开评论`)
    );
    if (data.selectedNameId !== null) {
      info.append(node('p', 'detail-manual-note', '当前为管理员手动定名；下次访客投票后恢复自动排名。'));
    }

    const actions = node('div', 'detail-head-actions');
    actions.append(button('刷新详情', () => selectArtwork(state.selectedArtwork).catch(report), 'ember-btn-ghost small-btn'));
    if (data.selectedNameId !== null) {
      actions.append(button('恢复按票数选名', () => mutateEntry(`/artworks/${encodeURIComponent(state.selectedArtwork)}/title`, { action: 'auto' }, '已恢复按票数自动选名。'), 'ember-scan-btn small-btn'));
    }
    info.append(actions);
    head.append(thumbBtn, info);
    panel.append(head);

    const grid = node('div', 'content-grid');

    const namesSection = node('section', 'content-section');
    const nHead = node('h3');
    nHead.append(node('span', '', '候选名字'), node('span', 'ember-mono-pill', `${data.names.length} 已加载`));
    namesSection.append(nHead);
    if (!data.names.length) namesSection.append(node('p', 'empty-state', '这幅画还没有名字。'));
    for (const entry of data.names) namesSection.append(renderEntryCard('name', entry));

    const commentsSection = node('section', 'content-section');
    const cHead = node('h3');
    cHead.append(node('span', '', '访客评论'), node('span', 'ember-mono-pill', `${data.comments.length} 已加载`));
    commentsSection.append(cHead);
    if (!data.comments.length) commentsSection.append(node('p', 'empty-state', '这幅画还没有评论。'));
    for (const entry of data.comments) commentsSection.append(renderEntryCard('comment', entry));

    grid.append(namesSection, commentsSection);
    panel.append(grid);

    const nextOffset = data.nextNamesOffset ?? data.nextCommentsOffset;
    if (nextOffset !== null) {
      const moreWrap = node('div', 'view-footer-actions');
      moreWrap.append(button('加载更多内容', () => moreArtworkDetail(nextOffset).catch(report), 'ember-btn-ghost'));
      panel.append(moreWrap);
    }
  }

  function renderEntryCard(kind, entry) {
    const card = node('article', `entry-card${entry.hidden ? ' hidden-entry' : ''}`);
    const header = node('div', 'entry-header');
    header.append(node('span', 'entry-id', `#${entry.id}`));
    if (entry.hidden) header.append(node('span', 'status-badge badge-rose', '已隐藏'));
    if (kind === 'name') {
      header.append(node('span', 'status-badge badge-sky', `${entry.votes} 票`));
      if (entry.votesAdjusted) header.append(node('span', 'status-badge badge-amber', `已调票 · 真实票 ${entry.realVotes}`));
      if (entry.id === state.artworkDetail.selectedNameId) header.append(node('span', 'status-badge badge-emerald', '手动定名'));
    }

    card.append(
      header,
      node('p', 'entry-text', entry.text),
      node('small', 'entry-time', new Date(entry.createdAt).toLocaleString('zh-CN'))
    );

    const actions = node('div', 'entry-actions');
    actions.append(button('编辑', async () => {
      const next = await editValue(kind === 'name' ? '编辑候选名字' : '编辑访客评论', entry.text, kind === 'name' ? 40 : 280);
      if (next !== null && next !== entry.text) {
        mutateEntry(`/entries/${kind}/${entry.id}`, { action: 'edit', text: next }, '内容已更新。');
      }
    }, 'ember-btn-ghost'));

    actions.append(button(entry.hidden ? '恢复显示' : '隐藏', () => {
      mutateEntry(`/entries/${kind}/${entry.id}`, { action: entry.hidden ? 'restore' : 'hide' }, entry.hidden ? '内容已恢复公开。' : '内容已隐藏。');
    }, 'ember-btn-ghost'));

    if (kind === 'name') {
      actions.append(button('设为获选名', () => {
        mutateEntry(`/entries/name/${entry.id}`, { action: 'title' }, '已手动设定获选名字。');
      }, 'ember-btn-ghost'));
      actions.append(button('调整票数', async () => {
        const value = await editValue('设置展示票数', String(entry.votes), 10, 'number');
        if (value !== null && /^\d+$/.test(value)) {
          mutateEntry(`/entries/name/${entry.id}`, { action: 'votes', votes: Number(value) }, '展示票数已更新。');
        }
      }, 'ember-btn-ghost'));
    }

    actions.append(button('永久删除', async () => {
      const ok = await confirmAction(
        '永久删除确认',
        `确定永久删除画作 ${state.selectedArtwork} 的${kind === 'name' ? '名字' : '评论'} #${entry.id}？此操作无法在后台撤销。`
      );
      if (ok) mutateEntry(`/entries/${kind}/${entry.id}`, { action: 'delete' }, '内容已永久删除。');
    }, 'ember-btn-danger'));

    card.append(actions);
    return card;
  }

  async function mutateEntry(path, payload, successMsg) {
    try {
      await request(path, 'POST', payload);
      notice(successMsg);
      await refreshAll();
    } catch (error) {
      report(error);
    }
  }

  /* ==========================================================================
     VIEW: GALLERY IMAGES & ORDERING
     ========================================================================== */
  function renderGalleryGrid() {
    const grid = $('gallery-grid');
    grid.replaceChildren();
    const totalOrig = state.artworks.reduce((sum, a) => sum + (a.sourceBytes || 0), 0);
    const totalPrev = state.artworks.reduce((sum, a) => sum + (a.previewBytes || 0), 0);
    $('gallery-summary-pill').textContent = `共 ${state.artworks.length} 幅 · 原图 ${fmtBytes(totalOrig)} · 预览 ${fmtBytes(totalPrev)}`;
    $('gallery-save-order').hidden = !state.galleryOrderDirty;
    $('gallery-reset-order').hidden = !state.galleryOrderDirty;

    const search = $('gallery-search').value.trim().toLowerCase();
    const byId = new Map(state.artworks.map(a => [a.id, a]));
    const ordered = state.workingOrder.map(id => byId.get(id)).filter(Boolean);

    let shown = 0;
    ordered.forEach((art, idx) => {
      if (search && !`${art.id} ${art.title || ''}`.toLowerCase().includes(search)) return;
      shown++;
      const card = node('article', 'ember-card gallery-card');
      card.draggable = !search;
      card.dataset.artworkId = art.id;

      card.addEventListener('dragstart', () => {
        state.dragSourceId = art.id;
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        state.dragSourceId = null;
        card.classList.remove('dragging');
        grid.querySelectorAll('.drag-target').forEach(el => el.classList.remove('drag-target'));
      });
      card.addEventListener('dragover', e => {
        if (!state.dragSourceId || state.dragSourceId === art.id) return;
        e.preventDefault();
        card.classList.add('drag-target');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-target'));
      card.addEventListener('drop', e => {
        e.preventDefault();
        card.classList.remove('drag-target');
        if (!state.dragSourceId || state.dragSourceId === art.id) return;
        moveGalleryItem(state.dragSourceId, art.id);
      });

      const media = node('div', 'gallery-card-media');
      const img = node('img');
      img.src = artworkPreviewUrl(art);
      img.alt = art.title || art.id;
      img.loading = 'lazy';
      img.addEventListener('click', () => openLightbox(artworkOriginalUrl(art.id), `${art.id} · ${art.title || '未定名'}`));
      media.append(img, node('span', 'gallery-order-pill tabular-nums', `#${idx + 1}`));

      const info = node('div', 'gallery-card-info');
      const top = node('div', 'gallery-card-top');
      top.append(
        node('span', 'gallery-card-id', art.id),
        node('span', 'gallery-card-meta tabular-nums', art.width && art.height ? `${art.width}×${art.height}` : '')
      );
      const titleEl = node('div', `gallery-card-title${art.title ? '' : ' unnamed'}`, art.title || '暂无获选名字');
      const metaText = `${fmtBytes(art.sourceBytes)} · 预览 ${fmtBytes(art.previewBytes)} · ${art.namesCount}名/${art.commentsCount}评`;
      info.append(top, titleEl, node('div', 'gallery-card-meta tabular-nums', metaText));

      const actions = node('div', 'gallery-card-actions');
      const orderBtns = node('div', 'order-btns');
      const upBtn = button('↑', () => stepGalleryOrder(idx, -1), 'ember-btn-ghost small-btn');
      upBtn.title = '前移';
      upBtn.disabled = idx === 0 || Boolean(search);
      const downBtn = button('↓', () => stepGalleryOrder(idx, 1), 'ember-btn-ghost small-btn');
      downBtn.title = '后移';
      downBtn.disabled = idx === ordered.length - 1 || Boolean(search);
      const manageBtn = button('取名/评论', () => {
        switchTab('artworks');
        selectArtwork(art.id).catch(report);
      }, 'ember-chip-btn');
      orderBtns.append(upBtn, downBtn, manageBtn);

      const delBtn = button('删除', async () => {
        const ok = await confirmAction(
          '删除展馆画作',
          `确定从图画展览会永久删除 ${art.id}${art.title ? `（${art.title}）` : ''}？该画作的原图、预览图以及 ${art.namesCount} 个名字和 ${art.commentsCount} 条评论都会被移除。`
        );
        if (!ok) return;
        try {
          await request(`/gallery/${encodeURIComponent(art.id)}/delete`, 'POST', {});
          notice(`已删除画作 ${art.id}。`);
          await refreshAll();
        } catch (error) {
          report(error);
        }
      }, 'ember-btn-danger small-btn');

      actions.append(orderBtns, delBtn);
      card.append(media, info, actions);
      grid.append(card);
    });

    if (!shown) grid.append(node('p', 'empty-state', '没有匹配的展馆画作。'));
  }

  function stepGalleryOrder(index, delta) {
    const next = index + delta;
    if (next < 0 || next >= state.workingOrder.length) return;
    const copy = [...state.workingOrder];
    const [item] = copy.splice(index, 1);
    copy.splice(next, 0, item);
    state.workingOrder = copy;
    state.galleryOrderDirty = true;
    renderGalleryGrid();
  }

  function moveGalleryItem(sourceId, targetId) {
    const copy = [...state.workingOrder];
    const from = copy.indexOf(sourceId);
    const to = copy.indexOf(targetId);
    if (from === -1 || to === -1) return;
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    state.workingOrder = copy;
    state.galleryOrderDirty = true;
    renderGalleryGrid();
  }

  async function handleGalleryUpload(fileList) {
    const files = [...(fileList || [])].filter(Boolean);
    if (!files.length) return;
    const status = $('gallery-upload-status');
    status.hidden = false;
    $('gallery-pick-btn').disabled = true;
    let uploaded = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        status.textContent = `正在上传并生成 WebP 预览 (${i + 1}/${files.length}): ${files[i].name}…`;
        await uploadBinary('/gallery/upload', files[i]);
        uploaded++;
      }
      notice(`成功上传 ${uploaded} 幅画作并生成预览图。`);
      await refreshAll();
    } catch (error) {
      report(error);
      if (uploaded > 0) await refreshAll().catch(() => {});
    } finally {
      $('gallery-pick-btn').disabled = false;
      $('gallery-file-input').value = '';
      status.hidden = true;
      status.textContent = '';
    }
  }

  /* ==========================================================================
     VIEW: PATCH LOGS (Add + Editor)
     ========================================================================== */
  function populateLogMonthFilter() {
    const select = $('log-month-filter');
    const prev = select.value;
    const months = [...new Set(state.logs.map(item => item.date.slice(0, 7)))];
    select.replaceChildren();
    const allOpt = node('option', '', '全部月份');
    allOpt.value = '';
    select.append(allOpt);
    for (const ym of months) {
      const opt = node('option', '', ym.replace('-', ' 年 ') + ' 月');
      opt.value = ym;
      select.append(opt);
    }
    select.value = months.includes(prev) ? prev : '';
  }

  function renderLogsList() {
    $('logs-total-pill').textContent = `共 ${state.logs.length} 篇日志`;
    const target = $('log-list');
    target.replaceChildren();
    const search = $('log-search').value.trim().toLowerCase();
    const monthFilter = $('log-month-filter').value;

    let count = 0;
    for (const entry of state.logs) {
      if (monthFilter && !entry.date.startsWith(monthFilter)) continue;
      if (search && !`${entry.date} ${entry.preview || ''}`.toLowerCase().includes(search)) continue;
      count++;
      const btn = node('button', 'sidebar-row-btn');
      btn.type = 'button';
      if (state.logMode === 'save' && state.loadedLogDate === entry.date) btn.classList.add('active');
      const meta = node('div', 'row-meta');
      meta.append(
        node('span', 'row-title', fmtDateDot(entry.date)),
        node('span', 'row-sub', entry.preview || '(空白日志)'),
        node('span', 'row-caption', `${entry.lines} 行 · ${fmtBytes(entry.bytes)}`)
      );
      btn.append(meta);
      btn.addEventListener('click', () => openLogInEditor(entry.date).catch(report));
      target.append(btn);
    }
    if (!count) target.append(node('p', 'empty-state', '没有匹配的日志。'));
  }

  async function guardUnsavedLog() {
    if (!state.logDirty) return true;
    return confirmAction('放弃未保存更改？', '当前编辑器中有尚未保存的日志内容，切换后将丢失这些改动。');
  }

  async function startNewLog(skipConfirm = false) {
    if (!skipConfirm && !(await guardUnsavedLog())) return;
    const existingDates = new Set(state.logs.map(l => l.date));
    let candidate = todayISO();
    if (existingDates.has(candidate)) {
      const d = new Date();
      for (let i = 1; i <= 30; i++) {
        d.setDate(d.getDate() + 1);
        const iso = d.toISOString().slice(0, 10);
        if (!existingDates.has(iso)) { candidate = iso; break; }
      }
    }
    state.logMode = 'create';
    state.loadedLogDate = null;
    state.loadedLogContent = '';
    $('log-date-input').value = candidate;
    $('log-date-input').disabled = false;
    $('log-textarea').value = '';
    updateEditorUi();
    renderLogsList();
    $('log-textarea').focus();
  }

  async function openLogInEditor(dateStr) {
    if (state.logMode === 'save' && state.loadedLogDate === dateStr) return;
    if (!(await guardUnsavedLog())) return;
    const data = await request(`/logs/${encodeURIComponent(dateStr)}`);
    state.logMode = 'save';
    state.loadedLogDate = data.date;
    state.loadedLogContent = data.content.replace(/\n$/, '');
    $('log-date-input').value = data.date;
    $('log-date-input').disabled = true;
    $('log-textarea').value = state.loadedLogContent;
    updateEditorUi();
    renderLogsList();
  }

  function updateEditorUi() {
    const content = $('log-textarea').value;
    const dateVal = $('log-date-input').value;
    const isCreate = state.logMode === 'create';
    const dirty = isCreate ? content.trim().length > 0 : content !== state.loadedLogContent;
    state.logDirty = dirty;

    const badge = $('log-mode-badge');
    badge.textContent = isCreate ? '新建日志' : `编辑 ${fmtDateDot(state.loadedLogDate)}`;
    badge.className = `status-badge ${isCreate ? 'badge-emerald' : 'badge-amber'}`;

    $('log-rename-btn').hidden = isCreate;
    $('log-delete-btn').hidden = isCreate;
    $('log-revert-btn').hidden = isCreate || !dirty;
    $('log-dirty-flag').hidden = !dirty;

    const normalized = content.replace(/\r\n/g, '\n');
    const lines = normalized ? normalized.split('\n').length : 0;
    $('log-stat-chars').textContent = `${normalized.length} 字符`;
    $('log-stat-lines').textContent = `${lines} 行`;

    $('log-preview-date').textContent = dateVal ? fmtDateDot(dateVal) : '未选择日期';
    $('log-preview-body').textContent = normalized.trimEnd() || '（在此实时预览斑驳日志的阅读排版效果）';
  }

  function setEditorMode(mode) {
    state.editorMode = mode;
    const panes = $('log-editor-panes');
    panes.classList.remove('mode-edit', 'mode-split', 'mode-preview');
    panes.classList.add(`mode-${mode}`);
    document.querySelectorAll('#log-preview-mode .seg-btn').forEach(btn => {
      btn.classList.toggle('seg-active', btn.dataset.editorMode === mode);
    });
  }

  function insertIndentAtLine() {
    const ta = $('log-textarea');
    const start = ta.selectionStart;
    const value = ta.value;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    ta.value = value.slice(0, lineStart) + '        ' + value.slice(lineStart);
    ta.selectionStart = ta.selectionEnd = start + 8;
    ta.focus();
    updateEditorUi();
  }

  function formatAllParagraphIndents() {
    const ta = $('log-textarea');
    const formatted = ta.value
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map(line => (line.trim() ? '        ' + line.trimStart() : ''))
      .join('\n');
    ta.value = formatted;
    updateEditorUi();
    notice('已统一为非空段落添加 8 空格首行缩进。');
  }

  async function saveCurrentLog() {
    const dateVal = $('log-date-input').value.trim();
    const content = $('log-textarea').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) {
      notice('请先选择有效的 YYYY-MM-DD 日期。', true);
      return;
    }
    if (!content.trim()) {
      notice('日志正文不能为空。', true);
      return;
    }
    const saveBtn = $('log-save-btn');
    saveBtn.disabled = true;
    try {
      const mode = state.logMode;
      const result = await request('/logs', 'POST', { date: dateVal, content, mode });
      state.logMode = 'save';
      state.loadedLogDate = result.date;
      state.loadedLogContent = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
      $('log-date-input').disabled = true;
      state.logDirty = false;
      notice(mode === 'create' ? `已创建日志 ${fmtDateDot(result.date)} 并更新索引。` : `已保存日志 ${fmtDateDot(result.date)}。`);
      await refreshAll();
      updateEditorUi();
      renderLogsList();
    } catch (error) {
      report(error);
    } finally {
      saveBtn.disabled = false;
    }
  }

  /* ==========================================================================
     VIEW: AUDIT LOG & ADMIN USERS
     ========================================================================== */
  async function loadAudit(more) {
    const offset = more ? state.auditOffset : 0;
    const data = await request(`/audit?offset=${offset}`);
    const target = $('audit-list');
    if (!more) target.replaceChildren();
    if (!more && !data.entries.length) {
      target.append(node('p', 'empty-state', '暂无操作记录。'));
    }
    for (const entry of data.entries) {
      const row = node('div', 'audit-row');
      const desc = node('div', 'audit-desc');
      const label = ACTION_LABELS[entry.action] || entry.action;
      desc.append(node('span', 'status-badge badge-sky', label));
      const detailParts = [entry.artwork, entry.kind, entry.targetId ? `#${entry.targetId}` : ''].filter(Boolean).join(' · ');
      if (detailParts) desc.append(node('span', '', detailParts));
      if (Object.keys(entry.details || {}).length) {
        desc.append(node('code', 'audit-code', JSON.stringify(entry.details)));
      }
      row.append(
        node('time', 'audit-time tabular-nums', new Date(entry.createdAt).toLocaleString('zh-CN')),
        node('span', 'audit-actor', entry.actor),
        desc
      );
      target.append(row);
    }
    state.auditOffset = data.nextOffset;
    $('audit-more').hidden = data.nextOffset === null;
  }

  /* ==========================================================================
     VIEW: ACCESS IP LOGS
     ========================================================================== */
  async function loadAccessLogs(more) {
    const offset = more ? state.accessOffset : 0;
    const q = $('access-search').value.trim();
    const params = new URLSearchParams({
      offset: String(offset),
      kind: state.accessKind,
      q,
    });
    const data = await request(`/access-logs?${params.toString()}`);
    if (more) {
      state.accessEntries.push(...data.entries);
    } else {
      state.accessEntries = data.entries;
    }
    state.accessStats = data.stats;
    state.accessOffset = data.nextOffset;
    $('access-more').hidden = data.nextOffset === null;
    $('nav-count-access').textContent = String(data.stats?.total ?? state.accessEntries.length);
    renderAccessView();
  }

  function renderAccessView() {
    const kpiGrid = $('access-kpi-grid');
    kpiGrid.replaceChildren();
    const stats = state.accessStats || { total: 0, uniqueIps: 0, todayCount: 0, todayUniqueIps: 0, topIps: [] };
    const kpis = [
      { label: '累计访问记录', val: `${stats.total} 条`, sub: '全站页面 · 展馆 API · 后台登录', dot: 'dot-sky' },
      { label: '独立访客 IP', val: `${stats.uniqueIps} 个`, sub: '历史去重独立来源', dot: 'dot-amber' },
      { label: '今日访问 / 独立 IP', val: `${stats.todayCount} / ${stats.todayUniqueIps}`, sub: '本日新增访问与独立 IP', dot: 'dot-emerald' },
    ];
    for (const k of kpis) {
      const card = node('div', 'ember-card access-kpi-card');
      const top = node('div', 'metric-delta-row');
      top.append(node('span', `ember-dot ${k.dot}`), node('span', 'metric-label', k.label));
      card.append(top, node('div', 'access-kpi-val tabular-nums', k.val), node('div', 'access-kpi-sub', k.sub));
      kpiGrid.append(card);
    }

    const topWrap = $('access-top-ips');
    topWrap.replaceChildren();
    const currentQ = $('access-search').value.trim();
    if (stats.topIps && stats.topIps.length) {
      topWrap.hidden = false;
      topWrap.append(node('span', 'top-ips-label', '高频 IP 快捷筛选：'));
      for (const item of stats.topIps) {
        const chip = node('button', `ip-chip${currentQ === item.ip ? ' active' : ''}`);
        chip.type = 'button';
        chip.append(node('span', '', item.ip), node('span', 'ember-mono-pill', `${item.count}次`));
        chip.addEventListener('click', () => {
          $('access-search').value = currentQ === item.ip ? '' : item.ip;
          loadAccessLogs(false).catch(report);
        });
        topWrap.append(chip);
      }
    } else {
      topWrap.hidden = true;
    }

    const target = $('access-list');
    target.replaceChildren();
    if (!state.accessEntries.length) {
      target.append(node('p', 'empty-state', '暂无匹配的访问 IP 记录。'));
      return;
    }

    for (const entry of state.accessEntries) {
      const row = node('div', 'access-row');

      const kindLabel = entry.kind === 'page' ? '页面' : entry.kind === 'api' ? '展馆' : '后台';
      const badgeCls = entry.action === 'admin_login_fail'
        ? 'badge-rose'
        : entry.kind === 'page'
          ? 'badge-sky'
          : entry.kind === 'api'
            ? 'badge-emerald'
            : 'badge-amber';

      const ipBtn = node('button', 'access-ip-btn', entry.ip);
      ipBtn.type = 'button';
      ipBtn.title = '点击按此 IP 筛选';
      ipBtn.addEventListener('click', () => {
        $('access-search').value = $('access-search').value.trim() === entry.ip ? '' : entry.ip;
        loadAccessLogs(false).catch(report);
      });

      const actionLabel = ACCESS_ACTION_LABELS[entry.action] || entry.action;
      const meta = node('div', 'access-meta');
      const detailParts = [actionLabel, entry.actor ? `账号:${entry.actor}` : '', entry.detail].filter(Boolean).join(' · ');
      meta.append(
        node('span', 'access-detail', detailParts),
        node('span', 'access-ua', entry.userAgent || '-')
      );

      row.append(
        node('time', 'audit-time tabular-nums', new Date(entry.createdAt).toLocaleString('zh-CN')),
        node('span', `status-badge ${badgeCls}`, kindLabel),
        ipBtn,
        node('span', 'access-path', entry.path),
        meta
      );
      target.append(row);
    }
  }

  function exportAccessCsv() {
    if (!state.accessEntries.length) {
      notice('当前列表没有可导出的访问记录。', true);
      return;
    }
    const esc = val => {
      const s = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ['ID', '时间', '类型', '动作', 'IP', '路径', '账号', '详情', 'UserAgent'].map(esc).join(',');
    const lines = state.accessEntries.map(e => [
      e.id,
      new Date(e.createdAt).toLocaleString('zh-CN'),
      e.kind,
      e.action,
      e.ip,
      e.path,
      e.actor,
      e.detail,
      e.userAgent,
    ].map(esc).join(','));
    const csv = '\uFEFF' + [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `eytle-access-logs-${todayISO()}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notice(`已导出 ${state.accessEntries.length} 条访问 IP 记录。`);
  }

  async function loadUsers() {
    const data = await request('/users');
    const target = $('user-list');
    target.replaceChildren();
    for (const user of data.users) {
      const row = node('div', 'user-row');
      const ident = node('div', 'user-identity');
      ident.append(
        node('span', `ember-dot ${user.active ? 'dot-emerald' : 'dot-rose'}`),
        node('strong', '', user.username),
        node('span', `status-badge ${user.role === 'owner' ? 'badge-amber' : 'badge-sky'}`, user.role === 'owner' ? '所有者' : '管理员'),
        node('span', `status-badge ${user.active ? 'badge-emerald' : 'badge-rose'}`, user.active ? '启用中' : '已停用')
      );
      row.append(ident);

      if (user.role === 'admin') {
        const controls = node('div', 'user-controls');
        controls.append(button(user.active ? '停用' : '启用', async () => {
          const ok = await confirmAction(`${user.active ? '停用' : '启用'}管理员`, `确定${user.active ? '停用' : '启用'}账号 ${user.username}？`);
          if (!ok) return;
          try {
            await request(`/users/${user.id}`, 'POST', { action: user.active ? 'disable' : 'enable' });
            notice('管理员账号状态已更新。');
            await loadUsers();
          } catch (error) { report(error); }
        }, 'ember-btn-ghost small-btn'));

        const form = node('form', 'user-reset-form');
        const input = node('input', 'ember-recessed');
        input.type = 'password';
        input.minLength = 12;
        input.required = true;
        input.autocomplete = 'new-password';
        input.placeholder = '输入新密码（≥12位）';
        const submit = node('button', 'ember-scan-btn small-btn', '重置密码');
        submit.type = 'submit';
        form.append(input, submit);
        form.addEventListener('submit', async event => {
          event.preventDefault();
          try {
            await request(`/users/${user.id}`, 'POST', { action: 'password', password: input.value });
            input.value = '';
            notice(`已重置 ${user.username} 的密码，旧会话已全部失效。`);
          } catch (error) { report(error); }
        });
        controls.append(form);
        row.append(controls);
      }
      target.append(row);
    }
  }

  /* ==========================================================================
     MODALS & COMMAND PALETTE
     ========================================================================== */
  function editValue(title, value, limit, type = 'text') {
    return new Promise(resolve => {
      const dialog = $('edit-dialog');
      $('edit-heading').textContent = title;
      const label = $('edit-label');
      label.replaceChildren(node('span', '', type === 'number' ? '展示票数' : type === 'date' ? '新日期 (YYYY-MM-DD)' : '内容'));
      const input = node(type === 'text' && limit > 40 ? 'textarea' : 'input', 'ember-recessed field-input');
      if (input.tagName === 'INPUT') input.type = type;
      if (limit) input.maxLength = limit;
      input.required = true;
      if (type === 'number') { input.min = '0'; input.max = '1000000000'; }
      input.value = value;
      label.append(input);
      const form = $('edit-form');
      const cancel = $('edit-cancel');
      let result = null;
      const onSubmit = event => { event.preventDefault(); result = input.value; dialog.close(); };
      const onCancel = () => dialog.close();
      const onClose = () => {
        form.removeEventListener('submit', onSubmit);
        cancel.removeEventListener('click', onCancel);
        dialog.removeEventListener('close', onClose);
        resolve(result);
      };
      form.addEventListener('submit', onSubmit);
      cancel.addEventListener('click', onCancel);
      dialog.addEventListener('close', onClose);
      dialog.showModal();
      input.focus();
    });
  }

  function confirmAction(heading, message) {
    return new Promise(resolve => {
      const dialog = $('confirm-dialog');
      $('confirm-heading').textContent = heading;
      $('confirm-message').textContent = message;
      let confirmed = false;
      const onOk = () => { confirmed = true; dialog.close(); };
      const onCancel = () => dialog.close();
      const onClose = () => {
        $('confirm-ok').removeEventListener('click', onOk);
        $('confirm-cancel').removeEventListener('click', onCancel);
        dialog.removeEventListener('close', onClose);
        resolve(confirmed);
      };
      $('confirm-ok').addEventListener('click', onOk);
      $('confirm-cancel').addEventListener('click', onCancel);
      dialog.addEventListener('close', onClose);
      dialog.showModal();
    });
  }

  function openLightbox(src, title) {
    $('lightbox-title').textContent = title || '';
    $('lightbox-img').src = src;
    $('lightbox-img').alt = title || '';
    $('lightbox-dialog').showModal();
  }

  function buildCommands() {
    const cmds = [
      { label: '前往 概览仪表盘', hint: '导航', dot: 'dot-amber', action: () => switchTab('overview') },
      { label: '前往 取名与评论管理', hint: `${state.artworks.length} 幅画`, dot: 'dot-emerald', action: () => switchTab('artworks') },
      { label: '前往 展馆图片与排序', hint: '上传/排序', dot: 'dot-sky', action: () => switchTab('gallery') },
      { label: '前往 斑驳日志编辑器', hint: `${state.logs.length} 篇`, dot: 'dot-rose', action: () => switchTab('logs') },
      { label: '新建一篇斑驳日志', hint: '快捷操作', dot: 'dot-emerald', action: () => { switchTab('logs'); startNewLog(); } },
      { label: '前往 操作记录', hint: '审计', dot: 'dot-violet', action: () => switchTab('audit') },
      { label: '前往 访问 IP 记录', hint: `${state.overview?.access?.total ?? 0} 条`, dot: 'dot-sky', action: () => switchTab('access') },
    ];
    if (state.role === 'owner') {
      cmds.push({ label: '前往 管理员账号', hint: '权限', dot: 'dot-amber', action: () => switchTab('users') });
    }
    for (const art of state.artworks) {
      cmds.push({
        label: `画作 ${art.id}${art.title ? ` · ${art.title}` : ''}`,
        hint: `${art.namesCount}名 / ${art.commentsCount}评`,
        dot: art.title ? 'dot-emerald' : 'dot-amber',
        action: () => { switchTab('artworks'); selectArtwork(art.id).catch(report); },
      });
    }
    for (const log of state.logs) {
      cmds.push({
        label: `日志 ${fmtDateDot(log.date)}${log.preview ? ` · ${log.preview}` : ''}`,
        hint: `${log.lines} 行`,
        dot: 'dot-sky',
        action: () => { switchTab('logs'); openLogInEditor(log.date).catch(report); },
      });
    }
    return cmds;
  }

  function openCommandPalette() {
    if ($('app-view').hidden) return;
    state.cmdOpen = true;
    state.cmdActiveIndex = 0;
    $('cmd-modal').hidden = false;
    $('cmd-input').value = '';
    renderCommandResults('');
    setTimeout(() => $('cmd-input').focus(), 10);
  }

  function closeCommandPalette() {
    state.cmdOpen = false;
    $('cmd-modal').hidden = true;
  }

  function renderCommandResults(query) {
    const q = query.trim().toLowerCase();
    const all = buildCommands();
    state.cmdFiltered = all.filter(c => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)).slice(0, 30);
    if (state.cmdActiveIndex >= state.cmdFiltered.length) state.cmdActiveIndex = 0;

    const list = $('cmd-results');
    list.replaceChildren();
    if (!state.cmdFiltered.length) {
      list.append(node('p', 'empty-state', '没有匹配的命令或条目。'));
      return;
    }
    state.cmdFiltered.forEach((cmd, idx) => {
      const row = node('button', `cmd-row${idx === state.cmdActiveIndex ? ' cmd-active' : ''}`);
      row.type = 'button';
      const left = node('span', 'cmd-row-left');
      left.append(node('span', `ember-dot ${cmd.dot}`), node('span', '', cmd.label));
      row.append(left, node('span', 'cmd-row-hint', cmd.hint));
      row.addEventListener('mouseenter', () => { state.cmdActiveIndex = idx; updateCmdHighlight(); });
      row.addEventListener('click', () => executeCommand(idx));
      list.append(row);
    });
  }

  function updateCmdHighlight() {
    $('cmd-results').querySelectorAll('.cmd-row').forEach((row, idx) => {
      row.classList.toggle('cmd-active', idx === state.cmdActiveIndex);
    });
  }

  function executeCommand(idx) {
    const cmd = state.cmdFiltered[idx];
    if (!cmd) return;
    closeCommandPalette();
    cmd.action();
  }

  function toggleSidebarCollapse() {
    if (window.innerWidth < 1024) {
      toggleMobileSidebar(false);
      return;
    }
    state.sidebarCollapsed = !state.sidebarCollapsed;
    $('desktop-sidebar').classList.toggle('collapsed', state.sidebarCollapsed);
  }

  function toggleMobileSidebar(open) {
    $('desktop-sidebar').classList.toggle('mobile-open', open);
    $('mobile-backdrop').hidden = !open;
  }

  /* ==========================================================================
     EVENT WIRING
     ========================================================================== */
  $('login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = $('login-submit');
    submit.disabled = true;
    $('login-error').hidden = true;
    try {
      const session = await request('/login', 'POST', {
        username: form.elements.username.value,
        password: form.elements.password.value,
      });
      form.elements.password.value = '';
      notice('登录成功。');
      await showApp(session);
    } catch (error) {
      $('login-error').textContent = error.message || '账号或密码错误。';
      $('login-error').hidden = false;
    } finally {
      submit.disabled = false;
    }
  });

  $('logout').addEventListener('click', async () => {
    try { await request('/logout', 'POST', {}); } catch (error) { report(error); }
    showLogin();
    notice('已退出登录。');
  });

  $('brand-home-btn').addEventListener('click', () => switchTab('overview'));
  $('sidebar-toggle-btn').addEventListener('click', toggleSidebarCollapse);
  $('mobile-menu-btn').addEventListener('click', () => toggleMobileSidebar(true));
  $('mobile-backdrop').addEventListener('click', () => toggleMobileSidebar(false));
  $('open-cmd-btn').addEventListener('click', openCommandPalette);
  $('cmd-modal').addEventListener('click', e => { if (e.target === $('cmd-modal')) closeCommandPalette(); });
  $('cmd-input').addEventListener('input', e => { state.cmdActiveIndex = 0; renderCommandResults(e.target.value); });

  document.querySelectorAll('.nav-item[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Artworks view events
  $('artwork-search').addEventListener('input', renderArtworksList);
  document.querySelectorAll('#artwork-filter-bar .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.artworkFilter = btn.dataset.artFilter;
      document.querySelectorAll('#artwork-filter-bar .seg-btn').forEach(b => b.classList.toggle('seg-active', b === btn));
      renderArtworksList();
    });
  });

  // Gallery manager events
  $('gallery-search').addEventListener('input', renderGalleryGrid);
  $('gallery-pick-btn').addEventListener('click', () => $('gallery-file-input').click());
  $('gallery-file-input').addEventListener('change', e => handleGalleryUpload(e.target.files));
  const dropzone = $('gallery-dropzone');
  dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('drag-over'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
  dropzone.addEventListener('drop', e => {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    handleGalleryUpload(e.dataTransfer?.files);
  });
  $('gallery-reset-order').addEventListener('click', () => {
    state.workingOrder = state.artworks.map(a => a.id);
    state.galleryOrderDirty = false;
    renderGalleryGrid();
  });
  $('gallery-save-order').addEventListener('click', async () => {
    try {
      await request('/gallery/reorder', 'POST', { order: state.workingOrder });
      notice('展馆画作排列顺序已保存。');
      await refreshAll();
    } catch (error) { report(error); }
  });

  // Patch Log editor events
  $('log-search').addEventListener('input', renderLogsList);
  $('log-month-filter').addEventListener('change', renderLogsList);
  $('log-new-btn').addEventListener('click', () => startNewLog(false).catch(report));
  $('log-textarea').addEventListener('input', updateEditorUi);
  $('log-date-input').addEventListener('input', updateEditorUi);
  $('log-textarea').addEventListener('keydown', e => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      ta.value = ta.value.slice(0, start) + '    ' + ta.value.slice(end);
      ta.selectionStart = ta.selectionEnd = start + 4;
      updateEditorUi();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrentLog();
    }
  });
  document.querySelectorAll('#log-preview-mode .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => setEditorMode(btn.dataset.editorMode));
  });
  $('log-indent-btn').addEventListener('click', insertIndentAtLine);
  $('log-format-btn').addEventListener('click', formatAllParagraphIndents);
  $('log-revert-btn').addEventListener('click', () => {
    if (state.logMode === 'save') {
      $('log-textarea').value = state.loadedLogContent;
      updateEditorUi();
      notice('已还原为当前存档内容。');
    }
  });
  $('log-save-btn').addEventListener('click', saveCurrentLog);
  $('log-rename-btn').addEventListener('click', async () => {
    if (state.logMode !== 'save' || !state.loadedLogDate) return;
    const nextDate = await editValue('变更日志日期', state.loadedLogDate, 10, 'date');
    if (!nextDate || nextDate === state.loadedLogDate) return;
    try {
      await request(`/logs/${encodeURIComponent(state.loadedLogDate)}/rename`, 'POST', { newDate: nextDate });
      state.loadedLogDate = nextDate;
      $('log-date-input').value = nextDate;
      notice(`日志日期已变更为 ${fmtDateDot(nextDate)}。`);
      await refreshAll();
      updateEditorUi();
      renderLogsList();
    } catch (error) { report(error); }
  });
  $('log-delete-btn').addEventListener('click', async () => {
    if (state.logMode !== 'save' || !state.loadedLogDate) return;
    const targetDate = state.loadedLogDate;
    const ok = await confirmAction('删除斑驳日志', `确定永久删除 ${fmtDateDot(targetDate)} 的日志？删除后将从索引中移除，无法在后台撤销。`);
    if (!ok) return;
    try {
      await request(`/logs/${encodeURIComponent(targetDate)}/delete`, 'POST', {});
      notice(`已删除日志 ${fmtDateDot(targetDate)}。`);
      state.logDirty = false;
      await refreshAll();
      await startNewLog(true);
    } catch (error) { report(error); }
  });

  // Audit & Users events
  $('audit-refresh').addEventListener('click', () => loadAudit(false).catch(report));
  $('audit-more').addEventListener('click', () => loadAudit(true).catch(report));
  $('access-refresh').addEventListener('click', () => loadAccessLogs(false).catch(report));
  $('access-more').addEventListener('click', () => loadAccessLogs(true).catch(report));
  $('access-export').addEventListener('click', exportAccessCsv);
  document.querySelectorAll('#access-kind-bar .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.accessKind = btn.dataset.accessKind;
      document.querySelectorAll('#access-kind-bar .seg-btn').forEach(b => b.classList.toggle('seg-active', b === btn));
      loadAccessLogs(false).catch(report);
    });
  });
  $('access-search').addEventListener('input', () => {
    clearTimeout(state.accessSearchTimer);
    state.accessSearchTimer = setTimeout(() => loadAccessLogs(false).catch(report), 220);
  });
  $('create-user').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      await request('/users', 'POST', {
        username: form.elements.username.value,
        password: form.elements.password.value,
      });
      form.reset();
      notice('管理员账号已创建。');
      await loadUsers();
    } catch (error) { report(error); }
  });

  // Lightbox close
  $('lightbox-close').addEventListener('click', () => $('lightbox-dialog').close());
  $('lightbox-dialog').addEventListener('click', e => {
    if (e.target === $('lightbox-dialog')) $('lightbox-dialog').close();
  });

  // Global keyboard shortcuts (Ctrl+K / Cmd+K)
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      state.cmdOpen ? closeCommandPalette() : openCommandPalette();
      return;
    }
    if (!state.cmdOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (state.cmdFiltered.length) {
        state.cmdActiveIndex = (state.cmdActiveIndex + 1) % state.cmdFiltered.length;
        updateCmdHighlight();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (state.cmdFiltered.length) {
        state.cmdActiveIndex = (state.cmdActiveIndex - 1 + state.cmdFiltered.length) % state.cmdFiltered.length;
        updateCmdHighlight();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeCommand(state.cmdActiveIndex);
    }
  });

  // Boot
  request('/session').then(showApp).catch(() => showLogin());
})();
