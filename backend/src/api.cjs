'use strict';

const url = require('node:url');
const { getDb } = require('./db.cjs');
const {
  verifyPassword,
  createSession,
  revokeSession,
  checkRateLimit,
  recordFailedAttempt,
  clearFailedAttempts
} = require('./auth.cjs');
const {
  PERMISSIONS,
  ROLES,
  hasPermission,
  getAllowedUnitsForPermission
} = require('./permissions.cjs');
const { authenticateRequest, parseCookies, logAudit } = require('./middleware.cjs');

const userService = require('./services/userService.cjs');
const unitService = require('./services/unitService.cjs');
const roomService = require('./services/roomService.cjs');
const assetService = require('./services/assetService.cjs');
const transferService = require('./services/transferService.cjs');
const ticketService = require('./services/ticketService.cjs');
const inventoryService = require('./services/inventoryService.cjs');
const inventoryAttachments = require('./services/inventoryAttachmentService.cjs');
const reportService = require('./services/reportService.cjs');

function sendJson(res, statusCode, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  res.end(body);
}

function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8', headers = {}) {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  res.end(text);
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) {
        reject(new Error('Kích thước yêu cầu quá lớn.'));
      }
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Dữ liệu JSON không hợp lệ.'));
      }
    });
    req.on('error', reject);
  });
}

