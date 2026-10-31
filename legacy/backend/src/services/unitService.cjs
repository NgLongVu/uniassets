'use strict';

const { getDb } = require('../db.cjs');
const { getUnitSubtree } = require('../permissions.cjs');
const { logAudit } = require('../middleware.cjs');

async function getAllUnits() {
  const db = getDb();
  return (await db.prepare('SELECT id, name, type, parent_id FROM Units ORDER BY name ASC').all());
}

async function listUnitsForUser(allowedUnitIds) {
  const all = (await getAllUnits());
  if (allowedUnitIds.has('*')) return all;
  return all.filter(u => allowedUnitIds.has(u.id));
}

async function getUnitById(id) {
  const db = getDb();
  return (await db.prepare('SELECT id, name, type, parent_id FROM Units WHERE id = ?').get(id));
}

async function createUnit(data, actorId, ipAddress = null) {
  const db = getDb();
  const id = (data.id || '').trim().toUpperCase();
  const name = (data.name || '').trim();
  const type = (data.type || 'department').trim();
  const parentId = data.parent_id || data.parentId || null;

  if (!id) throw new Error('Mã đơn vị không được để trống.');
  if (!name) throw new Error('Tên đơn vị không được để trống.');

  const existing = (await getUnitById(id));
  if (existing) throw new Error(`Mã đơn vị ${id} đã tồn tại.`);

  const allUnits = (await getAllUnits());
  if (parentId) {
    const parent = allUnits.find(u => u.id === parentId);
    if (!parent) throw new Error('Đơn vị cha không tồn tại.');
    if (type === 'faculty' && parent.type !== 'school') throw new Error('Khoa phải trực thuộc trường.');
    if (type === 'office' && parent.type !== 'school') throw new Error('Phòng ban trong mô hình này trực thuộc trường.');
    if (type === 'department' && parent.type !== 'faculty') throw new Error('Bộ môn phải trực thuộc một khoa.');
    if (type === 'center' && !['school', 'faculty'].includes(parent.type)) throw new Error('Trung tâm phải thuộc trường hoặc khoa.');
  } else if (id !== 'TRUONG') {
    throw new Error('Chỉ trường đại học mới không có đơn vị cha.');
  }

  (await db.prepare(`
    INSERT INTO Units (id, name, type, parent_id)
    VALUES (?, ?, ?, ?)
  `).run(id, name, type, parentId));

  (await logAudit(actorId, 'CREATE_UNIT', 'Unit', id, { name, type, parentId }, ipAddress));
  return (await getUnitById(id));
}

async function updateUnit(id, data, actorId, ipAddress = null) {
  const db = getDb();
  const unit = (await getUnitById(id));
  if (!unit) throw new Error('Không tìm thấy đơn vị.');

  const name = (data.name || unit.name).trim();
  const type = (data.type || unit.type).trim();
  const parentId = id === 'TRUONG' ? null : (data.parent_id !== undefined ? data.parent_id : (data.parentId !== undefined ? data.parentId : unit.parent_id));

  if (!name) throw new Error('Tên đơn vị không được để trống.');

  const allUnits = (await getAllUnits());
  const subtree = getUnitSubtree(allUnits, id);
  if (parentId && subtree.has(parentId)) {
    throw new Error('Đơn vị cha không hợp lệ hoặc tạo quan hệ vòng lặp.');
  }

  if (parentId) {
    const parent = allUnits.find(u => u.id === parentId);
    if (!parent) throw new Error('Đơn vị cha không tồn tại.');
    if (type === 'faculty' && parent.type !== 'school') throw new Error('Khoa phải trực thuộc trường.');
    if (type === 'office' && parent.type !== 'school') throw new Error('Phòng ban trong mô hình này trực thuộc trường.');
    if (type === 'department' && parent.type !== 'faculty') throw new Error('Bộ môn phải trực thuộc một khoa.');
    if (type === 'center' && !['school', 'faculty'].includes(parent.type)) throw new Error('Trung tâm phải thuộc trường hoặc khoa.');
  }

  (await db.prepare(`
    UPDATE Units
    SET name = ?, type = ?, parent_id = ?
    WHERE id = ?
  `).run(name, type, parentId, id));

  (await logAudit(actorId, 'UPDATE_UNIT', 'Unit', id, { name, type, parentId }, ipAddress));
  return (await getUnitById(id));
}

async function deleteUnit(id, actorId, ipAddress = null) {
  const db = getDb();
  if (id === 'TRUONG') throw new Error('Không thể xóa trường đại học cấp cao nhất.');

  const unit = (await getUnitById(id));
  if (!unit) throw new Error('Không tìm thấy đơn vị.');

  const hasChildren = (await db.prepare('SELECT 1 FROM Units WHERE parent_id = ?').get(id));
  if (hasChildren) throw new Error('Không thể xóa đơn vị đang có đơn vị con.');

  const hasAssets = (await db.prepare('SELECT 1 FROM Assets WHERE unit_id = ?').get(id));
  if (hasAssets) throw new Error('Không thể xóa đơn vị đang quản lý tài sản.');

  const hasRooms = (await db.prepare('SELECT 1 FROM Rooms WHERE unit_id = ?').get(id));
  if (hasRooms) throw new Error('Không thể xóa đơn vị đang phụ trách phòng.');

  const hasTransfers = (await db.prepare('SELECT 1 FROM Transfers WHERE from_unit = ? OR to_unit = ?').get(id, id));
  if (hasTransfers) throw new Error('Không thể xóa đơn vị đã phát sinh phiếu bàn giao.');

  const hasTickets = (await db.prepare('SELECT 1 FROM Tickets WHERE unit_id = ?').get(id));
  if (hasTickets) throw new Error('Không thể xóa đơn vị có báo hỏng liên quan.');

  const hasInventories = (await db.prepare('SELECT 1 FROM Inventories WHERE unit_id = ? OR scope_unit = ?').get(id, id));
  if (hasInventories) throw new Error('Không thể xóa đơn vị có đợt kiểm kê liên quan.');

  (await db.prepare('DELETE FROM Units WHERE id = ?').run(id));

  (await logAudit(actorId, 'DELETE_UNIT', 'Unit', id, { name: unit.name }, ipAddress));
  return { success: true };
}

module.exports = {
  getAllUnits,
  listUnitsForUser,
  getUnitById,
  createUnit,
  updateUnit,
  deleteUnit
};
