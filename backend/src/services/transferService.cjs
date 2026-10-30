'use strict';

const crypto = require('node:crypto');
const { getDb } = require('../db.cjs');
const { addAssetHistory } = require('./assetService.cjs');
const { logAudit } = require('../middleware.cjs');

async function listTransfers(allowedUnitIds) {
  const db = getDb();
  let sql = `
    SELECT t.id, t.asset_id as asset, t.from_room as "from", t.to_room as "to",
           t.from_unit as fromUnit, t.to_unit as toUnit, t.receiver, t.reason,
           t.status, t.creator_id, t.creator_role, t.creator_scope,
           t.confirmed_by, t.confirmed_at, t.created_at as date,
           a.name as asset_name,
           u1.name as from_unit_name, u2.name as to_unit_name
    FROM Transfers t
    JOIN Assets a ON a.id = t.asset_id
    JOIN Units u1 ON u1.id = t.from_unit
    JOIN Units u2 ON u2.id = t.to_unit
  `;
  const params = [];

  if (!allowedUnitIds.has('*')) {
    if (allowedUnitIds.size === 0) return [];
    const placeholders = Array.from(allowedUnitIds).map(() => '?').join(',');
    sql += ` WHERE t.from_unit IN (${placeholders}) OR t.to_unit IN (${placeholders})`;
    params.push(...Array.from(allowedUnitIds), ...Array.from(allowedUnitIds));
  }

  sql += ' ORDER BY t.created_at DESC';
  return (await db.prepare(sql).all(...params));
}

async function getTransferById(id, allowedUnitIds = null) {
  const db = getDb();
  const t = (await db.prepare(`
    SELECT t.id, t.asset_id as asset, t.from_room as "from", t.to_room as "to",
           t.from_unit as fromUnit, t.to_unit as toUnit, t.receiver, t.reason,
           t.status, t.creator_id, t.creator_role, t.creator_scope,
           t.confirmed_by, t.confirmed_at, t.created_at as date,
           a.name as asset_name,
           u1.name as from_unit_name, u2.name as to_unit_name
    FROM Transfers t
    JOIN Assets a ON a.id = t.asset_id
    JOIN Units u1 ON u1.id = t.from_unit
    JOIN Units u2 ON u2.id = t.to_unit
    WHERE t.id = ?
  `).get(id));

  if (!t) return null;
  if (allowedUnitIds && !allowedUnitIds.has('*') && !allowedUnitIds.has(t.fromUnit) && !allowedUnitIds.has(t.toUnit)) {
    return null;
  }
  return t;
}

async function createTransfer(data, actorId, actorRole, creatorScope, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const assetId = (data.asset || data.asset_id || '').trim().toUpperCase();
  // 'from' is optional: only validate if explicitly provided by the client
  const fromRaw = data.from !== undefined ? data.from : (data.from_room !== undefined ? data.from_room : undefined);
  const fromRoom = fromRaw !== undefined ? (fromRaw || '').trim().toUpperCase() || null : undefined;
  const toRoom = (data.to || data.to_room || '').trim().toUpperCase();
  const toUnit = (data.toUnit || data.to_unit || '').trim();
  const receiver = (data.receiver || '').trim();
  const reason = (data.reason || '').trim();

  if (!assetId) throw new Error('Vui lòng chọn thiết bị.');
  if (!toRoom) throw new Error('Vui lòng chọn phòng đặt thiết bị.');
  if (!toUnit) throw new Error('Vui lòng chọn đơn vị nhận quản lý.');
  if (!receiver) throw new Error('Vui lòng nhập người nhận.');
  if (!reason) throw new Error('Vui lòng nhập lý do bàn giao.');

  const asset = (await db.prepare('SELECT id, name, room_id, unit_id, status FROM Assets WHERE id = ?').get(assetId));
  if (!asset) throw new Error('Thiết bị không tồn tại.');

  if (!allowedUnitIds.has('*') && !allowedUnitIds.has(asset.unit_id)) {
    throw new Error('Thiết bị nằm ngoài phạm vi được cấp quyền.');
  }

  if (asset.status !== 'good') {
    throw new Error('Chỉ có thể bàn giao thiết bị đang hoạt động tốt.');
  }

  // Validate from_room only when the client explicitly sends 'from'
  const actualRoom = asset.room_id || null;
  if (fromRoom !== undefined) {
    const declaredFrom = fromRoom || null;
    // '__none' or empty = unassigned
    const fromIsNone = !declaredFrom || declaredFrom === '__NONE';
    const assetIsNone = !actualRoom;

    if (fromIsNone && !assetIsNone) {
      throw new Error(`Thiết bị hiện đang ở phòng ${actualRoom}, không phải chưa bố trí phòng.`);
    }
    if (!fromIsNone && assetIsNone) {
      throw new Error('Thiết bị chưa bố trí phòng. Hãy chọn "Chưa bố trí phòng" làm phòng hiện tại.');
    }
    if (!fromIsNone && !assetIsNone && actualRoom !== declaredFrom) {
      throw new Error(`Thiết bị hiện đang ở phòng ${actualRoom}, không khớp với phòng hiện tại đã chọn (${declaredFrom}).`);
    }
  }

  const room = (await db.prepare('SELECT id FROM Rooms WHERE id = ?').get(toRoom));
  if (!room) throw new Error(`Phòng nhận ${toRoom} không tồn tại.`);

  const unit = (await db.prepare('SELECT id FROM Units WHERE id = ?').get(toUnit));
  if (!unit) throw new Error(`Đơn vị nhận ${toUnit} không tồn tại.`);

  if (actualRoom === toRoom && asset.unit_id === toUnit) {
    throw new Error('Phải thay đổi phòng hoặc đơn vị nhận.');
  }

  // Check if there is already a pending transfer for this asset
  const pending = (await db.prepare(`
    SELECT id FROM Transfers
    WHERE asset_id = ? AND status = 'pending'
  `).get(assetId));
  if (pending) {
    throw new Error('Thiết bị đang có một phiếu bàn giao chờ xác nhận.');
  }

  const id = 'DC-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const now = new Date().toISOString();

  (await db.prepare(`
    INSERT INTO Transfers (
      id, asset_id, from_room, to_room, from_unit, to_unit,
      receiver, reason, status, creator_id, creator_role, creator_scope,
      confirmed_by, confirmed_at, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, NULL, NULL, ?, ?)
  `).run(id, assetId, actualRoom, toRoom, asset.unit_id, toUnit, receiver, reason, actorId, actorRole, creatorScope, now, now));

  (await logAudit(actorId, 'CREATE_TRANSFER', 'Transfer', id, { assetId, fromRoom: actualRoom, toRoom, toUnit, receiver }, ipAddress));
  return (await getTransferById(id));
}


