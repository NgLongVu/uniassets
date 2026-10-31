'use strict';
const {AsyncLocalStorage}=require('node:async_hooks');
const sql=require('mssql/msnodesqlv8');
const context=new AsyncLocalStorage();
let poolPromise;

function connectionConfig(){
  const server=process.env.SQLSERVER_SERVER;
  const database=process.env.SQLSERVER_DATABASE;
  if(!server || !database)throw Error('Thiếu biến môi trường SQLSERVER_SERVER hoặc SQLSERVER_DATABASE.');
  const driver=process.env.SQLSERVER_DRIVER||'ODBC Driver 17 for SQL Server';
  // Brace-quote ODBC values; no user input is interpolated into SQL queries.
  const odbc=value=>'{'+String(value).replaceAll('}','}}')+'}';
  const connectionString=`Driver=${odbc(driver)};Server=${odbc(server)};Database=${odbc(database)};Trusted_Connection=Yes;Encrypt=Yes;TrustServerCertificate=${process.env.SQLSERVER_TRUST_CERTIFICATE==='false'?'No':'Yes'};`;
  return {connectionString,connectionTimeout:15000,requestTimeout:15000,pool:{min:0,max:8,idleTimeoutMillis:30000},options:{useUTC:true}};
}
function pool(){
  if(!poolPromise)poolPromise=new sql.ConnectionPool(connectionConfig()).connect().catch(error=>{poolPromise=null;throw error;});
  return poolPromise;
}
function bindParameters(query,values){
  let text='',quoted=false,bracket=false,index=0;
  for(let n=0;n<query.length;n++){
    const ch=query[n];
    if(ch==="'"&&!bracket){text+=ch;if(quoted&&query[n+1]==="'"){text+=query[++n];continue;}quoted=!quoted;continue;}
    if(!quoted&&ch==='[')bracket=true;
    if(!quoted&&ch===']')bracket=false;
    if(ch==='?'&&!quoted&&!bracket)text+='@ua'+index++;else text+=ch;
  }
  if(index!==values.length)throw Error('Số tham số SQL không khớp câu truy vấn.');
  return text;
}
function normalizeRow(row){
  const output={};
  for(const [key,value] of Object.entries(row))output[key]=value instanceof Date?(['bought','warranty','date'].includes(key)?value.toISOString().slice(0,10):value.toISOString()):value;
  return output;
}
async function runQuery(text,values=[]){
  const connection=await pool();const store=context.getStore();const request=new sql.Request(store?.transaction||connection);
  values.forEach((value,index)=>{
    const name='ua'+index;
    if(value===undefined||value===null)request.input(name,sql.NVarChar(sql.MAX),null);
    else if(typeof value==='number'){if(!Number.isFinite(value))throw Error('Giá trị số không hợp lệ.');request.input(name,sql.Decimal(18,2),value);}
    else if(typeof value==='boolean')request.input(name,sql.Bit,value);
    else request.input(name,sql.NVarChar(sql.MAX),String(value));
  });
  const settings='SET ANSI_NULLS ON; SET QUOTED_IDENTIFIER ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET CONCAT_NULL_YIELDS_NULL ON; SET ARITHABORT ON; SET NUMERIC_ROUNDABORT OFF; ';
  const result=await request.query(settings+bindParameters(text,values));
  return {rows:(result.recordset||[]).map(normalizeRow),changes:result.rowsAffected.reduce((sum,n)=>sum+n,0)};
}
async function query(text,values=[]){
  try{return await runQuery(text,values);}
  catch(cause){
    console.error('SQL Server query failed:',cause.code || 'UNKNOWN',cause.message);
    throw databaseFailure(cause);
  }
}
function databaseFailure(cause){
  const error=new Error('Không thể tải dữ liệu từ cơ sở dữ liệu',{cause});
  error.code='DB_UNAVAILABLE';return error;
}
async function withDatabaseContext(fn){
  if(context.getStore())return fn();
  return context.run({transaction:null},async()=>{
    try{return await fn();}finally{const store=context.getStore();if(store.transaction){try{await store.transaction.rollback();}catch{}store.transaction=null;}}
  });
}
const database={
  dialect:'sqlserver',
  prepare(text){return {
    async all(...values){return (await query(text,values)).rows;},
    async get(...values){return (await query(text,values)).rows[0];},
    async run(...values){return {changes:(await query(text,values)).changes};}
  };},
  async exec(text){
    const command=text.trim().replace(/;$/,'').toUpperCase();const store=context.getStore();
    if(command==='BEGIN TRANSACTION'){
      if(!store)throw Error('Giao dịch SQL cần ngữ cảnh yêu cầu riêng.');if(store.transaction)throw Error('Không hỗ trợ giao dịch lồng nhau.');
      try{const transaction=new sql.Transaction(await pool());await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);store.transaction=transaction;return;}
      catch(error){throw databaseFailure(error);}
    }
    if(command==='COMMIT'||command==='COMMIT TRANSACTION'){
      if(!store?.transaction)throw Error('Không có giao dịch để xác nhận.');
      try{const tx=store.transaction;await tx.commit();store.transaction=null;return;}
      catch(error){throw databaseFailure(error);}
    }
    if(command==='ROLLBACK'||command==='ROLLBACK TRANSACTION'){
      if(store?.transaction){const tx=store.transaction;store.transaction=null;try{await tx.rollback();}catch(error){if(!['ENOTBEGUN','EABORT'].includes(error.code))throw error;}}return;
    }
    return query(text);
  },
  async close(){if(poolPromise){const connection=await poolPromise;poolPromise=null;await connection.close();}}
};
async function initialize(){
  const required=['Users','Roles','Permissions','RolePermissions','UserRoleAssignments','Sessions','AuditLogs','Units','Rooms','Assets','AssetHistory','Transfers','Tickets','Inventories','InventoryItems','InventoryAudits','InventoryAttachments'];
  const tables=(await query("SELECT name FROM sys.tables WHERE schema_id=SCHEMA_ID('dbo')")).rows.map(r=>r.name);
  const missing=required.filter(name=>!tables.includes(name));if(missing.length)throw Error('Database thiếu bảng: '+missing.join(', ')+'. Chạy các script database/sqlserver, gồm 04_inventory_attachments.sql hoặc npm run db:migrate.');
  if(!(await query("SELECT COL_LENGTH('dbo.InventoryItems','is_active') AS active_column")).rows[0].active_column)throw Error('Chưa có InventoryItems.is_active. Chạy npm run db:migrate.');
  return (await query('SELECT DB_NAME() AS database_name, SUSER_SNAME() AS windows_user')).rows[0];
}
module.exports={database,withDatabaseContext,initialize,bindParameters};
