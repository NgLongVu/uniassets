'use strict';
const {getDb}=require('./db.cjs');
const queues=new Map();
async function withInventoryQueue(id,callback){
  const previous=queues.get(id) || Promise.resolve();
  let release;
  const tail=new Promise(resolve=>{release=resolve;});
  queues.set(id,tail);
  await previous;
  try{return await callback();}
  finally{release();if(queues.get(id)===tail)queues.delete(id);}
}
async function withInventoryLock(id,callback){
  // Wait in JavaScript before taking SQL locks: blocked ODBC commands must not
  // exhaust the native worker pool and prevent the winning transaction committing.
  return withInventoryQueue(id,async()=>{
  const db=getDb();
  await db.exec('BEGIN TRANSACTION;');
  try {
    await db.prepare('SELECT id FROM Inventories WITH (UPDLOCK,HOLDLOCK) WHERE id=?').get(id);
    const result=await callback();
    await db.exec('COMMIT;');
    return result;
  } catch(error){await db.exec('ROLLBACK;');throw error;}
  });
}
module.exports={withInventoryLock,withInventoryQueue};