async function updateTransfer(id, data, actorId, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const t = (await getTransferById(id, allowedUnitIds));
  if (!t) throw new Error('Không tìm thấy phiếu bàn giao hoặc ngoài phạm vi quyền hạn.');

  const toRoom = (data.to ?? data.to_room ?? t.to).trim().toUpperCase();
  const toUnit = (data.toUnit ?? data.to_unit ?? t.toUnit).trim();
  const receiver = (data.receiver ?? t.receiver).trim();
  const reason = (data.reason ?? t.reason).trim();
  const now = new Date().toISOString();

  if (!toRoom) throw new Error('Phòng nhận không được để trống.');
  if (!toUnit) throw new Error('Đơn vị nhận không được để trống.');
  if (!receiver) throw new Error('Người nhận không được để trống.');
  if (!reason) throw new Error('Lý do bàn giao không được để trống.');

  const room = (await db.prepare('SELECT id FROM Rooms WHERE id = ?').get(toRoom));
  if (!room) throw new Error(`Phòng nhận ${toRoom} không tồn tại.`);

  const unit = (await db.prepare('SELECT id FROM Units WHERE id = ?').get(toUnit));
  if (!unit) throw new Error(`Đơn vị nhận ${toUnit} không tồn tại.`);
  if (t.from === toRoom && t.fromUnit === toUnit) {
    throw new Error('Phải thay đổi phòng hoặc đơn vị nhận.');
  }

  await db.exec('BEGIN TRANSACTION;');
  try {
    // An older slip may be corrected without rewriting a later handover.
    if (t.status === 'confirmed') {
      const destinationChanged = toRoom !== t.to || toUnit !== t.toUnit;
      if (destinationChanged) {
        const asset = await db.prepare('SELECT room_id, unit_id FROM Assets WHERE id = ?').get(t.asset);
        const later = await db.prepare(`
          SELECT id FROM Transfers WHERE asset_id = ? AND id <> ? AND status = 'confirmed'
          AND confirmed_at >= (SELECT confirmed_at FROM Transfers WHERE id = ?)
        `).get(t.asset, id, id);
        const pending = await db.prepare("SELECT id FROM Transfers WHERE asset_id = ? AND status = 'pending'").get(t.asset);
        if (!asset || asset.room_id !== t.to || asset.unit_id !== t.toUnit || later || pending) {
          throw new Error('Thiết bị đã có thay đổi hoặc phiếu bàn giao tiếp theo. Chỉ được sửa người nhận và lý do của phiếu này.');
        }
        if (!allowedUnitIds.has('*') && !allowedUnitIds.has(asset.unit_id)) {
          throw new Error('Thiết bị nằm ngoài phạm vi được cấp quyền.');
        }
        await db.prepare('UPDATE Assets SET room_id = ?, unit_id = ?, updated_at = ? WHERE id = ?')
          .run(toRoom, toUnit, now, t.asset);
      }
      await addAssetHistory(db, t.asset,
        `Sửa phiếu bàn giao đã xác nhận ${id}: phòng nhận ${toRoom}, đơn vị nhận ${toUnit}; người nhận: ${receiver}; ${reason}`, actorId);
    }
    await db.prepare(`
      UPDATE Transfers
      SET to_room = ?, to_unit = ?, receiver = ?, reason = ?, updated_at = ?
      WHERE id = ?
    `).run(toRoom, toUnit, receiver, reason, now, id);
    await logAudit(actorId, 'UPDATE_TRANSFER', 'Transfer', id, { before: t, toRoom, toUnit, receiver, reason }, ipAddress);
    await db.exec('COMMIT;');
  } catch (error) {
    await db.exec('ROLLBACK;');
    throw error;
  }
  return (await getTransferById(id));
}

