'use strict';

const { getDb } = require('../db.cjs');
const { getUnitSubtree } = require('../permissions.cjs');
const { logAudit } = require('../middleware.cjs');

async function getAssetHistory(assetId) {
  const db = getDb();
  return (await db.prepare(`
    SELECT id, action, performed_by, created_at
    FROM AssetHistory
    WHERE asset_id = ?
    ORDER BY created_at ASC
  `).all(assetId)).map(h => `${h.action} · ${new Date(h.created_at).toLocaleDateString('vi-VN')}`);
}

async function listAssets(allowedUnitIds, filters = {}) {
  const db = getDb();
  let sql = `
    SELECT a.id, a.name, a.category, a.room_id as room, a.unit_id as unitId,
           a.status, a.price, a.bought, a.warranty, a.note,
           u.name as unit_name, r.name as room_name
    FROM Assets a
    JOIN Units u ON u.id = a.unit_id
    LEFT JOIN Rooms r ON r.id = a.room_id
    WHERE 1=1
  `;
  const params = [];

  // Scoping check FIRST
  if (!allowedUnitIds.has('*')) {
    if (allowedUnitIds.size === 0) return [];
    const placeholders = Array.from(allowedUnitIds).map(() => '?').join(',');
    sql += ` AND a.unit_id IN (${placeholders})`;
    params.push(...Array.from(allowedUnitIds));
  }

  // Unit filter (can filter to a subtree inside user's allowed scope)
  if (filters.unitFilter) {
    const allUnits = (await db.prepare('SELECT id, parent_id FROM Units').all());
    const subUnits = getUnitSubtree(allUnits, filters.unitFilter);
    const validSubUnits = allowedUnitIds.has('*') ? subUnits : new Set([...subUnits].filter(x => allowedUnitIds.has(x)));
    if (validSubUnits.size === 0) return [];
    sql += ` AND a.unit_id IN (${Array.from(validSubUnits).map(() => '?').join(',')})`;
    params.push(...Array.from(validSubUnits));
  }

  // Room filter
  if (filters.roomFilter) {
    if (filters.roomFilter === '__none') {
      sql += " AND (a.room_id IS NULL OR a.room_id = '')";
    } else {
      sql += ' AND a.room_id = ?';
      params.push(filters.roomFilter);
    }
  }

  // Status filter
  if (filters.statusFilter) {
    sql += ' AND a.status = ?';
    params.push(filters.statusFilter);
  }

  // Search query
  if (filters.search) {
    const term = `%${filters.search.trim()}%`;
    sql += ' AND (a.id LIKE ? OR a.name LIKE ?)';
    params.push(term, term);
  }

  sql += ' ORDER BY a.id ASC';

  const rows = (await db.prepare(sql).all(...params));
  for (const r of rows) {
    r.history = (await getAssetHistory(r.id));
  }
  return rows;
}

async function getAssetById(id, allowedUnitIds = null) {
  const db = getDb();
  const a = (await db.prepare(`
    SELECT a.id, a.name, a.category, a.room_id as room, a.unit_id as unitId,
           a.status, a.price, a.bought, a.warranty, a.note,
           u.name as unit_name, r.name as room_name
    FROM Assets a
    JOIN Units u ON u.id = a.unit_id
    LEFT JOIN Rooms r ON r.id = a.room_id
    WHERE a.id = ?
  `).get(id));

  if (!a) return null;
  if (allowedUnitIds && !allowedUnitIds.has('*') && !allowedUnitIds.has(a.unitId)) {
    return null; // Not found in user's scope (avoids info leakage)
  }

  a.history = (await getAssetHistory(a.id));
  return a;
}

async function addAssetHistory(db, assetId, action, performedBy = null) {
  const id = 'ah_' + Math.random().toString(36).slice(2, 10);
  const now = new Date().toISOString();
  (await db.prepare(`
    INSERT INTO AssetHistory (id, asset_id, action, performed_by, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, assetId, action, performedBy, now));
}

async function createAsset(data, actorId, allowedUnitIds, actorName = null, ipAddress = null) {
  const db = getDb();
  const id = (data.id || '').trim().toUpperCase();
  const name = (data.name || '').trim();
  const category = (data.category || 'Máy tính').trim();
  const unitId = (data.unit_id || data.unitId || '').trim();
  const status = (data.status || 'good').trim();
  const price = Number(data.price) || 0;
  const bought = data.bought || null;
  const warranty = data.warranty || null;
  const note = (data.note || '').trim();
  const now = new Date().toISOString();

  if (!id) throw new Error('Mã thiết bị không được để trống.');
  if (!name) throw new Error('Tên thiết bị không được để trống.');
  if (!unitId) throw new Error('Đơn vị quản lý không được để trống.');

  if (!allowedUnitIds.has('*') && !allowedUnitIds.has(unitId)) {
    throw new Error('Đơn vị nằm ngoài phạm vi được cấp quyền.');
  }

  const existing = (await db.prepare('SELECT id FROM Assets WHERE id = ?').get(id));
  if (existing) throw new Error(`Mã thiết bị ${id} đã tồn tại.`);

  if (bought && warranty && warranty < bought) {
    throw new Error('Ngày hết hạn bảo hành phải sau ngày mua.');
  }

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    (await db.prepare(`
      INSERT INTO Assets (id, name, category, room_id, unit_id, status, price, bought, warranty, note, created_at, updated_at)
      VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, name, category, unitId, status, price, bought, warranty, note, now, now));

    (await addAssetHistory(db, id, 'Tạo hồ sơ thiết bị mới', actorName || actorId));
    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(actorId, 'CREATE_ASSET', 'Asset', id, { name, unitId, category }, ipAddress));
  return (await getAssetById(id));
}

