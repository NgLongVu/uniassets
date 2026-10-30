'use strict';
const { getDb, initializeDatabase, closeDatabase } = require('./src/db.cjs');
// Validate installed reference data; never insert sample business records.
async function runSeed() {
  await initializeDatabase();
  const roles = await getDb().prepare('SELECT COUNT(*) AS count FROM Roles').get();
  if (!roles.count) throw Error('Chưa nạp vai trò. Chạy database/sqlserver/02_reference_data.sql.');
}
if (require.main === module) {
  runSeed().then(() => console.log('Đã kiểm tra SQL Server; không thêm dữ liệu mẫu.'))
    .catch(error => { console.error(error.message); process.exitCode = 1; }).finally(closeDatabase);
}
module.exports = { runSeed };
