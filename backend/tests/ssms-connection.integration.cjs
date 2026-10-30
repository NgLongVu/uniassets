'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const path=require('node:path');
const {fork,execFileSync}=require('node:child_process');
const {getDb,closeDatabase}=require('../src/db.cjs');
const {isObjectExplorerConnected}=require('../src/ssmsConnection.cjs');
const pwsh=process.env.SSMS_MONITOR_POWERSHELL || 'pwsh.exe';
const fullLifecycle=process.argv.includes('--disconnect-test');
if(process.argv.includes('--server')) {
  const server=require('../server.cjs');
  server.on('listening',()=>process.send({base:'http://127.0.0.1:'+server.address().port}));
  process.on('message',()=>server.close(async()=>{await closeDatabase();process.exit(0);}));
} else {
  let worker,browser,initialConnected=false,accountCreated=false;
  const db=getDb();
  const prefix='SSMS_'+crypto.randomBytes(6).toString('hex').toUpperCase();
  const email=prefix+'@example.invalid',password=crypto.randomBytes(24).toString('hex');
  function disconnect(){
    return execFileSync(pwsh,['-MTA','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'../scripts/disconnect-ssms-test.ps1'),'-Server',process.env.SQLSERVER_SERVER],{windowsHide:true,encoding:'utf8',timeout:10000});
  }
  (async()=>{
    initialConnected=await isObjectExplorerConnected();
    if(fullLifecycle){
      assert(initialConnected,'Connect Object Explorer in SSMS before running --disconnect-test.');
    }
    worker=fork(__filename,['--server'],{env:{...process.env,REQUIRE_SSMS_CONNECTION:'true',PORT:'0'},silent:true});
    worker.stderr.on('data',data=>process.stderr.write(data));
    const base=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('SSMS policy server did not start')),20000);
      worker.once('message',message=>{clearTimeout(timer);resolve(message.base);});worker.once('error',reject);
    });
    const connected=await isObjectExplorerConnected();
    const status=await fetch(base+'/api/auth/status');
    assert.equal(status.status,connected?200:503);
    if(!connected){assert.equal((await status.json()).code,'SSMS_DISCONNECTED');}
    console.log('PASS: API availability follows the actual SSMS Object Explorer state: '+(connected?'connected':'disconnected')+'.');
    if(!fullLifecycle)return;
    const {hashPassword}=require('../src/auth.cjs');
    const role=await db.prepare("SELECT id FROM Roles WHERE code='admin'").get();
    await db.prepare("INSERT INTO Users(id,full_name,email,password_hash,status) VALUES(?,?,?,?,'active')").run(prefix,'Kiểm thử ngắt SSMS',email,hashPassword(password));
    accountCreated=true;
    await db.prepare("INSERT INTO UserRoleAssignments(id,user_id,role_id,unit_id,scope_type) VALUES(?,?,?,NULL,'all')").run(prefix,prefix,role.id);
    const total=await db.prepare('SELECT COUNT(*) AS total FROM Assets').get();
    const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH || 'C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core');
    browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
    const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**',route=>route.abort());
    const login=await page.request.post(base+'/api/auth/login',{data:{email,password}});assert.equal(login.status(),200);
    await page.goto(base);
    await page.locator('.stat-value').first().waitFor();
    assert.equal(await page.locator('.stat-value').first().innerText(),String(total.total));
    disconnect();
    await page.getByRole('button',{name:'Thử lại',exact:true}).waitFor();
    assert.equal(await page.locator('#main-content .stat-value').count(),0);
    assert.equal(await page.locator('#main-content table').count(),0);
    assert((await page.locator('#main-content').innerText()).includes('SSMS đã ngắt kết nối'));
    for(const [method,url,data] of [
      ['GET','/api/assets'],['GET','/api/reports/export-assets'],
      ['POST','/api/assets',{id:prefix,name:'Must not be inserted',unitId:'TRUONG'}],
      ['PUT','/api/assets/'+prefix,{name:'Must not be updated'}],['DELETE','/api/assets/'+prefix]
    ]){
      const blocked=await page.request.fetch(base+url,{method,...(data?{data}:{})});
      assert.equal(blocked.status(),503);assert.equal((await blocked.json()).code,'SSMS_DISCONNECTED');
    }
    assert(!(await db.prepare('SELECT id FROM Assets WHERE id=?').get(prefix)));
    await page.screenshot({path:path.join(__dirname,'../../.preview/ssms-disconnected.png'),fullPage:true});
    console.log('PASS: Disconnect in the real SSMS UI clears the browser and blocks reads, writes and exports, even with pooled SQL sessions.');
    assert.deepEqual(errors,[]);
  })().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
    if(browser)await browser.close();
    if(worker){worker.send('stop');await new Promise(resolve=>worker.once('exit',resolve));}
    if(accountCreated){
      try{
        await db.prepare('DELETE FROM AuditLogs WHERE user_id=?').run(prefix);
        await db.prepare('DELETE FROM Sessions WHERE user_id=?').run(prefix);
        await db.prepare('DELETE FROM UserRoleAssignments WHERE user_id=?').run(prefix);
        await db.prepare('DELETE FROM Users WHERE id=?').run(prefix);
        console.log('Temporary verification account removed.');
      }catch(error){console.error('Cleanup failed:',prefix,error);process.exitCode=1;}
    }
    await closeDatabase();
  });
}
