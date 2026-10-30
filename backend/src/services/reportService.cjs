'use strict';

const { listAssets } = require('./assetService.cjs');
const { listTickets, TICKET_STATUSES } = require('./ticketService.cjs');
const { getDb } = require('../db.cjs');
const {buildExcel,text,number}=require('./excelReport.cjs');

const ASSET_STATUSES = {
  good: 'Hoạt động tốt',
  broken: 'Hỏng',
  repair: 'Đang sửa chữa',
  stopped: 'Ngừng sử dụng'
};

async function getSummary(allowedUnitIds, filters = {}, user, userRole) {
  const assets = (await listAssets(allowedUnitIds, filters));
  const tickets = (await listTickets(allowedUnitIds, user, userRole));

  const good = assets.filter(a => a.status === 'good').length;
  const repair = assets.filter(a => a.status === 'repair').length;
  const broken = assets.filter(a => a.status === 'broken').length;
  const stopped = assets.filter(a => a.status === 'stopped').length;
  const totalPrice = assets.reduce((sum, a) => sum + (Number(a.price) || 0), 0);

  const assetIds = new Set(assets.map(a => a.id));
  const relevantTickets = tickets.filter(t => t.asset && assetIds.has(t.asset));
  const totalRepairCost = relevantTickets.reduce((sum, t) => sum + (Number(t.cost) || 0), 0);

  const distinctUnits = new Set(assets.map(a => a.unitId)).size;
  const distinctRooms = new Set(assets.map(a => a.room).filter(Boolean)).size;

  const categories = {};
  for (const a of assets) {
    categories[a.category] = (categories[a.category] || 0) + 1;
  }

  return {
    totalAssets: assets.length,
    good,
    repair,
    broken,
    stopped,
    totalPrice,
    totalRepairCost,
    distinctUnits,
    distinctRooms,
    categories
  };
}

function escapeCsvCell(val) {
  let s = text(val);
  // Prevent CSV injection in spreadsheet software
  if (/^[\s\uFEFF]*[=+@\-]/.test(s) || /^[\t\r\n]/.test(s)) {
    s = "'" + s;
  }
  return '"' + s.replaceAll('"', '""') + '"';
}

async function exportAssetsCsv(allowedUnitIds, filters = {}) {
  const assets = (await listAssets(allowedUnitIds, filters));
  requireRows(assets);
  const rows = [
    ['Mã thiết bị', 'Tên thiết bị', 'Loại', 'Phòng', 'Đơn vị', 'Trạng thái', 'Giá mua (VNĐ)']
  ];

  for (const a of assets) {
    rows.push([
      a.id,
      a.name,
      a.category,
      a.room || 'Chưa bố trí phòng',
      a.unit_name || a.unitId,
      ASSET_STATUSES[a.status] || a.status,
      a.price
    ]);
  }

  const csvContent = '\ufeff' + rows.map(r => r.map(escapeCsvCell).join(',')).join('\r\n');
  return csvContent;
}

async function exportTicketsCsv(allowedUnitIds, filters = {}, user, userRole) {
  const assets = (await listAssets(allowedUnitIds, filters));
  const assetIds = new Set(assets.map(a => a.id));
  const tickets = (await listTickets(allowedUnitIds, user, userRole)).filter(t => t.asset && assetIds.has(t.asset));
  requireRows(tickets);

  const rows = [
    ['Mã yêu cầu', 'Thiết bị', 'Phòng', 'Nội dung', 'Trạng thái', 'Chi phí (VNĐ)']
  ];

  for (const t of tickets) {
    rows.push([
      t.id,
      t.asset_name ? `${t.asset} - ${t.asset_name}` : t.asset,
      t.room,
      t.description,
      TICKET_STATUSES[t.status] || t.status,
      t.cost
    ]);
  }

  const csvContent = '\ufeff' + rows.map(r => r.map(escapeCsvCell).join(',')).join('\r\n');
  return csvContent;
}

