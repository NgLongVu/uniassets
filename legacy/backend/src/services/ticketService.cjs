'use strict';

const { getDb } = require('../db.cjs');
const { addAssetHistory } = require('./assetService.cjs');
const { logAudit } = require('../middleware.cjs');

const TICKET_STATUSES = {
  new: 'Mới gửi',
  received: 'Đã tiếp nhận',
  progress: 'Đang xử lý',
  waiting: 'Chờ xác nhận',
  done: 'Hoàn tất',
  rejected: 'Từ chối'
};

async function listTickets(allowedUnitIds, user, userRole) {
  const db = getDb();
  let sql = `
    SELECT t.id, t.asset_id as asset, t.room_id as room, t.unit_id as unitId,
           t.description, t.sender_name as sender, t.sender_id, t.owner_role as owner,
           t.creator_scope as creatorScope, t.status, t.tech_name as tech, t.tech_id,
           t.cost, t.result, t.date, t.created_at, t.updated_at,
           a.name as asset_name,
           r.name as room_name,
           u.name as unit_name
    FROM Tickets t
    LEFT JOIN Assets a ON a.id = t.asset_id
    JOIN Rooms r ON r.id = t.room_id
    JOIN Units u ON u.id = t.unit_id
    WHERE 1=1
  `;
  const params = [];

  // Scoping
  if (!allowedUnitIds.has('*')) {
    if (allowedUnitIds.size === 0) return [];
    const placeholders = Array.from(allowedUnitIds).map(() => '?').join(',');
    sql += ` AND t.unit_id IN (${placeholders})`;
    params.push(...Array.from(allowedUnitIds));
  }

  // Lecturer only views tickets they submitted
  if (userRole === 'lecturer') {
    sql += ' AND t.sender_id = ?';
    params.push(user.userId);
  }

  // Technician only views tickets assigned to them
  if (userRole === 'technician') {
    sql += ' AND (t.tech_id = ? OR t.tech_name = ?)';
    params.push(user.userId, user.fullName);
  }

  sql += ' ORDER BY t.created_at DESC';
  return (await db.prepare(sql).all(...params));
}

async function getTicketById(id, allowedUnitIds = null) {
  const db = getDb();
  const t = (await db.prepare(`
    SELECT t.id, t.asset_id as asset, t.room_id as room, t.unit_id as unitId,
           t.description, t.sender_name as sender, t.sender_id, t.owner_role as owner,
           t.creator_scope as creatorScope, t.status, t.tech_name as tech, t.tech_id,
           t.cost, t.result, t.date, t.created_at, t.updated_at,
           a.name as asset_name,
           r.name as room_name,
           u.name as unit_name
    FROM Tickets t
    LEFT JOIN Assets a ON a.id = t.asset_id
    JOIN Rooms r ON r.id = t.room_id
    JOIN Units u ON u.id = t.unit_id
    WHERE t.id = ?
  `).get(id));

  if (!t) return null;
  if (allowedUnitIds && !allowedUnitIds.has('*') && !allowedUnitIds.has(t.unitId)) {
    return null;
  }
  return t;
}