async function updateAsset(id, data, actorId, allowedUnitIds, actorName = null, ipAddress = null) {
  const db = getDb();
  const asset = (await getAssetById(id, allowedUnitIds));
  if (!asset) throw new Error('Không tìm thấy thiết bị hoặc ngoài phạm vi quyền hạn.');

  const name = (data.name || asset.name).trim();
  const category = (data.category || asset.category).trim();
  const price = data.price !== undefined ? Number(data.price) : asset.price;
  const bought = data.bought !== undefined ? data.bought : asset.bought;
  const warranty = data.warranty !== undefined ? data.warranty : asset.warranty;
  const note = data.note !== undefined ? (data.note || '').trim() : asset.note;
  const now = new Date().toISOString();

  if (!name) throw new Error('Tên thiết bị không được để trống.');
  if (bought && warranty && warranty < bought) {
    throw new Error('Ngày hết hạn bảo hành phải sau ngày mua.');
  }

  // Note: room and unit_id cannot be changed directly via asset update! Must go through transfer slips.
  (await db.exec('BEGIN TRANSACTION;'));
  try {
    (await db.prepare(`
      UPDATE Assets
      SET name = ?, category = ?, price = ?, bought = ?, warranty = ?, note = ?, updated_at = ?
      WHERE id = ?
    `).run(name, category, price, bought, warranty, note, now, id));

    (await addAssetHistory(db, id, 'Cập nhật thông tin hồ sơ', actorName || actorId));
    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(actorId, 'UPDATE_ASSET', 'Asset', id, { name, category }, ipAddress));
  return (await getAssetById(id));
}

async function updateAssetStatus(id, newStatus, reason, actorId, allowedUnitIds, actorName = null, ipAddress = null) {
  const db = getDb();
  const asset = (await getAssetById(id, allowedUnitIds));
  if (!asset) throw new Error('Không tìm thấy thiết bị hoặc ngoài phạm vi quyền hạn.');

  const validStatuses = { good: 'Hoạt động tốt', broken: 'Hỏng', repair: 'Đang sửa chữa', stopped: 'Ngừng sử dụng' };
  if (!validStatuses[newStatus]) throw new Error('Trạng thái không hợp lệ.');
  if (!reason || !reason.trim()) throw new Error('Vui lòng nhập lý do thay đổi trạng thái.');

  // Check rule: if setting to 'good', ensure no open tickets exist for this asset
  if (newStatus === 'good') {
    const openTicket = (await db.prepare(`
      SELECT id FROM Tickets
      WHERE asset_id = ? AND status NOT IN ('new', 'done', 'rejected')
    `).get(id));
    if (openTicket) {
      throw new Error('Cần hoàn tất hoặc kết thúc yêu cầu sửa chữa đang mở trước khi chuyển về hoạt động tốt.');
    }
  }

  const now = new Date().toISOString();
  (await db.exec('BEGIN TRANSACTION;'));
  try {
    (await db.prepare('UPDATE Assets SET status = ?, updated_at = ? WHERE id = ?').run(newStatus, now, id));
    (await addAssetHistory(db, id, `${validStatuses[newStatus]} — ${reason.trim()}`, actorName || actorId));
    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(actorId, 'UPDATE_ASSET_STATUS', 'Asset', id, { status: newStatus, reason }, ipAddress));
  return (await getAssetById(id));
}

async function deleteAsset(id, actorId, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const asset = (await getAssetById(id, allowedUnitIds));
  if (!asset) throw new Error('Không tìm thấy thiết bị hoặc ngoài phạm vi quyền hạn.');

  // Check business constraints
  if (asset.room) {
    throw new Error('Không thể xóa thiết bị đang được bố trí tại phòng. Hãy chuyển sang Ngừng sử dụng nếu cần.');
  }

  const hasHistory = (await db.prepare('SELECT COUNT(*) as count FROM AssetHistory WHERE asset_id = ?').get(id));
  // If more than just initial creation history
  if (hasHistory && hasHistory.count > 1) {
    throw new Error('Không thể xóa thiết bị đã phát sinh lịch sử nghiệp vụ.');
  }

  const hasTransfers = (await db.prepare('SELECT 1 FROM Transfers WHERE asset_id = ?').get(id));
  if (hasTransfers) throw new Error('Không thể xóa thiết bị đã có phiếu bàn giao.');

  const hasTickets = (await db.prepare('SELECT 1 FROM Tickets WHERE asset_id = ?').get(id));
  if (hasTickets) throw new Error('Không thể xóa thiết bị đã có báo hỏng hoặc sửa chữa.');

  const hasInventories = (await db.prepare('SELECT 1 FROM InventoryItems WHERE asset_id = ?').get(id));
  if (hasInventories) throw new Error('Không thể xóa thiết bị đã nằm trong đợt kiểm kê.');

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    (await db.prepare('DELETE FROM AssetHistory WHERE asset_id = ?').run(id));
    (await db.prepare('DELETE FROM Assets WHERE id = ?').run(id));
    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(actorId, 'DELETE_ASSET', 'Asset', id, { name: asset.name }, ipAddress));
  return { success: true };
}

module.exports = {
  listAssets,
  getAssetById,
  createAsset,
  updateAsset,
  updateAssetStatus,
  deleteAsset,
  addAssetHistory
};
