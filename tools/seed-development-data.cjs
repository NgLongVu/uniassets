'use strict';
// Explicit, opt-in local test data. Every mutation goes through the application's API.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const { request } = require(path.join(root, 'web/node_modules/@playwright/test'));
const zero = '00000000-0000-0000-0000-000000000000';
const mark = '[KIỂM THỬ]';
const journalPath = path.join(root, '.local/test-data-manifest.json');
const clients = [];

function persist(journal) {
  const temporary = journalPath + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(journal, null, 2), 'utf8');
  fs.renameSync(temporary, journalPath);
}
function decode(value) {
  return value.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#([0-9]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10))).replaceAll('&quot;', '"').replaceAll('&amp;', '&');
}
async function login(account) {
  if (!account) throw new Error('Thiếu tài khoản thử trong .local/demo-accounts.json; không tự tạo hoặc reset.');
  const client = await request.newContext({ baseURL: 'http://127.0.0.1:5180' });
  clients.push(client);
  const verifier = crypto.randomBytes(32).toString('base64url');
  const authorize = '/connect/authorize?' + new URLSearchParams({ client_id: 'uniassets-web', response_type: 'code',
    redirect_uri: 'http://127.0.0.1:4200/callback', scope: 'openid profile offline_access uniassets_api',
    state: crypto.randomBytes(16).toString('hex'), nonce: crypto.randomBytes(16).toString('hex'),
    code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url') });
  const start = await client.get(authorize, { maxRedirects: 0 });
  assert.equal(start.status(), 302, 'Không mở được bước đăng nhập OIDC.');
  const html = await (await client.get(start.headers().location)).text();
  const field = name => decode((html.match(new RegExp('<input[^>]*name="' + name + '"[^>]*>'))?.[0] ?? '').match(/value="([^"]*)"/)?.[1] ?? '');
  const signed = await client.post('/account/login', { maxRedirects: 0, form: { Email: account.Email, Password: account.Password,
    ReturnUrl: field('ReturnUrl'), __RequestVerificationToken: field('__RequestVerificationToken') } });
  assert.equal(signed.status(), 302, 'Đăng nhập không thành công; không thử lại mật khẩu hoặc reset tài khoản.');
  const granted = await client.get(signed.headers().location, { maxRedirects: 0 });
  assert.equal(granted.status(), 302);
  const callback = new URL(granted.headers().location);
  assert.equal(callback.searchParams.has('error'), false);
  const exchanged = await client.post('/connect/token', { form: { client_id: 'uniassets-web', grant_type: 'authorization_code',
    redirect_uri: 'http://127.0.0.1:4200/callback', code: callback.searchParams.get('code'), code_verifier: verifier } });
  assert.equal(exchanged.status(), 200);
  const token = (await exchanged.json()).access_token;
  const api = async (method, route, data) => {
    const response = await client.fetch('/api/v1/' + route, { method, headers: { Authorization: 'Bearer ' + token }, ...(data === undefined ? {} : { data }) });
    if (!response.ok()) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(`${method} ${route}: HTTP ${response.status()} ${detail.title ?? ''}`);
    }
    return response.status() === 204 ? null : response.json();
  };
  return {
    api,
    async all(route) {
      const rows = [];
      for (let page = 1; page <= 100; page++) {
        const data = await api('GET', `${route}?page=${page}&pageSize=100`);
        rows.push(...data.items); if (rows.length >= data.total) return rows;
      }
      throw new Error('Danh sách quá lớn cho công cụ seed local.');
    },
    async photo(item, version, buffer) {
      const response = await client.post(`/api/v1/inventory-items/${item}/attachments`, { headers: { Authorization: 'Bearer ' + token },
        multipart: { version, file: { name: 'minh-chung-kiem-thu.png', mimeType: 'image/png', buffer } } });
      if (!response.ok()) throw new Error('Không lưu được ảnh kiểm thử, HTTP ' + response.status());
      return response.json();
    },
    async excel() {
      const response = await client.get('/api/v1/reports/export', { headers: { Authorization: 'Bearer ' + token } });
      assert.equal(response.status(), 200); return response.body();
    },
    async logout() { await api('POST', 'auth/logout', {}); },
  };
}

(async () => {
  if (!process.argv.includes('--allow-development-seed')) throw new Error('Cần --allow-development-seed để chủ động nạp dữ liệu kiểm thử.');
  const config = JSON.parse(fs.readFileSync(path.join(root, '.local/development.json'), 'utf8'));
  if (config.database !== 'uniassets_dev' || config.port !== 55432 || config.username !== 'uniassets_dev') throw new Error('Chỉ hỗ trợ PostgreSQL phát triển uniassets_dev trên loopback cổng 55432.');
  const accounts = JSON.parse(fs.readFileSync(path.join(root, '.local/demo-accounts.json'), 'utf8'));
  const account = role => accounts.find(x => x.Role === role);
  const admin = await login(account('admin'));
  const lecturer = await login(account('lecturer'));
  const technician = await login(account('technician'));
  const auditor = await login(account('inventory'));
  const actor = await admin.api('GET', 'auth/me');
  assert(actor.roles.some(x => x.roleCode === 'admin' && x.scopeType === 'all'));
  let journal = fs.existsSync(journalPath) ? JSON.parse(fs.readFileSync(journalPath, 'utf8')) : { dataset: 'uniassets-local-test-v1', steps: {}, completed: false };
  assert.equal(journal.dataset, 'uniassets-local-test-v1');
  const catalog = {};
  async function ensure(kind, key, input, api = admin) {
    catalog[kind] ??= kind === 'units' ? await admin.api('GET', 'units') : await admin.all(kind);
    let row = catalog[kind].find(x => kind === 'units' ? x.id === key : kind === 'assets' || kind === 'rooms' ? x.code === key :
      kind === 'transfers' ? x.reason === key : kind === 'tickets' ? x.description === key : x.name === key);
    if (row) {
      if (kind === 'units' || kind === 'assets' || kind === 'rooms') assert(row.name.includes(mark), 'Trùng mã với dữ liệu không do công cụ tạo: ' + key);
      return row;
    }
    row = await api.api('POST', kind, input); catalog[kind].push(row); return row;
  }
  async function once(key, operation) {
    if (journal.steps[key]) return;
    await operation(); journal.steps[key] = true; persist(journal);
  }
  const currentAsset = async code => (await admin.api('GET', 'assets?search=' + encodeURIComponent(code) + '&pageSize=100')).items.find(x => x.code === code);
  async function transfer(key, asset, room, unit, outcome) {
    const reason = `${mark} ${key}`;
    const row = await ensure('transfers', reason, { assetId: asset.id, toUnitId: unit, toRoomId: room?.id ?? null,
      receiver: 'Cán bộ nhận thiết bị kiểm thử', reason, version: zero });
    if (outcome && row.status === 'pending') Object.assign(row, await admin.api('POST', `transfers/${row.id}/${outcome}`, { version: row.version }));
    if (outcome) assert.equal(row.status, outcome === 'confirm' ? 'confirmed' : 'cancelled');
    return row;
  }
  if (!journal.completed) {
    const units = await admin.api('GET', 'units');
    assert(units.some(x => x.id === 'KHOA_DEMO') && units.some(x => x.id === 'BM_DEMO'), 'Thiếu đơn vị đang cấp quyền cho các tài khoản thử.');
    for (const unit of [
      ['TEST_HTTT', 'Bộ môn Hệ thống thông tin', 'department', 'KHOA_DEMO'],
      ['TEST_KT', 'Khoa Kinh tế', 'faculty', 'TRUONG'],
      ['TEST_QTKD', 'Bộ môn Quản trị kinh doanh', 'department', 'TEST_KT'],
    ]) await ensure('units', unit[0], { id: unit[0], name: `${mark} ${unit[1]}`, type: unit[2], parentId: unit[3], version: zero });
    const rooms = {};
    for (const [code, name, unitId] of [
      ['TEST-P101', 'Phòng máy lập trình', 'BM_DEMO'], ['TEST-P102', 'Phòng thực hành mạng', 'BM_DEMO'],
      ['TEST-KHO', 'Kho thiết bị dự phòng', 'BM_DEMO'], ['TEST-P201', 'Phòng Hệ thống thông tin', 'TEST_HTTT'],
      ['TEST-KT101', 'Phòng thực hành Kinh tế', 'TEST_QTKD'],
    ]) rooms[code] = await ensure('rooms', code, { code, name: `${mark} ${name}`, unitId, version: zero });
    const names = [
      ['Laptop Dell Latitude 7420', 'Máy tính', 18500000], ['Máy tính HP ProDesk 400', 'Máy tính', 12500000],
      ['Máy chiếu Epson EB-E01', 'Máy chiếu', 9800000], ['Máy in Canon LBP2900', 'Máy in', 4200000],
      ['Laptop Lenovo ThinkPad T14', 'Máy tính', 22500000], ['Màn hình Dell P2422H', 'Màn hình', 4800000],
      ['Máy tính Lenovo ThinkCentre', 'Máy tính', 13900000], ['Switch TP-Link 24 cổng', 'Thiết bị mạng', 3200000],
      ['Bộ phát Wi-Fi TP-Link AX3000', 'Thiết bị mạng', 1850000], ['Máy chiếu BenQ MS550', 'Máy chiếu', 8500000],
      ['Máy tính thực hành mạng 01', 'Máy tính', 11800000], ['Máy tính thực hành mạng 02', 'Máy tính', 11800000],
      ['Máy tính thực hành mạng 03', 'Máy tính', 11800000], ['Máy tính thực hành mạng 04', 'Máy tính', 11800000],
      ['Router MikroTik hEX', 'Thiết bị mạng', 2100000], ['Switch Cisco 2960', 'Thiết bị mạng', 7200000],
      ['Bộ lưu điện APC 1000VA', 'Bộ lưu điện', 5100000], ['Tủ rack mạng 12U', 'Nội thất', 3900000],
      ['Máy in dự phòng Brother', 'Máy in', 4600000], ['Máy tính cũ ngừng sử dụng', 'Máy tính', 6500000],
      ['Máy chiếu dự phòng ViewSonic', 'Máy chiếu', 7900000], ['Màn hình dự phòng LG 24 inch', 'Màn hình', 3200000],
      ['Máy chủ thực hành Dell T350', 'Máy chủ', 48500000], ['Máy tính HTTT 01', 'Máy tính', 15200000],
      ['Máy tính HTTT 02', 'Máy tính', 15200000], ['Máy quét Canon LiDE 400', 'Máy quét', 2650000],
      ['Máy tính kế toán 01', 'Máy tính', 14200000], ['Máy tính kế toán 02', 'Máy tính', 14200000],
      ['Laptop mới chờ bố trí', 'Máy tính', 17900000], ['Máy chiếu cũ thanh lý', 'Máy chiếu', 5500000],
    ];
    const assets = [];
    for (let i = 0; i < names.length; i++) {
      const number = i + 1, code = 'TEST-TS-' + String(number).padStart(3, '0');
      const unitId = number >= 23 && number <= 26 ? 'TEST_HTTT' : number === 27 || number === 28 ? 'TEST_QTKD' : 'BM_DEMO';
      const asset = await ensure('assets', code, { code, name: `${mark} ${names[i][0]}`, category: names[i][1], unitId, roomId: null,
        price: names[i][2], bought: `2025-${String((i % 9) + 1).padStart(2, '0')}-15`, warranty: `2028-${String((i % 9) + 1).padStart(2, '0')}-15`,
        note: `${mark} Dữ liệu tự tạo để thử chức năng, không phải tài sản thật của trường.`, version: zero });
      assets.push(asset);
      if (number <= 28) await once('place-' + code, async () => {
        const room = rooms[number <= 10 ? 'TEST-P101' : number <= 18 ? 'TEST-P102' : number <= 22 ? 'TEST-KHO' : number <= 26 ? 'TEST-P201' : 'TEST-KT101'];
        await transfer('Bố trí ban đầu ' + code, asset, room, unitId, 'confirm');
      });
    }
    console.log('Đã có 5 phòng và 30 tài sản kiểm thử.');
    await once('additional-transfers', async () => {
      await transfer('Chờ nhận nội bộ TEST-TS-007', assets[6], rooms['TEST-P102'], 'BM_DEMO');
      await transfer('Chờ nhận liên bộ môn TEST-TS-008', assets[7], rooms['TEST-P201'], 'TEST_HTTT');
      await transfer('Laptop mới chờ đưa vào kho TEST-TS-029', assets[28], rooms['TEST-KHO'], 'BM_DEMO');
      await transfer('Phiếu đã hủy TEST-TS-009', assets[8], rooms['TEST-KHO'], 'BM_DEMO', 'cancel');
      await transfer('Điều chuyển sang Khoa Kinh tế TEST-TS-010', assets[9], rooms['TEST-KT101'], 'TEST_QTKD', 'confirm');
    });
    const tech = await technician.api('GET', 'auth/me');
    for (const [number, description, desired, cost] of [
      [1, 'Laptop không khởi động, chờ tiếp nhận', 'new', 0], [2, 'Máy tính lỗi nguồn, đã phân công', 'received', 0],
      [3, 'Máy chiếu chập chờn, đang xử lý', 'progress', 450000], [4, 'Máy in kẹt giấy, chờ xác nhận hoàn tất', 'waiting', 650000],
      [5, 'Laptop đã thay ổ SSD và nghiệm thu', 'done', 1250000], [6, 'Màn hình nứt, từ chối sửa do không khả thi', 'rejected', 0],
      [0, 'Ổ điện phòng P101 bị lỏng, sự cố không gắn tài sản', 'new', 0],
    ]) await once('ticket-' + number, async () => {
      const creator = number === 1 || number === 0 ? lecturer : admin;
      let ticket = await ensure('tickets', `${mark} ${description}`, { assetId: number ? assets[number - 1].id : null,
        roomId: rooms['TEST-P101'].id, description: `${mark} ${description}`, version: zero }, creator);
      if (desired === 'rejected' && ticket.status === 'new') ticket = await admin.api('POST', `tickets/${ticket.id}/progress`, { status: 'rejected', result: `${mark} Không thể khắc phục với chi phí hợp lý; chờ xử lý tài sản.`, cost: 0, version: ticket.version });
      if (['received', 'progress', 'waiting', 'done'].includes(desired) && ticket.status === 'new') ticket = await admin.api('POST', `tickets/${ticket.id}/assign`, { technicianId: tech.userId, version: ticket.version });
      for (const next of ['progress', 'waiting', 'done']) {
        const order = ['new', 'received', 'progress', 'waiting', 'done'];
        if (order.indexOf(next) > order.indexOf(desired) || order.indexOf(next) <= order.indexOf(ticket.status)) continue;
        const caller = next === 'done' ? admin : technician;
        ticket = await caller.api('POST', `tickets/${ticket.id}/progress`, { status: next,
          result: `${mark} ${next === 'done' ? 'Đã kiểm tra, xác nhận thiết bị hoạt động tốt.' : next === 'waiting' ? 'Đã sửa xong, đề nghị xác nhận.' : 'Đang kiểm tra linh kiện và khắc phục sự cố.'}`, cost, version: ticket.version });
      }
      assert.equal(ticket.status, desired);
    });
    for (const [number, status] of [[19, 'broken'], [20, 'retired'], [30, 'retired']]) await once('status-' + number, async () => {
      const asset = await currentAsset(assets[number - 1].code);
      if (asset.status !== status) await admin.api('POST', `assets/${asset.id}/status`, { status, reason: `${mark} Chuẩn bị tình trạng tài sản để kiểm thử bộ lọc và báo cáo.`, version: asset.version });
    });
    const sharp = require('sharp');
    const picture = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="420"><rect width="720" height="420" fill="#eaf1f8"/><rect x="190" y="60" width="340" height="220" rx="12" fill="#173b64"/><rect x="208" y="78" width="304" height="184" fill="#80b2d8"/><path d="M150 310 H570 L530 280 H190Z" fill="#52677e"/><text x="360" y="365" font-family="Arial" font-size="26" text-anchor="middle" fill="#173b64">ANH MINH CHUNG KIEM THU</text><text x="360" y="395" font-family="Arial" font-size="17" text-anchor="middle" fill="#52677e">Du lieu minh hoa - khong phai anh tai san that</text></svg>`)).png().toBuffer();
    const inventories = [
      ['open', 'Kiểm kê P101 - đang ghi nhận, còn chênh lệch', 'TEST-P101', 'BM_DEMO'],
      ['final', 'Kiểm kê P102 - đã chốt, có minh chứng', 'TEST-P102', 'BM_DEMO'],
      ['draft', 'Kiểm kê P201 - mới tạo, chưa ghi nhận', 'TEST-P201', 'KHOA_DEMO'],
    ];
    for (const [key, title, roomCode, unitId] of inventories) {
      const inv = await ensure('inventories', `${mark} ${title}`, { name: `${mark} ${title}`, roomId: rooms[roomCode].id, unitId, version: zero }, auditor);
      if (key === 'draft') continue;
      await once('record-' + key, async () => {
        const detail = await auditor.api('GET', 'inventories/' + inv.id);
        if (detail.header.status === 'finalized') return;
        const active = detail.items.filter(x => x.isActive), rows = key === 'open' ? active.slice(0, 6) : active;
        await auditor.api('POST', `inventories/${inv.id}/record`, { version: detail.header.version, items: rows.map((item, i) => ({ id: item.id,
          result: key === 'open' && i === rows.length - 1 ? 'missing' : item.expectedStatus === 'broken' ? 'broken' : 'present', actualStatus: item.expectedStatus,
          observedRoomId: key === 'open' && i === rows.length - 1 ? null : rooms[roomCode].id,
          note: `${mark} ${key === 'open' && i === rows.length - 1 ? 'Chưa tìm thấy tại phòng, cần đối chiếu.' : 'Đã đối chiếu hồ sơ hiện tại.'}` })) });
      });
      await once('photo-' + key, async () => {
        const detail = await auditor.api('GET', 'inventories/' + inv.id);
        if (detail.header.status === 'finalized') return;
        const item = detail.items.find(x => x.isActive);
        if (!item.attachments.length) await auditor.photo(item.id, detail.header.version, picture);
      });
      if (key === 'open') await once('inventory-extra', async () => {
        const detail = await auditor.api('GET', 'inventories/' + inv.id);
        if (!detail.extras.some(x => x.description === `${mark} Bộ loa chưa có trong danh sách tài sản của phòng.`))
          await auditor.api('POST', `inventories/${inv.id}/extras`, { version: detail.header.version, description: `${mark} Bộ loa chưa có trong danh sách tài sản của phòng.` });
      });
      if (key === 'final') await once('finalize-inventory', async () => {
        const detail = await auditor.api('GET', 'inventories/' + inv.id);
        if (detail.header.status === 'open') await auditor.api('POST', `inventories/${inv.id}/finalize`, { version: detail.header.version });
      });
    }
  } else console.log('Bộ dữ liệu đã được tạo trước đó; chỉ đọc kiểm tra, không đặt lại trạng thái bạn đã thao tác.');

  const assets = await admin.all('assets'), transfers = await admin.all('transfers'), tickets = await admin.all('tickets'), inventories = await admin.all('inventories');
  const seeded = assets.filter(x => x.code.startsWith('TEST-TS-'));
  assert.equal(seeded.length, 30);
  const report = await admin.api('GET', 'reports/summary');
  assert.equal(report.assets, assets.length); assert.equal(report.assetValue, assets.reduce((sum, x) => sum + x.price, 0));
  const techTickets = await technician.all('tickets');
  const techActor = await technician.api('GET', 'auth/me');
  assert(techTickets.every(x => x.technicianId === techActor.userId));
  const me = await lecturer.api('GET', 'auth/me');
  assert((await lecturer.all('tickets')).every(x => x.creatorId === me.userId));
  assert((await lecturer.all('assets')).every(x => x.unitId === 'BM_DEMO'));
  const ExcelJS = require('exceljs'); const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(await admin.excel());
  assert.equal(workbook.getWorksheet('Tài sản').rowCount, assets.length + 1);
  journal.completed = true; journal.completedAt ??= new Date().toISOString();
  journal.summary = { assets: seeded.length, rooms: (await admin.all('rooms')).filter(x => x.code.startsWith('TEST-')).length,
    transfers: transfers.filter(x => x.reason.startsWith(mark)).length, tickets: tickets.filter(x => x.description.startsWith(mark)).length,
    inventories: inventories.filter(x => x.name.startsWith(mark)).length,
    assetStatuses: Object.fromEntries(['good', 'broken', 'repair', 'retired'].map(s => [s, seeded.filter(x => x.status === s).length])),
    pendingTransfers: transfers.filter(x => x.reason.startsWith(mark) && x.status === 'pending').length,
    technicianTickets: techTickets.length, lecturerTickets: (await lecturer.all('tickets')).length };
  persist(journal);
  console.log(JSON.stringify(journal.summary, null, 2));
  for (const api of [admin, lecturer, technician, auditor]) await api.logout();
  console.log('PASS: dữ liệu đã lưu, phân quyền đọc đúng và Excel mở được. Không tạo/reset tài khoản.');
})().catch(error => { console.error('Dừng nạp dữ liệu: ' + error.message); process.exitCode = 1; }).finally(async () => { for (const client of clients) await client.dispose(); });
