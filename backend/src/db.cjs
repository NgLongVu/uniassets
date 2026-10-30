'use strict';
require('dotenv').config({path:require('node:path').join(__dirname,'..','..','.env'),quiet:true});
const provider=process.env.DB_PROVIDER||'sqlserver';
if(provider!=='sqlserver')throw Error('Ứng dụng bắt buộc sử dụng SQL Server. Không hỗ trợ chuyển sang cơ sở dữ liệu khác.');
function getDb(customPath=null){
  if(customPath)throw Error('Không cho phép thay thế cơ sở dữ liệu SQL Server bằng tệp cục bộ.');
  return require('./sqlserver.cjs').database;
}
async function initializeDatabase(){
  return require('./sqlserver.cjs').initialize();
}
async function withDatabaseContext(fn){return require('./sqlserver.cjs').withDatabaseContext(fn);}
async function closeDatabase(){await getDb().close();}
module.exports={getDb,initializeDatabase,withDatabaseContext,closeDatabase,provider};
