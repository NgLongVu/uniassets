'use strict';
process.env.REQUIRE_SSMS_CONNECTION='false'; // Test SQL availability independently of the SSMS policy.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fork, spawn } = require('node:child_process');
const { getDb, initializeDatabase, withDatabaseContext, closeDatabase } = require('../src/db.cjs');
const { handleApiRequest } = require('../src/api.cjs');
const { hashPassword } = require('../src/auth.cjs');
const files = { '/': ['index.html','text/html'], '/app.js': ['app.js','text/javascript'], '/inventory-attachments.js':['inventory-attachments.js','text/javascript'], '/styles.css': ['styles.css','text/css'] };
const server = http.createServer((req,res) => {
  if(req.url.startsWith('/api/')) return handleApiRequest(req,res);
  const file = files[new URL(req.url,'http://localhost').pathname];
  if(!file) { res.writeHead(404);res.end();return; }
  res.writeHead(200, {'Content-Type':file[1] + '; charset=utf-8', 'Cache-Control':'no-store'});
  res.end(fs.readFileSync(path.join(__dirname,'../../frontend',file[0])));
});
const listen = () => new Promise(resolve => server.listen(0,'127.0.0.1',() => resolve('http://127.0.0.1:' + server.address().port)));
async function stop(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await closeDatabase();}

