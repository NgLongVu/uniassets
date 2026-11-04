'use strict';
const { expect } = require('@playwright/test');
const path = require('node:path');
const assert = require('node:assert/strict');

module.exports = async function operationsFlow(page, images) {
  const suffix = Date.now().toString(36).toUpperCase();
  const unit = 'E2E_' + suffix,
    room = 'P_' + suffix,
    asset = 'A_' + suffix;
  const email = suffix.toLowerCase() + '@example.invalid';
  const button = (name) => page.getByRole('button', { name, exact: true });
  const link = (name) => page.getByRole('link', { name, exact: true });
  async function saved(message) {
    await expect(page.getByRole('status').filter({ hasText: message })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  try {
    await link('Tài khoản').click();
    await button('Tạo tài khoản').first().click();
    const create = page.getByRole('dialog', { name: 'Tạo tài khoản', exact: true });
    await create.getByLabel('Họ tên', { exact: true }).fill('Kỹ thuật E2E ' + suffix);
    await create.getByLabel('Email', { exact: true }).fill(email);
    await create.getByLabel('Mật khẩu ban đầu').fill('Aa!E2e-' + suffix + '-Password');
    await create.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
    await saved('Đã tạo tài khoản');
    await page.getByLabel('Tìm tài khoản').fill(email);
    await button('Tìm kiếm').click();
    await page
      .getByRole('row')
      .filter({ hasText: email })
      .getByRole('button', { name: 'Xem / quản lý', exact: true })
      .click();
    await page.getByLabel('Họ tên', { exact: true }).fill('Tên chưa lưu');
    await button('Vai trò & phạm vi').click();
    await expect(
      page.getByRole('dialog').filter({ hasText: 'Bỏ thay đổi chưa lưu?' }),
    ).toBeVisible();
    await button('Tiếp tục sửa').click();
    await expect(page.locator('mat-dialog-container')).toHaveCount(0);
    await expect(page.getByLabel('Họ tên', { exact: true })).toHaveValue('Tên chưa lưu');
    await button('Vai trò & phạm vi').click();
    await button('Bỏ thay đổi').click();

    await page.getByLabel('Vai trò', { exact: true }).selectOption('technician');
    await page.getByLabel('Phạm vi', { exact: true }).selectOption('all');
    await button('Thêm vào danh sách').click();
    await button('Lưu danh sách vai trò').click();
    await saved('Đã cập nhật vai trò');

    await link('Đơn vị & phòng').click();
    await button('Thêm đơn vị').click();
    await page.getByLabel('Mã', { exact: true }).fill(unit);
    await page.getByLabel('Tên đơn vị', { exact: true }).fill('Khoa E2E ' + suffix);
    await page.getByLabel('Loại', { exact: true }).selectOption('faculty');
    await page.getByLabel('Đơn vị cha', { exact: true }).selectOption('TRUONG');
    await button('Lưu đơn vị').click();
    await saved('Đã lưu đơn vị');
    await button('Thêm phòng').click();
    await page.getByLabel('Mã phòng', { exact: true }).fill(room);
    await page.getByLabel('Tên phòng', { exact: true }).fill('Phòng E2E ' + suffix);
    await page.getByLabel('Khoa / khối quản lý', { exact: true }).selectOption(unit);
    await page.getByLabel('Đơn vị phụ trách', { exact: true }).selectOption(unit);
    await button('Lưu phòng').click();
    await saved('Đã lưu phòng');
    await page.screenshot({ path: path.join(images, 'structure-desktop.png'), fullPage: true });

    await link('Tài sản').click();
    await button('Thêm tài sản').click();
    await page.getByLabel('Mã tài sản', { exact: true }).fill(asset);
    await page.getByLabel('Tên tài sản', { exact: true }).fill('Máy tính E2E ' + suffix);
    await page.getByLabel('Loại tài sản', { exact: true }).fill('Máy tính');
    await page.getByLabel('Đơn vị quản lý', { exact: true }).selectOption(unit);
    await page.getByLabel('Nguyên giá (VND)', { exact: true }).fill('15000000');
    await button('Lưu tài sản').click();
    await saved('Đã lưu tài sản');
    await page.getByLabel('Tìm tài sản', { exact: true }).fill(asset);
    await button('Lọc tài sản').click();
    await expect(page.getByRole('row').filter({ hasText: asset })).toContainText('Chưa bố trí');
    await page.screenshot({ path: path.join(images, 'assets-desktop.png'), fullPage: true });

    await require('./ui-flow.cjs')(page, asset);
    await link('Bàn giao').click();
    await button('Lập phiếu bàn giao').click();
    await page.getByLabel('Tìm Tài sản', { exact: true }).fill(asset);
    const assetOption = await page
      .getByLabel('Tài sản', { exact: true })
      .locator('option')
      .filter({ hasText: asset })
      .getAttribute('value');
    await page.getByLabel('Tài sản', { exact: true }).selectOption(assetOption);
    await page.getByLabel('Mã đơn vị nhận', { exact: true }).fill(unit);
    await page.getByLabel('Mã đơn vị nhận', { exact: true }).blur();
    await page.getByLabel('Tìm Phòng nhận', { exact: true }).fill(room);
    const roomOption = await page
      .getByLabel('Phòng nhận', { exact: true })
      .locator('option')
      .filter({ hasText: room })
      .getAttribute('value');
    await page.getByLabel('Phòng nhận', { exact: true }).selectOption(roomOption);
    await page.getByLabel('Người nhận', { exact: true }).fill('Cán bộ phòng E2E');
    await page.getByLabel('Lý do', { exact: true }).fill('Bố trí máy tính vào phòng');
    await button('Lưu phiếu').click();
    await saved('Đã lưu phiếu');
    let transferRow = page.getByRole('row').filter({ hasText: asset });
    await transferRow.getByRole('button', { name: 'Xác nhận nhận', exact: true }).click();
    await button('Xác nhận').click();
    await saved('Đã xử lý phiếu bàn giao');
    await expect(transferRow).toContainText('Đã nhận');
    await transferRow.getByRole('button', { name: 'Sửa thông tin', exact: true }).click();
    await page.getByLabel('Người nhận', { exact: true }).fill('Cán bộ nhận đã đối chiếu');
    await button('Lưu phiếu').click();
    await saved('Đã lưu người nhận');

    await link('Sửa chữa').click();
    await button('Báo sự cố').click();
    await page.getByLabel('Tìm Tài sản', { exact: true }).fill(asset);
    await page.getByLabel('Tài sản', { exact: true }).selectOption(assetOption);
    await page
      .getByLabel('Mô tả sự cố', { exact: true })
      .fill('Máy tính không khởi động ' + suffix);
    await button('Lưu yêu cầu').click();
    await saved('Đã lưu yêu cầu');
    let ticketRow = page.getByRole('row').filter({ hasText: 'Máy tính không khởi động ' + suffix });
    await ticketRow.getByRole('button', { name: 'Xem / xử lý', exact: true }).click();
    const techValue = await page
      .getByLabel('Kỹ thuật viên', { exact: true })
      .locator('option')
      .filter({ hasText: email })
      .getAttribute('value');
    await page.getByLabel('Kỹ thuật viên', { exact: true }).selectOption(techValue);
    await button('Phân công').click();
    await saved('Đã phân công');
    const repairPdf = require('./repair-document.cjs')('').file;
    await ticketRow.getByRole('button', { name: 'Xem / xử lý', exact: true }).click();
    await page.getByLabel('Biên bản giao đi sửa đã ký (PDF)', { exact: true }).setInputFiles(repairPdf);
    await button('Xác nhận giao đi sửa').click();
    await saved('Đã ghi nhận giao thiết bị đi sửa');
    for (const state of ['progress', 'waiting']) {
      await ticketRow.getByRole('button', { name: 'Xem / xử lý', exact: true }).click();
      await page.getByLabel('Chuyển sang', { exact: true }).selectOption(state);
      await page.getByLabel('Kết quả / Lý do', { exact: true }).fill('Đã kiểm tra và thay nguồn');
      await page.getByLabel('Chi phí (VND)', { exact: true }).fill('500000');
      await button('Lưu xử lý').click();
      await saved('Đã cập nhật xử lý');
    }
    await expect(ticketRow).toContainText('Chờ trả thiết bị');
    await ticketRow.getByRole('button', { name: 'Xem / xử lý', exact: true }).click();
    await page.getByLabel('Biên bản trả thiết bị đã ký (PDF)', { exact: true }).setInputFiles(repairPdf);
    await button('Xác nhận đã nhận lại thiết bị').click();
    await saved('Đã xác nhận trả thiết bị');
    await expect(ticketRow).toContainText('Đã trả thiết bị');

    await link('Kiểm kê').click();
    await button('Tạo đợt kiểm kê').click();
    await page.getByLabel('Tên đợt', { exact: true }).fill('Kiểm kê E2E ' + suffix);
    await page.getByLabel('Tìm Phòng', { exact: true }).fill(room);
    await page.getByLabel('Phòng', { exact: true }).selectOption(roomOption);
    await page.getByLabel('Đơn vị phạm vi', { exact: true }).selectOption(unit);
    await button('Lưu đợt kiểm kê').click();
    await saved('Đã lưu đợt kiểm kê');
    const invRow = page.getByRole('row').filter({ hasText: 'Kiểm kê E2E ' + suffix });
    await invRow.getByRole('button', { name: 'Mở kết quả', exact: true }).click();
    await page
      .getByLabel('Kết quả Máy tính E2E ' + suffix, { exact: true })
      .selectOption('present');
    await page
      .getByLabel('Tình trạng Máy tính E2E ' + suffix, { exact: true })
      .selectOption('good');
    await page.getByLabel('Tìm Phòng quan sát Máy tính E2E ' + suffix, { exact: true }).fill(room);
    await page
      .getByLabel('Phòng quan sát Máy tính E2E ' + suffix, { exact: true })
      .selectOption(roomOption);
    await button('Lưu bản nháp').click();
    await saved('Đã lưu ghi nhận');
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64',
    );
    await page
      .getByLabel('Thêm ảnh', { exact: true })
      .setInputFiles({ name: 'minh-chung.png', mimeType: 'image/png', buffer: png });
    await saved('Đã lưu ảnh');
    await expect(button('Tải ảnh')).toHaveCount(1);
    await page
      .getByRole('button', { name: 'Phóng to minh chứng Máy tính E2E ' + suffix, exact: true })
      .click();
    await expect(
      page.getByRole('img', { name: 'Ảnh phóng to Máy tính E2E ' + suffix, exact: true }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('mat-dialog-container')).toHaveCount(0);
    const note = page.getByLabel('Ghi chú Máy tính E2E ' + suffix, { exact: true });
    await note.fill('Bản nháp cần giữ khi tải ảnh');
    const imageDownload = page.waitForEvent('download');
    await button('Tải ảnh').click();
    await imageDownload;
    await expect(note).toHaveValue('Bản nháp cần giữ khi tải ảnh');
    await button('Đồng bộ danh sách').click();
    await expect(page.getByRole('alert')).toContainText('Hãy lưu bản nháp');
    await button('Lưu bản nháp').click();
    await saved('Đã lưu ghi nhận');

    const evidence = page.getByRole('img', {
      name: 'Minh chứng Máy tính E2E ' + suffix,
      exact: true,
    });
    await expect(evidence).toBeVisible();
    await expect.poll(() => evidence.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    await page
      .getByLabel('Mô tả thiết bị thừa', { exact: true })
      .fill('Máy chiếu ngoài danh sách cần đối chiếu');
    await button('Ghi nhận thiết bị thừa').click();
    await saved('Đã ghi nhận thiết bị thừa');
    await button('Chốt kiểm kê').click();
    await button('Xác nhận').click();
    await expect(page.getByRole('alert')).toContainText('Còn thiết bị thừa chưa xử lý');
    await button('Ghi kết quả xử lý').click();
    await page
      .getByLabel('Kết quả xử lý thiết bị thừa', { exact: true })
      .fill('Đã trả máy chiếu về đúng đơn vị quản lý');
    await button('Lưu kết quả xử lý').click();
    await saved('Đã lưu kết quả xử lý');
    await button('Chốt kiểm kê').click();
    await button('Xác nhận').click();
    await saved('Đã xử lý đợt kiểm kê');
    await expect(invRow).toContainText('Đã chốt');
    await expect(button('Lưu bản nháp')).toHaveCount(0);
    await expect(button('Gỡ ảnh')).toHaveCount(0);
    await expect(page.getByLabel('Kết quả Máy tính E2E ' + suffix, { exact: true })).toBeDisabled();
    await page.screenshot({ path: path.join(images, 'inventory-desktop.png'), fullPage: true });

    await button('Đóng kết quả').click();
    await link('Báo cáo').click();
    await page.getByLabel('Đơn vị', { exact: true }).selectOption(unit);
    await button('Xem báo cáo').click();
    await expect(
      page.locator('.metric').filter({ hasText: 'Tổng tài sản' }).locator('strong'),
    ).toHaveText('1');
    const downloading = page.waitForEvent('download');
    await button('Xuất Excel').click();
    const download = await downloading;
    assert.equal(download.suggestedFilename(), 'UniAssets.xlsx');
    await saved('Đã tải báo cáo Excel');
    // Inspect the downloaded XLSX itself; dependencies belong to web, not a retired root package.
    const { unzipSync, strFromU8 } = require('fflate');
    const { JSDOM } = require('jsdom');
    const files = unzipSync(require('node:fs').readFileSync(await download.path()));
    const xml = name => new JSDOM(strFromU8(files[name]), { contentType: 'text/xml' }).window.document;
    const book = xml('xl/workbook.xml');
    const relationships = [...xml('xl/_rels/workbook.xml.rels').getElementsByTagNameNS('*', 'Relationship')];
    const worksheet = name => {
      const sheet = [...book.getElementsByTagNameNS('*', 'sheet')].find(s => s.getAttribute('name') === name);
      assert(sheet, 'Missing worksheet: ' + name);
      const id = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const target = relationships.find(r => r.getAttribute('Id') === id).getAttribute('Target');
      return xml(path.posix.join('xl', target));
    };
    const number = (sheet, reference) => {
      const cell = sheet.querySelector('c[r="' + reference + '"]');
      assert.equal(cell.getAttribute('t') || 'n', 'n');
      assert.equal(cell.querySelector('f'), null);
      return Number(cell.querySelector('v').textContent);
    };
    assert.equal(worksheet('Tài sản').getElementsByTagNameNS('*', 'row').length, 2);
    assert.equal(number(worksheet('Tài sản'), 'G2'), 15000000);
    assert.equal(worksheet('Sửa chữa').getElementsByTagNameNS('*', 'row').length, 2);
    assert.equal(number(worksheet('Tổng hợp'), 'B2'), 1);
    await page.screenshot({ path: path.join(images, 'reports-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 375, height: 812 });
    await button('Mở menu điều hướng').click();
    await page.keyboard.press('Escape');
    await expect(button('Mở menu điều hướng')).toBeFocused();
    await button('Mở menu điều hướng').click();
    await link('Tài sản').click();
    await expect(button('Mở menu điều hướng')).toHaveAttribute('aria-expanded', 'false');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
    await expect(page.getByLabel('Tìm tài sản', { exact: true })).toBeVisible();
    assert.ok(
      (await page.getByLabel('Tìm tài sản', { exact: true }).boundingBox()).width >= 250,
      'Mobile search must remain readable',
    );
    assert.ok(
      (await page.getByLabel('Tình trạng', { exact: true }).boundingBox()).width >= 250,
      'Mobile filter must not collapse',
    );
    assert.ok(
      await page.locator('.table-scroll').evaluate((el) => el.scrollWidth > el.clientWidth),
      'Wide table should scroll inside its container',
    );
    await page.screenshot({ path: path.join(images, 'assets-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
  } catch (error) {
    await page.screenshot({ path: path.join(images, 'operations-failure.png'), fullPage: true });
    throw new Error(
      error.message + '\nVisible page: ' + (await page.locator('body').innerText()).slice(0, 3500),
    );
  }
};
