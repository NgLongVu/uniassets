'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {getDb,closeDatabase}=require('../src/db.cjs');
(async()=>{
  if(process.env.SQLSERVER_DATABASE!=='UniAssets') throw Error('Migration này chỉ dành cho database UniAssets.');
  const script=fs.readFileSync(path.join(__dirname,'../../database/sqlserver/04_inventory_attachments.sql'),'utf8');
  for(const batch of script.split(/^\s*GO\s*$/gmi).filter(x=>x.trim())) await getDb().exec(batch);
  console.log('Đã bổ sung InventoryAttachments và InventoryItems.is_active. Dữ liệu hiện có được giữ nguyên.');
})().catch(error=>{console.error(error.cause?.message || error.message);process.exitCode=1;}).finally(closeDatabase);
