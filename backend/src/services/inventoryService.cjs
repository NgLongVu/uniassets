'use strict';

const crypto = require('node:crypto');
const { getDb } = require('../db.cjs');
const { getUnitSubtree } = require('../permissions.cjs');
const { logAudit } = require('../middleware.cjs');
const {withInventoryLock}=require('../inventoryLock.cjs');
const attachments=require('./inventoryAttachmentService.cjs');

async function getInventoryItems(invId, allowedUnitIds = null) {
  const db = getDb();
  const items=(await db.prepare(`
    SELECT id, asset_id as asset, name, unit_id as unitId,
           expected_status as expectedStatus, result, actual_status as actualStatus,
           observed_room as observedRoom, note, evidence
    FROM InventoryItems
    WHERE inventory_id = ? AND is_active=1
    ORDER BY asset_id ASC
  `).all(invId));
  const files=await attachments.listForInventory(invId);
  for(const item of items){
    const canView=!allowedUnitIds || allowedUnitIds.has('*') || allowedUnitIds.has(item.unitId);
    item.attachments=canView?files.filter(file=>file.itemId===item.id && !file.removedAt):[];
    item.removedAttachments=canView?files.filter(file=>file.itemId===item.id && file.removedAt):[];
  }
  return items;
}

async function getInventoryAudits(invId, allowedUnitIds = null) {
  const db = getDb();
  const currentUnits=new Map((await db.prepare('SELECT id,unit_id FROM InventoryItems WHERE inventory_id=?').all(invId)).map(item=>[item.id,item.unit_id]));
  const canView=item=>!allowedUnitIds || allowedUnitIds.has('*') || allowedUnitIds.has(currentUnits.get(item.id) || item.unitId);
  return (await db.prepare(`
    SELECT id, performed_by, scope_unit, summary, items_json, extras, created_at
    FROM InventoryAudits
    WHERE inventory_id = ?
    ORDER BY created_at ASC
  `).all(invId)).map(a => ({
    at: a.created_at,
    by: a.performed_by,
    scope: a.scope_unit,
    summary: a.summary,
    extras: a.extras,
    items: JSON.parse(a.items_json || '[]')
  })).filter(a=>!a.items.some(item=>item.attachmentEvent) || a.items.some(canView))
    .map(a=>({...a,items:a.items.map(item=>canView(item)?item:{...item,attachments:[],removedAttachments:[]})}));
}

async function listInventories(allowedUnitIds) {
  const db = getDb();
  let sql = `
    SELECT i.id, i.name, i.room_id as room, i.unit_id as unitId,
           i.scope_unit as scopeUnit, i.checker, i.done, i.extras,
           i.confirmed_by, i.confirmed_at, i.created_at as date,
           r.name as room_name,
           u.name as unit_name,
           u2.name as scope_unit_name
    FROM Inventories i
    JOIN Rooms r ON r.id = i.room_id
    JOIN Units u ON u.id = i.unit_id
    JOIN Units u2 ON u2.id = i.scope_unit
  `;
  const params = [];

  if (!allowedUnitIds.has('*')) {
    if (allowedUnitIds.size === 0) return [];
    const placeholders = Array.from(allowedUnitIds).map(() => '?').join(',');
    sql += ` WHERE i.unit_id IN (${placeholders}) OR i.scope_unit IN (${placeholders})`;
    params.push(...Array.from(allowedUnitIds), ...Array.from(allowedUnitIds));
  }

  sql += ' ORDER BY i.created_at DESC';
  const list = (await db.prepare(sql).all(...params));

  for (const inv of list) {
    inv.done = Boolean(inv.done);
    inv.items = (await getInventoryItems(inv.id, allowedUnitIds));
    inv.audit = (await getInventoryAudits(inv.id, allowedUnitIds));
  }
  return list;
}

