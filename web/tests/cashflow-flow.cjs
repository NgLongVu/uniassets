'use strict';
// Called only by the isolated API/browser test fixture.
const { expect } = require('@playwright/test');
const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function cashflowFlow(page, images, token) {
  const suffix = Date.now().toString(36).toUpperCase();
  const request = page.context().request;
  const headers = { Authorization: 'Bearer ' + token };
  const created = await request.post('http://127.0.0.1:5180/api/v1/units', {
    headers,
    data: {
      id: 'MONEY_' + suffix,
      name: 'Khoa thu chi ' + suffix,
      type: 'faculty',
      parentId: 'TRUONG',
      version: '00000000-0000-0000-0000-000000000000',
    },
  });
  assert.equal(created.status(), 201);
  const unit = await created.json();
  await page.getByRole('link', { name: 'Báo cáo', exact: true }).click();
  const section = page.getByRole('region', { name: 'Báo cáo thu chi', exact: true });
  await page.getByLabel('Đơn vị thu chi', { exact: true }).selectOption(unit.id);
  await page.getByLabel('Năm thu chi', { exact: true }).fill('2024');
  await page.getByLabel('Tháng thu chi', { exact: true }).selectOption({ label: 'Tháng 2' });
  await page.getByRole('button', { name: 'Xem thu chi', exact: true }).click();
  await expect(section).toContainText('Chưa có dữ liệu thu chi phù hợp');
  async function record(direction, date, document, amount) {
    await page.getByRole('button', { name: 'Ghi nhận thu chi', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Ghi nhận thu chi', exact: true });
    await dialog.getByLabel('Loại ghi nhận', { exact: true }).selectOption(direction);
    await dialog.getByLabel('Ngày thanh toán', { exact: true }).fill(date);
    await dialog.getByLabel('Số tiền thu chi', { exact: true }).fill(String(amount));
    await dialog.getByLabel('Số phiếu thu chi', { exact: true }).fill(document);
    await dialog.getByLabel('Đơn vị ghi nhận thu chi', { exact: true }).selectOption(unit.id);
    await dialog
      .getByLabel('Nội dung thu chi', { exact: true })
      .fill('Thanh toán thiết bị của khoa ' + suffix);
    if (date === '2024-02-01') {
      await page.screenshot({
        path: path.join(images, 'cashflow-entry-desktop.png'),
        fullPage: true,
      });
      await page.setViewportSize({ width: 375, height: 812 });
      assert.equal(
        await dialog.locator('.sheet-body').evaluate((el) => el.scrollWidth <= el.clientWidth),
        true,
        'Entry form must fit the mobile panel',
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await page.screenshot({
        path: path.join(images, 'cashflow-entry-mobile.png'),
        fullPage: true,
      });
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    await dialog.getByRole('button', { name: 'Lưu khoản thu chi', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      section.getByRole('status').filter({ hasText: 'Đã ghi nhận thu chi' }),
    ).toBeVisible();
  }
  await record('expense', '2024-02-01', 'PC_' + suffix, 1500000);
  await record('income', '2024-02-29', 'PT_' + suffix, 2000000);
  const metric = (name) =>
    section
      .locator('.metric')
      .filter({ has: page.getByRole('heading', { name, exact: true }) })
      .locator('strong');
  await expect(metric('Tổng thu')).toContainText('2.000.000');
  await expect(metric('Tổng chi')).toContainText('1.500.000');
  await record('expense', '2024-03-01', 'PC_MARCH_' + suffix, 300000);
  await expect(metric('Tổng chi')).toContainText('1.500.000');
  await page.getByLabel('Lọc thu chi theo', { exact: true }).selectOption('year');
  await page.getByRole('button', { name: 'Xem thu chi', exact: true }).click();
  await expect(metric('Tổng chi')).toContainText('1.800.000');
  await page.getByLabel('Lọc thu chi theo', { exact: true }).selectOption('range');
  await page.getByLabel('Thu chi từ ngày', { exact: true }).fill('2024-02-29');
  await page.getByLabel('Thu chi đến ngày', { exact: true }).fill('2024-03-01');
  await page.getByRole('button', { name: 'Xem thu chi', exact: true }).click();
  await expect(metric('Tổng chi')).toContainText('300.000');
  await expect(section.getByRole('row').filter({ hasText: 'PC_' + suffix })).toHaveCount(0);
  await expect(section.getByRole('row').filter({ hasText: 'PT_' + suffix })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Xuất Excel thu chi', exact: true }).click();
  assert.equal((await download).suggestedFilename(), 'ThuChi.xlsx');
  await page.screenshot({ path: path.join(images, 'cashflow-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: path.join(images, 'cashflow-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await section
    .getByRole('row')
    .filter({ hasText: 'PT_' + suffix })
    .getByRole('button', { name: 'Hủy ghi nhận', exact: true })
    .click();
  const cancellation = page.getByRole('dialog', { name: 'Hủy ghi nhận thu chi', exact: true });
  await cancellation
    .getByLabel('Lý do hủy thu chi', { exact: true })
    .fill('Ghi nhận nhầm khoản thu kiểm thử');
  await cancellation.getByRole('button', { name: 'Xác nhận hủy thu chi', exact: true }).click();
  await expect(cancellation).toHaveCount(0);
  await expect(metric('Tổng thu')).toContainText('0');
  await expect(section.getByRole('row').filter({ hasText: 'PT_' + suffix })).toHaveCount(0);
};
