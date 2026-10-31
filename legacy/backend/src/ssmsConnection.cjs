'use strict';

const {getDb,closeDatabase} = require('./db.cjs');
const {execFile} = require('node:child_process');
const path = require('node:path');
let checking;
let windowCheck;
let windowCheckedAt = 0;

function isObjectExplorerConnected() {
  if(process.platform !== 'win32') return Promise.resolve(false);
  if(windowCheck && Date.now() - windowCheckedAt < 1000) return windowCheck;
  windowCheckedAt = Date.now();
  windowCheck = new Promise((resolve,reject)=>{
    execFile(process.env.SSMS_MONITOR_POWERSHELL || 'pwsh.exe', ['-MTA','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
      '-File',path.join(__dirname,'../scripts/check-ssms-window.ps1'),'-Server',process.env.SQLSERVER_SERVER],
    {windowsHide:true,timeout:2500,maxBuffer:16384},(error,stdout)=>{
      const unavailable = () => {
        const failure = new Error('Không thể kiểm tra trạng thái SSMS. Kiểm tra PowerShell 7 và chạy backend cùng phiên Windows, cùng mức quyền với SSMS.');
        failure.code = 'SSMS_MONITOR_UNAVAILABLE';reject(failure);
      };
      if(error) {unavailable();return;}
      try {
        const result=JSON.parse(stdout.trim());
        if(result.diagnostic) {unavailable();return;}
        resolve(result.connected === true);
      } catch {unavailable();}
    });
  });
  return windowCheck;
}

function requiresSsms() {
  const setting = process.env.REQUIRE_SSMS_CONNECTION ?? 'true';
  if(!['true','false'].includes(setting)) throw Error('REQUIRE_SSMS_CONNECTION phải là true hoặc false.');
  return setting === 'true';
}

// This is a local connection policy, additional to the existing API permissions.
// A query editor alone must not unlock data after Object Explorer disconnects.
async function checkSsmsSession(db = getDb()) {
  return db.prepare(`
    SELECT TOP (1) session_id
    FROM sys.dm_exec_sessions
    WHERE is_user_process = 1
      AND session_id <> @@SPID
      AND login_name = ORIGINAL_LOGIN()
      AND host_name = HOST_NAME()
      AND (
        program_name = N'Microsoft SQL Server Management Studio'
        OR program_name = N'Microsoft SQL Server Management Studio - Object Explorer'
      )
  `).get();
}

async function requireSsmsConnection() {
  if(!requiresSsms()) return;
  // All concurrent API requests share this check to avoid closing the same pool twice.
  if(checking) return checking;
  checking = (async()=>{
    try { if(await isObjectExplorerConnected() && await checkSsmsSession()) return; }
    catch(error) { await closeDatabase();throw error; }
    await closeDatabase();
    const error = new Error('SSMS đã ngắt kết nối. Kết nối lại trong SSMS rồi bấm Thử lại.');
    error.code = 'SSMS_DISCONNECTED';
    throw error;
  })();
  try { return await checking; }
  finally { checking = null; }
}

module.exports = {requireSsmsConnection,requiresSsms,checkSsmsSession,isObjectExplorerConnected};
