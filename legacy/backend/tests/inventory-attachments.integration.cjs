'use strict';
process.env.REQUIRE_SSMS_CONNECTION='false'; // This suite tests evidence; the SSMS policy has its own suite.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const sharp=require('sharp');
const {Readable}=require('node:stream');
const prefix='PHOTO_'+crypto.randomBytes(5).toString('hex').toUpperCase();
const storageParent=path.resolve(__dirname,'../storage');
const testStorage=path.join(storageParent,'test_'+prefix);
process.env.INVENTORY_ATTACHMENT_DIR=testStorage;
const {getDb,initializeDatabase,withDatabaseContext,closeDatabase}=require('../src/db.cjs');
const {handleApiRequest}=require('../src/api.cjs');
const {hashPassword}=require('../src/auth.cjs');
const db=getDb(),requests=new Set();
const files={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],
  '/inventory-attachments.js':['inventory-attachments.js','text/javascript'],'/styles.css':['styles.css','text/css']};
const server=http.createServer(async(req,res)=>{
  if(req.url.startsWith('/api/')){
    const task=handleApiRequest(req,res);requests.add(task);
    try{await task;}finally{requests.delete(task);}return;
  }
  const file=files[new URL(req.url,'http://localhost').pathname];
  if(!file){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':file[1]+'; charset=utf-8','Cache-Control':'no-store'});
  res.end(await fs.readFile(path.join(__dirname,'../../frontend',file[0])));
});
let base,adminToken,browser;
const unit1=prefix+'_A',unit2=prefix+'_B',room1=prefix+'_R1',room2=prefix+'_R2';
const asset1=prefix+'_01',asset2=prefix+'_02',asset3=prefix+'_03';
const email=prefix+'@example.invalid',password=crypto.randomBytes(24).toString('hex');
async function request(url,method='GET',body,expected=200,token=adminToken){
  const response=await fetch(base+url,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  const result=await response.json();assert.equal(response.status,expected,`${method} ${url}: ${JSON.stringify(result)}`);return result;
}
async function upload(url,buffer,name='minh-chứng.png',type='image/png',token=adminToken){
  const response=await fetch(base+url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':type,'X-File-Name':encodeURIComponent(name)},body:buffer});
  return {status:response.status,data:await response.json()};
}
async function cleanup(){
  const actors=await db.prepare('SELECT id FROM Users WHERE email LIKE ?').all(prefix.toLowerCase()+'%@example.invalid');
  await withDatabaseContext(async()=>{
    await db.exec('BEGIN TRANSACTION;');
    try{
      await db.prepare(`DELETE FROM InventoryAttachments WHERE inventory_item_id IN
        (SELECT ii.id FROM InventoryItems ii JOIN Inventories i ON i.id=ii.inventory_id WHERE i.unit_id IN (?,?))`).run(unit1,unit2);
      await db.prepare('DELETE FROM InventoryAudits WHERE inventory_id IN (SELECT id FROM Inventories WHERE unit_id IN (?,?))').run(unit1,unit2);
      await db.prepare('DELETE FROM InventoryItems WHERE inventory_id IN (SELECT id FROM Inventories WHERE unit_id IN (?,?))').run(unit1,unit2);
      await db.prepare('DELETE FROM Inventories WHERE unit_id IN (?,?)').run(unit1,unit2);
      await db.prepare('DELETE FROM Transfers WHERE asset_id IN (?,?,?)').run(asset1,asset2,asset3);
      await db.prepare('DELETE FROM AssetHistory WHERE asset_id IN (?,?,?)').run(asset1,asset2,asset3);
      await db.prepare('DELETE FROM Assets WHERE id IN (?,?,?)').run(asset1,asset2,asset3);
      for(const actor of actors){
        await db.prepare('DELETE FROM AuditLogs WHERE user_id=?').run(actor.id);
        await db.prepare('DELETE FROM Sessions WHERE user_id=?').run(actor.id);
        await db.prepare('DELETE FROM UserRoleAssignments WHERE user_id=?').run(actor.id);
        await db.prepare('DELETE FROM Users WHERE id=?').run(actor.id);
      }
      await db.prepare('DELETE FROM Rooms WHERE id IN (?,?)').run(room1,room2);
      await db.prepare('DELETE FROM Units WHERE id IN (?,?)').run(unit1,unit2);
      await db.exec('COMMIT;');
    }catch(error){await db.exec('ROLLBACK;');throw error;}
  });
  const resolved=path.resolve(testStorage);
  if(path.dirname(resolved)!==storageParent || path.basename(resolved)!=='test_'+prefix)throw Error('Unsafe test storage cleanup path.');
  await fs.rm(resolved,{recursive:true,force:true});
}
(async()=>{
  await initializeDatabase();
  const adminRole=await db.prepare("SELECT id FROM Roles WHERE code='admin'").get();
  await db.prepare("INSERT INTO Users(id,full_name,email,password_hash,status) VALUES(?,?,?,?,'active')").run(prefix,'Kiểm thử ảnh kiểm kê',email,hashPassword(password));
  await db.prepare("INSERT INTO UserRoleAssignments(id,user_id,role_id,unit_id,scope_type) VALUES(?,?,?,NULL,'all')").run(prefix,prefix,adminRole.id);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  adminToken=(await request('/api/auth/login','POST',{email,password},200,null)).token;
  const root=await db.prepare('SELECT id FROM Units WHERE parent_id IS NULL').get();
  for(const id of [unit1,unit2])await request('/api/units','POST',{id,name:id,type:'group',parentId:root.id},201);
  for(const [id,unitId] of [[room1,unit1],[room2,unit2]])await request('/api/rooms','POST',{id,name:id,unitId,type:'Phòng học',building:'Kiểm thử',capacity:10},201);
  for(const [id,unitId,room] of [[asset1,unit1,room1],[asset2,unit1,room1],[asset3,unit2,room2]]){
    await request('/api/assets','POST',{id,name:id,unitId,category:'Máy tính',price:1000000},201);
    const slip=await request('/api/transfers','POST',{asset:id,to:room,toUnit:unitId,receiver:'Người nhận kiểm thử',reason:'Bố trí kiểm thử ảnh'},201);
    await request('/api/transfers/'+slip.id+'/confirm','POST');
  }
  const inv=await request('/api/inventories','POST',{name:'Kiểm kê ảnh '+prefix,room:room1,scopeUnit:unit1},201);
  const other=await request('/api/inventories','POST',{name:'Kiểm kê ngoài phạm vi '+prefix,room:room2,scopeUnit:unit2},201);
  const row1=inv.items.find(x=>x.asset===asset1),row2=inv.items.find(x=>x.asset===asset2);
  const endpoint=item=>`/api/inventories/${inv.id}/items/${item}/attachments`;
  const url1=endpoint(row1.id),url2=endpoint(row2.id);
  async function actor(suffix,role,unit){
    const actorEmail=prefix+suffix+'@example.invalid';
    const created=await request('/api/users','POST',{name:suffix,email:actorEmail,password,role,unit_id:unit,scope_type:'self'},201);
    const token=(await request('/api/auth/login','POST',{email:actorEmail,password},200,null)).token;
    return {...created,token};
  }
  const editor=await actor('editor','inventory',unit1),viewer=await actor('viewer','faculty',unit1),outsider=await actor('outsider','inventory',unit2);
  const mixed=await actor('mixed','faculty',unit1);
  const inventoryRole=await db.prepare("SELECT id FROM Roles WHERE code='inventory'").get();
  await db.prepare("INSERT INTO UserRoleAssignments(id,user_id,role_id,unit_id,scope_type) VALUES(?,?,?,?,'self')").run(prefix+'_mixed',mixed.id,inventoryRole.id,unit2);
  const png=await sharp({create:{width:96,height:72,channels:3,background:'#315cde'}}).png().toBuffer();
  const jpg=await sharp(png).jpeg().toBuffer(),webp=await sharp(png).webp().toBuffer();
  await fs.mkdir(storageParent,{recursive:true});
  await fs.writeFile(testStorage,'Storage failure test',{flag:'wx'});
  const storageFailure=await upload(url1,png);
  assert.equal(storageFailure.status,500);assert.equal(storageFailure.data.code,'ATTACHMENT_STORAGE_ERROR');
  assert.equal((await request(url1)).length,0);
  await fs.unlink(testStorage);
  const first=await upload(url1,png,'minh chứng.png','image/png',editor.token);
  assert.equal(first.status,201,JSON.stringify(first));
  const saved=first.data;
  const binary=await fetch(base+saved.url,{headers:{Authorization:'Bearer '+viewer.token}});
  assert.equal(binary.status,200);assert.equal(binary.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await binary.arrayBuffer()),png);
  // A visible parent slip must not disclose a device photo outside the viewer's unit.
  await db.prepare('UPDATE InventoryItems SET unit_id=? WHERE id=?').run(unit2,row1.id);
  try {
    const scoped=await request('/api/inventories/'+inv.id,'GET',null,200,viewer.token);
    assert.equal(scoped.items.find(item=>item.id===row1.id).attachments.length,0);
    assert(!scoped.audit.some(a=>a.items.some(item=>item.attachments?.some(file=>file.id===saved.id))));
    assert.equal((await fetch(base+saved.url,{headers:{Authorization:'Bearer '+viewer.token}})).status,404);
  } finally {await db.prepare('UPDATE InventoryItems SET unit_id=? WHERE id=?').run(unit1,row1.id);}
  const thumb=await fetch(base+saved.url+'?thumbnail=1',{headers:{Authorization:'Bearer '+viewer.token}});
  assert.equal(thumb.status,200);assert.equal(thumb.headers.get('content-type'),'image/webp');
  const downloadedThumb=await sharp(Buffer.from(await thumb.arrayBuffer())).metadata();assert(downloadedThumb.width<=320);
  for(const bad of [
    [Buffer.from('not an image'),'fake.png','image/png',415],
    [png,'fake.jpg','image/jpeg',415],[png.subarray(0,12),'broken.png','image/png',415],
    [png,'../escape.png','image/png',400],[png,'test.png','text/html',415],
    [Buffer.alloc(0),'empty.png','image/png',400],
    [Buffer.alloc(5*1024*1024+1),'large.png','image/png',413]
  ])assert.equal((await upload(url2,bad[0],bad[1],bad[2])).status,bad[3],bad[1]);
  const streamed=await fetch(base+url2,{method:'POST',duplex:'half',headers:{Authorization:'Bearer '+adminToken,'Content-Type':'image/png','X-File-Name':'stream.png'},body:Readable.from([png,Buffer.alloc(5*1024*1024)])});
  assert.equal(streamed.status,413);await streamed.text();
  for(const token of [outsider.token,mixed.token])assert.equal((await upload(url1,png,'blocked.png','image/png',token)).status,404);
  assert.equal((await upload(url1,png,'blocked.png','image/png',viewer.token)).status,403);
  await request(url1+'/'+saved.id,'DELETE',null,403,viewer.token);
  await request(url1+'/'+saved.id,'DELETE',null,404,outsider.token);
  assert.equal((await fetch(base+saved.url,{headers:{Authorization:'Bearer '+outsider.token}})).status,404);
  assert.equal((await fetch(base+saved.url.replace(row1.id,row2.id),{headers:{Authorization:'Bearer '+adminToken}})).status,404);
  assert.equal((await fetch(base+saved.url.replace(inv.id,other.id),{headers:{Authorization:'Bearer '+adminToken}})).status,404);
  assert.equal((await fetch(base+saved.url)).status,401);
  const attempts=await Promise.all(Array.from({length:7},(_,n)=>upload(url1,n%2?jpg:webp,n%2?'trùng.jpg':'trùng.webp',n%2?'image/jpeg':'image/webp')));
  assert.equal(attempts.filter(x=>x.status===201).length,4,JSON.stringify(attempts.map(x=>({status:x.status,error:x.data.error}))));assert.equal(attempts.filter(x=>x.status===409).length,3);
  let current=await request('/api/inventories/'+inv.id);
  assert.equal(current.items.find(x=>x.id===row1.id).attachments.length,5);
  assert.equal(current.items.find(x=>x.id===row1.id).result,null);
  assert.equal(current.items.find(x=>x.id===row2.id).attachments.length,0);
  await request('/api/inventories/'+inv.id+'/record','PATCH',{items:current.items,finalize:true},409);
  console.log('PASS: real image bytes, thumbnails, MIME/signature/full decode, path, size/chunked limits, concurrent max 5, row binding and scoped permissions.');

  const removed=await request(url1+'/'+saved.id,'DELETE',null,200,editor.token);
  assert(removed.removedAt);assert.equal((await fetch(base+saved.url,{headers:{Authorization:'Bearer '+viewer.token}})).status,200);
  current=await request('/api/inventories/'+inv.id);
  assert.equal(current.items.find(x=>x.id===row1.id).removedAttachments.length,1);
  assert.equal(current.items.find(x=>x.id===row1.id).attachments.length,4);
  assert.equal((await upload(url1,png)).status,201);
  const stored=await db.prepare('SELECT stored_name,sha256 FROM InventoryAttachments WHERE id=?').get(saved.id);
  assert(/^[0-9a-f-]{36}\.png$/.test(stored.stored_name));
  assert.equal(stored.sha256,crypto.createHash('sha256').update(await fs.readFile(path.join(testStorage,stored.stored_name))).digest('hex'));
  await db.prepare('UPDATE Assets SET room_id=? WHERE id=?').run(room2,asset1);
  await request('/api/inventories/'+inv.id+'/sync','POST');
  assert.equal((await upload(url1,png)).status,409);
  assert.equal((await fetch(base+saved.url,{headers:{Authorization:'Bearer '+viewer.token}})).status,200);
  await db.prepare('UPDATE Assets SET room_id=? WHERE id=?').run(room1,asset1);
  current=await request('/api/inventories/'+inv.id+'/sync','POST');
  assert.equal(current.items.find(x=>x.asset===asset1).id,row1.id);
  assert.equal(current.items.find(x=>x.asset===asset1).attachments.length,5);
  assert(current.audit.some(a=>a.items.some(x=>x.attachments?.some(file=>file.id===saved.id))));
  console.log('PASS: soft removal retains original bytes/audits; sync archives/reactivates stable item IDs and preserves photos.');

  const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH || 'C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core');
  browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const context=await browser.newContext({viewport:{width:1280,height:960},permissions:['camera']});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://fonts.googleapis.com/**',route=>route.abort());
  await context.request.post(base+'/api/auth/login',{data:{email,password}});
  const open=async p=>{await p.goto(base+'/#inventory');await p.locator(`[data-action="inventory-edit"][data-id="${inv.id}"]`).click();await p.locator('#form-dialog[open]').waitFor();};
  await open(page);
  const panel=page.locator(`[data-photo-item="${row2.id}"]`);
  await page.getByText('Mô tả minh chứng / số biên bản',{exact:false}).first().waitFor();
  let release;const gate=new Promise(resolve=>release=resolve);
  await page.route('**/items/'+row2.id+'/attachments',async route=>{if(route.request().method()==='POST')await gate;await route.continue();});
  await panel.locator('[data-photo-files]').setInputFiles([{name:'ảnh-1.png',mimeType:'image/png',buffer:png},{name:'ảnh-2.jpg',mimeType:'image/jpeg',buffer:jpg}]);
  await panel.getByText('Đang tải ảnh…',{exact:true}).waitFor();assert(await page.locator('#modal-submit').isDisabled());
  assert.equal((await request('/api/inventories/'+inv.id)).items.find(x=>x.id===row2.id).attachments.length,0);
  release();await panel.getByText('2/5 ảnh đã lưu',{exact:true}).waitFor();await page.unroute('**/items/'+row2.id+'/attachments');
  await panel.locator('.attachment-current .attachment-thumb').first().click();await page.locator('#attachment-viewer[open]').waitFor();
  await page.waitForFunction(()=>document.querySelector('#attachment-viewer img').naturalWidth>0);
  await page.locator('[data-photo-viewer-close]').click();
  await panel.locator('.attachment-current [data-photo-remove]').first().click();await panel.getByText('1/5 ảnh đã lưu',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Chụp ảnh',exact:true}).click();await page.locator('#attachment-camera[open]').waitFor();
  await page.waitForFunction(()=>document.querySelector('#attachment-camera video').videoWidth>0);
  await page.locator('[data-camera-shot]').click();await panel.getByText('2/5 ảnh đã lưu',{exact:true}).waitFor();
  await page.evaluate(()=>{window.savedCamera=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Unavailable','NotFoundError'));});
  await panel.getByRole('button',{name:'Chụp ảnh',exact:true}).click();await panel.getByText('Không mở được camera hoặc chưa được cấp quyền. Bạn vẫn có thể dùng nút Chọn ảnh.',{exact:true}).waitFor();
  assert(await panel.getByRole('button',{name:'Chọn ảnh',exact:true}).isEnabled());
  await page.evaluate(()=>navigator.mediaDevices.getUserMedia=window.savedCamera);
  await panel.locator('[data-photo-files]').setInputFiles({name:'invalid.jpg',mimeType:'image/jpeg',buffer:Buffer.from('not an image')});
  await panel.locator('.attachment-queue.has-error').waitFor();
  await page.locator('#modal-submit').click();
  assert(await page.locator('#form-dialog').isVisible());
  await page.getByText('Có ảnh chưa tải lên thành công. Hãy chọn lại hoặc gỡ ảnh bị lỗi trước khi lưu kết quả.',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Bỏ ảnh lỗi',exact:true}).click();
  assert.equal((await request(url2)).filter(file=>!file.removedAt).length,2);
  await panel.locator('[data-photo-files]').setInputFiles({name:'large.png',mimeType:'image/png',buffer:Buffer.alloc(5*1024*1024+1)});
  await panel.locator('.attachment-error').getByText(/5 MB/).waitFor();
  await panel.locator('[data-photo-files]').setInputFiles(Array.from({length:6},(_,n)=>({name:n+'.png',mimeType:'image/png',buffer:png})));
  await panel.locator('.attachment-error').getByText(/tối đa 5 ảnh/).waitFor();
  for(let n=0;n<2;n++){
    await page.locator(`[name="item${n}"]`).selectOption('present');await page.locator(`[name="actual${n}"]`).selectOption('good');
    await page.locator(`[name="room${n}"]`).fill(room1);await page.locator(`[name="evidence${n}"]`).fill('BB-'+prefix);await page.locator(`[name="note${n}"]`).fill('Đã đối chiếu thiết bị kiểm thử');
  }
  await page.locator('#modal-submit').click();await page.locator('#form-dialog').waitFor({state:'hidden'});
  await open(page);await page.locator(`[data-photo-item="${row2.id}"]`).getByText('2/5 ảnh đã lưu',{exact:true}).waitFor();
  await page.locator('#modal-close').click();assert.deepEqual(errors,[]);
  console.log('PASS: browser multiple upload/pending status, full view, removal, camera capture via test media device, camera fallback, limits, draft save and reopen.');

  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36'});
  const phone=await mobile.newPage();await phone.route('https://fonts.googleapis.com/**',route=>route.abort());await mobile.request.post(base+'/api/auth/login',{data:{email,password}});
  await open(phone);const phonePanel=phone.locator(`[data-photo-item="${row2.id}"]`);
  const chooserPromise=phone.waitForEvent('filechooser');await phonePanel.getByRole('button',{name:'Chụp ảnh',exact:true}).click();
  const chooser=await chooserPromise;assert.equal(await chooser.element().getAttribute('capture'),'environment');
  await chooser.setFiles({name:'camera-mobile.jpg',mimeType:'image/jpeg',buffer:jpg});await phonePanel.getByText('3/5 ảnh đã lưu',{exact:true}).waitFor();
  assert(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await phone.screenshot({path:path.join(__dirname,'../../.preview/inventory-photos-mobile.png'),fullPage:true});
  await phone.locator('#modal-close').click();await mobile.close();
  console.log('PASS: mobile native capture input, real JPEG upload and responsive layout. Physical phone hardware is not emulated.');

  current=await request('/api/inventories/'+inv.id);
  const proposed=current.items.map(x=>({...x,result:'present',actualStatus:'good',observedRoom:room1,evidence:'BB-'+prefix,note:'Đã đối chiếu kiểm thử'}));
  const outcomes=await Promise.all([
    request('/api/inventories/'+inv.id+'/record','PATCH',{items:proposed,finalize:true}),
    upload(url2,webp,'concurrent-finalize.webp','image/webp')
  ]);
  assert(outcomes[0].done);assert([201,409].includes(outcomes[1].status));
  if(outcomes[1].status===201){
    const finalized=await request('/api/inventories/'+inv.id);
    const snapshot=finalized.audit.find(a=>a.summary.includes('Xác nhận khớp chính xác'));
    assert(snapshot.items.some(item=>item.attachments?.some(file=>file.id===outcomes[1].data.id)));
  }
  assert.equal((await upload(url1,png,'locked.png')).status,409);
  await request(url1+'/'+saved.id,'DELETE',null,409);
  await request('/api/inventories/'+inv.id+'/sync','POST',null,400);
  assert.equal((await fetch(base+saved.url,{headers:{Authorization:'Bearer '+viewer.token}})).status,200);
  await open(page);assert.equal(await page.locator('[data-photo-pick],[data-photo-camera],[data-photo-remove]').count(),0);await page.locator('#modal-close').click();
  console.log('PASS: finalize/upload serialization; finalized evidence remains viewable but cannot be changed, removed or reconciled.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
  if(browser)await browser.close();
  server.closeAllConnections();await Promise.allSettled([...requests]);
  await new Promise(resolve=>server.listening?server.close(resolve):resolve());
  try{await cleanup();console.log('Temporary SQL rows and test image storage removed; existing business records unchanged.');}
  catch(error){console.error('Cleanup failed for',prefix,error);process.exitCode=1;}
  await closeDatabase();
});