function requireRows(rows){if(!rows.length)throw Object.assign(new Error('Chưa có dữ liệu phù hợp với bộ lọc và phạm vi quyền để xuất báo cáo.'),{statusCode:422,code:'NO_REPORT_DATA'});}

async function exportExcel(kind,allowedUnitIds,filters={},user,userRole){
  const assets=await listAssets(allowedUnitIds,filters);
  const assetIds=new Set(assets.map(a=>a.id));
  const records=kind==='assets'?assets:(await listTickets(allowedUnitIds,user,userRole)).filter(t=>t.asset && assetIds.has(t.asset));
  requireRows(records);
  const db=getDb();
  const units=await db.prepare('SELECT id,name FROM Units').all();
  const rooms=await db.prepare('SELECT id,name FROM Rooms').all();
  const unitName=id=>units.find(unit=>unit.id===id)?.name || id;
  const roomName=id=>rooms.find(room=>room.id===id)?.name || id;
  const filterText=[`Từ khóa: ${text(filters.search).trim() || 'Tất cả'}`,`Đơn vị: ${filters.unitFilter?unitName(filters.unitFilter):'Tất cả đơn vị được cấp'}`,
    `Phòng: ${filters.roomFilter==='__none'?'Chưa bố trí phòng':filters.roomFilter?`${filters.roomFilter} · ${roomName(filters.roomFilter)}`:'Tất cả'}`,
    `Trạng thái tài sản: ${ASSET_STATUSES[filters.statusFilter] || filters.statusFilter || 'Tất cả'}`].join(' · ');
  const scope=allowedUnitIds.has('*')?'Toàn trường':Array.from(allowedUnitIds).map(unitName).join('; ');
  const column=(key,label,type,min,max)=>({key,label,type,min,max});
  const columns=kind==='assets'?[
    column('index','STT',null,7,7),column('id','Mã thiết bị',null,18,25),column('name','Tên thiết bị',null,28,42),column('category','Loại thiết bị',null,18,25),
    column('room','Mã phòng',null,16,24),column('unit','Đơn vị',null,28,44),column('statusLabel','Trạng thái',null,20,24),
    column('price','Giá mua (VNĐ)','number',24,26),column('bought','Ngày mua','date',16,16),column('warranty','Hạn bảo hành','date',18,18),column('note','Ghi chú',null,25,44)
  ]:[
    column('index','STT',null,7,7),column('id','Mã yêu cầu',null,20,30),column('asset','Mã thiết bị',null,18,25),column('asset_name','Tên thiết bị',null,26,40),
    column('room','Mã phòng',null,16,24),column('unit','Đơn vị',null,28,44),column('description','Nội dung',null,30,50),column('statusLabel','Trạng thái',null,22,25),
    column('cost','Chi phí (VNĐ)','number',24,26),column('date','Ngày báo hỏng','date',18,18),column('sender','Người gửi',null,20,30),column('result','Kết quả xử lý',null,28,44)
  ];
  const rows=records.map(record=>({...record,unit:record.unit_name || record.unitId,
    statusLabel:(kind==='assets'?ASSET_STATUSES:TICKET_STATUSES)[record.status] || record.status}));
  const total=records.reduce((sum,row)=>sum+(number(row[kind==='assets'?'price':'cost']) ?? 0),0);
  const summary=kind==='assets'?`Tổng số thiết bị: ${records.length} · Tổng giá trị mua: ${total.toLocaleString('vi-VN')} VNĐ`:
    `Tổng số yêu cầu: ${records.length} · Số thiết bị: ${new Set(records.map(t=>t.asset)).size} · Tổng chi phí: ${total.toLocaleString('vi-VN')} VNĐ`;
  return buildExcel({title:kind==='assets'?'BÁO CÁO DANH SÁCH THIẾT BỊ & TÀI SẢN':'BÁO CÁO BÁO HỎNG & SỬA CHỮA',
    sheetName:kind==='assets'?'Tài sản':'Sửa chữa',columns,rows,filters:filterText,scope,user:user.fullName,summary});
}

module.exports = {
  getSummary,
  exportAssetsCsv,
  exportTicketsCsv,
  exportExcel
};