async function createTicket(data, user, userRole, creatorScope, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const roomId = (data.room || data.room_id || '').trim().toUpperCase();
  const assetId = (data.asset || data.asset_id || '').trim().toUpperCase() || null;
  const description = (data.description || '').trim();

  if (!roomId) throw new Error('Vui lòng chọn phòng xảy ra sự cố.');
  if (!description) throw new Error('Vui lòng mô tả sự cố.');

  const room = (await db.prepare('SELECT id, unit_id FROM Rooms WHERE id = ?').get(roomId));
  if (!room) throw new Error(`Phòng ${roomId} không tồn tại.`);

  let asset = null;
  if (assetId) {
    asset = (await db.prepare('SELECT id, name, room_id, unit_id, status FROM Assets WHERE id = ?').get(assetId));
    if (!asset) throw new Error('Thiết bị không tồn tại.');
    if (asset.room_id !== roomId) throw new Error('Thiết bị không thuộc phòng đã chọn.');
  }

  const targetUnitId = asset ? asset.unit_id : room.unit_id;
  if (!allowedUnitIds.has('*') && !allowedUnitIds.has(targetUnitId)) {
    throw new Error('Phòng hoặc thiết bị nằm ngoài phạm vi được cấp quyền.');
  }

  const id = 'SC-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const now = new Date();
  const dateStr = now.toISOString().slice(0,10);
  const nowIso = now.toISOString();

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    (await db.prepare(`
      INSERT INTO Tickets (
        id, asset_id, room_id, unit_id, description, sender_name, sender_id,
        owner_role, creator_scope, status, tech_name, tech_id, cost, result,
        date, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', NULL, NULL, 0, '', ?, ?, ?)
    `).run(id, assetId, roomId, targetUnitId, description, user.fullName, user.userId, userRole, creatorScope, dateStr, nowIso, nowIso));

    if (asset) {
      (await addAssetHistory(db, asset.id, 'Nhận báo hỏng sự cố mới', user.fullName));
    }
    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(user.userId, 'CREATE_TICKET', 'Ticket', id, { roomId, assetId, description }, ipAddress));
  return (await getTicketById(id));
}

async function updateTicketInfo(id, description, user, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const t = (await getTicketById(id, allowedUnitIds));
  if (!t) throw new Error('Không tìm thấy yêu cầu báo hỏng hoặc ngoài phạm vi quyền hạn.');
  if (t.status !== 'new') throw new Error('Yêu cầu đã được tiếp nhận, không thể sửa nội dung gốc.');

  if (!description || !description.trim()) throw new Error('Vui lòng nhập mô tả sự cố.');

  const nowIso = new Date().toISOString();
  (await db.prepare(`
    UPDATE Tickets
    SET description = ?, updated_at = ?
    WHERE id = ?
  `).run(description.trim(), nowIso, id));

  (await logAudit(user.userId, 'UPDATE_TICKET_INFO', 'Ticket', id, { description: description.trim() }, ipAddress));
  return (await getTicketById(id));
}

async function deleteTicket(id, user, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const t = (await getTicketById(id, allowedUnitIds));
  if (!t) throw new Error('Không tìm thấy yêu cầu báo hỏng hoặc ngoài phạm vi quyền hạn.');
  if (t.status !== 'new') throw new Error('Chỉ có thể xóa yêu cầu mới gửi chưa được tiếp nhận.');

  (await db.prepare('DELETE FROM Tickets WHERE id = ?').run(id));

  (await logAudit(user.userId, 'DELETE_TICKET', 'Ticket', id, { id }, ipAddress));
  return { success: true };
}

