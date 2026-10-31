'use strict';
process.env.REQUIRE_SSMS_CONNECTION='false';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const ExcelJS=require('exceljs'),JSZip=require('jszip');
const {parseString}=require('fast-csv');
const {getDb,initializeDatabase,withDatabaseContext,closeDatabase}=require('../src/db.cjs');
const {handleApiRequest}=require('../src/api.cjs'),{hashPassword}=require('../src/auth.cjs');
const prefix='RPT_'+crypto.randomBytes(6).toString('hex').toUpperCase(),password=crypto.randomBytes(24).toString('hex');
const db=getDb(),server=http.createServer(handleApiRequest),units=[prefix,prefix+'_C',prefix+'_O'];
const room='0001_'+prefix,otherRoom='0002_'+prefix,first='00001_'+prefix;
const longUnit='Khoa Quản trị kinh doanh và Công nghệ thông tin · Đơn vị có tên dài để kiểm tra xuống dòng';
const injection='  =HYPERLINK("https://invalid.example","Thử công thức")';
let base,token;
async function json(url,method='GET',body,expected=200){
  const res=await fetch(base+url,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  const data=await res.json();assert.equal(res.status,expected,JSON.stringify(data));return data;
}
async function actor(suffix,role,unit,scope){
  const id=prefix+suffix,email=id+'@example.invalid';
  await db.prepare("INSERT INTO Users(id,full_name,email,password_hash,status) VALUES(?,?,?,?,'active')").run(id,'Người xuất '+suffix,email,hashPassword(password));
  const record=await db.prepare('SELECT id FROM Roles WHERE code=?').get(role);
  await db.prepare('INSERT INTO UserRoleAssignments(id,user_id,role_id,unit_id,scope_type) VALUES(?,?,?,?,?)').run(id,id,record.id,unit,scope);
  return (await json('/api/auth/login','POST',{email,password})).token;
}
async function exported(kind,format='xlsx',query='',expected=200){
  const res=await fetch(`${base}/api/reports/export-${kind}?format=${format}${query?'&'+query:''}`,{headers:token?{Authorization:'Bearer '+token}:{}});
  assert.equal(res.status,expected,await (res.status!==expected?res.text():Promise.resolve('')));
  if(expected!==200){assert(res.headers.get('content-type').includes('application/json'));return res.json();}
  const buffer=Buffer.from(await res.arrayBuffer());
  assert(res.headers.get('content-disposition').includes('.'+format));
  assert(res.headers.get('content-type').includes(format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv; charset=utf-8'));
  return buffer;
}
async function inspect(buffer,count,moneyColumn){
  assert.equal(buffer.subarray(0,2).toString(),'PK');
  const zip=await JSZip.loadAsync(buffer);assert(zip.file('[Content_Types].xml'));assert(zip.file('xl/workbook.xml'));
  const book=new ExcelJS.Workbook();await book.xlsx.load(buffer);const sheet=book.worksheets[0];
  assert.equal(sheet.getCell('A7').value,'STT');assert.equal(sheet.rowCount,8+count);
  assert.equal(sheet.views[0].ySplit,7);assert.equal(sheet.pageSetup.paperSize,9);
  assert.equal(sheet.pageSetup.orientation,'landscape');assert.equal(sheet.pageSetup.fitToWidth,1);assert.equal(sheet.pageSetup.fitToHeight,0);
  assert.equal(sheet.pageSetup.printTitlesRow,'7:7');assert(sheet.autoFilter);
  assert.equal(sheet.getCell('B8').type,ExcelJS.ValueType.String);assert.equal(sheet.getCell('B8').numFmt,'@');
  assert.equal(sheet.getCell('A7').font.name,'Arial');assert(sheet.getCell('A7').font.bold);assert.equal(sheet.getCell('A7').fill.fgColor.argb,'FF2864EA');
  let total=0;
  for(let row=8;row<8+count;row++){
    assert.equal(sheet.getCell(row,1).value,row-7);
    total+=sheet.getCell(row,moneyColumn).value || 0;
    for(let col=1;col<=sheet.columnCount;col++){
      const cell=sheet.getCell(row,col);assert.notEqual(cell.type,ExcelJS.ValueType.Formula);
      assert(!['undefined','null','[object Object]'].includes(cell.value));assert.equal(cell.font.name,'Arial');assert(cell.alignment.wrapText);
    }
  }
  assert.equal(sheet.getCell(count+8,moneyColumn).result,total);
  assert.equal(sheet.getCell(count+8,moneyColumn).formula,`SUM(${sheet.getColumn(moneyColumn).letter}8:${sheet.getColumn(moneyColumn).letter}${count+7})`);
  sheet.columns.forEach(column=>assert(column.width>=7 && column.width<=50));
  return sheet;
}
async function cleanup(){
  await withDatabaseContext(async()=>{
    await db.exec('BEGIN TRANSACTION;');
    try{
      for(const unit of units){
        await db.prepare('DELETE FROM Tickets WHERE unit_id=?').run(unit);
        await db.prepare('DELETE FROM Assets WHERE unit_id=?').run(unit);
      }
      const actors=await db.prepare('SELECT id FROM Users WHERE email LIKE ?').all(prefix+'%@example.invalid');
      for(const actor of actors){
        await db.prepare('DELETE FROM AuditLogs WHERE user_id=?').run(actor.id);
        await db.prepare('DELETE FROM Sessions WHERE user_id=?').run(actor.id);
        await db.prepare('DELETE FROM UserRoleAssignments WHERE user_id=?').run(actor.id);
        await db.prepare('DELETE FROM Users WHERE id=?').run(actor.id);
      }
      for(const unit of units)await db.prepare('DELETE FROM Rooms WHERE unit_id=?').run(unit);
      for(const unit of [units[1],units[2],units[0]])await db.prepare('DELETE FROM Units WHERE id=?').run(unit);
      await db.exec('COMMIT;');
    }catch(error){await db.exec('ROLLBACK;');throw error;}
  });
}
(async()=>{
  await initializeDatabase();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  token=await actor('_ADMIN','admin',null,'all');const admin=token;
  const root=await db.prepare('SELECT id FROM Units WHERE parent_id IS NULL').get();
  for(const [index,unit] of units.entries())await json('/api/units','POST',{id:unit,name:index===0?longUnit:index===1?'Bộ môn trực thuộc · '+prefix:'Ngoài phạm vi · '+prefix,type:'group',parentId:index===1?units[0]:root.id},201);
  for(const [id,unitId] of [[room,units[0]],[otherRoom,units[2]]])await json('/api/rooms','POST',{id,name:'Phòng học thử nghiệm '+id,unitId,building:'Kiểm thử báo cáo',type:'Phòng học',capacity:30},201);
  for(let n=0;n<23;n++){
    const id=String(n+1).padStart(5,'0')+'_'+prefix;
    await db.prepare(`INSERT INTO Assets(id,name,category,room_id,unit_id,status,price,bought,warranty,note)
      VALUES(?,?,?,?,?,'good',?,?,?,?)`).run(id,n===0?'Máy chiếu tiếng Việt · "Đối chiếu", nhiều dòng\nDòng thứ hai':n===1?injection:'Thiết bị số '+n,
      'Máy tính',n===22?otherRoom:room,n===22?units[2]:n%2?units[1]:units[0],1234567.89+n,'2026-10-01','2028-10-01',n===0?'Ghi chú, có "ngoặc kép"\nxuống dòng':null);
  }
  for(const [suffix,unitId,assetId,roomId] of [['_T1',units[0],first,room],['_T2',units[1],'00002_'+prefix,room],['_T3',units[2],'00023_'+prefix,otherRoom]]){
    await db.prepare(`INSERT INTO Tickets(id,asset_id,room_id,unit_id,description,sender_name,owner_role,status,cost,[date],result)
      VALUES(?,?,?,?,?,?,'admin','new',?,'2026-10-02',?)`).run('000'+prefix+suffix,assetId,roomId,unitId,'Báo hỏng, cần "đối chiếu"\nDòng mới','Người gửi tiếng Việt',250000.50,injection);
  }
  const faculty=await actor('_FACULTY','faculty',units[0],'subtree');
  const denied=await actor('_LECTURER','lecturer',units[0],'self');
  token=faculty;
  const buffer=await exported('assets','xlsx','search='+prefix+'&page=2&pageSize=1');
  const sheet=await inspect(buffer,22,8);
  assert.equal(sheet.getCell('B8').value,first);assert(sheet.getCell('C8').value.includes('Máy chiếu tiếng Việt'));
  assert.equal(sheet.getCell('C9').value,injection);assert.equal(sheet.getCell('F8').value,longUnit);
  assert.equal(sheet.getCell('I8').type,ExcelJS.ValueType.Date);assert.equal(sheet.getCell('I8').value.toISOString().slice(0,10),'2026-10-01');
  assert.equal(sheet.getCell('I8').numFmt,'dd/mm/yyyy');assert.equal(sheet.getCell('H8').type,ExcelJS.ValueType.Number);
  assert.equal(sheet.getCell('H8').value,1234567.89);assert(sheet.getCell('H8').numFmt.includes('VNĐ'));
  assert(sheet.getCell('A3').value.includes(prefix));assert(sheet.getCell('A4').value.includes(longUnit));
  assert(sheet.getCell('A5').value.includes('22'));assert(!sheet.getCell('A4').value.includes('Ngoài phạm vi'));
  const filtered=await inspect(await exported('assets','xlsx',`search=${first}&roomFilter=${room}&statusFilter=good&unitFilter=${units[0]}`),1,8);
  assert.equal(filtered.getCell('B8').value,first);assert(filtered.getCell('A3').value.includes('Hoạt động tốt'));
  const ticketsBuffer=await exported('tickets','xlsx','search='+prefix);
  const tickets=await inspect(ticketsBuffer,2,9);assert.equal(tickets.getCell('J8').type,ExcelJS.ValueType.Date);
  assert.equal(tickets.getCell('L8').value,injection);assert.equal(tickets.getCell('J8').value.toISOString().slice(0,10),'2026-10-02');
  const csv=await exported('assets','csv','search='+prefix);
  assert.deepEqual([...csv.subarray(0,3)],[239,187,191]);
  const csvRows=await new Promise((resolve,reject)=>{const rows=[];parseString(csv.toString('utf8').replace(/^\ufeff/,''),{headers:false}).on('data',row=>rows.push(row)).on('error',reject).on('end',()=>resolve(rows));});
  assert.equal(csvRows.length,23);assert.equal(csvRows[0][0],'Mã thiết bị');assert.equal(csvRows[1][0],first);
  assert.equal(csvRows[1][1],sheet.getCell('C8').value);assert.equal(csvRows[2][1],"'"+injection);
  assert.deepEqual([...(await exported('tickets','csv','search='+prefix)).subarray(0,3)],[239,187,191]);
  for(const kind of ['assets','tickets'])for(const format of ['xlsx','csv']){
    assert.equal((await exported(kind,format,'search='+prefix+'&unitFilter='+units[2],422)).code,'NO_REPORT_DATA');
    assert.equal((await exported(kind,format,'search=NO_MATCH_'+prefix,422)).code,'NO_REPORT_DATA');
    token=denied;await exported(kind,format,'',403);token=null;await exported(kind,format,'',401);token=faculty;
  }
  await exported('assets','html','',400);
  token=admin;await inspect(await exported('assets','xlsx','search='+prefix),23,8);
  const preview=path.resolve(__dirname,'../../.preview');await fs.mkdir(preview,{recursive:true});
  await fs.writeFile(path.join(preview,'report-assets.xlsx'),buffer);await fs.writeFile(path.join(preview,'report-tickets.xlsx'),ticketsBuffer);
  console.log('PASS: genuine OOXML; Unicode, leading-zero IDs, numeric money, dates, safe literal text, styling, freeze/filter/print/totals; both reports/CSV; all filtered rows, faculty subtree scopes, forbidden/no-data responses.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
  server.closeAllConnections();await new Promise(resolve=>server.listening?server.close(resolve):resolve());
  try{await cleanup();console.log('Report SQL fixtures cleaned; existing business rows unchanged.');}catch(error){console.error(error);process.exitCode=1;}
  await closeDatabase();
});