async function deleteTransfer(id, actorId, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const t = (await getTransferById(id, allowedUnitIds));
  if (!t) throw new Error('Không tìm thấy phiếu bàn giao hoặc ngoài phạm vi quyền hạn.');
  await db.exec('BEGIN TRANSACTION;');
  try {
    if (t.status === 'confirmed') {
      await addAssetHistory(db, t.asset,
        `Xóa phiếu bàn giao đã xác nhận ${id}: ${t.from || 'Chưa bố trí'} → ${t.to}; đơn vị ${t.fromUnit} → ${t.toUnit}; người nhận: ${t.receiver}. Giữ nguyên vị trí và đơn vị quản lý hiện tại.`, actorId);
    }
    await db.prepare('DELETE FROM Transfers WHERE id = ?').run(id);
    await logAudit(actorId, 'DELETE_TRANSFER', 'Transfer', id, { assetId: t.asset, before: t }, ipAddress);
    await db.exec('COMMIT;');
  } catch (error) {
    await db.exec('ROLLBACK;');
    throw error;
  }
  return { success: true };
}

async function confirmTransfer(id, actorId, actorName, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const t = (await getTransferById(id, allowedUnitIds));
  if (!t) throw new Error('Không tìm thấy phiếu bàn giao hoặc ngoài phạm vi quyền hạn.');
  if (t.status !== 'pending') throw new Error('Phiếu bàn giao đã được xử lý.');

  if (!allowedUnitIds.has('*') && !allowedUnitIds.has(t.toUnit)) {
    throw new Error('Bạn không có quyền quản lý đơn vị nhận bàn giao.');
  }

  const asset = (await db.prepare('SELECT id, name, room_id, unit_id, status FROM Assets WHERE id = ?').get(t.asset));
  if (!asset) throw new Error('Thiết bị không tồn tại.');
  if (asset.status !== 'good') throw new Error('Thiết bị không còn ở trạng thái hoạt động tốt.');
  if (asset.room_id !== t.from || asset.unit_id !== t.fromUnit) {
    throw new Error('Hồ sơ thiết bị đã bị thay đổi so với khi lập phiếu. Vui lòng hủy phiếu và lập lại.');
  }

  const now = new Date().toISOString();
  (await db.exec('BEGIN TRANSACTION;'));
  try {
    // Update asset
    (await db.prepare(`
      UPDATE Assets
      SET room_id = ?, unit_id = ?, updated_at = ?
      WHERE id = ?
    `).run(t.to, t.toUnit, now, t.asset));

    // Record asset history
    (await addAssetHistory(
      db,
      t.asset,
      `Bàn giao cho ${t.to_unit_name}, từ ${t.from || 'Chưa bố trí'} đến ${t.to}; người nhận: ${t.receiver}; ${t.reason}`,
      actorName || actorId
    ));

    // Mark transfer as confirmed
    (await db.prepare(`
      UPDATE Transfers
      SET status = 'confirmed', confirmed_by = ?, confirmed_by_id = ?, confirmed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(actorName || actorId, actorId, now, now, id));

    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(actorId, 'CONFIRM_TRANSFER', 'Transfer', id, { assetId: t.asset, toRoom: t.to, toUnit: t.toUnit }, ipAddress));
  return (await getTransferById(id));
}

async function cancelTransfer(id, actorId, actorName, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const t = (await getTransferById(id, allowedUnitIds));
  if (!t) throw new Error('Không tìm thấy phiếu bàn giao hoặc ngoài phạm vi quyền hạn.');
  if (t.status !== 'pending') throw new Error('Phiếu bàn giao đã được xử lý.');

  const now = new Date().toISOString();
  (await db.prepare(`
    UPDATE Transfers
    SET status = 'cancelled', confirmed_by = ?, confirmed_by_id = ?, confirmed_at = ?, updated_at = ?
    WHERE id = ?
  `).run(actorName || actorId, actorId, now, now, id));

  (await logAudit(actorId, 'CANCEL_TRANSFER', 'Transfer', id, { assetId: t.asset }, ipAddress));
  return (await getTransferById(id));
}

module.exports = {
  listTransfers,
  getTransferById,
  createTransfer,
  updateTransfer,
  deleteTransfer,
  confirmTransfer,
  cancelTransfer
};