async function processTicket(id, data, user, userRole, hasConfirmPerm, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const t = (await getTicketById(id, allowedUnitIds));
  if (!t) throw new Error('Không tìm thấy yêu cầu báo hỏng hoặc ngoài phạm vi quyền hạn.');

  const newStatus = data.status || t.status;
  const cost = data.cost !== undefined ? Number(data.cost) : t.cost;
  const result = data.result !== undefined ? (data.result || '').trim() : (t.result || '');
  const techName = data.tech !== undefined ? (data.tech || '').trim() : (t.tech || '');
  const assetStatusWhenDone = data.assetStatus || 'good';
  const nowIso = new Date().toISOString();

  // Technician rules
  if (userRole === 'technician') {
    if ((t.tech && t.tech !== user.fullName) || (t.tech_id && t.tech_id !== user.userId) || (!t.tech && !t.tech_id)) {
      throw new Error('Bạn chỉ được cập nhật công việc sửa chữa được phân công cho mình.');
    }
    if (!['progress', 'waiting'].includes(newStatus)) {
      throw new Error('Kỹ thuật viên chỉ có thể cập nhật trạng thái Đang xử lý hoặc Chờ xác nhận.');
    }
  }

  // Manager rules
  let techId=t.tech_id||null;
  if(userRole==='technician'&&data.tech!==undefined&&data.tech!==t.tech)throw Error('Kỹ thuật viên không được đổi người được phân công.');
  if(techName&&userRole!=='technician'){
    const tech=(await db.prepare(`SELECT DISTINCT u.id FROM Users u JOIN UserRoleAssignments g ON g.user_id=u.id JOIN Roles r ON r.id=g.role_id WHERE u.full_name=? AND u.status='active' AND r.code='technician'`).all(techName));
    if(tech.length!==1)throw Error('Cần chọn một kỹ thuật viên đang hoạt động có tên duy nhất.');
    techId=tech[0].id;
  }else if(!techName)techId=null;
  if (['received', 'progress', 'waiting'].includes(newStatus) && !techName) {
    throw new Error('Cần phân công kỹ thuật viên để xử lý yêu cầu.');
  }

  if (['waiting', 'done', 'rejected'].includes(newStatus) && !result) {
    throw new Error('Vui lòng ghi kết quả hoặc lý do trước khi xác nhận.');
  }

  if (newStatus === 'done' && !hasConfirmPerm) {
    throw new Error('Chỉ cán bộ có quyền xác nhận sửa chữa mới được hoàn tất yêu cầu.');
  }

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    // If ticket has asset and we are updating status
    if (t.asset) {
      const asset = (await db.prepare('SELECT id, status FROM Assets WHERE id = ?').get(t.asset));
      if (asset) {
        if (newStatus === 'received') {
          (await db.prepare("UPDATE Assets SET status = 'broken', updated_at = ? WHERE id = ?").run(nowIso, t.asset));
          (await addAssetHistory(db, t.asset, `Yêu cầu ${t.id}: Đã tiếp nhận sự cố`, user.fullName));
        } else if (['progress', 'waiting'].includes(newStatus)) {
          (await db.prepare("UPDATE Assets SET status = 'repair', updated_at = ? WHERE id = ?").run(nowIso, t.asset));
          (await addAssetHistory(db, t.asset, `Yêu cầu ${t.id}: Đang sửa chữa`, user.fullName));
        } else if (newStatus === 'done') {
          if (!['good', 'broken', 'stopped'].includes(assetStatusWhenDone)) {
            throw new Error('Khi hoàn tất, trạng thái thiết bị phải là Hoạt động tốt, Hỏng hoặc Ngừng sử dụng.');
          }
          if (assetStatusWhenDone === 'good') {
            const otherOpen = (await db.prepare(`
              SELECT id FROM Tickets
              WHERE asset_id = ? AND id != ? AND status NOT IN ('new', 'done', 'rejected')
            `).get(t.asset, id));
            if (otherOpen) {
              throw new Error('Thiết bị còn một yêu cầu sửa chữa đang mở khác.');
            }
          }
          (await db.prepare('UPDATE Assets SET status = ?, updated_at = ? WHERE id = ?').run(assetStatusWhenDone, nowIso, t.asset));
          (await addAssetHistory(db, t.asset, `Yêu cầu ${t.id}: Hoàn tất — ${result}`, user.fullName));
        }
      }
    }

    (await db.prepare(`
      UPDATE Tickets
      SET status = ?, cost = ?, result = ?, tech_name = ?, tech_id = ?, updated_at = ?
      WHERE id = ?
    `).run(newStatus, cost, result, techName||null, techId, nowIso, id));

    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(user.userId, 'PROCESS_TICKET', 'Ticket', id, { status: newStatus, cost, tech: techName }, ipAddress));
  return (await getTicketById(id));
}

module.exports = {
  listTickets,
  getTicketById,
  createTicket,
  updateTicketInfo,
  deleteTicket,
  processTicket,
  TICKET_STATUSES
};
