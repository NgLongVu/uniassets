'use strict';
const crypto=require('node:crypto');
const {getDb}=require('./db.cjs');
const {hashPassword}=require('./auth.cjs');
async function needsSetup(){return (await getDb().prepare('SELECT COUNT(*) AS count FROM Users').get()).count===0;}
async function createFirstAdmin(body){
  const db=getDb();const name=String(body.name||'').trim(),email=String(body.email||'').trim().toLowerCase(),password=body.password;
  if(!name||!email.includes('@')||email.length>254)throw Error('Vui lòng nhập họ tên và email hợp lệ.');
  if(typeof password!=='string'||password.length<12)throw Error('Mật khẩu quản trị cần ít nhất 12 ký tự.');
  const hash=hashPassword(password);
  await db.exec('BEGIN TRANSACTION;');
  try{
    // SERIALIZABLE in SQL Server holds the empty Users range through commit.
    if(!await needsSetup())throw Error('Hệ thống đã có tài khoản. Không thể khởi tạo lại từ trình duyệt.');
    const role=await db.prepare("SELECT id FROM Roles WHERE code='admin'").get();if(!role)throw Error('Chưa nạp vai trò. Chạy file 02_reference_data.sql.');
    const id='u_'+crypto.randomUUID(),grant='ura_'+crypto.randomUUID();
    await db.prepare("INSERT INTO Users(id,full_name,email,password_hash,status,created_at,updated_at) VALUES(?,?,?,?,'active',?,?)").run(id,name,email,hash,new Date().toISOString(),new Date().toISOString());
    await db.prepare("INSERT INTO UserRoleAssignments(id,user_id,role_id,unit_id,scope_type,created_at) VALUES(?,?,?,NULL,'all',?)").run(grant,id,role.id,new Date().toISOString());
    await db.exec('COMMIT;');return {id,email};
  }catch(error){await db.exec('ROLLBACK;');throw error;}
}
module.exports={needsSetup,createFirstAdmin};