async function getInventoryById(id, allowedUnitIds = null) {
  const db = getDb();
  const inv = (await db.prepare(`
    SELECT i.id, i.name, i.room_id as room, i.unit_id as unitId,
           i.scope_unit as scopeUnit, i.checker, i.done, i.extras,
           i.confirmed_by, i.confirmed_at, i.created_at as date,
           r.name as room_name,
           u.name as unit_name,
           u2.name as scope_unit_name
    FROM Inventories i
    JOIN Rooms r ON r.id = i.room_id
    JOIN Units u ON u.id = i.unit_id
    JOIN Units u2 ON u2.id = i.scope_unit
    WHERE i.id = ?
  `).get(id));

  if (!inv) return null;
  if (allowedUnitIds && !allowedUnitIds.has('*') && !allowedUnitIds.has(inv.unitId) && !allowedUnitIds.has(inv.scopeUnit)) {
    return null;
  }

  inv.done = Boolean(inv.done);
  inv.items = (await getInventoryItems(inv.id, allowedUnitIds));
  inv.audit = (await getInventoryAudits(inv.id, allowedUnitIds));
  return inv;
}

async function createInventory(data, user, scopeUnitId, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const name = (data.name || '').trim();
  const roomId = (data.room || data.room_id || '').trim().toUpperCase();
  const checker = (data.checker || user.fullName).trim();

  if (!name) throw new Error('Vui lòng nhập tên đợt kiểm kê.');
  if (!roomId) throw new Error('Vui lòng chọn phòng kiểm kê.');

  const room = (await db.prepare('SELECT id, unit_id FROM Rooms WHERE id = ?').get(roomId));
  if (!room) throw new Error(`Phòng ${roomId} không tồn tại.`);

  const allUnits = (await db.prepare('SELECT id, parent_id FROM Units').all());
  const targetScope = scopeUnitId || room.unit_id;
  const scopeUnits = getUnitSubtree(allUnits, targetScope);

  if (!allowedUnitIds.has('*') && !allowedUnitIds.has(targetScope)) {
    throw new Error('Đơn vị kiểm kê nằm ngoài phạm vi được cấp quyền.');
  }

  // Get assets in room belonging to the scope subtree
  const placeholders = Array.from(scopeUnits).map(() => '?').join(',');
  const assets = (await db.prepare(`
    SELECT id, name, unit_id, status
    FROM Assets
    WHERE room_id = ? AND unit_id IN (${placeholders})
  `).all(roomId, ...Array.from(scopeUnits)));

  if (assets.length === 0) {
    throw new Error('Phòng không có thiết bị thuộc phạm vi được kiểm kê.');
  }

  // Check if any asset is currently in an unclosed inventory round
  const unclosed = (await db.prepare(`
    SELECT ii.asset_id
    FROM InventoryItems ii
    JOIN Inventories i ON i.id = ii.inventory_id
    WHERE i.done = 0 AND i.room_id = ? AND ii.is_active=1
  `).all(roomId));
  const unclosedSet = new Set(unclosed.map(x => x.asset_id));
  for (const a of assets) {
    if (unclosedSet.has(a.id)) {
      throw new Error(`Thiết bị ${a.id} đang nằm trong một đợt kiểm kê chưa chốt.`);
    }
  }

  const id = 'KK-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const now = new Date();
  const dateStr = now.toLocaleDateString('vi-VN');
  const nowIso = now.toISOString();

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    (await db.prepare(`
      INSERT INTO Inventories (
        id, name, room_id, unit_id, scope_unit, checker, done,
        extras, confirmed_by, confirmed_at, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 0, '', NULL, NULL, ?)
    `).run(id, name, roomId, targetScope, targetScope, checker, nowIso));

    for (const a of assets) {
      const itemId = 'ii_' + crypto.randomBytes(8).toString('hex');
      (await db.prepare(`
        INSERT INTO InventoryItems (
          id, inventory_id, asset_id, name, unit_id, expected_status,
          result, actual_status, observed_room, note, evidence
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '')
      `).run(itemId, id, a.id, a.name, a.unit_id, a.status, db.dialect==='sqlserver'?null:'', db.dialect==='sqlserver'?null:'', db.dialect==='sqlserver'?null:''));
    }

    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(user.userId, 'CREATE_INVENTORY', 'Inventory', id, { name, roomId, targetScope }, ipAddress));
  return (await getInventoryById(id, allowedUnitIds));
}

