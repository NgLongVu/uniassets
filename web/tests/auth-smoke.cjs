'use strict';
// Run by the .NET integration fixture: real Kestrel + isolated SQL Server, no mock API.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, expect } = require('@playwright/test');

const root = path.resolve(__dirname, '../dist/uniassets-web/browser');
if (!fs.existsSync(path.join(root, 'index.html')))
  throw new Error('Build web first: npm run build');
if (!process.env.UNIASSETS_E2E_EMAIL || !process.env.UNIASSETS_E2E_PASSWORD)
  throw new Error('Run this smoke test through dotnet integration tests.');
const images = path.resolve(__dirname, '../../.local/verification');
fs.mkdirSync(images, { recursive: true });
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    const upstream = http.request(
      {
        hostname: '127.0.0.1',
        port: 5180,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      },
    );
    upstream.on('error', () => {
      res.writeHead(503);
      res.end();
    });
    req.pipe(upstream);
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1:4200').pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }
  let file = path.resolve(root, '.' + pathname);
  if (!file.startsWith(root + path.sep) && file !== root) {
    res.writeHead(404);
    res.end();
    return;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
  res.writeHead(200, {
    'Content-Type': types[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(4200, '127.0.0.1', resolve);
  });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.name));
    await page.goto('http://127.0.0.1:4200');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Hiểu rõ tài sản');
    await page.screenshot({ path: path.join(images, 'login-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }).click();
    await expect(page).toHaveURL(/\/account\/login/);
    await page.getByLabel('Email', { exact: true }).fill(process.env.UNIASSETS_E2E_EMAIL);
    await page.getByLabel('Mật khẩu', { exact: true }).fill('Incorrect-password!');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu không đúng');
    await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveValue('');
    await page.getByLabel('Mật khẩu', { exact: true }).fill(process.env.UNIASSETS_E2E_PASSWORD);
    const exchanged = page.waitForResponse(
      (r) => r.url().endsWith('/connect/token') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    const tokens = await (await exchanged).json();
    assert.equal(typeof tokens.access_token, 'string');
    await expect(page).toHaveURL('http://127.0.0.1:4200/workspace');
    await expect(page.getByRole('heading', { name: 'Xin chào, Người kiểm thử' })).toBeVisible();
    await expect(page.getByText('TRUONG', { exact: true }).first()).toBeVisible();
    const summaryResponse = await context.request.get(
      'http://127.0.0.1:5180/api/v1/reports/summary',
      { headers: { Authorization: 'Bearer ' + tokens.access_token } },
    );
    assert.equal(summaryResponse.status(), 200);
    const summary = await summaryResponse.json();
    if (summary.assets > 0) {
      await expect(page.locator('.health-legend tbody td')).toHaveText(
        [
          summary.good,
          summary.broken,
          summary.repair,
          summary.retired,
          summary.liquidated,
          summary.unverified,
        ].map(String),
      );
    } else {
      await expect(page.locator('.asset-health')).toContainText(
        'Chưa có tài sản trong phạm vi được cấp.',
      );
      await expect(page.locator('.health-donut')).toHaveCount(0);
    }

    const storage = await page.evaluate(() =>
      JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
    );
    assert.doesNotMatch(storage, /access_token|refresh_token|id_token/);
    assert.equal(page.url().includes('code='), false);
    await require('./operations-flow.cjs')(page, images);
    await require('./intake-flow.cjs')(page, images, process.env.UNIASSETS_E2E_INTAKE_SOURCE);
    await require('./structure-disposal-flow.cjs')(page, images, tokens.access_token);
    await page.getByRole('link', { name: 'Báo cáo', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Báo cáo tài sản và sửa chữa', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Báo cáo thu chi', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Tổng quan', exact: true }).click();
    await page.screenshot({ path: path.join(images, 'workspace-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }),
    ).toBeVisible();
    const revoked = await context.request.get('http://127.0.0.1:5180/api/v1/auth/me', {
      headers: { Authorization: 'Bearer ' + tokens.access_token },
    });
    assert.equal(revoked.status(), 401);
    await context.close();

    const mobile = await browser.newContext({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    const phone = await mobile.newPage();
    await phone.goto('http://127.0.0.1:4200');
    await expect(
      phone.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }),
    ).toBeVisible();
    assert.equal(
      await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
    await phone.screenshot({ path: path.join(images, 'login-mobile.png'), fullPage: true });
    await phone.goto('http://127.0.0.1:4200/callback?code=invalid&state=unknown');
    await expect(phone.getByRole('alert')).toContainText('Không thể hoàn tất đăng nhập');
    assert.equal(phone.url().includes('code='), false);
    await mobile.close();
    assert.deepEqual(errors, []);
    console.log(
      'PASS: real browser account administration, structure, assets, transfer, repair, inventory/photos, Excel export; PKCE login, memory-only tokens, logout and mobile layout.',
    );
  } finally {
    await browser.close();
  }
})()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => (server.listening ? server.close(resolve) : resolve()));
  });
