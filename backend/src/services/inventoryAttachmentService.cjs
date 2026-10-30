'use strict';
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const sharp=require('sharp');
const {getDb}=require('../db.cjs');
const {withInventoryLock,withInventoryQueue}=require('../inventoryLock.cjs');
const MAX_BYTES=5*1024*1024;
const storageRoot=path.resolve(process.env.INVENTORY_ATTACHMENT_DIR || path.join(__dirname,'../../storage/inventory-attachments'));
function failure(statusCode,message,code='ATTACHMENT_ERROR') {return Object.assign(new Error(message),{statusCode,code});}
function contentUrl(inv,item,id){return `/api/inventories/${encodeURIComponent(inv)}/items/${encodeURIComponent(item)}/attachments/${encodeURIComponent(id)}/content`;}
function publicAttachment(row,inventoryId){
  return {id:row.id,itemId:row.inventory_item_id,originalName:row.original_name,contentType:row.content_type,
    size:row.byte_size,uploadedBy:row.uploaded_by,uploadedAt:row.uploaded_at,
    removedBy:row.removed_by,removedAt:row.removed_at,
    url:contentUrl(inventoryId,row.inventory_item_id,row.id)};
}
async function authorizeItem(inventoryId,itemId,allowedUnits,editable=false){
  const item=await getDb().prepare(`
    SELECT ii.id,ii.asset_id,ii.unit_id,ii.is_active,i.done,i.scope_unit,i.unit_id AS inventory_unit
    FROM InventoryItems ii JOIN Inventories i ON i.id=ii.inventory_id
    WHERE ii.inventory_id=? AND ii.id=?
  `).get(inventoryId,itemId);
  if(!item || (!allowedUnits.has('*') &&
    (!allowedUnits.has(item.unit_id) || (!allowedUnits.has(item.inventory_unit) && !allowedUnits.has(item.scope_unit))))) {
    throw failure(404,'Không tìm thấy dòng kiểm kê hoặc ngoài phạm vi được cấp quyền.');
  }
  if(editable && (item.done || !item.is_active)) throw failure(409,'Phiếu đã chốt hoặc dòng đã lưu vào lịch sử; không thể thay đổi ảnh minh chứng.');
  return item;
}
async function listForInventory(inventoryId){
  const rows=await getDb().prepare(`
    SELECT a.* FROM InventoryAttachments a
    JOIN InventoryItems ii ON ii.id=a.inventory_item_id
    WHERE ii.inventory_id=? ORDER BY a.uploaded_at,a.id
  `).all(inventoryId);
  return rows.map(row=>publicAttachment(row,inventoryId));
}
async function list(inventoryId,itemId,allowedUnits){
  await authorizeItem(inventoryId,itemId,allowedUnits);
  const rows=await getDb().prepare('SELECT * FROM InventoryAttachments WHERE inventory_item_id=? ORDER BY uploaded_at,id').all(itemId);
  return rows.map(row=>publicAttachment(row,inventoryId));
}
async function readUpload(req){
  if(Number(req.headers['content-length'])>MAX_BYTES){req.resume();throw failure(413,'Mỗi ảnh tối đa 5 MB.');}
  return new Promise((resolve,reject)=>{
    const chunks=[];let bytes=0,finished=false;
    const fail=error=>{if(!finished){finished=true;clearTimeout(timer);reject(error);}};
    const timer=setTimeout(()=>fail(failure(408,'Tải ảnh mất quá lâu. Hãy kiểm tra kết nối và thử lại.')),30000);
    req.on('data',chunk=>{
      if(finished)return;
      bytes+=chunk.length;
      if(bytes>MAX_BYTES){chunks.length=0;fail(failure(413,'Mỗi ảnh tối đa 5 MB.'));return;}
      chunks.push(chunk);
    });
    req.on('end',()=>{if(!finished){finished=true;clearTimeout(timer);resolve(Buffer.concat(chunks));}});
    req.on('aborted',()=>fail(failure(400,'Tải ảnh bị gián đoạn. Hãy thử lại.')));
    req.on('error',()=>fail(failure(400,'Không nhận được tệp ảnh. Hãy thử lại.')));
  });
}
async function validateImage(buffer,originalName,claimedType){
  if(typeof originalName!=='string' || !originalName.trim() || originalName.length>255 || /[\\/\x00-\x1f\x7f]/.test(originalName)) {
    throw failure(400,'Tên tệp ảnh không hợp lệ.');
  }
  if(!buffer.length)throw failure(400,'Tệp ảnh rỗng.');
  if(buffer.length>MAX_BYTES)throw failure(413,'Mỗi ảnh tối đa 5 MB.');
  // Check the signature and fully decode pixels; preserve the original evidence bytes.
  const detected=buffer.subarray(0,3).equals(Buffer.from([255,216,255]))?'jpeg'
    : buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png'
    : buffer.subarray(0,4).toString()==='RIFF' && buffer.subarray(8,12).toString()==='WEBP'?'webp':null;
  const formats={jpeg:{mime:'image/jpeg',extensions:['.jpg','.jpeg'],ext:'jpg'},png:{mime:'image/png',extensions:['.png'],ext:'png'},webp:{mime:'image/webp',extensions:['.webp'],ext:'webp'}};
  const format=formats[detected];
  if(!format || !format.extensions.includes(path.extname(originalName).toLowerCase()) ||
    (claimedType && claimedType!=='application/octet-stream' && claimedType!==format.mime)) {
    throw failure(415,'Chỉ nhận ảnh JPG, PNG, WEBP có nội dung và định dạng khớp với tên tệp.');
  }
  try {
    const image=sharp(buffer,{failOn:'warning',limitInputPixels:50_000_000});
    const metadata=await image.metadata();
    if(metadata.format!==detected || (metadata.pages || 1)>1)throw Error('Unsupported image');
    await image.stats();
    return {data:buffer,contentType:format.mime,extension:format.ext};
  } catch(error){
    if(error.statusCode)throw error;
    throw failure(415,'Tệp không phải ảnh hợp lệ, bị hỏng hoặc quá lớn để giải mã. Chọn ảnh JPG, PNG, WEBP khác.');
  }
}
function storedPath(name){
  if(!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(name))throw failure(404,'Đường dẫn tệp minh chứng không hợp lệ.');
  const resolved=path.resolve(storageRoot,name);
  if(path.dirname(resolved)!==storageRoot)throw failure(404,'Đường dẫn tệp minh chứng không hợp lệ.');
  return resolved;
}
async function history(inventoryId,item,user,action,attachment){
  const db=getDb();
  const summary=`${user.fullName} · ${action} ảnh minh chứng · ${item.asset_id} · ${attachment.originalName}`;
  await db.prepare(`INSERT INTO InventoryAudits
    (id,inventory_id,performed_by,performed_by_id,scope_unit,summary,items_json,extras,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`).run('ia_'+crypto.randomUUID(),inventoryId,user.fullName,user.userId,item.scope_unit,
      summary,JSON.stringify([{id:item.id,asset:item.asset_id,unitId:item.unit_id,attachmentEvent:action,attachments:[attachment]}]),'',new Date().toISOString());
  await db.prepare(`INSERT INTO AuditLogs(id,user_id,action,target_type,target_id,details,created_at)
    VALUES(?,?,?,?,?,?,?)`).run('aud_'+crypto.randomUUID(),user.userId,action==='Thêm'?'ADD_INVENTORY_ATTACHMENT':'REMOVE_INVENTORY_ATTACHMENT',
      'InventoryAttachment',attachment.id,JSON.stringify({inventoryId,itemId:item.id,attachment}),new Date().toISOString());
}
async function upload(inventoryId,itemId,buffer,name,type,user,allowedUnits){
  await authorizeItem(inventoryId,itemId,allowedUnits,true);
  const image=await validateImage(buffer,name,type);
  const id='att_'+crypto.randomUUID(),storedName=crypto.randomUUID()+'.'+image.extension;
  const target=storedPath(storedName);
  let written=false,commitAttempted=false;
  try {
    const db=getDb();
    await db.exec('BEGIN TRANSACTION;');
    try {
      await db.prepare('SELECT id FROM Inventories WITH (UPDLOCK,HOLDLOCK) WHERE id=?').get(inventoryId);
      const item=await authorizeItem(inventoryId,itemId,allowedUnits,true);
      const slots=await db.prepare('SELECT slot FROM InventoryAttachments WHERE inventory_item_id=? AND removed_at IS NULL').all(itemId);
      const slot=[1,2,3,4,5].find(n=>!slots.some(row=>row.slot===n));
      if(!slot)throw failure(409,'Mỗi thiết bị được đính kèm tối đa 5 ảnh. Gỡ ảnh trước khi thêm ảnh mới.');
      try {
        await fs.mkdir(storageRoot,{recursive:true});
        const file=await fs.open(target,'wx');written=true;
        try {await file.writeFile(image.data);} finally {await file.close();}
      }
      catch {throw failure(500,'Không thể lưu ảnh vào thư mục lưu trữ của backend. Hãy kiểm tra quyền ghi và thử lại.','ATTACHMENT_STORAGE_ERROR');}
      const row={id,inventory_item_id:itemId,original_name:name,content_type:image.contentType,byte_size:image.data.length,
        uploaded_by:user.userId,uploaded_at:new Date().toISOString(),removed_by:null,removed_at:null};
      await db.prepare(`INSERT INTO InventoryAttachments
        (id,inventory_item_id,slot,original_name,stored_name,content_type,byte_size,sha256,uploaded_by,uploaded_at)
        VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id,itemId,slot,name,storedName,image.contentType,image.data.length,
          crypto.createHash('sha256').update(image.data).digest('hex'),user.userId,row.uploaded_at);
      const result=publicAttachment(row,inventoryId);
      await history(inventoryId,item,user,'Thêm',result);
      commitAttempted=true;await db.exec('COMMIT;');
      return result;
    } catch(error){await db.exec('ROLLBACK;');throw error;}
  } catch(error){
    // Preserve a file on an uncertain COMMIT result; never break committed evidence.
    if(written && !commitAttempted)await fs.unlink(target).catch(()=>{});
    throw error;
  }
}
async function remove(inventoryId,itemId,id,user,allowedUnits){
  return withInventoryLock(inventoryId,async()=>{
    const item=await authorizeItem(inventoryId,itemId,allowedUnits,true);
    const row=await getDb().prepare('SELECT * FROM InventoryAttachments WHERE id=? AND inventory_item_id=?').get(id,itemId);
    if(!row)throw failure(404,'Không tìm thấy ảnh minh chứng.');
    if(row.removed_at)throw failure(409,'Ảnh này đã được gỡ.');
    const now=new Date().toISOString();
    await getDb().prepare('UPDATE InventoryAttachments SET removed_by=?,removed_at=? WHERE id=?').run(user.userId,now,id);
    const result=publicAttachment({...row,removed_by:user.userId,removed_at:now},inventoryId);
    await history(inventoryId,item,user,'Gỡ',result);
    return result;
  });
}
async function read(inventoryId,itemId,id,allowedUnits,thumbnail=false){
  await authorizeItem(inventoryId,itemId,allowedUnits);
  const row=await getDb().prepare('SELECT * FROM InventoryAttachments WHERE id=? AND inventory_item_id=?').get(id,itemId);
  if(!row)throw failure(404,'Không tìm thấy ảnh minh chứng.');
  try {
    const data=await fs.readFile(storedPath(row.stored_name));
    if(crypto.createHash('sha256').update(data).digest('hex')!==row.sha256)throw failure(409,'Tệp ảnh không khớp minh chứng đã lưu. Hãy liên hệ người quản lý.');
    if(thumbnail)return {data:await sharp(data,{limitInputPixels:50_000_000}).rotate().resize({width:320,height:240,fit:'inside',withoutEnlargement:true}).webp({quality:75}).toBuffer(),contentType:'image/webp',name:'thumbnail.webp'};
    return {data,contentType:row.content_type,name:row.original_name};
  }
  catch(error){if(error.statusCode)throw error;throw failure(404,'Không tìm thấy tệp ảnh trong bộ lưu trữ. Hãy liên hệ người quản lý.');}
}
module.exports={
  authorizeItem:(...args)=>withInventoryQueue(args[0],()=>authorizeItem(...args)),
  listForInventory,
  list:(...args)=>withInventoryQueue(args[0],()=>list(...args)),
  readUpload,
  upload:(...args)=>withInventoryQueue(args[0],()=>upload(...args)),
  remove,
  read:(...args)=>withInventoryQueue(args[0],()=>read(...args)),
  MAX_BYTES,storageRoot,validateImage
};
