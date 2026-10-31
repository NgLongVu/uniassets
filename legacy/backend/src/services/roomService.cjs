'use strict';

const { getDb } = require('../db.cjs');
const { logAudit } = require('../middleware.cjs');

async function listRooms(allowedUnitIds) {
  const db = getDb();
  const rooms = (await db.prepare(`
    SELECT r.id, r.name, r.building, r.type, r.capacity, r.unit_id,
           u.name as unit_name
    FROM Rooms r
    JOIN Units u ON u.id = r.unit_id
    ORDER BY r.building ASC, r.name ASC
  `).all());

  if (allowedUnitIds.has('*')) return rooms;

  // Include rooms belonging to user's unit OR containing assets the user can see
  const assetRooms = (await db.prepare(`
    SELECT DISTINCT room_id
    FROM Assets
    WHERE room_id IS NOT NULL AND unit_id IN (${Array.from(allowedUnitIds).map(() => '?').join(',') || "''"})
  `).all(...Array.from(allowedUnitIds))).map(x => x.room_id);

  const assetRoomSet = new Set(assetRooms);
  return rooms.filter(r => allowedUnitIds.has(r.unit_id) || assetRoomSet.has(r.id));
}

async function getRoomById(id) {
  const db = getDb();
  return (await db.prepare(`
    SELECT r.id, r.name, r.building, r.type, r.capacity, r.unit_id,
           u.name as unit_name
    FROM Rooms r
    JOIN Units u ON u.id = r.unit_id
    WHERE r.id = ?
  `).get(id));
}

async function createRoom(data, actorId, ipAddress = null) {
  const db = getDb();
  const id = (data.id || '').trim().toUpperCase();
  const name = (data.name || '').trim();
  const building = (data.building || '').trim();
  const type = (data.type || 'Phòng học').trim();
  const capacity = Number(data.capacity) || 40;
  const unitId = (data.unit_id || data.unitId || '').trim();

  if (!id) throw new Error('Mã phòng không được để trống.');
  if (!name) throw new Error('Tên phòng không được để trống.');
  if (!building) throw new Error('Tên tòa nhà không được để trống.');
  if (!unitId) throw new Error('Đơn vị phụ trách chính không được để trống.');

  const existing = (await getRoomById(id));
  if (existing) throw new Error(`Mã phòng ${id} đã tồn tại.`);

  const unit = (await db.prepare('SELECT id FROM Units WHERE id = ?').get(unitId));
  if (!unit) throw new Error('Đơn vị phụ trách chính không tồn tại.');

  (await db.prepare(`
    INSERT INTO Rooms (id, name, building, type, capacity, unit_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, name, building, type, capacity, unitId));

  (await logAudit(actorId, 'CREATE_ROOM', 'Room', id, { name, building, unitId }, ipAddress));
  return (await getRoomById(id));
}

async function updateRoom(id, data, actorId, ipAddress = null) {
  const db = getDb();
  const room = (await getRoomById(id));
  if (!room) throw new Error('Không tìm thấy phòng.');

  const name = (data.name || room.name).trim();
  const building = (data.building || room.building).trim();
  const type = (data.type || room.type).trim();
  const capacity = data.capacity !== undefined ? Number(data.capacity) : room.capacity;
  const unitId = (data.unit_id || data.unitId || room.unit_id).trim();

  if (!name) throw new Error('Tên phòng không được để trống.');
  if (!building) throw new Error('Tên tòa nhà không được để trống.');

  const unit = (await db.prepare('SELECT id FROM Units WHERE id = ?').get(unitId));
  if (!unit) throw new Error('Đơn vị phụ trách chính không tồn tại.');

  (await db.prepare(`
    UPDATE Rooms
    SET name = ?, building = ?, type = ?, capacity = ?, unit_id = ?
    WHERE id = ?
  `).run(name, building, type, capacity, unitId, id));

  (await logAudit(actorId, 'UPDATE_ROOM', 'Room', id, { name, building, unitId }, ipAddress));
  return (await getRoomById(id));
}

async function deleteRoom(id, actorId, ipAddress = null) {
  const db = getDb();
  const room = (await getRoomById(id));
  if (!room) throw new Error('Không tìm thấy phòng.');

  const hasAssets = (await db.prepare('SELECT 1 FROM Assets WHERE room_id = ?').get(id));
  if (hasAssets) throw new Error('Không thể xóa phòng đang có thiết bị được bố trí.');

  const hasTransfers = (await db.prepare('SELECT 1 FROM Transfers WHERE from_room = ? OR to_room = ?').get(id, id));
  if (hasTransfers) throw new Error('Không thể xóa phòng đã có lịch sử bàn giao.');

  const hasTickets = (await db.prepare('SELECT 1 FROM Tickets WHERE room_id = ?').get(id));
  if (hasTickets) throw new Error('Không thể xóa phòng có báo hỏng liên quan.');

  const hasInventories = (await db.prepare('SELECT 1 FROM Inventories WHERE room_id = ?').get(id));
  if (hasInventories) throw new Error('Không thể xóa phòng có đợt kiểm kê liên quan.');

  (await db.prepare('DELETE FROM Rooms WHERE id = ?').run(id));

  (await logAudit(actorId, 'DELETE_ROOM', 'Room', id, { name: room.name }, ipAddress));
  return { success: true };
}

module.exports = {
  listRooms,
  getRoomById,
  createRoom,
  updateRoom,
  deleteRoom
};