async function updateInventoryInfo(id, data, user, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const inv = (await getInventoryById(id, allowedUnitIds));
  if (!inv) throw new Error('Không tìm thấy đợt kiểm kê hoặc ngoài phạm vi quyền hạn.');
  if (inv.done) throw new Error('Không thể sửa thông tin đợt kiểm kê đã chốt.');

  const name = (data.name || inv.name).trim();
  const checker = (data.checker || inv.checker).trim();

  if (!name) throw new Error('Tên đợt kiểm kê không được để trống.');
  if (!checker) throw new Error('Người kiểm kê không được để trống.');

  (await db.prepare(`
    UPDATE Inventories
    SET name = ?, checker = ?
    WHERE id = ?
  `).run(name, checker, id));

  (await logAudit(user.userId, 'UPDATE_INVENTORY_INFO', 'Inventory', id, { name, checker }, ipAddress));
  return (await getInventoryById(id, allowedUnitIds));
}

async function deleteInventoryData(id, user, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const inv = (await getInventoryById(id, allowedUnitIds));
  if (!inv) throw new Error('Không tìm thấy đợt kiểm kê hoặc ngoài phạm vi quyền hạn.');
  if (inv.done) throw new Error('Không thể xóa đợt kiểm kê đã chốt.');

  const hasRecorded = inv.items.some(x => x.result || x.actualStatus || x.observedRoom || x.note || x.evidence || x.attachments.length || x.removedAttachments.length) || inv.extras || inv.audit.length > 0;
  if (hasRecorded) {
    throw new Error('Không thể xóa đợt kiểm kê đã có ghi nhận thực tế hoặc lịch sử.');
  }

    (await db.prepare('DELETE FROM InventoryAudits WHERE inventory_id = ?').run(id));
    (await db.prepare('DELETE FROM InventoryItems WHERE inventory_id = ?').run(id));
    (await db.prepare('DELETE FROM Inventories WHERE id = ?').run(id));

  (await logAudit(user.userId, 'DELETE_INVENTORY', 'Inventory', id, { name: inv.name }, ipAddress));
  return { success: true };
}

async function deleteInventory(...args) {
  return withInventoryLock(args[0], () => deleteInventoryData(...args));
}

