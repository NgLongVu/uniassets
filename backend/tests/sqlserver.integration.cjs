'use strict';
process.env.DB_PROVIDER='sqlserver';
process.env.REQUIRE_SSMS_CONNECTION='false'; // SSMS lifecycle is covered by its dedicated real-SQL test.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),http=require('node:http');
const {getDb,initializeDatabase,withDatabaseContext,closeDatabase}=require('../src/db.cjs');
const {handleApiRequest}=require('../src/api.cjs');const {hashPassword}=require('../src/auth.cjs');
const prefix='IT_'+crypto.randomBytes(8).toString('hex').toUpperCase(),email=prefix+'@example.invalid',password=crypto.randomBytes(24).toString('hex');
const db=getDb(),server=http.createServer(handleApiRequest);let base,token;
async function request(url,method='GET',body,expected=200){
 const response=await fetch(base+url,{method,headers:{'Content-Type':'application/json',Origin:base,...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
 const result=await response.json();assert.equal(response.status,expected,`${method} ${url}: ${JSON.stringify(result)}`);return result;
}
async function cleanup(){
 const accountIds=(await db.prepare('SELECT id FROM Users WHERE email LIKE ?').all(prefix+'%@example.invalid')).map(x=>x.id);
 await db.exec('BEGIN TRANSACTION;');
 try{
  await db.prepare('DELETE FROM InventoryAudits WHERE inventory_id IN (SELECT id FROM Inventories WHERE unit_id=?)').run(prefix);
  await db.prepare('DELETE FROM InventoryItems WHERE inventory_id IN (SELECT id FROM Inventories WHERE unit_id=?)').run(prefix);
  await db.prepare('DELETE FROM Inventories WHERE unit_id=?').run(prefix);
  await db.prepare('DELETE FROM Tickets WHERE unit_id=?').run(prefix);
  await db.prepare('DELETE FROM Transfers WHERE asset_id IN (SELECT id FROM Assets WHERE unit_id=?)').run(prefix);
  await db.prepare('DELETE FROM AssetHistory WHERE asset_id IN (SELECT id FROM Assets WHERE unit_id=?)').run(prefix);
  await db.prepare('DELETE FROM Assets WHERE unit_id=?').run(prefix);
  for(const id of accountIds){
   await db.prepare('DELETE FROM AuditLogs WHERE user_id=?').run(id);
   await db.prepare('DELETE FROM Sessions WHERE user_id=?').run(id);
   await db.prepare('DELETE FROM UserRoleAssignments WHERE user_id=?').run(id);
   await db.prepare('DELETE FROM Users WHERE id=?').run(id);
  }
  await db.prepare('DELETE FROM Rooms WHERE unit_id=?').run(prefix);
  await db.prepare('DELETE FROM Units WHERE id=?').run(prefix);
  await db.exec('COMMIT;');
 }catch(error){await db.exec('ROLLBACK;');throw error;}
}
(async()=>{
 const info=await initializeDatabase();console.log('Testing SQL Server:',info.database_name);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
 const setup=await request('/api/auth/status');
 if(setup.setupRequired){
   await request('/api/auth/setup','POST',{name:'Integration administrator',email,password},201);
   assert.equal((await request('/api/auth/status')).setupRequired,false);
   await request('/api/auth/setup','POST',{name:'Must not overwrite admin',email:prefix+'second@example.invalid',password},400);
 }else await withDatabaseContext(async()=>{
  await db.prepare("INSERT INTO Users(id,full_name,email,password_hash,status) VALUES(?,?,?,?,'active')").run(prefix,'Integration administrator',email,hashPassword(password));
  await db.prepare("INSERT INTO UserRoleAssignments(id,user_id,role_id,unit_id,scope_type) VALUES(?,?,'role_admin',NULL,'all')").run(prefix,prefix);
 });
 await request('/api/assets','GET',null,401);const login=await request('/api/auth/login','POST',{email,password});token=login.token;
 const me=await request('/api/auth/me');assert(me.permissions.includes('assets.create'));
 await request('/api/units','POST',{id:prefix,name:'Integration unit',type:'group',parentId:'CNTT'},201);
 const room=prefix+'_A',secondRoom=prefix+'_B';
 for(const id of [room,secondRoom])await request('/api/rooms','POST',{id,name:id,building:'Integration',type:'Phòng học',capacity:30,unitId:prefix},201);
 const asset=(prefix+'_ASSET').toUpperCase();
 await request('/api/assets','POST',{id:asset,name:'Thiết bị kiểm tra SQL Server',category:'Máy tính',unitId:prefix,price:1250000,bought:'2026-10-01',warranty:'2028-10-01'},201);
 let physical=await db.prepare('SELECT name,price FROM Assets WHERE id=?').get(asset);assert.equal(physical.price,1250000);
 await request('/api/assets/'+asset,'PUT',{name:'Thiết bị đã cập nhật',price:1300000});
 physical=await db.prepare('SELECT name FROM Assets WHERE id=?').get(asset);assert.equal(physical.name,'Thiết bị đã cập nhật');
 const transfer=await request('/api/transfers','POST',{asset,to:room.toUpperCase(),toUnit:prefix,receiver:'Người nhận kiểm thử',reason:'Kiểm tra bàn giao'},201);
 await request('/api/transfers/'+transfer.id+'/confirm','POST');
 physical=await db.prepare('SELECT room_id FROM Assets WHERE id=?').get(asset);assert.equal(physical.room_id,room.toUpperCase());
 const transferUrl='/api/transfers/'+transfer.id;
 const corrected=await request(transferUrl,'PUT',{to:secondRoom,receiver:'Người nhận đã sửa',reason:'Sửa phiếu đã xác nhận'});
 assert.equal(corrected.status,'confirmed');
 physical=await db.prepare('SELECT room_id FROM Assets WHERE id=?').get(asset);assert.equal(physical.room_id,secondRoom.toUpperCase());
 await request(transferUrl,'PUT',{to:room});
 const cancelled=await request('/api/transfers','POST',{asset,to:secondRoom,toUnit:prefix,receiver:'Kiểm thử phiếu hủy',reason:'Kiểm thử'},201);
 const cancelledUrl='/api/transfers/'+cancelled.id;
 await request(cancelledUrl+'/cancel','POST');
 assert.equal((await request(cancelledUrl,'PUT',{reason:'Sửa được phiếu đã hủy'})).status,'cancelled');
 await request(cancelledUrl,'DELETE');
 await request(transferUrl,'DELETE');
 physical=await db.prepare('SELECT room_id FROM Assets WHERE id=?').get(asset);assert.equal(physical.room_id,room.toUpperCase());
 assert((await db.prepare('SELECT action FROM AssetHistory WHERE asset_id=?').all(asset)).some(h=>h.action.includes('Xóa phiếu bàn giao đã xác nhận')));
 const tech=await request('/api/users','POST',{name:prefix+' technician',email:prefix+'tech@example.invalid',password,role:'technician',scope_type:'all'},201);assert(!('initial_password' in tech));
 const ticket=await request('/api/tickets','POST',{room:room.toUpperCase(),asset,description:'Kiểm tra sửa chữa'},201);
 await request('/api/tickets/'+ticket.id+'/process','PATCH',{status:'progress',tech:prefix+' technician',cost:250000,result:'Đang kiểm tra'});
 await request('/api/tickets/'+ticket.id+'/process','PATCH',{status:'done',tech:prefix+' technician',cost:250000,result:'Đã xử lý',assetStatus:'good'});
 const inventory=await request('/api/inventories','POST',{name:'Kiểm kê SQL Server',room:room.toUpperCase(),scopeUnit:prefix},201);
 const current=await request('/api/inventories/'+inventory.id);assert.equal(current.items.length,1);
 const missing={...current.items[0],result:'missing',note:'Chưa tìm thấy',evidence:'Integration test'};
 await request('/api/inventories/'+inventory.id+'/record','PATCH',{items:[missing],extras:'',finalize:true},409);
 await request('/api/inventories/'+inventory.id+'/record','PATCH',{items:[{...current.items[0],result:'present',actualStatus:'good',observedRoom:room.toUpperCase(),note:'Đã đối chiếu',evidence:'Integration test'}],extras:'',finalize:true});
 assert.equal((await db.prepare('SELECT done FROM Inventories WHERE id=?').get(inventory.id)).done,true);
 const faculty=await request('/api/users','POST',{name:prefix+' faculty',email:prefix+'faculty@example.invalid',password,role:'faculty',unit_id:'CNTT'},201);
 assert(faculty.id);await request('/api/reports/summary');
 const administratorToken=token;
 const facultyLogin=await request('/api/auth/login','POST',{email:prefix+'faculty@example.invalid',password});token=facultyLogin.token;
 const scopedAssets=await request('/api/assets');
 const scopedSummary=await request('/api/reports/summary');
 assert.equal(scopedSummary.totalAssets,scopedAssets.length);
 const filteredSummary=await request('/api/reports/summary?search='+encodeURIComponent(asset));
 assert.equal(filteredSummary.totalAssets,1);
 const exported=await fetch(base+'/api/reports/export-assets?search='+encodeURIComponent(asset),{headers:{Authorization:'Bearer '+token}});
 assert.equal(exported.status,200);const exportedText=await exported.text();assert(exportedText.includes(asset));assert.equal(exportedText.trim().split(/\r?\n/).length,2);
 await request('/api/reports/summary?unitFilter=KT').then(result=>assert.equal(result.totalAssets,0));
 token=administratorToken;
 // Concurrent requests have separate connection/transaction contexts.
 await Promise.all([1,2].map(n=>request('/api/assets','POST',{id:(prefix+'_C'+n).toUpperCase(),name:'Concurrent '+n,unitId:prefix},201)));
 const fresh=(prefix+'_DELETE').toUpperCase();await request('/api/assets','POST',{id:fresh,name:'Delete check',unitId:prefix},201);await request('/api/assets/'+fresh,'DELETE');assert(!(await db.prepare('SELECT id FROM Assets WHERE id=?').get(fresh)));
 await request('/api/auth/logout','POST');await request('/api/auth/me','GET',null,401);
 console.log('PASS: SQL Server login, scopes, unit/room/asset CRUD, persisted rows, handover confirmation, technician assignment, repairs, inventory mismatch rejection/finalize, reports, concurrent transactions and logout.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
 try{await withDatabaseContext(cleanup);console.log('Temporary integration records removed.');}catch(error){console.error('Cleanup failed:',error.message,'prefix:',prefix);process.exitCode=1;}
 server.closeAllConnections();await new Promise(resolve=>server.listening?server.close(resolve):resolve());await closeDatabase();
});
