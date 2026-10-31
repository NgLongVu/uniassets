'use strict';
(() => {
  const icons = {
    grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    box:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5"/>',
    building:'<rect x="4" y="3" width="16" height="19" rx="2"/><path d="M9 22v-5h6v5M8 7h2m4 0h2M8 11h2m4 0h2"/>',
    transfer:'<path d="M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4"/>',
    tool:'<path d="m14 6 4 4 3-3a7 7 0 0 1-9 9l-6 6-4-4 6-6a7 7 0 0 1 9-9l-3 3Z"/>',
    check:'<rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m8 13 3 3 5-6"/>',
    chart:'<path d="M4 3v18h17M8 17v-5m5 5V7m5 10V4"/>',
    users:'<circle cx="9" cy="8" r="4"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M17 4a4 4 0 0 1 0 8m2 4a5 5 0 0 1 3 5"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    edit:'<path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14v6Z"/>',
    trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
    monitor:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/>',
    projector:'<rect x="2" y="6" width="20" height="13" rx="3"/><circle cx="16" cy="12" r="3"/><path d="M5 10h3m-3 4h3M6 19v2m12-2v2"/>',
    wind:'<path d="M3 8h12a3 3 0 1 0-3-3M2 12h17a3 3 0 1 1-3 3M4 16h5a3 3 0 1 1-3 3"/>',
    chair:'<path d="M6 3h12v10H6zM4 13h16v4H4zM6 17v5m12-5v5"/>',
    printer:'<path d="M6 8V2h12v6M6 17H3V8h18v9h-3M6 14h12v8H6zM17 11h1"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    status:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'
  };

  const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.box}</svg>`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = n => new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(Number(n)||0);
  const today = () => new Date().toLocaleDateString('vi-VN');
  const statuses = {good:'Hoạt động tốt',broken:'Hỏng',repair:'Đang sửa chữa',stopped:'Ngừng sử dụng'};
  const ticketStatuses = {new:'Mới gửi',received:'Đã tiếp nhận',progress:'Đang xử lý',waiting:'Chờ xác nhận',done:'Hoàn tất',rejected:'Từ chối'};
  const roleNames = {manager:'Cán bộ quản lý toàn trường',faculty:'Trưởng khoa',department:'Cán bộ bộ môn',inventory:'Người kiểm kê khoa',lecturer:'Giảng viên',technician:'Nhân viên kỹ thuật',admin:'Quản trị viên'};
  const roleAvatars = {manager:'QL',faculty:'TK',department:'BM',inventory:'KK',lecturer:'GV',technician:'KT',admin:'QT'};

  // State
  let currentUser = null;
  let setupRequired=false;
  let userPerms = new Set();
  let userRoles = [];
  let primaryRole = 'lecturer';
  let allowedUnits = new Set();

  let units = [];
  let rooms = [];
  let assets = [];
  let transfers = [];
  let tickets = [];
  let inventories = [];
  let users = [];
  let summary = null;
  let dataState = 'loading';
  let loadVersion = 0;
  const databaseError = 'Không thể tải dữ liệu từ cơ sở dữ liệu';
  let dataErrorHint = '';

  let route = 'overview';
  let scopeUnit = 'TRUONG';
  let unitFilter = '';
  let roomFilter = '';
  let statusFilter = '';
  let search = '';
  let page = 1;
  let submitHandler = null;
  let toastTimer;

  const $ = selector => document.querySelector(selector);

  // API Client
  async function api(path, options = {}) {
    const requestVersion = loadVersion;
    try {
    const res = await fetch(path, {
      ...options,
      cache: 'no-store',
      signal: options.signal || AbortSignal.timeout(15000),
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      credentials: 'include'
    });

    if (res.status === 401) {
      if(requestVersion !== loadVersion) throw new Error('Phiên tải dữ liệu đã được thay thế.');
      currentUser = null;
      userPerms.clear();
      dataState = 'auth';
      render();
      showLoginDialog();
      throw new Error('Chưa đăng nhập hoặc phiên làm việc đã hết hạn.');
    }

    const contentType = res.headers.get('content-type') || '';
    if(res.ok && path.startsWith('/api/reports/export-') && new URL(path,location.origin).searchParams.get('format')==='xlsx'){
      if(!contentType.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))throw new Error(databaseError);
      const binary=await res.arrayBuffer(),signature=new Uint8Array(binary,0,Math.min(binary.byteLength,4));
      if(signature.length!==4 || signature[0]!==0x50 || signature[1]!==0x4b || signature[2]!==3 || signature[3]!==4)throw new Error(databaseError);
      return binary;
    }
    let data;
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      data = await res.text();
    }

    if (!res.ok) {
      if(data?.code === 'ATTACHMENT_STORAGE_ERROR')throw new Error(data.error);
      if(res.status >= 500) {
        if(requestVersion === loadVersion) dataErrorHint = data?.code === 'SSMS_DISCONNECTED'
          ? 'SSMS đã ngắt kết nối. Hãy Connect lại trong SSMS rồi bấm Thử lại.'
          : data?.code === 'SSMS_MONITOR_UNAVAILABLE' ? 'Không thể kiểm tra SSMS. Kiểm tra PowerShell 7 và chạy backend cùng phiên Windows, cùng mức quyền với SSMS.' : '';
        throw new Error(databaseError);
      }
      const msg = data?.error || 'Yêu cầu không thành công.';
      if (res.status === 403) {
        toast('Bạn không có quyền thực hiện hành động này.');
      }
      throw new Error(msg);
    }
    if(path.startsWith('/api/reports/export-')) {
      if(!contentType.includes('text/csv') || typeof data !== 'string' || !data.trim()) throw new Error(databaseError);
      const firstColumn = path.startsWith('/api/reports/export-tickets') ? '"Mã yêu cầu"' : '"Mã thiết bị"';
      if(!data.replace(/^\uFEFF/,'').startsWith(firstColumn)) throw new Error(databaseError);
    } else {
      if(!contentType.includes('application/json') || data === null || typeof data !== 'object') throw new Error(databaseError);
      validatePayload(path, data, options.method || 'GET');
    }
    return data;
    } catch(error) {
      if(options.signal?.aborted && options.signal.reason === 'dialog-closed')throw error;
      if(error instanceof TypeError || error instanceof SyntaxError || ['AbortError','TimeoutError'].includes(error.name) || error.message === databaseError) {
        if(requestVersion !== loadVersion) throw new Error(databaseError);
        dataState = 'error';
        if(error.message !== databaseError) dataErrorHint = '';
        clearBusinessData();
        if($('#form-dialog').open) closeModal();
        closeLoginDialog();
        render();
        throw new Error(databaseError);
      }
      throw error;
    }
  }

  function clearBusinessData() {
    units = [];rooms = [];assets = [];transfers = [];
    tickets = [];inventories = [];users = [];summary = null;
  }

  function validatePayload(path, data, method) {
    const pathname = path.split('?')[0];
    const invalid = () => { throw new Error(databaseError); };
    const fields = {
      '/api/units': ['id', 'name'], '/api/rooms': ['id', 'name'],
      '/api/assets': ['id', 'name', 'unitId', 'status'],
      '/api/transfers': ['id', 'asset', 'status'], '/api/tickets': ['id', 'status'],
      '/api/inventories': ['id', 'name'], '/api/users': ['id']
    };
    if(fields[pathname] && method === 'GET' && !Array.isArray(data)) invalid();
    if(pathname.startsWith('/api/assets/by-room/') && (!Array.isArray(data) || !data.every(row => row && typeof row.id === 'string' && typeof row.name === 'string'))) invalid();
    if(method !== 'GET' && Array.isArray(data)) invalid();
    if(fields[pathname] && Array.isArray(data)) {
      if(!data.every(row => row && fields[pathname].every(key => typeof row[key] === 'string') &&
        (pathname !== '/api/inventories' || Array.isArray(row.items)))) invalid();
    }
    if(pathname === '/api/auth/status' && (data.databaseConnected !== true || data.databaseProvider !== 'sqlserver' || typeof data.setupRequired !== 'boolean')) invalid();
    if(pathname === '/api/auth/me' && (!data.user?.id || !Array.isArray(data.permissions) || !Array.isArray(data.roles) || (data.allowedUnits !== '*' && !Array.isArray(data.allowedUnits)))) invalid();
    if(pathname === '/api/reports/summary') {
      if(!['totalAssets','good','repair','broken','stopped','totalPrice','totalRepairCost','distinctUnits','distinctRooms'].every(key => Number.isFinite(data[key]) && data[key] >= 0) || !data.categories || Array.isArray(data.categories) || typeof data.categories !== 'object' || !Object.values(data.categories).every(n => Number.isFinite(n) && n >= 0)) invalid();
    }
  }

  function assetQuery() {
    const params = new URLSearchParams();
    if(search) params.set('search',search);
    if(unitFilter) params.set('unitFilter',unitFilter);
    if(roomFilter) params.set('roomFilter',roomFilter);
    if(statusFilter) params.set('statusFilter',statusFilter);
    return params;
  }

  function hasPerm(code) {
    return userPerms.has(code);
  }

  function toast(message) {
    clearTimeout(toastTimer);
    const t = $('#toast');
    if (!t) return;
    t.textContent = message;
    t.classList.add('visible');
    toastTimer = setTimeout(() => t.classList.remove('visible'), 4000);
  }

  function showLoginDialog(errorMsg = '') {
    const dialog = $('#login-dialog');
    const errP = $('#login-error');
    if (errP) errP.textContent = errorMsg;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  function closeLoginDialog() {
    const dialog = $('#login-dialog');
    if (dialog && dialog.open) {
      dialog.close();
    }
  }

  function openModal(title, body, onSubmit, submitText = 'Lưu thay đổi') {
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = body;
    $('#form-error').textContent = '';
    $('#modal-submit').textContent = submitText;
    $('#modal-submit').hidden = !onSubmit;
    submitHandler = onSubmit;
    $('#form-dialog').showModal();
  }

  function closeModal() {
    $('#attachment-viewer')?.close();
    $('#attachment-camera')?.close();
    $('#form-dialog').close();
    submitHandler = null;
  }

  function confirmAction(title, copy, callback, danger = false) {
    openModal(title, `<p class="confirm-copy">${esc(copy)}</p>`, callback, danger ? 'Xác nhận xóa' : 'Xác nhận');
    $('#modal-submit').className = `button ${danger ? 'danger' : 'primary'}`;
  }

  $('#form-dialog')?.addEventListener('close', () => {
    $('#modal-submit').className = 'button primary';
  });

  // UI Helpers
  const badge = (value, labels = statuses) => `<span class="badge ${esc(value)}">${esc(labels[value] || value)}</span>`;
  const option = (v, label, current = '') => `<option value="${esc(v)}" ${String(v) === String(current) ? 'selected' : ''}>${esc(label)}</option>`;
  const choices = (items, current) => Object.entries(items).map(([v, label]) => option(v, label, current)).join('');
  const iconFor = category => ({'Máy chiếu':'projector','Máy tính':'monitor','Điều hòa':'wind','Bàn ghế':'chair','Máy in':'printer'}[category] || 'box');
  const button = (label, action, icon = 'plus', type = 'primary', id = '') => `<button class="button ${type}" data-action="${action}" ${id ? `data-id="${esc(id)}"` : ''}>${svg(icon)}${label}</button>`;
  const actionIcon = (label, action, id, icon, extra = '') => `<button class="icon-button row-control ${extra}" title="${label}" aria-label="${label}" data-action="${action}" data-id="${esc(id)}">${svg(icon)}<span>${({edit:'Sửa',trash:'Xóa',eye:'Chi tiết',status:'Trạng thái'})[icon]||label}</span></button>`;
  const field = (label, name, value = '', type = 'text', extra = '') => `<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const selectField = (label, name, options, extra = '') => `<label class="field">${label}<select name="${name}" ${extra}>${options}</select></label>`;
  const textarea = (label, name, value = '', required = false) => `<label class="field full">${label}<textarea name="${name}" maxlength="2000" ${required ? 'required' : ''}>${esc(value)}</textarea></label>`;

  function unitName(id) {
    return units.find(u => u.id === id)?.name || id || 'Chưa xác định';
  }

  function unitOptions(current) {
    return units.map(u => option(u.id, (u.parentId || u.parent_id ? unitName(u.parentId || u.parent_id) + ' / ' : '') + u.name, current)).join('');
  }

  function roomOptions(current) {
    return option('', 'Chưa bàn giao', current) + rooms.map(r => option(r.id, r.id + ' · ' + r.name, current)).join('');
  }

  const navItems = [
    ['overview', 'Tổng quan', 'grid', () => hasPerm('assets.read') || hasPerm('reports.read')],
    ['assets', 'Thiết bị & tài sản', 'box', () => hasPerm('assets.read')],
    ['units', 'Cơ cấu đơn vị', 'building', () => hasPerm('units.read')],
    ['rooms', 'Phòng & địa điểm', 'building', () => hasPerm('rooms.read')],
    ['transfers', 'Bàn giao & điều chuyển', 'transfer', () => hasPerm('transfers.read')],
    ['tickets', 'Báo hỏng & sửa chữa', 'tool', () => hasPerm('tickets.read')],
    ['inventory', 'Kiểm kê tài sản', 'check', () => hasPerm('inventories.read')],
    ['reports', 'Thống kê & báo cáo', 'chart', () => hasPerm('reports.read')],
    ['users', 'Tài khoản', 'users', () => hasPerm('users.read')]
  ];

  function allowedRoutes() {
    return navItems.filter(item => item[3]()).map(item => item[0]);
  }

  function renderNav() {
    $('#database-status').textContent = dataState === 'ready' ? 'Đã tải dữ liệu từ cơ sở dữ liệu' : dataState === 'loading' ? 'Đang tải dữ liệu' : dataState === 'error' ? 'Không thể tải dữ liệu' : 'Chưa đăng nhập';
    const valid = allowedRoutes();
    $('#navigation').innerHTML = navItems
      .filter(n => valid.includes(n[0]))
      .map(([id, label, icon]) => {
        const countBadge = id === 'tickets' && dataState === 'ready' ? `<span class="nav-count">${tickets.filter(t => !['done', 'rejected'].includes(t.status)).length}</span>` : '';
        return `<a href="#${id}" class="nav-link ${route === id ? 'active' : ''}" ${route === id ? 'aria-current="page"' : ''}>${svg(icon)}<span>${label}</span>${countBadge}</a>`;
      }).join('');

    $('#breadcrumb-current').textContent = navItems.find(n => n[0] === route)?.[1] || '';
    $('#user-display-name').textContent = currentUser ? currentUser.fullName : 'Chưa đăng nhập';
    $('#user-role-badge').textContent = roleNames[primaryRole] || primaryRole;
    $('#avatar').textContent = roleAvatars[primaryRole] || 'ND';
    $('#sidebar-user-info').textContent = currentUser ? `${currentUser.fullName} · ${roleNames[primaryRole] || primaryRole}` : 'Chưa đăng nhập';
  }

  function heading(eyebrow, title, subtitle, actions = '') {
    return `<section class="page-heading"><div><span class="eyebrow">${eyebrow}</span><h1>${title}</h1><p>${subtitle}</p></div><div class="heading-actions">${actions}</div></section>`;
  }

  function filterBar() {
    return `<div class="filters"><form id="search-form" class="search-form" role="search"><label class="search-field">${svg('search')}<input id="asset-search" type="search" enterkeyhint="search" class="filter-input" aria-label="Tìm thiết bị" placeholder="Nhập tên hoặc mã thiết bị..." value="${esc(search)}">${search ? `<button type="button" id="clear-search" class="clear-search-btn" title="Xóa tìm kiếm">✕</button>` : ''}</label><button type="submit" class="button primary search-submit">Tìm kiếm</button></form><select id="unit-filter" class="filter-input" aria-label="Lọc đơn vị">${option('', 'Tất cả đơn vị trong phạm vi', unitFilter) + unitOptions(unitFilter)}</select><select id="room-filter" class="filter-input" aria-label="Lọc phòng">${option('', 'Tất cả phòng', roomFilter) + option('__none', 'Chưa bố trí phòng', roomFilter) + rooms.map(r => option(r.id, r.id + ' · ' + r.name, roomFilter)).join('')}</select><select id="status-filter" class="filter-input" aria-label="Lọc trạng thái">${option('', 'Tất cả trạng thái', statusFilter) + choices(statuses, statusFilter)}</select></div>`;
  }

  function stats() {
    const list = assets;
    const total = summary ? summary.totalAssets : list.length;
    const good = summary ? summary.good : list.filter(a => a.status === 'good').length;
    const repair = summary ? summary.repair : list.filter(a => a.status === 'repair').length;
    const broken = summary ? summary.broken : list.filter(a => a.status === 'broken').length;
    return `<div class="stats">${[
      ['Tài sản trong phạm vi', total, 'box', '', `Thuộc quyền quản lý của bạn`],
      ['Đang hoạt động', good, 'status', 'green', `<b>${total ? Math.round(good / total * 100) : 0}%</b> số tài sản`],
      ['Đang sửa chữa', repair, 'tool', 'orange', 'Đang được kỹ thuật xử lý'],
      ['Thiết bị hỏng', broken, 'clock', 'red', 'Cần xác minh và xử lý']
    ].map(([title, value, icon, color, note]) => `<div class="stat-card ${color}"><div class="stat-top">${title}<span class="stat-icon">${svg(icon)}</span></div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></div>`).join('')}</div>`;
  }

  function chartPanel() {
    const list = assets, n = summary ? summary.totalAssets : list.length, count = s => summary ? summary[s] : list.filter(a => a.status === s).length;
    return `<section class="panel"><div class="panel-header"><div><h2>Phân bố trạng thái tài sản</h2><p>Theo phạm vi và bộ lọc hiện tại</p></div></div><div class="chart-area"><div class="donut" style="--good:${n ? count('good') / n * 100 : 0}%;--repair:${n ? (count('good') + count('repair')) / n * 100 : 0}%;--broken:${n ? (n - count('stopped')) / n * 100 : 0}%;${n ? '' : 'background:#eef1f7'}"><div class="donut-center">${n}<small>Tài sản đang xem</small></div></div><div class="legend">${Object.entries(statuses).map(([s, l]) => `<div class="legend-row"><i style="background:${({good:'#3979f5',repair:'#f4b34a',broken:'#ed7880',stopped:'#b7c0d0'})[s]}"></i>${l}<b>${count(s)}</b></div>`).join('')}</div></div></section>`;
  }

  function overview() {
    const actions = (hasPerm('reports.export') ? button('Xuất báo cáo', 'export-assets', 'download', 'secondary') : '') +
                    (hasPerm('assets.create') ? button('Thêm thiết bị', 'asset-add') : '');
    return heading('TỔNG QUAN HỆ THỐNG', 'Quản lý cơ sở vật chất và tài sản', 'Theo dõi thiết bị, phòng và cơ cấu theo phạm vi quyền hạn được cấp.', actions) +
           filterBar() +
           stats() +
           `<div class="overview-grid">${chartPanel()}<section class="panel"><div class="panel-header"><div><h2>Quy tắc quản lý nghiệp vụ</h2><p>Phân quyền & phân cấp dữ liệu</p></div></div><div class="summary-list"><p class="confirm-copy">Mỗi thiết bị có một đơn vị quản lý chính và có thể bố trí tại một phòng hoặc vị trí sử dụng bất kỳ.</p><p class="confirm-copy">Trưởng khoa xem toàn bộ cây khoa trực thuộc. Cán bộ bộ môn thao tác trong phạm vi được giao. Thiết bị đặt chung phòng không làm phát sinh quyền.</p><a class="text-link" href="#units">Xem cơ cấu tổ chức →</a></div></section></div>` +
           (hasPerm('assets.read') ? assetTable(true) : '');
  }

  function assetTable(compact = false) {
    const all = assets;
    const perPage = 8;
    const count = all.length;
    const pages = Math.max(1, Math.ceil(count / perPage));
    page = Math.min(page, pages);
    const list = compact ? all.slice(0, 5) : all.slice((page - 1) * perPage, page * perPage);

    return `<section class="panel"><div class="panel-header"><div><h2>${compact ? 'Thiết bị gần đây' : 'Danh sách thiết bị'} (${count})</h2><p>Đơn vị quản lý được lưu độc lập với phòng đặt thiết bị</p></div>${compact ? '<a href="#assets" class="text-link">Xem tất cả →</a>' : ''}</div>${compact ? '' : filterBar()}<div class="table-wrap"><table><thead><tr><th>MÃ THIẾT BỊ</th><th>TÊN THIẾT BỊ</th><th>ĐƠN VỊ QUẢN LÝ</th><th>PHÒNG / VỊ TRÍ</th><th>TRẠNG THÁI</th><th>THAO TÁC</th></tr></thead><tbody>${list.map(a => `<tr><td class="code">${esc(a.id)}</td><td><div class="asset-info"><span class="asset-thumb">${svg(iconFor(a.category))}</span><div><div class="asset-name">${esc(a.name)}</div><div class="asset-sub">${esc(a.category)}</div></div></div></td><td style="white-space:normal;min-width:180px">${esc(a.unit_name || unitName(a.unitId))}</td><td>${esc(a.room_name ? a.room + ' · ' + a.room_name : a.room || 'Chưa bố trí phòng')}</td><td>${badge(a.status)}</td><td><div class="row-actions">${actionIcon('Xem chi tiết', 'asset-view', a.id, 'eye')}${hasPerm('assets.update') ? actionIcon('Sửa thiết bị', 'asset-edit', a.id, 'edit') : ''}${hasPerm('assets.update_status') ? actionIcon('Cập nhật trạng thái', 'asset-status', a.id, 'status') : ''}${hasPerm('assets.delete') ? actionIcon('Xóa thiết bị', 'asset-delete', a.id, 'trash', 'delete') : ''}</div></td></tr>`).join('') || '<tr><td colspan="6" class="empty">Chưa có dữ liệu</td></tr>'}</tbody></table></div><div class="table-footer"><span>${count} thiết bị phù hợp · ${compact ? list.length : `Trang ${page}/${pages}`} đang hiển thị</span>${compact ? '<a href="#assets" class="text-link">Xem danh sách →</a>' : `<div class="pagination"><button class="page-button" data-action="page" data-id="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹</button><span class="page-button active">${page}</span><button class="page-button" data-action="page" data-id="${page + 1}" ${page >= pages ? 'disabled' : ''}>›</button></div>`}</div></section>`;
  }

  function assetsPage() {
    const actions = (hasPerm('reports.export') ? button('Xuất Excel', 'export-assets', 'download', 'secondary') : '') +
                    (hasPerm('assets.create') ? button('Thêm thiết bị', 'asset-add') : '');
    return heading('DANH MỤC TÀI SẢN', 'Thiết bị & tài sản', 'Lọc theo đơn vị quản lý, phòng đặt thiết bị và trạng thái.', actions) + assetTable();
  }

  function roomsPage() {
    const actions = hasPerm('rooms.create') ? button('Thêm phòng', 'room-add') : '';

    // Nhóm phòng theo đơn vị trực thuộc trường (Khoa, Phòng ban, Trung tâm)
    const directUnits = units.filter(u => u.id !== 'TRUONG' && ((u.parentId || u.parent_id) === 'TRUONG' || !(u.parentId || u.parent_id)));

    let content = '';
    const renderedRoomIds = new Set();

    for (const parentUnit of directUnits) {
      const subUnitIds = new Set([parentUnit.id, ...units.filter(u => (u.parentId || u.parent_id) === parentUnit.id).map(u => u.id)]);
      const unitRooms = rooms.filter(r => subUnitIds.has(r.unit_id));
      if (!unitRooms.length) continue;

      unitRooms.forEach(r => renderedRoomIds.add(r.id));

      content += `
        <div style="margin-bottom:28px">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;padding-bottom:8px;border-bottom:1px solid #e2eaf5">
            <span class="stat-icon" style="width:28px;height:28px">${svg('building')}</span>
            <h2 style="font-size:15px;margin:0;font-weight:650;color:#1e293b">${esc(parentUnit.name)}</h2>
            <span class="badge" style="font-size:10px">${unitRooms.length} phòng phụ trách</span>
          </div>
          <div class="room-grid">
            ${unitRooms.map(r => {
              const u = units.find(x => x.id === r.unit_id);
              const isSubUnit = u && u.id !== parentUnit.id;
              const unitBadge = isSubUnit
                ? `<div style="font-size:11px;color:#2563eb;margin:4px 0 8px;font-weight:500">🏢 Đơn vị phụ trách: <strong>${esc(u.name)}</strong></div>`
                : `<div style="font-size:11px;color:#64748b;margin:4px 0 8px">🏢 Đơn vị phụ trách: <strong>${esc(parentUnit.name)} (Dùng chung)</strong></div>`;

              const roomAssets = assets.filter(a => a.room === r.id);
              return `<section class="panel room-card">
                <div class="room-top">
                  <span class="badge" style="font-size:10px;padding:3px 8px">${esc(r.type)}</span>
                  <div class="room-actions">
                    ${hasPerm('rooms.update') ? actionIcon('Sửa phòng', 'room-edit', r.id, 'edit') : ''}
                    ${hasPerm('rooms.delete') ? actionIcon('Xóa phòng', 'room-delete', r.id, 'trash', 'delete') : ''}
                  </div>
                </div>
                <h2>${esc(r.name)} <span style="font-weight:normal;color:var(--muted);font-size:12px">(${esc(r.id)})</span></h2>
                ${unitBadge}
                <p>📍 ${esc(r.building)} · Sức chứa: ${r.capacity} người</p>
                <div class="room-count">
                  <span><strong>${roomAssets.length}</strong> thiết bị tại phòng</span>
                  <button class="text-link" data-action="room-assets" data-id="${esc(r.id)}">Lọc theo phòng →</button>
                </div>
              </section>`;
            }).join('')}
          </div>
        </div>
      `;
    }

    // Các phòng trực thuộc cấp trường hoặc chưa phân cụm
    const otherRooms = rooms.filter(r => !renderedRoomIds.has(r.id));
    if (otherRooms.length) {
      content += `
        <div style="margin-bottom:28px">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;padding-bottom:8px;border-bottom:1px solid #e2eaf5">
            <span class="stat-icon" style="width:28px;height:28px">${svg('building')}</span>
            <h2 style="font-size:15px;margin:0;font-weight:650;color:#1e293b">Phòng dùng chung / Toàn trường</h2>
            <span class="badge" style="font-size:10px">${otherRooms.length} phòng phụ trách</span>
          </div>
          <div class="room-grid">
            ${otherRooms.map(r => {
              const u = units.find(x => x.id === r.unit_id);
              const roomAssets = assets.filter(a => a.room === r.id);
              return `<section class="panel room-card">
                <div class="room-top">
                  <span class="badge" style="font-size:10px;padding:3px 8px">${esc(r.type)}</span>
                  <div class="room-actions">
                    ${hasPerm('rooms.update') ? actionIcon('Sửa phòng', 'room-edit', r.id, 'edit') : ''}
                    ${hasPerm('rooms.delete') ? actionIcon('Xóa phòng', 'room-delete', r.id, 'trash', 'delete') : ''}
                  </div>
                </div>
                <h2>${esc(r.name)} <span style="font-weight:normal;color:var(--muted);font-size:12px">(${esc(r.id)})</span></h2>
                <div style="font-size:11px;color:#64748b;margin:4px 0 8px">🏢 Đơn vị phụ trách: <strong>${esc(u ? u.name : 'Dùng chung cấp trường')}</strong></div>
                <p>📍 ${esc(r.building)} · Sức chứa: ${r.capacity} người</p>
                <div class="room-count">
                  <span><strong>${roomAssets.length}</strong> thiết bị tại phòng</span>
                  <button class="text-link" data-action="room-assets" data-id="${esc(r.id)}">Lọc theo phòng →</button>
                </div>
              </section>`;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (!content) {
      content = '<div class="empty">Chưa có dữ liệu</div>';
    }

    return heading('QUẢN LÝ ĐỊA ĐIỂM', 'Phòng & địa điểm', 'Quản lý danh sách phòng theo đơn vị phụ trách (Khoa, Bộ môn, Phòng ban, Trung tâm) và vị trí tòa nhà.', actions) + content;
  }

  function tablePanel(title, heads, rows, empty) {
    return `<section class="panel"><div class="panel-header"><h2>${title}</h2></div><div class="table-wrap"><table><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td class="empty" colspan="${heads.length}">Chưa có dữ liệu</td></tr>`}</tbody></table></div></section>`;
  }

  function transfersPage() {
    const actions = hasPerm('transfers.create') ? button('Lập phiếu bàn giao', 'transfer-add') : '';
    return heading('THEO DÕI LUÂN CHUYỂN', 'Bàn giao & điều chuyển', 'Lập, sửa, xóa phiếu bàn giao ở tất cả trạng thái theo quyền được cấp.', actions) +
           `<div class="notice">Có thể sửa, xóa phiếu chờ xác nhận, đã xác nhận và đã hủy. Sửa nơi nhận trên phiếu đã xác nhận sẽ cập nhật thiết bị nếu chưa có bàn giao tiếp theo. Xóa phiếu không hoàn tác vị trí thiết bị; lịch sử thay đổi vẫn được lưu.</div>` +
           tablePanel('Danh sách phiếu', ['MÃ PHIẾU', 'THIẾT BỊ', 'ĐƠN VỊ NHẬN', 'PHÒNG ĐI → ĐẾN', 'TRẠNG THÁI', 'THAO TÁC'], transfers.map(t => {
             const canEdit = hasPerm('transfers.update');
             const canDelete = hasPerm('transfers.delete');
             const canConfirm = t.status === 'pending' && hasPerm('transfers.confirm');
             const canCancel = t.status === 'pending' && hasPerm('transfers.cancel');

             // Nút Xem — luôn có
             const viewBtn = actionIcon('Xem chi tiết', 'transfer-view', t.id, 'eye');

             // Sửa, xóa ở mọi trạng thái khi có quyền.
             const editBtn = canEdit
               ? actionIcon('Sửa phiếu', 'transfer-edit', t.id, 'edit')
               : `<button class="icon-button row-control" aria-label="Sửa phiếu" title="Bạn không có quyền sửa phiếu này" disabled>${svg('edit')}<span>Sửa</span></button>`;

             const deleteBtn = canDelete
               ? actionIcon('Xóa phiếu', 'transfer-delete', t.id, 'trash', 'delete')
               : `<button class="icon-button row-control delete" aria-label="Xóa phiếu" title="Bạn không có quyền xóa phiếu này" disabled>${svg('trash')}<span>Xóa</span></button>`;

             // Nút Xác nhận / Hủy — chỉ hiện khi pending và có quyền
             const confirmBtn = canConfirm ? button('Xác nhận', 'transfer-confirm', 'check', 'secondary', t.id) : '';
             const cancelBtn  = canCancel  ? button('Hủy', 'transfer-cancel', 'trash', 'secondary', t.id) : '';

             return `<tr><td class="code">${esc(t.id)}</td><td>${esc(t.asset_name || t.asset)}<div class="asset-sub">${esc(t.receiver)}</div></td><td>${esc(t.to_unit_name || unitName(t.toUnit))}</td><td>${esc(t.from || 'Chưa bố trí')} → ${esc(t.to)}</td><td>${badge(t.status === 'pending' ? 'waiting' : t.status === 'cancelled' ? 'rejected' : 'done', { waiting: 'Chờ xác nhận', done: 'Đã xác nhận', rejected: 'Đã hủy' })}</td><td><div class="row-actions">${viewBtn}${editBtn}${deleteBtn}${confirmBtn}${cancelBtn}</div></td></tr>`;
           }), 'Chưa có phiếu bàn giao trong phạm vi đơn vị.');
  }

  function ticketsPage() {
    const actions = hasPerm('tickets.create') ? button('Gửi báo hỏng', 'ticket-add') : '';
    return heading('TIẾP NHẬN & XỬ LÝ', 'Báo hỏng & sửa chữa', 'Yêu cầu mới gửi được sửa hoặc xóa; sau tiếp nhận xử lý theo luồng kỹ thuật.', actions) +
           tablePanel('Danh sách yêu cầu sửa chữa', ['MÃ YÊU CẦU', 'THIẾT BỊ / PHÒNG', 'NỘI DUNG', 'TRẠNG THÁI', 'KỸ THUẬT VIÊN', 'THAO TÁC'], tickets.map(t => {
             const canEdit = t.status === 'new' && (hasPerm('tickets.update') || t.sender_id === currentUser?.id);
             const canDelete = t.status === 'new' && (hasPerm('tickets.delete') || t.sender_id === currentUser?.id);
             const canProcess = hasPerm('repairs.update') || hasPerm('repairs.assign') || hasPerm('repairs.confirm');

             return `<tr><td class="code">${esc(t.id)}<div class="asset-sub">${esc(t.date)}</div></td><td><div class="asset-name">${esc(t.asset_name || 'Sự cố phòng ' + t.room)}</div><div class="asset-sub">Phòng ${esc(t.room)}</div></td><td style="white-space:normal;min-width:180px;max-width:270px;line-height:1.8">${esc(t.description)}<div class="asset-sub">${esc(t.sender)}</div></td><td>${badge(t.status, ticketStatuses)}</td><td>${esc(t.tech || 'Chưa phân công')}</td><td><div class="row-actions">${canProcess ? button('Xử lý', 'ticket-edit', 'tool', 'secondary', t.id) : button('Xem', 'ticket-view', 'eye', 'secondary', t.id)}${canEdit ? actionIcon('Sửa báo hỏng', 'ticket-info-edit', t.id, 'edit') : ''}${canDelete ? actionIcon('Xóa báo hỏng', 'ticket-delete', t.id, 'trash', 'delete') : ''}</div></td></tr>`;
           }), 'Chưa có yêu cầu báo hỏng nào.');
  }

  function inventoryPage() {
    const actions = hasPerm('inventories.create') ? button('Tạo đợt kiểm kê', 'inventory-add') : '';
    return heading('ĐỐI CHIẾU THỰC TẾ', 'Kiểm kê tài sản', 'Lập đợt theo phòng, ghi nhận chính xác từng mã thiết bị và chỉ chốt khi khớp.', actions) +
           `<div class="notice">Kiểm kê phải đối chiếu đúng mã, phòng thực tế và tình trạng. Không được chốt khi còn chênh lệch hoặc thiết bị ngoài danh sách chưa xác minh.</div>` +
           tablePanel('Đợt kiểm kê trong phạm vi', ['MÃ ĐỢT', 'TÊN ĐỢT / NGƯỜI KIỂM KÊ', 'PHÒNG', 'ĐÃ GHI NHẬN', 'TRẠNG THÁI', 'THAO TÁC'], inventories.map(i => {
             const recorded = i.items.filter(x => x.result).length;
             const canEditInfo = !i.done && hasPerm('inventories.update');
             const canDel = !i.done && hasPerm('inventories.delete');

             return `<tr><td class="code">${esc(i.id)}</td><td>${esc(i.name)}<div class="asset-sub">${esc(i.checker || 'Chưa ghi nhận')} · ${esc(unitName(i.scopeUnit))}</div></td><td>${esc(i.room)}</td><td>${recorded}/${i.items.length}</td><td>${badge(i.done ? 'done' : 'progress', { done: 'Đã đối chiếu chính xác', progress: 'Chưa chốt' })}</td><td><div class="row-actions">${button(i.done ? 'Xem kết quả' : 'Ghi nhận', 'inventory-edit', 'check', 'secondary', i.id)}${canEditInfo ? actionIcon('Sửa đợt kiểm kê', 'inventory-info-edit', i.id, 'edit') : ''}${canDel ? actionIcon('Xóa đợt kiểm kê', 'inventory-delete', i.id, 'trash', 'delete') : ''}</div></td></tr>`;
           }), 'Chưa có đợt kiểm kê trong phạm vi đơn vị.');
  }

  function reportsPage() {
    const categories = Object.entries(summary.categories);

    return heading('BÁO CÁO TỔNG HỢP', 'Thống kê & báo cáo', 'Số liệu được truy vấn từ cơ sở dữ liệu theo bộ lọc và phạm vi quyền hạn.', hasPerm('reports.export') ? '<select id="report-export-format" class="filter-input" aria-label="Định dạng xuất"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV UTF-8 (.csv)</option></select>' + button('Xuất tài sản', 'export-assets', 'download', 'secondary') + button('Xuất sửa chữa', 'export-tickets', 'download') : '') +
           filterBar() +
           stats() +
           `<div class="report-grid"><section class="panel"><div class="panel-header"><h2>Thiết bị theo loại</h2></div><div class="bars">${categories.map(([c,n]) => {
             return `<div class="bar-row"><div class="bar-label"><span>${esc(c)}</span><span>${n} thiết bị</span></div><div class="bar-track"><div class="bar-fill" style="width:${summary.totalAssets ? n / summary.totalAssets * 100 : 0}%"></div></div></div>`;
           }).join('') || '<p class="empty">Chưa có dữ liệu</p>'}</div></section><section class="panel"><div class="panel-header"><h2>Tổng hợp theo bộ lọc</h2></div><div class="summary-list"><div class="summary-row"><span>Tổng giá trị mua</span><strong>${money(summary.totalPrice)}</strong></div><div class="summary-row"><span>Chi phí sửa chữa</span><strong>${money(summary.totalRepairCost)}</strong></div><div class="summary-row"><span>Số đơn vị quản lý</span><strong>${summary.distinctUnits}</strong></div><div class="summary-row"><span>Số phòng có tài sản</span><strong>${summary.distinctRooms}</strong></div></div></section></div>`;
  }

  function usersPage() {
    const actions = hasPerm('users.create') ? button('Thêm tài khoản', 'user-add') : '';
    return heading('QUẢN TRỊ HỆ THỐNG', 'Tài khoản người dùng', 'Dữ liệu tài khoản và mật khẩu được lưu trong cơ sở dữ liệu tại máy chủ.', actions) +
           tablePanel('Danh sách tài khoản', ['NGƯỜI DÙNG', 'EMAIL', 'MẬT KHẨU', 'VAI TRÒ & PHẠM VI', 'TRẠNG THÁI', 'THAO TÁC'], users.map(u => {
             const roleDesc = u.assignments?.map(a => `${a.role_name} (${a.unit_name || 'Toàn trường'})`).join(', ') || roleNames[u.role] || u.role;
             const pwd = u.password || u.initial_password || '******';

             return `<tr><td class="asset-name">${esc(u.full_name || u.name)}</td><td>${esc(u.email)}</td><td><code style="background:#f1f5f9;color:#0f172a;padding:2px 8px;border-radius:4px;font-weight:600">${esc(pwd)}</code></td><td>${esc(roleDesc)}</td><td>${badge(u.status === 'active' ? 'good' : 'stopped', { good: 'Đang hoạt động', stopped: 'Đã khóa' })}</td><td><div class="row-actions">${hasPerm('users.update') ? actionIcon('Sửa tài khoản', 'user-edit', u.id, 'edit') : ''}${hasPerm('users.delete') ? actionIcon('Xóa tài khoản', 'user-delete', u.id, 'trash', 'delete') : ''}</div></td></tr>`;
           }), 'Chưa có tài khoản.');
  }

  function unitsPage() {
    const types = { school: 'Trường đại học', faculty: 'Khoa', department: 'Bộ môn', center: 'Trung tâm', office: 'Phòng ban', group: 'Tổ / đơn vị con' };
    const tree = parentId => units.filter(u => (u.parentId ?? u.parent_id ?? null) === parentId).map(u => {
      const uRooms = rooms.filter(r => r.unit_id === u.id);
      const uAssets = assets.filter(a => a.unitId === u.id);
      const roomInfo = uRooms.length ? `${uRooms.length} phòng phụ trách · ` : '';
      const childUnits = tree(u.id);

      const roomNodes = uRooms.map(r => {
        const rAssets = assets.filter(a => a.room === r.id);
        return `<li>
          <div class="unit-node" style="padding:10px 14px;background:#f8faff;border:1px solid #e2eaf5;border-radius:8px;margin:5px 0">
            <span class="stat-icon" style="background:#e0f2fe;color:#0284c7;width:28px;height:28px;min-width:28px">${svg('box')}</span>
            <div style="flex:1">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <strong style="font-size:12px;color:#1e293b">${esc(r.name)}</strong>
                <span style="font-family:monospace;font-size:11px;font-weight:600;color:#64748b">(${esc(r.id)})</span>
                <span class="badge" style="font-size:9px;padding:2px 7px;background:#f0fdf4;color:#166534;border:1px solid #bbf7d0">${esc(r.type)}</span>
                <span style="font-size:11px;color:var(--muted)">📍 ${esc(r.building)} · Sức chứa: ${r.capacity} người</span>
              </div>
              <small style="margin-top:4px;display:flex;align-items:center;gap:10px">
                <span>📦 <strong>${rAssets.length}</strong> thiết bị tại phòng</span>
                <button class="text-link" data-action="room-assets" data-id="${esc(r.id)}" style="font-size:11px">Lọc thiết bị theo phòng →</button>
              </small>
            </div>
            ${hasPerm('rooms.update') ? `<div class="room-actions">${actionIcon('Sửa phòng', 'room-edit', r.id, 'edit')}</div>` : ''}
          </div>
        </li>`;
      });

      const hasChildren = childUnits.length > 0 || roomNodes.length > 0;

      return `<li>
        <div class="unit-node" style="align-items:flex-start">
          <span class="stat-icon" style="margin-top:2px">${svg('building')}</span>
          <div style="flex:1">
            <div style="display:flex;align-items:center;gap:8px">
              <strong>${esc(u.name)}</strong>
              <span class="badge" style="font-size:9px;padding:2px 7px;background:#edf3ff;color:var(--blue);border:1px solid #d4e2ff">${types[u.type] || u.type}</span>
            </div>
            <small>${types[u.type] || u.type} · ${roomInfo}${uAssets.length} thiết bị trực tiếp</small>
          </div>
          ${hasPerm('units.update') ? `<div class="room-actions">${actionIcon('Sửa đơn vị', 'unit-edit', u.id, 'edit')}${u.id !== 'TRUONG' && hasPerm('units.delete') ? actionIcon('Xóa đơn vị', 'unit-delete', u.id, 'trash', 'delete') : ''}</div>` : ''}
        </div>
        ${hasChildren ? `<ul>${childUnits.join('')}${roomNodes.join('')}</ul>` : ''}
      </li>`;
    });

    const actions = hasPerm('units.create') ? button('Thêm đơn vị', 'unit-add') : '';
    return heading('CƠ CẤU TỔ CHỨC', 'Cơ cấu đơn vị quản lý', 'Cây phân cấp tổ chức của trường (Trường → Khoa → Bộ môn) và các phòng/địa điểm trực thuộc từng đơn vị.', actions) +
           `<section class="panel"><ul class="unit-tree">${tree(null).join('') || '<li class="empty">Chưa có dữ liệu</li>'}</ul></section>`;
  }

  function permissionBanner() {
    if (primaryRole === 'faculty') {
      return `<div class="permission-notice"><div><strong>Trưởng khoa · Quyền xem toàn bộ tài sản của khoa và cây đơn vị trực thuộc</strong><p>Bạn có quyền xem danh sách thiết bị, phòng, kiểm kê và xuất báo cáo cho toàn bộ khoa. Thao tác chỉnh sửa trực tiếp dành cho cán bộ quản lý được phân công.</p></div></div>`;
    }
    if (primaryRole === 'technician') {
      return `<div class="notice">Bạn đang đăng nhập với vai trò Nhân viên kỹ thuật: được phân công tiếp nhận và cập nhật tiến độ công việc sửa chữa.</div>`;
    }
    return '';
  }

  function render() {
    if(dataState !== 'ready') {
      renderNav();
      $('#main-content').innerHTML = `<section class="panel data-state" role="${dataState === 'error' ? 'alert' : 'status'}" aria-busy="${dataState === 'loading'}"><p>${dataState === 'error' ? databaseError : dataState === 'auth' ? 'Vui lòng đăng nhập để xem dữ liệu.' : 'Đang tải dữ liệu'}</p>${dataState === 'error' && dataErrorHint ? `<p>${esc(dataErrorHint)}</p>` : ''}${dataState === 'error' ? button('Thử lại','data-retry','status') : ''}</section>`;
      return;
    }
    const isSearchFocused = document.activeElement && document.activeElement.id === 'asset-search';
    const caretStart = isSearchFocused ? document.activeElement.selectionStart : null;
    const caretEnd = isSearchFocused ? document.activeElement.selectionEnd : null;

    const valid = allowedRoutes();
    if (!valid.includes(route)) {
      route = valid[0] || 'overview';
    }
    renderNav();

    const renders = {
      overview,
      assets: assetsPage,
      units: unitsPage,
      rooms: roomsPage,
      transfers: transfersPage,
      tickets: ticketsPage,
      inventory: inventoryPage,
      reports: reportsPage,
      users: usersPage
    };

    const contentFn = renders[route] || overview;
    $('#main-content').innerHTML = permissionBanner() + contentFn();
    document.title = `${navItems.find(n => n[0] === route)?.[1] || 'UniAssets'} · Quản lý cơ sở vật chất`;

    // Restore focus and cursor in search box seamlessly
    if (isSearchFocused) {
      const searchInput = $('#asset-search');
      if (searchInput) {
        searchInput.focus();
        if (caretStart !== null && caretEnd !== null && typeof searchInput.setSelectionRange === 'function') {
          searchInput.setSelectionRange(caretStart, caretEnd);
        }
      }
    }
  }

  async function reloadAssetsOnly() {
    await reloadAllData();
  }

  // Load Data from Real API
  async function reloadAllData() {
    const version = ++loadVersion;
    dataState = 'loading';
    render();
    try {
      const me = await api('/api/auth/me');
      if(version !== loadVersion) return;
      currentUser = me.user;
      primaryRole = me.primaryRole;
      userRoles = me.roles;
      userPerms = new Set(me.permissions);
      allowedUnits = me.allowedUnits === '*' ? new Set(['*']) : new Set(me.allowedUnits);

      closeLoginDialog();

      // Commit a complete validated response set, never partial or failed lists.
      const params = assetQuery();
      const resources = ['units','rooms','assets','transfers','tickets','inventories','users'];
      const settled = await Promise.allSettled(resources.map(resource => hasPerm(resource + '.read')
        ? api(`/api/${resource}${resource === 'assets' ? '?' + params : ''}`) : Promise.resolve(null)));
      const failure = settled.find(result => result.status === 'rejected');
      if(failure) throw failure.reason;
      const results = settled.map(result => result.value);
      const loadedSummary = hasPerm('reports.read') ? await api('/api/reports/summary?' + params) : null;
      if(version !== loadVersion) return;
      [units,rooms,assets,transfers,tickets,inventories,users] = results.map(result => result === null ? [] : result);
      summary = loadedSummary;
      dataErrorHint = '';
      dataState = 'ready';
      render();
    } catch (err) {
      if(version !== loadVersion) return;
      if(dataState !== 'auth') dataState = 'error';
      clearBusinessData();
      render();
    }
  }

  // Forms and Modals
  function assetForm(id) {
    const a = id ? assets.find(x => x.id === id) : null;
    const categories = { 'Máy tính': 'Máy tính', 'Máy chiếu': 'Máy chiếu', 'Điều hòa': 'Điều hòa', 'Máy in': 'Máy in', 'Bàn ghế': 'Bàn ghế', 'Khác': 'Khác' };
    const suggested = () => {
      let n = 1;
      while (assets.some(x => x.id === `TS-${String(n).padStart(3, '0')}`)) n++;
      return `TS-${String(n).padStart(3, '0')}`;
    };

    openModal(
      a ? 'Sửa thông tin thiết bị' : 'Thêm thiết bị mới',
      `<div class="form-grid">${field('Mã thiết bị *', 'id', a?.id || suggested(), 'text', `required maxlength="40" ${a ? 'readonly' : ''}`)}${field('Tên thiết bị *', 'name', a?.name || '', 'text', 'required maxlength="150"')}${selectField('Loại thiết bị *', 'category', choices(categories, a?.category || 'Máy tính'))}${a ? `<label class="field">Đơn vị quản lý<input value="${esc(a.unit_name || unitName(a.unitId))}" readonly><small>Đổi đơn vị qua phiếu bàn giao.</small></label>` : selectField('Đơn vị quản lý *', 'unit_id', unitOptions(''))}${field('Giá mua (VNĐ)', 'price', a?.price || 0, 'number', 'min="0" max="1000000000000" step="1000" required')}${field('Ngày mua', 'bought', a?.bought || '', 'date')}${field('Hết hạn bảo hành', 'warranty', a?.warranty || '', 'date')}${a ? '' : `<label class="field full">Trạng thái ban đầu<select name="status">${choices({ good: statuses.good, broken: statuses.broken, stopped: statuses.stopped }, 'good')}</select><small>Thiết bị mới tạo ở trạng thái chưa bàn giao phòng. Dùng phiếu bàn giao để chuyển vào phòng.</small></label>`}${textarea('Ghi chú', 'note', a?.note || '')}</div>`,
      async f => {
        if (a) {
          await api(`/api/assets/${a.id}`, { method: 'PUT', body: JSON.stringify(f) });
          toast('Đã cập nhật thiết bị thành công vào cơ sở dữ liệu.');
        } else {
          await api('/api/assets', { method: 'POST', body: JSON.stringify(f) });
          toast('Đã thêm thiết bị mới vào cơ sở dữ liệu.');
        }
        closeModal();
        await reloadAllData();
      },
      a ? 'Lưu thay đổi' : 'Thêm thiết bị'
    );
  }

  function assetDetail(id) {
    const a = assets.find(x => x.id === id);
    if (!a) return;
    openModal(
      'Chi tiết thiết bị',
      `<div class="detail-grid">${[
        ['Mã thiết bị', a.id],
        ['Tên thiết bị', a.name],
        ['Loại thiết bị', a.category],
        ['Phòng đặt', a.room_name ? a.room + ' · ' + a.room_name : a.room || 'Chưa bố trí phòng'],
        ['Đơn vị quản lý', a.unit_name || unitName(a.unitId)],
        ['Giá mua', money(a.price)],
        ['Ngày mua', a.bought || 'Chưa có'],
        ['Hết bảo hành', a.warranty || 'Chưa có']
      ].map(([k, v]) => `<div><small>${k}</small><strong>${esc(v)}</strong></div>`).join('')}<div><small>Trạng thái</small>${badge(a.status)}</div></div><p class="confirm-copy">${esc(a.note)}</p><h3 class="history-title">Lịch sử thiết bị</h3>${(a.history || []).length ? a.history.map(h => `<div class="history-item">${esc(h)}</div>`).join('') : '<p class="muted">Chưa phát sinh nghiệp vụ.</p>'}`,
      null
    );
  }

  function statusForm(id) {
    const a = assets.find(x => x.id === id);
    if (!a) return;
    openModal(
      'Cập nhật trạng thái',
      `<p class="confirm-copy">${esc(a.id)} · ${esc(a.name)}</p><div class="form-grid">${selectField('Trạng thái thiết bị', 'status', choices(statuses, a.status))}${textarea('Lý do thay đổi *', 'reason', '', true)}</div>`,
      async f => {
        await api(`/api/assets/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify(f)
        });
        toast('Đã cập nhật trạng thái thiết bị thành công.');
        closeModal();
        await reloadAllData();
      }
    );
  }

  function deleteAsset(id) {
    const a = assets.find(x => x.id === id);
    if (!a) return;
    confirmAction(
      'Xóa thiết bị?',
      `Bạn có chắc chắn muốn xóa hồ sơ ${a.name} (${a.id}) khỏi cơ sở dữ liệu? Hệ thống sẽ kiểm tra ràng buộc trước khi xóa.`,
      async () => {
        await api(`/api/assets/${id}`, { method: 'DELETE' });
        toast('Đã xóa thiết bị thành công.');
        closeModal();
        await reloadAllData();
      },
      true
    );
  }

  function roomForm(id) {
    const r = id ? rooms.find(x => x.id === id) : null;
    openModal(
      r ? 'Sửa thông tin phòng' : 'Thêm phòng mới',
      `<div class="form-grid">${field('Mã phòng *', 'id', r?.id || '', 'text', `required maxlength="30" ${r ? 'readonly' : ''}`)}${field('Tên phòng *', 'name', r?.name || '', 'text', 'required maxlength="100"')}${field('Tòa nhà *', 'building', r?.building || '', 'text', 'required maxlength="50"')}${selectField('Loại phòng', 'type', choices({ 'Phòng học': 'Phòng học', 'Phòng thực hành': 'Phòng thực hành', 'Hội trường': 'Hội trường', 'Văn phòng': 'Văn phòng' }, r?.type || 'Phòng học'))}${field('Sức chứa *', 'capacity', r?.capacity || 40, 'number', 'required min="1" max="10000"')}${selectField('Đơn vị phụ trách chính *', 'unit_id', unitOptions(r?.unit_id || ''))}</div>`,
      async f => {
        if (r) {
          await api(`/api/rooms/${r.id}`, { method: 'PUT', body: JSON.stringify(f) });
          toast('Đã cập nhật thông tin phòng thành công.');
        } else {
          await api('/api/rooms', { method: 'POST', body: JSON.stringify(f) });
          toast('Đã thêm phòng mới thành công.');
        }
        closeModal();
        await reloadAllData();
      }
    );
  }

  function deleteRoom(id) {
    const r = rooms.find(x => x.id === id);
    if (!r) return;
    confirmAction(
      'Xóa phòng?',
      `Xóa ${r.name} khỏi danh sách địa điểm? Hệ thống sẽ chặn xóa nếu phòng đang có thiết bị hoặc lịch sử.`,
      async () => {
        await api(`/api/rooms/${id}`, { method: 'DELETE' });
        toast('Đã xóa phòng thành công.');
        closeModal();
        await reloadAllData();
      },
      true
    );
  }

  function unitForm(id) {
    const u = id ? units.find(x => x.id === id) : null;
    openModal(
      u ? 'Sửa đơn vị' : 'Thêm đơn vị',
      `<div class="form-grid">${field('Mã đơn vị *', 'id', u?.id || '', 'text', `required maxlength="30" ${u ? 'readonly' : ''}`)}${field('Tên đơn vị *', 'name', u?.name || '', 'text', 'required maxlength="150"')}${selectField('Loại đơn vị', 'type', choices(u?.id === 'TRUONG' ? { school: 'Trường đại học' } : { faculty: 'Khoa', department: 'Bộ môn', center: 'Trung tâm', office: 'Phòng ban', group: 'Tổ / đơn vị con' }, u?.type || 'department'))}${u?.id === 'TRUONG' ? '' : selectField('Đơn vị cha *', 'parentId', unitOptions(u?.parentId || u?.parent_id || 'TRUONG'))}</div>`,
      async f => {
        if (u) {
          await api(`/api/units/${u.id}`, { method: 'PUT', body: JSON.stringify(f) });
          toast('Đã cập nhật đơn vị thành công.');
        } else {
          await api('/api/units', { method: 'POST', body: JSON.stringify(f) });
          toast('Đã tạo đơn vị mới thành công.');
        }
        closeModal();
        await reloadAllData();
      }
    );
  }

  function deleteUnit(id) {
    confirmAction(
      'Xóa đơn vị?',
      `Xóa ${unitName(id)} khỏi cơ cấu tổ chức?`,
      async () => {
        await api(`/api/units/${id}`, { method: 'DELETE' });
        toast('Đã xóa đơn vị thành công.');
        closeModal();
        await reloadAllData();
      },
      true
    );
  }

  async function transferForm(id) {
    const t = id ? transfers.find(x => x.id === id) : null;
    if (id && !t) throw new Error('Không tìm thấy phiếu bàn giao. Hãy tải lại danh sách.');

    // Build room options — include "Chưa bố trí phòng" as first option
    const noneRoomOpt = `<option value="__none" ${!t || !t.from ? 'selected' : ''}>— Chưa bố trí phòng (thiết bị mới nhập)</option>`;
    const roomOpts = rooms.map(r => option(r.id, r.id + ' · ' + r.name, t?.from || '')).join('');

    // For edit mode, show locked info about the asset
    const editAssetInfo = t
      ? `<label class="field full">
           <span>Thiết bị của phiếu (không thay đổi)</span>
           <input value="${esc(t.asset)} · ${esc(t.asset_name || t.asset)}" readonly style="background:#f8fafc;color:#64748b">
           <small>Muốn đổi thiết bị, hãy lập phiếu mới cho thiết bị đó.</small>
           <input type="hidden" name="asset" value="${esc(t.asset)}">
           <input type="hidden" name="from" value="${esc(t.from || '__none')}">
         </label>`
      : '';

    // Asset dropdown for create mode — starts disabled, populated after room selection
    const createAssetField = !t
      ? `<label class="field">Thiết bị *
           <select name="asset" id="transfer-asset-select" required disabled>
             <option value="">— Chọn phòng hiện tại trước —</option>
           </select>
           <small id="transfer-asset-hint">Chọn phòng hiện tại để xem danh sách thiết bị có thể bàn giao.</small>
         </label>`
      : '';

    openModal(
      t ? 'Sửa phiếu bàn giao' : 'Lập phiếu bàn giao',
      `<div class="form-grid">
        ${t?.status === 'confirmed' ? '<div class="notice field full">Phiếu đã xác nhận: đổi phòng hoặc đơn vị nhận sẽ cập nhật hồ sơ thiết bị nếu chưa bàn giao tiếp. Xóa phiếu không hoàn tác vị trí thiết bị.</div>' : ''}
        ${t
          ? `<label class="field">Phòng hiện tại (phòng đi)
               <input value="${esc(t.from || 'Chưa bố trí phòng')}" readonly style="background:#f8fafc;color:#64748b">
             </label>`
          : `<label class="field full">Phòng hiện tại / phòng đi *
               <select name="from" id="transfer-from-room" required>
                 ${noneRoomOpt}${roomOpts}
               </select>
               <small>Chọn phòng chứa thiết bị cần bàn giao (hoặc "Chưa bố trí phòng" cho thiết bị mới nhập).</small>
             </label>`
        }
        ${t ? editAssetInfo : createAssetField}
        ${selectField('Đơn vị nhận quản lý *', 'toUnit',
            option('', '— Chọn đơn vị nhận —', t?.toUnit || '') + unitOptions(t?.toUnit || ''),
            'required')}
        ${selectField('Phòng nhận thiết bị *', 'to',
            option('', '— Chọn phòng nhận —', t?.to || '') +
            rooms.map(r => option(r.id, r.id + ' · ' + r.name, t?.to || '')).join(''),
            'required')}
        ${field('Người nhận *', 'receiver', t?.receiver || '', 'text', 'required maxlength="100"')}
        ${textarea('Lý do bàn giao *', 'reason', t?.reason || '', true)}
      </div>`,
      async f => {
        if (t) {
          // Edit mode: only to, toUnit, receiver, reason can change
          if (!f.toUnit || !f.to) throw new Error('Vui lòng chọn đơn vị nhận và phòng nhận.');
          await api(`/api/transfers/${t.id}`, { method: 'PUT', body: JSON.stringify(f) });
          toast('Đã sửa phiếu bàn giao.');
        } else {
          // Create mode
          if (!f.from) throw new Error('Vui lòng chọn phòng hiện tại.');
          if (!f.asset) throw new Error('Vui lòng chọn thiết bị.');
          if (!f.toUnit || !f.to) throw new Error('Vui lòng chọn đơn vị nhận và phòng nhận.');
          await api('/api/transfers', { method: 'POST', body: JSON.stringify(f) });
          toast('Đã lập phiếu bàn giao chờ cán bộ có quyền xác nhận.');
        }
        closeModal();
        await reloadAllData();
      },
      t ? 'Lưu thay đổi' : 'Lập phiếu chờ xác nhận'
    );

    // === Dynamic asset loading (create mode only) ===
    if (!t) {
      const fromSelect = $('#transfer-from-room');
      const assetSelect = $('#transfer-asset-select');
      const assetHint = $('#transfer-asset-hint');

      async function loadAssetsForRoom(roomId) {
        assetSelect.disabled = true;
        assetSelect.innerHTML = '<option value="">Đang tải danh sách thiết bị…</option>';
        if (assetHint) assetHint.textContent = '';
        try {
          const roomPath = roomId === '__none' ? '__none' : encodeURIComponent(roomId);
          const list = await api(`/api/assets/by-room/${roomPath}`);
          assetSelect.innerHTML = '';
          if (!list.length) {
            assetSelect.innerHTML = '<option value="">— Không có thiết bị phù hợp —</option>';
            if (assetHint) assetHint.textContent =
              roomId === '__none'
                ? 'Không có thiết bị hoạt động tốt nào chưa được bố trí phòng và chưa có phiếu chờ.'
                : 'Phòng này không có thiết bị hoạt động tốt nào đủ điều kiện bàn giao.';
            assetSelect.disabled = true;
          } else {
            assetSelect.innerHTML = '<option value="">— Chọn thiết bị —</option>' +
              list.map(a => `<option value="${esc(a.id)}">${esc(a.id)} · ${esc(a.name)}</option>`).join('');
            assetSelect.disabled = false;
            if (assetHint) assetHint.textContent = `${list.length} thiết bị đủ điều kiện bàn giao.`;
          }
        } catch {
          assetSelect.innerHTML = '<option value="">— Lỗi tải danh sách —</option>';
          if (assetHint) assetHint.textContent = 'Không thể tải danh sách thiết bị. Vui lòng thử lại.';
          assetSelect.disabled = true;
        }
      }

      fromSelect?.addEventListener('change', () => {
        // Reset asset selection when room changes
        assetSelect.innerHTML = '<option value="">— Chọn phòng hiện tại trước —</option>';
        assetSelect.disabled = true;
        if (assetHint) assetHint.textContent = 'Chọn phòng hiện tại để xem danh sách thiết bị có thể bàn giao.';
        if (fromSelect.value) {
          loadAssetsForRoom(fromSelect.value);
        }
      });

      // Auto-load for initial value if a room is already selected (e.g. default to __none)
      if (fromSelect?.value) {
        loadAssetsForRoom(fromSelect.value);
      }
    }
  }


  function confirmTransfer(id, cancel = false) {
    confirmAction(
      cancel ? 'Hủy phiếu bàn giao?' : 'Xác nhận bàn giao?',
      cancel ? 'Phiếu sẽ chuyển sang trạng thái đã hủy và hồ sơ tài sản được giữ nguyên.' : 'Xác nhận sẽ cập nhật đơn vị và phòng mới của thiết bị trong cơ sở dữ liệu.',
      async () => {
        if (cancel) {
          await api(`/api/transfers/${id}/cancel`, { method: 'POST' });
          toast('Đã hủy phiếu bàn giao.');
        } else {
          await api(`/api/transfers/${id}/confirm`, { method: 'POST' });
          toast('Đã xác nhận bàn giao và cập nhật vị trí thiết bị thành công!');
        }
        closeModal();
        await reloadAllData();
      }
    );
  }

  function deleteTransfer(id) {
    const t = transfers.find(x => x.id === id);
    if (!t) return;
    confirmAction(
      'Xóa phiếu bàn giao?',
      `Bạn có chắc muốn xóa phiếu ${t.id} của thiết bị ${t.asset_name || t.asset}? Phiếu sẽ bị xóa khỏi danh sách. Vị trí và đơn vị quản lý thiết bị được giữ nguyên.`,
      async () => {
        await api(`/api/transfers/${id}`, { method: 'DELETE' });
        toast('Đã xóa phiếu bàn giao.');
        closeModal();
        await reloadAllData();
      },
      true
    );
  }

  function transferDetail(id) {
    const t = transfers.find(x => x.id === id);
    if (!t) return;
    const statusLabel = { pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', cancelled: 'Đã hủy' };
    const statusKey = t.status === 'pending' ? 'waiting' : t.status === 'cancelled' ? 'rejected' : 'done';
    openModal(
      'Chi tiết phiếu bàn giao',
      `<div class="detail-grid">
        ${[
          ['Mã phiếu', t.id],
          ['Thiết bị', `${t.asset} · ${t.asset_name || t.asset}`],
          ['Phòng đi', t.from || 'Chưa bố trí phòng'],
          ['Đơn vị đi', t.from_unit_name || unitName(t.fromUnit)],
          ['Phòng nhận', t.to],
          ['Đơn vị nhận', t.to_unit_name || unitName(t.toUnit)],
          ['Người nhận', t.receiver],
          ['Ngày lập', t.date ? new Date(t.date).toLocaleDateString('vi-VN') : ''],
          ['Người lập', t.creator_id || ''],
        ].map(([k, v]) => `<div><small>${k}</small><strong>${esc(String(v || ''))}</strong></div>`).join('')}
        <div><small>Trạng thái</small>${badge(statusKey, { waiting: 'Chờ xác nhận', done: 'Đã xác nhận', rejected: 'Đã hủy' })}</div>
        ${t.confirmed_by ? `<div><small>Xác nhận bởi</small><strong>${esc(t.confirmed_by)}</strong></div>` : ''}
      </div>
      <p class="confirm-copy">${esc(t.reason)}</p>`,
      null
    );
  }

  function ticketForm() {
    openModal(
      'Gửi yêu cầu báo hỏng',
      `<div class="form-grid">${selectField('Phòng xảy ra sự cố *', 'room', rooms.map(r => option(r.id, r.id + ' · ' + r.name)).join(''))}<label class="field">Thiết bị (nếu xác định được)<select name="asset" id="ticket-asset"></select></label>${textarea('Mô tả sự cố *', 'description', '', true)}</div>`,
      async f => {
        await api('/api/tickets', { method: 'POST', body: JSON.stringify(f) });
        toast('Đã gửi báo hỏng. Cán bộ quản lý sẽ tiếp nhận và xử lý.');
        closeModal();
        await reloadAllData();
      },
      'Gửi yêu cầu'
    );

    const roomSelect = $('#modal-body select[name="room"]');
    const sync = () => {
      $('#ticket-asset').innerHTML = option('', 'Không xác định / sự cố phòng') +
        assets.filter(a => a.room === roomSelect.value).map(a => option(a.id, a.id + ' · ' + a.name)).join('');
    };
    roomSelect?.addEventListener('change', sync);
    sync();
  }

  function ticketEdit(id, viewOnly = false) {
    const t = tickets.find(x => x.id === id);
    if (!t) return;

    const info = `<p class="confirm-copy"><strong>${esc(t.asset_name || 'Sự cố tại phòng ' + t.room)}</strong><br>${esc(t.description)}<br><small>${esc(t.sender)} · ${esc(t.date)}</small></p>`;

    if (viewOnly || (!hasPerm('repairs.update') && !hasPerm('repairs.assign') && !hasPerm('repairs.confirm'))) {
      openModal(
        'Chi tiết báo hỏng',
        info + `<div class="detail-grid"><div><small>Trạng thái</small>${badge(t.status, ticketStatuses)}</div><div><small>Kỹ thuật viên</small><strong>${esc(t.tech || 'Chưa phân công')}</strong></div></div><p class="confirm-copy">Kết quả: ${esc(t.result || 'Chưa có kết quả xử lý.')}</p>`,
        null
      );
      return;
    }

    const options = primaryRole === 'technician' ? { progress: ticketStatuses.progress, waiting: ticketStatuses.waiting } : ticketStatuses;

    openModal(
      'Xử lý yêu cầu sửa chữa',
      info + `<div class="form-grid">${selectField('Trạng thái yêu cầu', 'status', choices(options, t.status))}${hasPerm('repairs.assign') ? selectField('Phân công kỹ thuật viên', 'tech', option('', 'Chưa phân công', t.tech) + users.filter(u=>u.status==='active'&&u.assignments?.some(a=>a.role_code==='technician')).map(u=>option(u.full_name,u.full_name,t.tech)).join('')) : ''}${field('Chi phí sửa chữa (VNĐ)', 'cost', t.cost, 'number', 'min="0" max="1000000000000" step="1000" required')}${hasPerm('repairs.confirm') ? selectField('Trạng thái thiết bị khi hoàn tất', 'assetStatus', choices(statuses, 'good')) : ''}${textarea('Kết quả hoặc ghi chú xử lý', 'result', t.result)}</div>`,
      async f => {
        await api(`/api/tickets/${id}/process`, { method: 'PATCH', body: JSON.stringify(f) });
        toast('Đã cập nhật tiến độ xử lý báo hỏng.');
        closeModal();
        await reloadAllData();
      }
    );
  }

  function editTicketInfo(id) {
    const t = tickets.find(x => x.id === id);
    if (!t) return;
    openModal(
      'Sửa yêu cầu báo hỏng',
      `<p class="confirm-copy">${esc(t.asset_name || 'Sự cố tại phòng ' + t.room)} · ${esc(t.room)}</p><div class="form-grid">${textarea('Mô tả sự cố *', 'description', t.description, true)}</div>`,
      async f => {
        await api(`/api/tickets/${id}`, { method: 'PUT', body: JSON.stringify(f) });
        toast('Đã cập nhật nội dung báo hỏng.');
        closeModal();
        await reloadAllData();
      }
    );
  }

  function deleteTicket(id) {
    confirmAction(
      'Xóa báo hỏng?',
      'Chỉ xóa yêu cầu mới gửi chưa được tiếp nhận.',
      async () => {
        await api(`/api/tickets/${id}`, { method: 'DELETE' });
        toast('Đã xóa yêu cầu báo hỏng.');
        closeModal();
        await reloadAllData();
      },
      true
    );
  }

  function inventoryForm() {
    openModal(
      'Tạo đợt kiểm kê theo phòng',
      `<div class="form-grid">${field('Tên đợt kiểm kê *', 'name', '', 'text', 'required maxlength="150"')}${selectField('Phòng kiểm kê *', 'room', rooms.map(r => option(r.id, r.id + ' · ' + r.name)).join(''))}</div><p class="confirm-copy">Hệ thống sẽ lấy danh sách tài sản hiện có của phòng thuộc phạm vi quyền hạn để đối chiếu thực tế.</p>`,
      async f => {
        await api('/api/inventories', { method: 'POST', body: JSON.stringify(f) });
        toast('Đã tạo đợt kiểm kê thành công.');
        closeModal();
        await reloadAllData();
      },
      'Tạo đợt kiểm kê'
    );
  }

  async function inventoryEdit(id) {
    const i = await api(`/api/inventories/${id}`);
    inventories = inventories.map(item=>item.id===id?i:item);
    const readonly = i.done || !hasPerm('inventories.record');
    const canEditPhotos = !i.done && hasPerm('inventories.update');
    let attachmentUI;
    const results = { '': 'Chưa ghi nhận', present: 'Có mặt đúng phòng', missing: 'Thiếu / chưa tìm thấy', wrong: 'Sai vị trí', broken: 'Phát hiện hư hỏng' };

    openModal(
      i.done ? 'Kết quả kiểm kê đã chốt' : readonly ? 'Chi tiết đợt kiểm kê' : 'Ghi nhận kiểm kê thực tế',
      `<p class="confirm-copy">${esc(i.name)} · ${esc(i.room)}<br>${esc(i.checker)}<br>Phải đối chiếu mã, phòng và tình trạng từng thiết bị trước khi chốt.</p><div class="inventory-items">${i.items.map((x, n) => `<section class="inventory-item"><strong>${esc(x.asset)} · ${esc(x.name)}</strong><small>Hồ sơ: ${esc(i.room)} · ${statuses[x.expectedStatus] || x.expectedStatus}</small><div class="form-grid">${selectField('Kết quả thực tế', 'item' + n, choices(results, x.result), readonly ? 'disabled' : '')}${selectField('Tình trạng thực tế', 'actual' + n, option('', 'Chưa ghi nhận', x.actualStatus) + choices(statuses, x.actualStatus), readonly ? 'disabled' : '')}${field('Phòng thực tế (để trống nếu chưa tìm thấy)', 'room' + n, x.observedRoom || '', 'text', `maxlength="30" ${readonly ? 'readonly' : ''}`)}${field('Mô tả minh chứng / số biên bản', 'evidence' + n, x.evidence || '', 'text', `maxlength="500" ${readonly ? 'readonly' : ''}`)}${textarea('Ghi chú xác minh', 'note' + n, x.note || '')}</div>${window.InventoryAttachments.markup(x, canEditPhotos)}</section>`).join('')}</div>${textarea('Thiết bị thừa / ngoài danh sách cần xác minh', 'extras', i.extras || '')}${readonly ? '' : `<label class="field full" style="margin-top:18px"><span><input type="checkbox" name="finalize" value="yes" style="width:auto"> Tôi đã đối chiếu từng mã thiết bị, số liệu và thực tế khớp chính xác</span></label>`}<h3 class="history-title">Lịch sử ghi nhận</h3>${(i.audit || []).map(a => `<div class="history-item">${esc(a.summary)}${Array.isArray(a.items) ? a.items.map(item => { const photos = [...(item.attachments || []), ...(item.removedAttachments || [])]; return photos.length ? `<p>${esc(item.asset)}</p>${window.InventoryAttachments.gallery(photos, true)}` : ''; }).join('') : ''}</div>`).join('') || '<p class="muted">Chưa có lần ghi nhận.</p>'}`,
      readonly ? null : async f => {
        if(attachmentUI?.hasPending())throw new Error('Chờ tải hoặc gỡ ảnh hoàn tất trước khi lưu kết quả.');
        if(attachmentUI?.hasErrors())throw new Error('Có ảnh chưa tải lên thành công. Hãy chọn lại hoặc gỡ ảnh bị lỗi trước khi lưu kết quả.');
        const proposed = i.items.map((x, n) => ({
          ...x,
          result: f['item' + n],
          actualStatus: f['actual' + n],
          observedRoom: (f['room' + n] || '').trim().toUpperCase(),
          evidence: (f['evidence' + n] || '').trim(),
          note: (f['note' + n] || '').trim()
        }));

        await api(`/api/inventories/${id}/record`, {
          method: 'PATCH',
          body: JSON.stringify({
            items: proposed,
            extras: f.extras,
            finalize: f.finalize === 'yes'
          })
        });

        toast(f.finalize === 'yes' ? 'Đã chốt kiểm kê thành công!' : 'Đã lưu ghi nhận kiểm kê thực tế.');
        closeModal();
        await reloadAllData();
      },
      'Lưu kết quả'
    );

    if (readonly) {
      $('#modal-body').querySelectorAll('textarea').forEach(el => el.readOnly = true);
    }
    attachmentUI=window.InventoryAttachments.mount($('#modal-body'),i,canEditPhotos,api);
  }

  function editInventoryInfo(id) {
    const i = inventories.find(x => x.id === id);
    if (!i) return;
    openModal(
      'Sửa thông tin đợt kiểm kê',
      `<div class="form-grid">${field('Tên đợt kiểm kê *', 'name', i.name, 'text', 'required maxlength="150"')}${field('Người kiểm kê *', 'checker', i.checker, 'text', 'required maxlength="150"')}</div>`,
      async f => {
        await api(`/api/inventories/${id}`, { method: 'PUT', body: JSON.stringify(f) });
        toast('Đã cập nhật đợt kiểm kê.');
        closeModal();
        await reloadAllData();
      }
    );
  }

  function deleteInventory(id) {
    confirmAction(
      'Xóa đợt kiểm kê?',
      'Chỉ xóa đợt chưa có ghi nhận thực tế và chưa chốt.',
      async () => {
        await api(`/api/inventories/${id}`, { method: 'DELETE' });
        toast('Đã xóa đợt kiểm kê.');
        closeModal();
        await reloadAllData();
      },
      true
    );
  }

  function userForm(id) {
    const u = id ? users.find(x => x.id === id) : null;
    openModal(
      u ? 'Sửa thông tin tài khoản' : 'Thêm tài khoản người dùng',
      `<div class="form-grid">${field('Họ tên *', 'name', u?.full_name || u?.name || '', 'text', 'required maxlength="100"')}${field('Email *', 'email', u?.email || '', 'email', 'required maxlength="150"')}${field(u ? 'Đổi mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu khởi tạo *', 'password', '', 'password', u ? '' : 'required minlength="6"')}${hasPerm('users.assign_role') ? selectField('Vai trò', 'role', choices(roleNames, u?.role || 'lecturer')) : ''}${selectField('Đơn vị phụ trách (bắt buộc với vai trò theo đơn vị)', 'unit_id', option('', 'Chọn đơn vị',u?.assignments?.[0]?.unit_id||'')+units.map(unit=>option(unit.id,unit.name,u?.assignments?.[0]?.unit_id||'')).join(''))}<label class="field">Trạng thái<select name="active"><option value="true" ${u?.status === 'active' || u?.active !== false ? 'selected' : ''}>Đang hoạt động</option><option value="false" ${u?.status === 'disabled' || u?.active === false ? 'selected' : ''}>Đã khóa</option></select></label></div>`,
      async f => {
        f.active = f.active === 'true';
        if (u) {
          await api(`/api/users/${u.id}`, { method: 'PUT', body: JSON.stringify(f) });
          toast('Đã cập nhật tài khoản.');
        } else {
          await api('/api/users', { method: 'POST', body: JSON.stringify(f) });
          toast('Đã tạo tài khoản mới.');
        }
        closeModal();
        await reloadAllData();
      }
    );
  }

  function deleteUser(id) {
    const u = users.find(x => x.id === id);
    if (!u) return;
    confirmAction(
      'Xóa tài khoản?',
      `Bạn có chắc chắn muốn xóa tài khoản của ${u.full_name || u.name}? Hệ thống sẽ chặn xóa nếu đây là quản trị viên hoạt động cuối cùng.`,
      async () => {
        await api(`/api/users/${id}`, { method: 'DELETE' });
        toast('Đã xóa tài khoản.');
        closeModal();
        await reloadAllData();
      },
      true
    );
  }

  let exportingReport=false;
  async function exportReport(type) {
    if(dataState !== 'ready' || !hasPerm('reports.export') || exportingReport) return;
    exportingReport=true;
    try {
      const queryParams = assetQuery();
      const format=$('#report-export-format')?.value==='csv'?'csv':'xlsx';
      queryParams.set('format',format);
      const endpoint = type === 'tickets' ? `/api/reports/export-tickets?${queryParams}` : `/api/reports/export-assets?${queryParams}`;
      const data = await api(endpoint);
      // Response.text() strips UTF-8 BOM; restore it in the actual downloaded CSV.
      const contents=format==='csv'?(data.startsWith('\ufeff')?data:'\ufeff'+data):data;
      const blob = new Blob([contents], { type: format==='csv'?'text/csv;charset=utf-8':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `uniassets-${type === 'tickets' ? 'sua-chua' : 'tai-san'}.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`Đã xuất tệp ${format==='xlsx'?'Excel':'CSV'} thành công.`);
    } catch (err) {
      toast(err.message || 'Không thể xuất báo cáo.');
    } finally {exportingReport=false;}
  }

  // Event Listeners
  document.addEventListener('click', async event => {
    const target = event.target.closest('[data-action]');
    if (!target || target.disabled) return;
    const id = target.dataset.id;
    const action = target.dataset.action;

    const actions = {
      'data-retry': () => initialize(),
      'asset-add': () => assetForm(),
      'asset-edit': () => assetForm(id),
      'asset-view': () => assetDetail(id),
      'asset-status': () => statusForm(id),
      'asset-delete': () => deleteAsset(id),
      'room-add': () => roomForm(),
      'room-edit': () => roomForm(id),
      'room-delete': () => deleteRoom(id),
      'unit-add': () => unitForm(),
      'unit-edit': () => unitForm(id),
      'unit-delete': () => deleteUnit(id),
      'transfer-add': () => transferForm(),
      'transfer-view': () => transferDetail(id),
      'transfer-edit': () => transferForm(id),
      'transfer-delete': () => deleteTransfer(id),
      'transfer-confirm': () => confirmTransfer(id),
      'transfer-cancel': () => confirmTransfer(id, true),
      'ticket-add': ticketForm,
      'ticket-edit': () => ticketEdit(id),
      'ticket-view': () => ticketEdit(id, true),
      'ticket-info-edit': () => editTicketInfo(id),
      'ticket-delete': () => deleteTicket(id),
      'inventory-add': inventoryForm,
      'inventory-edit': () => inventoryEdit(id),
      'inventory-info-edit': () => editInventoryInfo(id),
      'inventory-delete': () => deleteInventory(id),
      'user-add': () => userForm(),
      'user-edit': () => userForm(id),
      'user-delete': () => deleteUser(id),
      'export-assets': () => exportReport('assets'),
      'export-tickets': () => exportReport('tickets'),
      'page': () => { page = Number(id); return reloadAllData(); },
      'room-assets': () => {
        roomFilter = id;
        unitFilter = '';
        search = '';
        statusFilter = '';
        page = 1;
        location.hash = 'assets';
      }
    };

    try {
      await actions[action]?.();
    } catch (error) {
      toast(error.message || 'Không thể thực hiện thao tác. Vui lòng thử lại.');
    }
  });

  // Filter & Search
  document.addEventListener('input', event => {
    if (event.target.id === 'asset-search') {
      search = event.target.value;
    }
  });

  document.addEventListener('keydown', event => {
    if (event.target.id === 'asset-search' && event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) {
      event.preventDefault();
    }
  });

  document.addEventListener('submit', event => {
    if (event.target.id === 'search-form') {
      event.preventDefault();
      search = $('#asset-search').value.trim();
      page = 1;
      reloadAssetsOnly();
    }
  });

  document.addEventListener('click', event => {
    if (event.target.id === 'clear-search') {
      search = '';
      page = 1;
      reloadAssetsOnly();
    }
  });

  document.addEventListener('change', event => {
    if (event.target.id === 'unit-filter') { unitFilter = event.target.value; page = 1; reloadAssetsOnly(); }
    if (event.target.id === 'status-filter') { statusFilter = event.target.value; page = 1; reloadAssetsOnly(); }
    if (event.target.id === 'room-filter') { roomFilter = event.target.value; page = 1; reloadAssetsOnly(); }
  });

  // Modal Form Submission
  $('#modal-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!submitHandler) return;
    try {
      await submitHandler(Object.fromEntries(new FormData(event.target)));
    } catch (error) {
      $('#form-error').textContent = error.message || 'Không thể lưu thay đổi.';
    }
  });

  $('#modal-close')?.addEventListener('click', closeModal);
  $('#modal-cancel')?.addEventListener('click', closeModal);

  // Login Form Submission
  $('#login-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const email = $('#login-email').value;
    const password = $('#login-password').value;
    const errEl = $('#login-error');
    errEl.textContent = '';

    try {
      if(setupRequired){
        await api('/api/auth/setup',{method:'POST',body:JSON.stringify({name:$('#setup-name').value,email,password})});
        setupRequired=false;$('#setup-name-field').hidden=true;$('#setup-name').required=false;$('#login-password').minLength=0;$('#login-password').autocomplete='current-password';
        $('#login-title').textContent='Đăng nhập hệ thống';$('#login-submit').textContent='Đăng nhập';
      }
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      toast('Đăng nhập thành công!');
      closeLoginDialog();
      await reloadAllData();
    } catch (err) {
      errEl.textContent = err.message || 'Đăng nhập không thành công.';
    }
  });

  // Logout button
  $('#logout-btn')?.addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch { return; }
    currentUser = null;
    userPerms.clear();
    clearBusinessData();
    dataState = 'auth';
    toast('Đã đăng xuất.');
    showLoginDialog();
    render();
  });

  // Mobile menu toggle
  $('#menu-toggle')?.addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#navigation')?.addEventListener('click', () => $('#sidebar').classList.remove('open'));

  // Hash Navigation & Route Guards
  window.addEventListener('hashchange', () => {
    const next = location.hash.slice(1) || 'overview';
    const valid = allowedRoutes();
    if (!valid.includes(next)) {
      toast('Bạn không có quyền truy cập vào mục này.');
      route = valid[0] || 'overview';
      history.replaceState(null, '', '#' + route);
    } else {
      route = next;
    }
    page = 1;
    reloadAllData();
  });

  // Initialize
  route = location.hash.slice(1) || 'overview';
  async function initialize(){
    dataState = 'loading';render();
    try{
      const status=await api('/api/auth/status');setupRequired=status.setupRequired;
      if(setupRequired){
        $('#setup-name-field').hidden=false;$('#setup-name').required=true;
        $('#login-title').textContent='Tạo quản trị viên đầu tiên';
        $('.login-sub').textContent='SQL Server đã kết nối. Hãy tạo tài khoản quản trị để bắt đầu.';
        $('#login-password').minLength=12;$('#login-password').autocomplete='new-password';
        $('#login-submit').textContent='Tạo tài khoản và đăng nhập';dataState='auth';render();showLoginDialog();return;
      }
      await reloadAllData();
    }catch(error){dataState='error';closeLoginDialog();render();}
  }
  initialize();
  // Recheck the real backend while idle and whenever this window becomes active.
  let checkingConnection = false;
  async function verifyDatabaseConnection() {
    if(dataState !== 'ready' || document.hidden || checkingConnection) return;
    checkingConnection = true;
    try { await api('/api/auth/status', {signal: AbortSignal.timeout(3500)}); }
    catch { /* api() clears cached business data and renders the retry screen. */ }
    finally { checkingConnection = false; }
  }
  setInterval(verifyDatabaseConnection, 1000);
  window.addEventListener('focus', verifyDatabaseConnection);
  document.addEventListener('visibilitychange', verifyDatabaseConnection);
  window.addEventListener('offline', () => {
    ++loadVersion;
    dataState = 'error';clearBusinessData();
    closeModal();closeLoginDialog();render();
  });
})();
