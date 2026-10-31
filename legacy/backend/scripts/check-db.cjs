'use strict';
const {getDb,initializeDatabase,closeDatabase}=require('../src/db.cjs');
(async()=>{
  const info=await initializeDatabase();
  const counts=await getDb().prepare('SELECT (SELECT COUNT(*) FROM Users) AS users_count, (SELECT COUNT(*) FROM Assets) AS assets_count').get();
  console.log('Kết nối thành công:',info.database_name);
  if(info.windows_user)console.log('Tài khoản Windows:',info.windows_user);
  console.log('Số tài khoản:',counts.users_count,'· Số thiết bị:',counts.assets_count);
})().catch(error=>{console.error('Không thể kết nối:',error.message);process.exitCode=1;}).finally(closeDatabase);
