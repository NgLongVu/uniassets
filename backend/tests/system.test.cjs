'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const modulePath = path.join(__dirname,'../src/db.cjs');
function probe(source, provider) {
  return spawnSync(process.execPath,['-e',source],{env:{...process.env,DB_PROVIDER:provider},encoding:'utf8'});
}
test('Ứng dụng mặc định dùng SQL Server, không mở tệp database cục bộ',()=>{
  const result=probe(`const db=require(${JSON.stringify(modulePath)}); console.log(db.provider);`,'sqlserver');
  assert.equal(result.status,0);assert.equal(result.stdout.trim(),'sqlserver');
});
test('Từ chối SQLite ngay khi nạp cấu hình, không có fallback',()=>{
  const result=probe(`require(${JSON.stringify(modulePath)});`,'sqlite');
  assert.notEqual(result.status,0);assert.match(result.stderr,/bắt buộc sử dụng SQL Server/);
});
test('Từ chối provider khác SQL Server',()=>{
  const result=probe(`require(${JSON.stringify(modulePath)});`,'invalid-provider');
  assert.notEqual(result.status,0);assert.match(result.stderr,/bắt buộc sử dụng SQL Server/);
});
test('Không cho thay SQL Server bằng đường dẫn tệp cục bộ',()=>{
  const result=probe(`require(${JSON.stringify(modulePath)}).getDb('local.db');`,'sqlserver');
  assert.notEqual(result.status,0);assert.match(result.stderr,/Không cho phép thay thế/);
});
