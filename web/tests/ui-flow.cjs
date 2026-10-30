'use strict';
const { expect } = require('@playwright/test');
module.exports = async function uiFlow(page, asset) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  await expect(page.getByRole('navigation', { name: 'Chức năng' })).toHaveCount(1);
  await expect(page).toHaveURL(new RegExp('search=' + asset));
  await button('Thêm tài sản').click();
  await page.getByLabel('Tên tài sản', { exact: true }).fill('Bản nháp chưa lưu');
  await page.keyboard.press('Escape');
  const discard = page.getByRole('dialog').filter({ hasText: 'Bỏ thay đổi chưa lưu?' });
  await expect(discard).toBeVisible();
  await button('Tiếp tục sửa').click();
  await expect(discard).not.toBeVisible();
  await expect(page.getByLabel('Tên tài sản', { exact: true })).toHaveValue('Bản nháp chưa lưu');
  // Browser Back must use the same dirty guard as the close button.
  await page.goBack();
  await expect(discard).toBeVisible();
  await button('Tiếp tục sửa').click();
  await expect(discard).not.toBeVisible();
  await expect(page).toHaveURL(new RegExp('search=' + asset));
  await page.locator('.sheet-backdrop').click({ position: { x: 10, y: 10 } });
  await expect(discard).toBeVisible();
  await button('Bỏ thay đổi').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button('Thêm tài sản')).toBeFocused();
  const row = page.getByRole('row').filter({ hasText: asset });
  await row.getByRole('button', { name: 'Sửa', exact: true }).click();
  await expect(page.getByLabel('Đơn vị quản lý', { exact: true })).toBeDisabled();
  await page.getByLabel('Tên tài sản', { exact: true }).fill('Bản nháp thông tin');
  await page.getByLabel('Lý do', { exact: true }).fill('Bản nháp tình trạng');
  await button('Lưu tài sản').click();
  await expect(discard).toBeVisible();
  await expect(discard).toContainText('Đổi tình trạng');
  await button('Tiếp tục sửa').click();
  await expect(discard).not.toBeVisible();
  await expect(page.getByLabel('Lý do', { exact: true })).toHaveValue('Bản nháp tình trạng');
  await button('Đóng panel').click();
  await button('Bỏ thay đổi').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await row.getByRole('button', { name: 'Sửa', exact: true }).click();
  await page.getByLabel('Tên tài sản', { exact: true }).fill('Giữ lại khi lỗi cập nhật');
  await page.route('**/api/v1/assets/*', async (route) => {
    if (route.request().method() === 'PUT')
      await route.fulfill({
        status: 409,
        contentType: 'application/problem+json',
        body: JSON.stringify({ title: 'Dữ liệu đã được cập nhật. Hãy tải lại trước khi lưu.' }),
      });
    else await route.continue();
  });
  await button('Lưu tài sản').click();
  await expect(page.getByRole('alert')).toContainText('Dữ liệu đã được cập nhật');
  await expect(page.getByLabel('Tên tài sản', { exact: true })).toHaveValue(
    'Giữ lại khi lỗi cập nhật',
  );
  await page.unroute('**/api/v1/assets/*');
  await button('Đóng panel').click();
  await button('Bỏ thay đổi').click();
  await page.getByRole('link', { name: 'Bàn giao', exact: true }).click();
  await expect(page).toHaveURL(/\/transfers$/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp('search=' + asset));
  await expect(page.getByLabel('Tìm tài sản', { exact: true })).toHaveValue(asset);
  await expect(row).toBeVisible();
  await row.getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await button('Lịch sử').last().click();
  await expect(page.getByText('Tạo hồ sơ tài sản', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
};