// An isolated API process connects to a genuinely unreachable SQL endpoint.
// The real SQL Server service and other users' sessions are never stopped.
if(process.argv.includes('--unavailable-server')) {
  listen().then(base=>process.send({base}));
  process.on('message',()=>stop().then(()=>process.exit()));
} else {
  const prefix = 'VERIFY_' + crypto.randomBytes(5).toString('hex').toUpperCase();
  const email = prefix + '@example.invalid', password = crypto.randomBytes(24).toString('hex');
  const asset = prefix + '_ASSET', room = prefix + '_ROOM';
  const db = getDb();
  let browser, badServer, base;
  async function cleanup(){
    await withDatabaseContext(async()=>{
      await db.exec('BEGIN TRANSACTION;');
      try {
        await db.prepare('DELETE FROM AssetHistory WHERE asset_id=?').run(asset);
        await db.prepare('DELETE FROM Assets WHERE id=?').run(asset);
        await db.prepare('DELETE FROM Rooms WHERE id=?').run(room);
        await db.prepare('DELETE FROM Units WHERE id=?').run(prefix);
        await db.prepare('DELETE FROM AuditLogs WHERE user_id=?').run(prefix);
        await db.prepare('DELETE FROM Sessions WHERE user_id=?').run(prefix);
        await db.prepare('DELETE FROM UserRoleAssignments WHERE user_id=?').run(prefix);
        await db.prepare('DELETE FROM Users WHERE id=?').run(prefix);
        await db.exec('COMMIT;');
      }catch(error){await db.exec('ROLLBACK;');throw error;}
    });
  }
  (async()=>{
    await initializeDatabase();
    await withDatabaseContext(async()=>{
      const role = await db.prepare("SELECT id FROM Roles WHERE code='admin'").get();
      await db.prepare("INSERT INTO Users(id,full_name,email,password_hash,status) VALUES(?,?,?,?,'active')")
        .run(prefix,'Kiểm chứng kết nối SQL Server',email,hashPassword(password));
      await db.prepare("INSERT INTO UserRoleAssignments(id,user_id,role_id,unit_id,scope_type) VALUES(?,?,?,NULL,'all')")
        .run(prefix,prefix,role.id);
    });
    base = await listen();
    const {chromium} = require(process.env.PLAYWRIGHT_CORE_PATH || 'C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core');
    browser = await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
    const page = await browser.newPage({viewport:{width:1440,height:960}}), errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**',route=>route.abort());
    async function api(url,method='GET',body){
      const res = await page.request.fetch(base + url,{method,data:body});
      assert(res.ok(),`${method} ${url}: ${await res.text()}`);
      return res.json();
    }
    await api('/api/auth/login','POST',{email,password});
    const root = await db.prepare('SELECT id FROM Units WHERE parent_id IS NULL').get();
    await api('/api/units','POST',{id:prefix,name:'Đơn vị kiểm chứng kết nối',type:'group',parentId:root.id});
    await api('/api/rooms','POST',{id:room,name:'Phòng kiểm chứng',building:'Kiểm thử',type:'Phòng học',capacity:10,unitId:prefix});
    await api('/api/assets','POST',{id:asset,name:'Thiết bị kiểm chứng trước cập nhật',category:'Máy tính',unitId:prefix,price:1234000});
    await page.goto(base + '/#assets');
    await page.locator('#asset-search').waitFor();
    let searchQueries=0;
    const countSearch=req=>{if(new URL(req.url()).pathname==='/api/assets')searchQueries++;};
    page.on('request',countSearch);
    await page.locator('#asset-search').pressSequentially('Thiết bị',{delay:120});
    // Wait beyond the former debounce: pausing mid-sentence must keep the input.
    await page.waitForTimeout(850);
    assert(await page.locator('#asset-search').evaluate(el=>el===document.activeElement));
    assert.equal(await page.locator('#asset-search').inputValue(),'Thiết bị');
    assert.equal(searchQueries,0);
    await page.locator('#asset-search').dispatchEvent('keydown',{key:'Enter',isComposing:true});
    await page.waitForTimeout(100);
    assert.equal(searchQueries,0);
    page.off('request',countSearch);
    console.log('PASS: pausing while typing preserves search focus/value; Vietnamese IME Enter does not submit.');
    await page.locator('#asset-search').fill(prefix);
    await page.locator('#asset-search').press('Enter');
    await page.getByText('Thiết bị kiểm chứng trước cập nhật',{exact:true}).waitFor();
    // Change a real, valid SQL row directly and verify the next UI load.
    const newName = 'Thiết bị cập nhật trực tiếp SQL ' + prefix;
    await db.prepare('UPDATE Assets SET name=? WHERE id=?').run(newName,asset);
    await page.reload();
    await page.locator('#asset-search').fill(prefix);
    await page.locator('#asset-search').press('Enter');
    await page.getByText(newName,{exact:true}).waitFor();
    console.log('PASS: direct SQL UPDATE is reflected after reloading the browser.');

    await page.locator('#asset-search').fill('cập nhật trực tiếp SQL '+prefix);
    const searchResponse=page.waitForResponse(res=>new URL(res.url()).pathname==='/api/assets');
    await page.getByRole('button',{name:'Tìm kiếm',exact:true}).click();
    const matches=await (await searchResponse).json();
    assert.deepEqual(matches.map(row=>row.id),[asset]);
    await page.getByText(newName,{exact:true}).waitFor();
    await page.locator('#asset-search').fill('NO_MATCH_'+prefix);
    await page.getByRole('button',{name:'Tìm kiếm',exact:true}).click();
    await page.getByText('Chưa có dữ liệu',{exact:true}).waitFor();
    let emptyDownloads=0;const countEmptyDownloads=()=>emptyDownloads++;
    page.on('download',countEmptyDownloads);
    await page.locator('[data-action="export-assets"]').click();
    await page.getByText('Chưa có dữ liệu phù hợp với bộ lọc và phạm vi quyền để xuất báo cáo.',{exact:true}).waitFor();
    assert.equal(emptyDownloads,0);assert(await page.locator('#asset-search').isVisible());
    page.off('download',countEmptyDownloads);
    const clearedResponse=page.waitForResponse(res=>new URL(res.url()).pathname==='/api/assets' && !new URL(res.url()).searchParams.has('search'));
    await page.locator('#clear-search').click();
    assert((await (await clearedResponse).json()).some(row=>row.id===asset));
    await page.locator('#asset-search').waitFor();
    assert.equal(await page.locator('#asset-search').inputValue(),'');
    console.log('PASS: search button queries actual SQL by Vietnamese name, empty results and clear search work.');

    // The UI must wait for the actual query response, with no stale rows or zeros.
    let release;const gate=new Promise(resolve=>release=resolve);
    await page.route('**/api/assets?**',async route=>{await gate;await route.continue();});
    await page.locator('#asset-search').fill(prefix);
    await page.locator('#asset-search').press('Enter');
    await page.getByText('Đang tải dữ liệu',{exact:true}).last().waitFor();
    assert.equal(await page.locator('#main-content table').count(),0);
    release();await page.getByText(newName,{exact:true}).waitFor();
    await page.unroute('**/api/assets?**');
    await page.goto(base + '/#reports');
    await page.getByText('Thiết bị theo loại',{exact:true}).waitFor();
    const sqlCount=await db.prepare('SELECT COUNT(*) AS total FROM Assets WHERE id LIKE ? OR name LIKE ?').get('%'+prefix+'%','%'+prefix+'%');
    assert.equal(await page.locator('.stat-value').first().innerText(),String(sqlCount.total));
    // Excel is primary; validate the browser download as a real workbook.
    const xlsxDownloadPromise=page.waitForEvent('download');
    await page.locator('[data-action="export-assets"]').click();
    const xlsxDownload=await xlsxDownloadPromise;
    assert(xlsxDownload.suggestedFilename().endsWith('.xlsx'));
    const ExcelJS=require('exceljs'),book=new ExcelJS.Workbook();
    await book.xlsx.readFile(await xlsxDownload.path());
    assert.equal(book.worksheets[0].getCell('B8').value,asset);
    assert.equal(book.worksheets[0].getCell('C8').value,newName);
    await page.locator('#report-export-format').selectOption('csv');
    const downloadPromise=page.waitForEvent('download');
    await page.locator('[data-action="export-assets"]').click();
    const download=await downloadPromise;
    const csv=fs.readFileSync(await download.path(),'utf8');
    assert.deepEqual([...fs.readFileSync(await download.path()).subarray(0,3)],[0xef,0xbb,0xbf]);
    assert(csv.includes(asset));assert(csv.includes(newName));
    assert.equal(csv.trim().split(/\r?\n/).length,2);
    console.log('PASS: loading state, filtered SQL summary, actual XLSX download and CSV download retains UTF-8 BOM.');

    badServer=fork(__filename,['--unavailable-server'],{env:{...process.env,SQLSERVER_SERVER:'127.0.0.1,1'},silent:true});
    const unavailable=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Unavailable API did not start')),10000);
      badServer.once('message',message=>{clearTimeout(timer);resolve(message.base);});
      badServer.once('error',reject);
    });
    const failedExport=await page.request.get(unavailable+'/api/reports/export-assets');
    assert.equal(failedExport.status(),503);
    assert.equal((await failedExport.json()).error,'Không thể tải dữ liệu từ cơ sở dữ liệu');
    let downloads=0;page.on('download',()=>downloads++);
    await page.route('**/api/**',route=>route.continue({url:unavailable+new URL(route.request().url()).pathname+new URL(route.request().url()).search}));
    // No user click: an idle page must detect the failed SQL connection itself.
    await page.getByRole('button',{name:'Thử lại',exact:true}).waitFor();
    assert.equal(downloads,0);
    assert.equal(await page.locator('#main-content .stat-value').count(),0);
    assert.equal(await page.locator('#main-content [data-action="export-assets"]').count(),0);
    assert((await page.locator('#main-content').innerText()).includes('Không thể tải dữ liệu từ cơ sở dữ liệu'));
    await page.getByRole('button',{name:'Thử lại',exact:true}).click();
    await page.getByRole('button',{name:'Thử lại',exact:true}).waitFor();
    await page.unroute('**/api/**');
    await page.getByRole('button',{name:'Thử lại',exact:true}).click();
    await page.locator('[data-action="export-assets"]').waitFor();
    assert.equal(await page.locator('.stat-value').first().innerText(),String(sqlCount.total));
    console.log('PASS: an idle page detects a real SQL connection failure automatically, clears old statistics, blocks exports, and retry recovers.');

    await page.route('**/api/**',route=>route.continue({url:unavailable+new URL(route.request().url()).pathname+new URL(route.request().url()).search}));
    await page.locator('#navigation a[href="#assets"]').click();
    assert.equal(await page.locator('#main-content table').count(),0);
    await page.getByRole('button',{name:'Thử lại',exact:true}).waitFor();
    assert.equal(await page.locator('#main-content table').count(),0);
    await page.unroute('**/api/**');
    await page.getByRole('button',{name:'Thử lại',exact:true}).click();
    await page.getByText(newName,{exact:true}).waitFor();
    console.log('PASS: navigation queries SQL again instead of rendering old in-memory data.');

    // A valid query with no matches is different from an API failure.
    await page.goto(base+'/#assets');
    await page.locator('#asset-search').fill('NO_MATCH_'+crypto.randomUUID());
    await page.locator('#asset-search').press('Enter');
    await page.getByText('Chưa có dữ liệu',{exact:true}).waitFor();
    assert.equal(await page.locator('[data-action="data-retry"]').count(),0);
    // Reject a malformed 200 response instead of treating it as an empty list.
    await page.route('**/api/assets?**',route=>route.fulfill({status:200,contentType:'application/json',body:'{"items":[]}'}));
    await page.locator('#asset-search').fill(prefix);
    await page.locator('#asset-search').press('Enter');
    await page.getByRole('button',{name:'Thử lại',exact:true}).waitFor();
    assert.equal(await page.locator('#main-content table').count(),0);
    assert.equal(await page.locator('#main-content .stat-value').count(),0);
    await page.unroute('**/api/assets?**');
    await page.getByRole('button',{name:'Thử lại',exact:true}).click();
    await page.getByText(newName,{exact:true}).waitFor();
    await page.setViewportSize({width:390,height:844});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    const failedStartup=await new Promise((resolve,reject)=>{
      const child=spawn(process.execPath,[path.join(__dirname,'../server.cjs')],{env:{...process.env,SQLSERVER_SERVER:'127.0.0.1,1',PORT:'0'},stdio:['ignore','pipe','pipe']});
      let output='';child.stdout.on('data',data=>output+=data);child.stderr.on('data',data=>output+=data);
      child.on('error',reject);child.on('exit',code=>resolve({code,output}));
    });
    assert.notEqual(failedStartup.code,0);
    assert(!failedStartup.output.includes('UniAssets đã sẵn sàng'));
    console.log('PASS: empty state, malformed API rejection, responsive layout, and startup refuses an unavailable SQL Server with no fallback.');
  })().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
    if(browser)await browser.close();
    if(badServer){badServer.send('stop');await new Promise(resolve=>badServer.once('exit',resolve));}
    try{await cleanup();console.log('Temporary verification records removed; original business records unchanged.');}
    catch(error){console.error('Cleanup failed:',prefix,error);process.exitCode=1;}
    await stop();
  });
}