async function handleApiRequest(req, res) {
  const parsedUrl = new URL(req.url, 'http://localhost');
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();
  const query = Object.fromEntries(parsedUrl.searchParams.entries());
  const clientIp = req.socket.remoteAddress || '127.0.0.1';

  try {
    await require('./ssmsConnection.cjs').requireSsmsConnection();
    // Even an empty permission scope must never mask an unavailable database.
    await getDb().prepare('SELECT 1 AS connected').get();
    if(pathname==='/api/auth/status'&&method==='GET'){
      return sendJson(res,200,{setupRequired:await require('./bootstrap.cjs').needsSetup(),databaseProvider:require('./db.cjs').provider,databaseConnected:true});
    }
    if(pathname==='/api/auth/setup'&&method==='POST'){
      if(req.headers.origin!==`http://${req.headers.host}`)return sendJson(res,403,{error:'Chỉ khởi tạo từ trang UniAssets trên máy này.'});
      const created=await require('./bootstrap.cjs').createFirstAdmin(await parseJsonBody(req));
      return sendJson(res,201,{message:'Đã tạo quản trị viên đầu tiên.',user:created});
    }
    // ---------------- AUTH: LOGIN ----------------
    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await parseJsonBody(req);
      const email = (body.email || '').trim().toLowerCase();
      const password = body.password || '';

      const rateKey = `${clientIp}_${email}`;
      if (!checkRateLimit(rateKey)) {
        return sendJson(res, 429, {
          error: 'Quá nhiều lần thử đăng nhập không thành công. Vui lòng thử lại sau 15 phút.'
        });
      }

      const db = getDb();
      const user = (await db.prepare('SELECT id, full_name, email, password_hash, status FROM Users WHERE email = ?').get(email));

      if (!user || !verifyPassword(password, user.password_hash)) {
        recordFailedAttempt(rateKey);
        return sendJson(res, 401, { error: 'Email hoặc mật khẩu không chính xác.' });
      }

      if (user.status !== 'active') {
        return sendJson(res, 403, { error: 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.' });
      }

      clearFailedAttempts(rateKey);

      const session = (await createSession(user.id));
      (await logAudit(user.id, 'LOGIN', 'Session', session.sessionId, { email: user.email }, clientIp));

      const cookieHeader = `session=${session.rawToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
      return sendJson(res, 200, {
        message: 'Đăng nhập thành công.',
        token: session.rawToken,
        user: {
          id: user.id,
          fullName: user.full_name,
          email: user.email
        }
      }, { 'Set-Cookie': cookieHeader });
    }

    // ---------------- AUTH: LOGOUT ----------------
    if (pathname === '/api/auth/logout' && method === 'POST') {
      const auth = (await authenticateRequest(req));
      if (auth) {
        (await revokeSession(auth.token));
        (await logAudit(auth.user.userId, 'LOGOUT', 'Session', null, null, clientIp));
      }
      const clearCookie = 'session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
      return sendJson(res, 200, { message: 'Đã đăng xuất.' }, { 'Set-Cookie': clearCookie });
    }

    // ALL other /api/* routes require authentication
    const auth = (await authenticateRequest(req));
    if (!auth) {
      return sendJson(res, 401, { error: 'Chưa đăng nhập hoặc phiên làm việc đã hết hạn.' });
    }

    const { user, userPerms } = auth;
    const primaryRole = userPerms.assignments[0]?.role_code || 'lecturer';

    // ---------------- AUTH: /ME ----------------
    if (pathname === '/api/auth/me' && method === 'GET') {
      const allowedReadUnits = getAllowedUnitsForPermission(userPerms, 'assets.read');
      return sendJson(res, 200, {
        user: {
          id: user.userId,
          fullName: user.fullName,
          email: user.email,
          status: user.status
        },
        roles: userPerms.assignments.map(a => ({
          code: a.role_code,
          name: a.role_name,
          unitId: a.unit_id,
          unitName: a.unit_name,
          scopeType: a.scope_type
        })),
        primaryRole,
        permissions: Array.from(userPerms.permMap.keys()),
        allowedUnits: allowedReadUnits.has('*') ? '*' : Array.from(allowedReadUnits)
      });
    }

    // ---------------- UNITS ----------------
    if (pathname === '/api/units') {
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'units.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem cơ cấu đơn vị.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'units.read');
        const list = (await unitService.listUnitsForUser(allowedUnits));
        return sendJson(res, 200, list);
      }
      if (method === 'POST') {
        if (!hasPermission(userPerms, 'units.create')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền thêm đơn vị.' });
        }
        const body = await parseJsonBody(req);
        const created = (await unitService.createUnit(body, user.userId, clientIp));
        return sendJson(res, 201, created);
      }
    }

    const unitIdMatch = pathname.match(/^\/api\/units\/([A-Za-z0-9_-]+)$/);
    if (unitIdMatch) {
      const targetUnitId = unitIdMatch[1];
      if (method === 'PUT') {
        if (!hasPermission(userPerms, 'units.update', targetUnitId)) {
          return sendJson(res, 403, { error: 'Bạn không có quyền sửa đơn vị này.' });
        }
        const body = await parseJsonBody(req);
        const updated = (await unitService.updateUnit(targetUnitId, body, user.userId, clientIp));
        return sendJson(res, 200, updated);
      }
      if (method === 'DELETE') {
        if (!hasPermission(userPerms, 'units.delete', targetUnitId)) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xóa đơn vị này.' });
        }
        (await unitService.deleteUnit(targetUnitId, user.userId, clientIp));
        return sendJson(res, 200, { success: true });
      }
    }

    // ---------------- ROOMS ----------------
    if (pathname === '/api/rooms') {
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'rooms.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem phòng.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'rooms.read');
        const list = (await roomService.listRooms(allowedUnits));
        return sendJson(res, 200, list);
      }
      if (method === 'POST') {
        if (!hasPermission(userPerms, 'rooms.create')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền thêm phòng.' });
        }
        const body = await parseJsonBody(req);
        const unitId = body.unit_id || body.unitId;
        if (!hasPermission(userPerms, 'rooms.create', unitId)) {
          return sendJson(res, 403, { error: 'Bạn không có quyền thêm phòng cho đơn vị này.' });
        }
        const created = (await roomService.createRoom(body, user.userId, clientIp));
        return sendJson(res, 201, created);
      }
    }

    const roomIdMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9_-]+)$/);
    if (roomIdMatch) {
      const targetRoomId = roomIdMatch[1];
      if (method === 'PUT') {
        const room = (await roomService.getRoomById(targetRoomId));
        if (!room) return sendJson(res, 404, { error: 'Không tìm thấy phòng.' });
        if (!hasPermission(userPerms, 'rooms.update', room.unit_id)) {
          return sendJson(res, 403, { error: 'Bạn không có quyền sửa phòng này.' });
        }
        const body = await parseJsonBody(req);
        const updated = (await roomService.updateRoom(targetRoomId, body, user.userId, clientIp));
        return sendJson(res, 200, updated);
      }
      if (method === 'DELETE') {
        const room = (await roomService.getRoomById(targetRoomId));
        if (!room) return sendJson(res, 404, { error: 'Không tìm thấy phòng.' });
        if (!hasPermission(userPerms, 'rooms.delete', room.unit_id)) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xóa phòng này.' });
        }
        (await roomService.deleteRoom(targetRoomId, user.userId, clientIp));
        return sendJson(res, 200, { success: true });
      }
    }

    // ---------------- ASSETS BY ROOM (for transfer form) ----------------
    const assetsByRoomMatch = pathname.match(/^\/api\/assets\/by-room\/([A-Za-z0-9_-]+)$/);
    if (assetsByRoomMatch && method === 'GET') {
      if (!hasPermission(userPerms, 'assets.read')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền xem danh mục tài sản.' });
      }
      const roomId = assetsByRoomMatch[1]; // '__none' = unassigned
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'assets.read');
      const db = getDb();

      // Get IDs of assets with a pending transfer (to exclude them)
      const pendingRows = (await db.prepare(
        "SELECT asset_id FROM Transfers WHERE status = 'pending'"
      ).all()).map(r => r.asset_id);
      const pendingSet = new Set(pendingRows);

      let sql = `
        SELECT a.id, a.name, a.category, a.room_id as room, a.unit_id as unitId,
               a.status, u.name as unit_name, r.name as room_name
        FROM Assets a
        JOIN Units u ON u.id = a.unit_id
        LEFT JOIN Rooms r ON r.id = a.room_id
        WHERE a.status = 'good'
      `;
      const params = [];

      // Scope check
      if (!allowedUnits.has('*')) {
        if (allowedUnits.size === 0) return sendJson(res, 200, []);
        const placeholders = Array.from(allowedUnits).map(() => '?').join(',');
        sql += ` AND a.unit_id IN (${placeholders})`;
        params.push(...Array.from(allowedUnits));
      }

      // Room filter
      if (roomId === '__none') {
        sql += " AND (a.room_id IS NULL OR a.room_id = '')";
      } else {
        sql += ' AND a.room_id = ?';
        params.push(roomId.toUpperCase());
      }

      sql += ' ORDER BY a.id ASC';
      const rows = (await db.prepare(sql).all(...params));

      // Filter out pending transfers on the frontend-side is already done,
      // but we also exclude them here for defense in depth
      const result = rows.filter(a => !pendingSet.has(a.id));
      return sendJson(res, 200, result);
    }

    // ---------------- ASSETS ----------------
    if (pathname === '/api/assets') {
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'assets.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem danh mục tài sản.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'assets.read');
        const list = (await assetService.listAssets(allowedUnits, query));
        return sendJson(res, 200, list);
      }
      if (method === 'POST') {
        if (!hasPermission(userPerms, 'assets.create')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền thêm thiết bị.' });
        }
        const body = await parseJsonBody(req);
        const targetUnitId = body.unit_id || body.unitId;
        if (!hasPermission(userPerms, 'assets.create', targetUnitId)) {
          return sendJson(res, 403, { error: 'Đơn vị nằm ngoài phạm vi được cấp quyền tạo tài sản.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'assets.create');
        const created = (await assetService.createAsset(body, user.userId, allowedUnits, user.fullName, clientIp));
        return sendJson(res, 201, created);
      }
    }

    const assetStatusMatch = pathname.match(/^\/api\/assets\/([A-Za-z0-9_-]+)\/status$/);
    if (assetStatusMatch && method === 'PATCH') {
      const assetId = assetStatusMatch[1];
      if (!hasPermission(userPerms, 'assets.update_status')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền cập nhật trạng thái thiết bị.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'assets.update_status');
      const body = await parseJsonBody(req);
      const updated = (await assetService.updateAssetStatus(assetId, body.status, body.reason, user.userId, allowedUnits, user.fullName, clientIp));
      return sendJson(res, 200, updated);
    }

    const assetIdMatch = pathname.match(/^\/api\/assets\/([A-Za-z0-9_-]+)$/);
    if (assetIdMatch) {
      const assetId = assetIdMatch[1];
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'assets.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem thiết bị.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'assets.read');
        const asset = (await assetService.getAssetById(assetId, allowedUnits));
        if (!asset) return sendJson(res, 404, { error: 'Không tìm thấy thiết bị.' });
        return sendJson(res, 200, asset);
      }
      if (method === 'PUT') {
        if (!hasPermission(userPerms, 'assets.update')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền sửa thông tin thiết bị.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'assets.update');
        const body = await parseJsonBody(req);
        const updated = (await assetService.updateAsset(assetId, body, user.userId, allowedUnits, user.fullName, clientIp));
        return sendJson(res, 200, updated);
      }
      if (method === 'DELETE') {
        if (!hasPermission(userPerms, 'assets.delete')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xóa thiết bị.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'assets.delete');
        (await assetService.deleteAsset(assetId, user.userId, allowedUnits, clientIp));
        return sendJson(res, 200, { success: true });
      }
    }

    // ---------------- TRANSFERS ----------------
    if (pathname === '/api/transfers') {
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'transfers.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem phiếu bàn giao.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'transfers.read');
        const list = (await transferService.listTransfers(allowedUnits));
        return sendJson(res, 200, list);
      }
      if (method === 'POST') {
        if (!hasPermission(userPerms, 'transfers.create')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền lập phiếu bàn giao.' });
        }
        const body = await parseJsonBody(req);
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'transfers.create');
        const creatorScope = userPerms.assignments[0]?.unit_id || 'TRUONG';
        const created = (await transferService.createTransfer(body, user.userId, primaryRole, creatorScope, allowedUnits, clientIp));
        return sendJson(res, 201, created);
      }
    }

    const transferConfirmMatch = pathname.match(/^\/api\/transfers\/([A-Za-z0-9_-]+)\/confirm$/);
    if (transferConfirmMatch && method === 'POST') {
      const id = transferConfirmMatch[1];
      if (!hasPermission(userPerms, 'transfers.confirm')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền xác nhận phiếu bàn giao.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'transfers.confirm');
      const confirmed = (await transferService.confirmTransfer(id, user.userId, user.fullName, allowedUnits, clientIp));
      return sendJson(res, 200, confirmed);
    }

    const transferCancelMatch = pathname.match(/^\/api\/transfers\/([A-Za-z0-9_-]+)\/cancel$/);
    if (transferCancelMatch && method === 'POST') {
      const id = transferCancelMatch[1];
      if (!hasPermission(userPerms, 'transfers.cancel')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền hủy phiếu bàn giao.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'transfers.cancel');
      const cancelled = (await transferService.cancelTransfer(id, user.userId, user.fullName, allowedUnits, clientIp));
      return sendJson(res, 200, cancelled);
    }

    const transferIdMatch = pathname.match(/^\/api\/transfers\/([A-Za-z0-9_-]+)$/);
    if (transferIdMatch) {
      const id = transferIdMatch[1];
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'transfers.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem phiếu bàn giao.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'transfers.read');
        const t = (await transferService.getTransferById(id, allowedUnits));
        if (!t) return sendJson(res, 404, { error: 'Không tìm thấy phiếu bàn giao.' });
        return sendJson(res, 200, t);
      }
      if (method === 'PUT') {
        if (!hasPermission(userPerms, 'transfers.update')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền sửa phiếu bàn giao.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'transfers.update');
        const body = await parseJsonBody(req);
        const updated = (await transferService.updateTransfer(id, body, user.userId, allowedUnits, clientIp));
        return sendJson(res, 200, updated);
      }
      if (method === 'DELETE') {
        if (!hasPermission(userPerms, 'transfers.delete')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xóa phiếu bàn giao.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'transfers.delete');
        (await transferService.deleteTransfer(id, user.userId, allowedUnits, clientIp));
        return sendJson(res, 200, { success: true });
      }
    }

    // ---------------- TICKETS ----------------
    if (pathname === '/api/tickets') {
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'tickets.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem báo hỏng.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'tickets.read');
        const list = (await ticketService.listTickets(allowedUnits, user, primaryRole));
        return sendJson(res, 200, list);
      }
      if (method === 'POST') {
        if (!hasPermission(userPerms, 'tickets.create')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền gửi báo hỏng.' });
        }
        const body = await parseJsonBody(req);
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'tickets.create');
        const creatorScope = userPerms.assignments[0]?.unit_id || 'TRUONG';
        const created = (await ticketService.createTicket(body, user, primaryRole, creatorScope, allowedUnits, clientIp));
        return sendJson(res, 201, created);
      }
    }

    const ticketProcessMatch = pathname.match(/^\/api\/tickets\/([A-Za-z0-9_-]+)\/process$/);
    if (ticketProcessMatch && method === 'PATCH') {
      const id = ticketProcessMatch[1];
      const hasUpdate = hasPermission(userPerms, 'repairs.update');
      const hasAssign = hasPermission(userPerms, 'repairs.assign');
      const hasConfirm = hasPermission(userPerms, 'repairs.confirm');

      if (!hasUpdate && !hasAssign && !hasConfirm) {
        return sendJson(res, 403, { error: 'Bạn không có quyền xử lý báo hỏng sửa chữa.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'tickets.read');
      const body = await parseJsonBody(req);
      const updated = (await ticketService.processTicket(id, body, user, primaryRole, hasConfirm, allowedUnits, clientIp));
      return sendJson(res, 200, updated);
    }

    const ticketIdMatch = pathname.match(/^\/api\/tickets\/([A-Za-z0-9_-]+)$/);
    if (ticketIdMatch) {
      const id = ticketIdMatch[1];
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'tickets.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem báo hỏng.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'tickets.read');
        const t = (await ticketService.getTicketById(id, allowedUnits));
        if (!t) return sendJson(res, 404, { error: 'Không tìm thấy yêu cầu báo hỏng.' });
        return sendJson(res, 200, t);
      }
      if (method === 'PUT') {
        if (!hasPermission(userPerms, 'tickets.update')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền sửa báo hỏng.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'tickets.update');
        const body = await parseJsonBody(req);
        const updated = (await ticketService.updateTicketInfo(id, body.description, user, allowedUnits, clientIp));
        return sendJson(res, 200, updated);
      }
      if (method === 'DELETE') {
        if (!hasPermission(userPerms, 'tickets.delete')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xóa báo hỏng.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'tickets.delete');
        (await ticketService.deleteTicket(id, user, allowedUnits, clientIp));
        return sendJson(res, 200, { success: true });
      }
    }

    // ---------------- INVENTORY EVIDENCE ----------------
    const attachmentMatch=pathname.match(/^\/api\/inventories\/([A-Za-z0-9_-]+)\/items\/([A-Za-z0-9_-]+)\/attachments(?:\/([A-Za-z0-9_-]+)(\/content)?)?$/);
    if(attachmentMatch){
      const [,inventoryId,itemId,fileId,content]=attachmentMatch;
      const writing=method==='POST' || method==='DELETE';
      const permission=writing?'inventories.update':'inventories.read';
      if(!hasPermission(userPerms,permission)){
        req.resume();return sendJson(res,403,{error:writing?'Bạn không có quyền cập nhật ảnh minh chứng kiểm kê.':'Bạn không có quyền xem minh chứng kiểm kê.'});
      }
      const allowedUnits=getAllowedUnitsForPermission(userPerms,permission);
      if(writing && req.headers.origin && req.headers.origin!==`http://${req.headers.host}` && req.headers.origin!==`https://${req.headers.host}`){
        req.resume();return sendJson(res,403,{error:'Nguồn yêu cầu không hợp lệ.'});
      }
      if(method==='GET' && !fileId){return sendJson(res,200,await inventoryAttachments.list(inventoryId,itemId,allowedUnits));}
      if(method==='GET' && fileId && content){
        const file=await inventoryAttachments.read(inventoryId,itemId,fileId,allowedUnits,query.thumbnail==='1');
        res.writeHead(200,{'Content-Type':file.contentType,'Content-Length':file.data.length,
          'Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
          'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"});
        return res.end(file.data);
      }
      if(method==='POST' && !fileId){
        await inventoryAttachments.authorizeItem(inventoryId,itemId,allowedUnits,true);
        let name;
        try {name=decodeURIComponent(req.headers['x-file-name'] || '');}
        catch {return sendJson(res,400,{error:'Tên tệp không hợp lệ.'});}
        const data=await inventoryAttachments.readUpload(req);
        const created=await inventoryAttachments.upload(inventoryId,itemId,data,name,(req.headers['content-type'] || '').split(';')[0],user,allowedUnits);
        return sendJson(res,201,created);
      }
      if(method==='DELETE' && fileId && !content){
        return sendJson(res,200,await inventoryAttachments.remove(inventoryId,itemId,fileId,user,allowedUnits));
      }
      req.resume();return sendJson(res,405,{error:'Phương thức không được hỗ trợ.'},{Allow:'GET, POST, DELETE'});
    }

    // ---------------- INVENTORIES ----------------
    if (pathname === '/api/inventories') {
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'inventories.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem đợt kiểm kê.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'inventories.read');
        const list = (await inventoryService.listInventories(allowedUnits));
        return sendJson(res, 200, list);
      }
      if (method === 'POST') {
        if (!hasPermission(userPerms, 'inventories.create')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền tạo đợt kiểm kê.' });
        }
        const body = await parseJsonBody(req);
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'inventories.create');
        const scopeUnitId = body.scopeUnit || userPerms.assignments[0]?.unit_id || 'TRUONG';
        const created = (await inventoryService.createInventory(body, user, scopeUnitId, allowedUnits, clientIp));
        return sendJson(res, 201, created);
      }
    }

    const invRecordMatch = pathname.match(/^\/api\/inventories\/([A-Za-z0-9_-]+)\/record$/);
    if (invRecordMatch && method === 'PATCH') {
      const id = invRecordMatch[1];
      const body = await parseJsonBody(req);
      if (body.finalize && !hasPermission(userPerms, 'inventories.finalize')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền chốt kiểm kê.' });
      }
      if (!body.finalize && !hasPermission(userPerms, 'inventories.record')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền ghi nhận kiểm kê.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, body.finalize?'inventories.finalize':'inventories.record');
      const updated = (await inventoryService.recordInventory(id, body, user, allowedUnits, clientIp));
      return sendJson(res, 200, updated);
    }

    const invSyncMatch = pathname.match(/^\/api\/inventories\/([A-Za-z0-9_-]+)\/sync$/);
    if (invSyncMatch && method === 'POST') {
      const id = invSyncMatch[1];
      if (!hasPermission(userPerms, 'inventories.record')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền đối chiếu lại danh sách kiểm kê.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'inventories.record');
      const updated = (await inventoryService.syncInventoryList(id, user, allowedUnits, clientIp));
      return sendJson(res, 200, updated);
    }

    const invIdMatch = pathname.match(/^\/api\/inventories\/([A-Za-z0-9_-]+)$/);
    if (invIdMatch) {
      const id = invIdMatch[1];
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'inventories.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem đợt kiểm kê.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'inventories.read');
        const inv = (await inventoryService.getInventoryById(id, allowedUnits));
        if (!inv) return sendJson(res, 404, { error: 'Không tìm thấy đợt kiểm kê.' });
        return sendJson(res, 200, inv);
      }
      if (method === 'PUT') {
        if (!hasPermission(userPerms, 'inventories.update')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền sửa thông tin đợt kiểm kê.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'inventories.update');
        const body = await parseJsonBody(req);
        const updated = (await inventoryService.updateInventoryInfo(id, body, user, allowedUnits, clientIp));
        return sendJson(res, 200, updated);
      }
      if (method === 'DELETE') {
        if (!hasPermission(userPerms, 'inventories.delete')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xóa đợt kiểm kê.' });
        }
        const allowedUnits = getAllowedUnitsForPermission(userPerms, 'inventories.delete');
        (await inventoryService.deleteInventory(id, user, allowedUnits, clientIp));
        return sendJson(res, 200, { success: true });
      }
    }

    // ---------------- REPORTS ----------------
    if (pathname === '/api/reports/summary' && method === 'GET') {
      if (!hasPermission(userPerms, 'reports.read')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền xem thống kê báo cáo.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'reports.read');
      const summary = (await reportService.getSummary(allowedUnits, query, user, primaryRole));
      return sendJson(res, 200, summary);
    }

    if (pathname === '/api/reports/export-assets' && method === 'GET') {
      if (!hasPermission(userPerms, 'reports.export')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền xuất báo cáo.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'reports.export');
      if(query.format && !['xlsx','csv'].includes(query.format))return sendJson(res,400,{error:'Định dạng xuất không được hỗ trợ.'});
      if(query.format==='xlsx'){
        const data=await reportService.exportExcel('assets',allowedUnits,query,user,primaryRole);
        res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Length':data.length,
          'Content-Disposition':'attachment; filename="uniassets-tai-san.xlsx"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
        return res.end(data);
      }
      const csv = (await reportService.exportAssetsCsv(allowedUnits, query));
      return sendText(res, 200, csv, 'text/csv; charset=utf-8', {
        'Content-Disposition': 'attachment; filename="uniassets-tai-san.csv"'
      });
    }

    if (pathname === '/api/reports/export-tickets' && method === 'GET') {
      if (!hasPermission(userPerms, 'reports.export')) {
        return sendJson(res, 403, { error: 'Bạn không có quyền xuất báo cáo.' });
      }
      const allowedUnits = getAllowedUnitsForPermission(userPerms, 'reports.export');
      if(query.format && !['xlsx','csv'].includes(query.format))return sendJson(res,400,{error:'Định dạng xuất không được hỗ trợ.'});
      if(query.format==='xlsx'){
        const data=await reportService.exportExcel('tickets',allowedUnits,query,user,primaryRole);
        res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Length':data.length,
          'Content-Disposition':'attachment; filename="uniassets-sua-chua.xlsx"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
        return res.end(data);
      }
      const csv = (await reportService.exportTicketsCsv(allowedUnits, query, user, primaryRole));
      return sendText(res, 200, csv, 'text/csv; charset=utf-8', {
        'Content-Disposition': 'attachment; filename="uniassets-sua-chua.csv"'
      });
    }

    // ---------------- USERS ----------------
    if (pathname === '/api/users') {
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'users.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem danh sách tài khoản.' });
        }
        const list = (await userService.listUsers(user.userId));
        return sendJson(res, 200, list);
      }
      if (method === 'POST') {
        if (!hasPermission(userPerms, 'users.create')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền tạo tài khoản.' });
        }
        const body = await parseJsonBody(req);
        // Only admin can assign roles!
        const hasAssignRole = hasPermission(userPerms, 'users.assign_role');
        if (body.role && body.role === 'admin' && !hasAssignRole) {
          return sendJson(res, 403, { error: 'Bạn không có quyền tạo tài khoản Quản trị viên.' });
        }
        const created = (await userService.createUser(body, user.userId, clientIp));
        return sendJson(res, 201, created);
      }
    }

    const userIdMatch = pathname.match(/^\/api\/users\/([A-Za-z0-9_-]+)$/);
    if (userIdMatch) {
      const targetUserId = userIdMatch[1];
      if (method === 'GET') {
        if (!hasPermission(userPerms, 'users.read')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xem thông tin tài khoản.' });
        }
        const target = (await userService.getUserById(targetUserId));
        if (!target) return sendJson(res, 404, { error: 'Không tìm thấy người dùng.' });
        return sendJson(res, 200, target);
      }
      if (method === 'PUT') {
        if (!hasPermission(userPerms, 'users.update')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền sửa tài khoản.' });
        }
        const body = await parseJsonBody(req);
        const hasAssignRole = hasPermission(userPerms, 'users.assign_role');
        if (body.role && !hasAssignRole) {
          return sendJson(res, 403, { error: 'Bạn không có quyền thay đổi vai trò của người dùng.' });
        }
        const updated = (await userService.updateUser(targetUserId, body, user.userId, hasAssignRole, clientIp));
        return sendJson(res, 200, updated);
      }
      if (method === 'DELETE') {
        if (!hasPermission(userPerms, 'users.delete')) {
          return sendJson(res, 403, { error: 'Bạn không có quyền xóa tài khoản.' });
        }
        (await userService.deleteUser(targetUserId, user.userId, clientIp));
        return sendJson(res, 200, { success: true });
      }
    }

    // ---------------- ROLES & PERMISSIONS METADATA ----------------
    if (pathname === '/api/roles' && method === 'GET') {
      return sendJson(res, 200, ROLES.map(r => ({ code: r.code, name: r.name, description: r.description })));
    }

    if (pathname === '/api/permissions' && method === 'GET') {
      return sendJson(res, 200, PERMISSIONS);
    }

    // If no route matched
    return sendJson(res, 404, { error: 'API không tồn tại.' });

  } catch (err) {
    if(err.statusCode){req.resume();return sendJson(res,err.statusCode,{error:err.message,code:err.code || 'ATTACHMENT_ERROR'});}
    if(['SSMS_DISCONNECTED','SSMS_MONITOR_UNAVAILABLE'].includes(err.code)){
      return sendJson(res,503,{error:'Không thể tải dữ liệu từ cơ sở dữ liệu',code:err.code,reason:err.message});
    }
    if(err.code==='DB_UNAVAILABLE'){
      return sendJson(res,503,{error:'Không thể tải dữ liệu từ cơ sở dữ liệu',code:'DB_UNAVAILABLE'});
    }
    const message = err.message || 'Lỗi xử lý yêu cầu.';
    const lowerMsg = message.toLowerCase();
    // Conflict / business rules checks
    if (
      lowerMsg.includes('đã tồn tại') ||
      lowerMsg.includes('không thể xóa') ||
      lowerMsg.includes('chưa thể chốt') ||
      lowerMsg.includes('không thể khóa') ||
      lowerMsg.includes('không thể tước') ||
      lowerMsg.includes('đang có') ||
      lowerMsg.includes('đã bị thay đổi') ||
      lowerMsg.includes('phải thay đổi') ||
      lowerMsg.includes('còn chênh lệch') ||
      lowerMsg.includes('quản trị viên hoạt động cuối cùng')
    ) {
      return sendJson(res, 409, { error: message });
    }
    return sendJson(res, 400, { error: message });
  }
}

module.exports = {
  handleApiRequest: (req,res)=>require('./db.cjs').withDatabaseContext(()=>handleApiRequest(req,res))
};
