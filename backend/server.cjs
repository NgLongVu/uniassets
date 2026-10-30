'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { handleApiRequest } = require('./src/api.cjs');
const { initializeDatabase, closeDatabase } = require('./src/db.cjs');
const {requireSsmsConnection,requiresSsms} = require('./src/ssmsConnection.cjs');
let connectionMonitor;

const root = path.join(__dirname, '..', 'frontend');
const routes = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/inventory-attachments.js': ['inventory-attachments.js', 'text/javascript; charset=utf-8'],
};

const port = Number(process.env.PORT || 4173);

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, 'http://localhost');
  const pathname = parsedUrl.pathname;

  // Dispatch API requests
  if (pathname.startsWith('/api/')) {
    return handleApiRequest(req, res);
  }

  // Security: block access to hidden, database, or backend files
  if (
    pathname.includes('.db') ||
    pathname.includes('.env') ||
    pathname.includes('.git') ||
    pathname.startsWith('/data') ||
    pathname.startsWith('/src') ||
    pathname.startsWith('/tests') ||
    pathname.includes('..')
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Truy cập bị từ chối.');
    return;
  }

  const entry = routes[pathname];
  if (!entry) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Không tìm thấy trang.');
    return;
  }

  fs.readFile(path.join(root, entry[0]), (error, content) => {
    if (error) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Không thể đọc tệp.');
      return;
    }
    res.writeHead(200, {
      'Content-Type': entry[1],
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(content);
  });
});

async function start(){
  const info=await initializeDatabase();
  if(requiresSsms()) {
    try { await requireSsmsConnection(); }
    catch(error) {
      if(error.code !== 'SSMS_DISCONNECTED') throw error;
      console.log('SSMS chưa kết nối: API dữ liệu đang bị khóa.');
    }
    connectionMonitor=setInterval(()=>requireSsmsConnection().catch(()=>{}),2000);
    connectionMonitor.unref();
    console.log('Chế độ SSMS: chỉ mở dữ liệu khi SSMS đang kết nối trên máy này.');
  }
  console.log(`Cơ sở dữ liệu: ${info.database_name}${info.windows_user?' · Windows Authentication: '+info.windows_user:''}`);
  server.listen(port,'127.0.0.1',()=>{
    const url = `http://localhost:${port}`;
    console.log('');
    console.log('  ========================================================');
    console.log('  🎓  UniAssets đã sẵn sàng hoạt động!');
    console.log(`  👉  Đường link truy cập website (Ctrl + Click):`);
    console.log(`      ${url}`);
    console.log('  ========================================================');
    console.log('  Nhấn Ctrl+C để dừng server.');
    console.log('');
  });
}
start().catch(async error=>{console.error('Không thể khởi động với cơ sở dữ liệu:',error.message);await closeDatabase();process.exitCode=1;});
async function stop(){clearInterval(connectionMonitor);server.close(async()=>{await closeDatabase();process.exitCode=0;});}
process.on('SIGINT',stop);process.on('SIGTERM',stop);

server.on('error', async error => {
  clearInterval(connectionMonitor);
  if (error.code === 'EADDRINUSE') {
    console.log('');
    console.log('  ========================================================');
    console.log(`  Không khởi động được: cổng ${port} đang được sử dụng.`);
    console.log('  Dừng server cũ, rồi chạy lại npm start để áp dụng mã nguồn mới.');
    console.log('  ========================================================');
    console.log('');
  } else {
    console.error(error.message);
  }
  await closeDatabase();
  process.exitCode = 1;
});

module.exports = server;