async function recordInventoryData(id, data, user, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const inv = (await getInventoryById(id, allowedUnitIds));
  if (!inv) throw new Error('Không tìm thấy đợt kiểm kê hoặc ngoài phạm vi quyền hạn.');
  if (inv.done) throw new Error('Đợt kiểm kê đã chốt, không thể thay đổi.');

  const suppliedItems = Array.isArray(data.items) ? data.items : [];
  const actualItems=new Map(inv.items.map(item=>[item.id,item]));
  if(new Set(suppliedItems.map(x=>x?.id)).size!==suppliedItems.length || suppliedItems.some(x=>!x || !actualItems.has(x.id) || actualItems.get(x.id).asset!==x.asset || actualItems.get(x.id).unitId!==x.unitId)) {
    throw new Error('Dòng kiểm kê không khớp danh sách thiết bị của phiếu. Hãy tải lại phiếu.');
  }
  // Snapshot only server-persisted attachment metadata, never client-supplied URLs.
  const items=suppliedItems.map(x=>({...actualItems.get(x.id),result:x.result,actualStatus:x.actualStatus,
    observedRoom:x.observedRoom,note:x.note,evidence:x.evidence}));
  const extras = (data.extras || '').trim();
  const isFinalize = Boolean(data.finalize);

  // Validate each item
  for (const x of items) {
    if (x.result) {
      if (!x.evidence || !x.note) {
        throw new Error(`Thiết bị ${x.asset}: cần minh chứng đối chiếu và ghi chú xác minh.`);
      }
      if (x.result !== 'missing' && (!x.actualStatus || !x.observedRoom)) {
        throw new Error(`Thiết bị ${x.asset}: cần ghi phòng và tình trạng thực tế.`);
      }
      if (['present', 'broken'].includes(x.result) && x.observedRoom !== inv.room) {
        throw new Error(`Thiết bị ${x.asset}: phòng thực tế không khớp kết quả có mặt.`);
      }
      if (x.result === 'wrong' && x.observedRoom === inv.room) {
        throw new Error(`Thiết bị ${x.asset}: kết quả sai vị trí phải ghi phòng khác.`);
      }
      if (x.result === 'broken' && x.actualStatus !== 'broken') {
        throw new Error(`Thiết bị ${x.asset}: kết quả hư hỏng phải ghi tình trạng Hỏng.`);
      }
    }
  }

  if (isFinalize) {
    if (extras) {
      throw new Error('Còn thiết bị thừa / ngoài danh sách chưa được xử lý. Chỉ lưu nháp, chưa thể chốt.');
    }

    const allUnits = (await db.prepare('SELECT id, parent_id FROM Units').all());
    const scopeUnits = getUnitSubtree(allUnits, inv.scopeUnit);
    const placeholders = Array.from(scopeUnits).map(() => '?').join(',');
    const currentRoomAssets = (await db.prepare(`
      SELECT id, status, unit_id
      FROM Assets
      WHERE room_id = ? AND unit_id IN (${placeholders})
    `).all(inv.room, ...Array.from(scopeUnits)));

    if (currentRoomAssets.length !== items.length || currentRoomAssets.some(a => !items.some(x => x.asset === a.id))) {
      throw new Error('Danh sách thiết bị trong phòng đã thay đổi so với đợt kiểm kê. Hãy đối chiếu lại danh sách trước khi chốt.');
    }

    for (const x of items) {
      const a = (await db.prepare('SELECT id, status, room_id, unit_id FROM Assets WHERE id = ?').get(x.asset));
      if (!x.result || !['present', 'broken'].includes(x.result) || !a || a.room_id !== inv.room || a.unit_id !== x.unitId || x.observedRoom !== a.room_id || x.actualStatus !== a.status) {
        throw new Error(`Thiết bị ${x.asset}: chưa kiểm đủ hoặc còn chênh lệch vị trí/tình trạng so với hồ sơ. Lưu nháp và xử lý hồ sơ đúng nghiệp vụ trước khi chốt.`);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const recordedCount = items.filter(x => x.result).length;
  const summary = `${new Date().toLocaleDateString('vi-VN')} · ${user.fullName} · ${isFinalize ? 'Xác nhận khớp chính xác' : 'Lưu ghi nhận thực tế'} · ${recordedCount}/${items.length} thiết bị`;

    for (const x of items) {
      (await db.prepare(`
        UPDATE InventoryItems
        SET result = ?, actual_status = ?, observed_room = ?, note = ?, evidence = ?
        WHERE inventory_id = ? AND asset_id = ?
      `).run(x.result || (db.dialect==='sqlserver'?null:''), x.actualStatus || (db.dialect==='sqlserver'?null:''), (x.observedRoom || '').trim().toUpperCase() || (db.dialect==='sqlserver'?null:''), (x.note || '').trim(), (x.evidence || '').trim(), id, x.asset));
    }

    (await db.prepare(`
      UPDATE Inventories
      SET extras = ?, done = ?, confirmed_by = ?, confirmed_by_id = ?, confirmed_at = ?
      WHERE id = ?
    `).run(extras, isFinalize ? 1 : 0, isFinalize ? user.fullName : null, isFinalize ? user.userId : null, isFinalize ? nowIso : null, id));

    const auditId = 'ia_' + crypto.randomBytes(8).toString('hex');
    (await db.prepare(`
      INSERT INTO InventoryAudits (
        id, inventory_id, performed_by, scope_unit, summary, items_json, extras, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(auditId, id, user.fullName, inv.scopeUnit, summary, JSON.stringify(items), extras, nowIso));


  (await logAudit(user.userId, isFinalize ? 'FINALIZE_INVENTORY' : 'RECORD_INVENTORY', 'Inventory', id, { isFinalize, recordedCount }, ipAddress));
  return (await getInventoryById(id, allowedUnitIds));
}

async function recordInventory(...args) {
  return withInventoryLock(args[0], () => recordInventoryData(...args));
}

async function syncInventoryListData(id, user, allowedUnitIds, ipAddress = null) {
  const db = getDb();
  const inv = (await getInventoryById(id, allowedUnitIds));
  if (!inv) throw new Error('Không tìm thấy đợt kiểm kê hoặc ngoài phạm vi quyền hạn.');
  if (inv.done) throw new Error('Đợt kiểm kê đã chốt, không thể đối chiếu lại.');

  const allUnits = (await db.prepare('SELECT id, parent_id FROM Units').all());
  const scopeUnits = getUnitSubtree(allUnits, inv.scopeUnit);
  const placeholders = Array.from(scopeUnits).map(() => '?').join(',');
  const currentAssets = (await db.prepare(`
    SELECT id, name, unit_id, status
    FROM Assets
    WHERE room_id = ? AND unit_id IN (${placeholders})
  `).all(inv.room, ...Array.from(scopeUnits)));

  if (currentAssets.length === 0) {
    throw new Error('Phòng hiện không còn thiết bị trong phạm vi để đối chiếu.');
  }

  const nowIso = new Date().toISOString();
  const summary = `${new Date().toLocaleDateString('vi-VN')} · ${user.fullName} · Lưu bản danh sách trước khi đối chiếu lại`;

    const auditId = 'ia_' + crypto.randomBytes(8).toString('hex');
    (await db.prepare(`
      INSERT INTO InventoryAudits (
        id, inventory_id, performed_by, scope_unit, summary, items_json, extras, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(auditId, id, user.fullName, inv.scopeUnit, summary, JSON.stringify(inv.items), inv.extras, nowIso));

    // Archive missing rows and preserve their primary keys and image history.
    const allItems=await db.prepare('SELECT id,asset_id AS asset FROM InventoryItems WHERE inventory_id=?').all(id);
    const existingMap = new Map(allItems.map(x => [x.asset, x]));
    await db.prepare('UPDATE InventoryItems SET is_active=0 WHERE inventory_id=?').run(id);

    for (const a of currentAssets) {
      const prev = existingMap.get(a.id);
      if(prev){
        await db.prepare('UPDATE InventoryItems SET is_active=1,name=?,unit_id=?,expected_status=? WHERE id=?')
          .run(a.name,a.unit_id,a.status,prev.id);
        continue;
      }
      const itemId = 'ii_' + crypto.randomBytes(8).toString('hex');
      (await db.prepare(`
        INSERT INTO InventoryItems (
          id, inventory_id, asset_id, name, unit_id, expected_status,
          result, actual_status, observed_room, note, evidence
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        itemId,
        id,
        a.id,
        a.name,
        a.unit_id,
        a.status,
        prev?.result || (db.dialect==='sqlserver'?null:''),
        prev?.actualStatus || (db.dialect==='sqlserver'?null:''),
        prev?.observedRoom || (db.dialect==='sqlserver'?null:''),
        prev?.note || '',
        prev?.evidence || ''
      ));
    }


  (await logAudit(user.userId, 'SYNC_INVENTORY', 'Inventory', id, { currentAssetsCount: currentAssets.length }, ipAddress));
  return (await getInventoryById(id, allowedUnitIds));
}

async function syncInventoryList(...args) {
  return withInventoryLock(args[0], () => syncInventoryListData(...args));
}

module.exports = {
  listInventories,
  getInventoryById,
  createInventory,
  updateInventoryInfo,
  deleteInventory,
  recordInventory,
  syncInventoryList
};
