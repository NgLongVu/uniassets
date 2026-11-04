'use strict';
// Called only by the isolated .NET test fixture. Never seeds the operational database.
const { expect } = require('@playwright/test');
const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function structureDisposalFlow(page, images, token) {
  const suffix = Date.now().toString(36).toUpperCase();
  const zero = '00000000-0000-0000-0000-000000000000';
  const request = page.context().request;
  const headers = { Authorization: 'Bearer ' + token };
  async function mobileCheck(target, name) {
    await target.setViewportSize({ width: 375, height: 812 });
    assert.equal(
      await target.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      name + ' must fit a mobile viewport',
    );
    await target.screenshot({ path: path.join(images, name + '-mobile.png'), fullPage: true });
    await target.setViewportSize({ width: 1440, height: 1000 });
  }
  async function post(route, data, status = 201) {
    const result = await request.post('http://127.0.0.1:5180/api/v1/' + route, { headers, data });
    assert.equal(result.status(), status, route + ': ' + (await result.text()));
    return result.json();
  }
  async function handover(ticket, stage) {
    const result = await request.post(`http://127.0.0.1:5180/api/v1/tickets/${ticket.id}/handover/${stage}`, {
      headers,
      multipart: require('./repair-document.cjs')(ticket.version),
    });
    assert.equal(result.status(), 200, await result.text());
    return result.json();
  }
  async function currentTicket(ticket) {
    const result = await request.get(`http://127.0.0.1:5180/api/v1/tickets?assetId=${ticket.assetId}`, { headers });
    assert.equal(result.status(), 200);
    return (await result.json()).items.find(row => row.id === ticket.id);
  }
  const faculty = await post('units', {
    id: 'FAC_' + suffix,
    name: 'Khoa trung tâm ' + suffix,
    type: 'faculty',
    parentId: 'TRUONG',
    version: zero,
  });
  const centerId = 'CENTER_' + suffix;
  await page.getByRole('link', { name: 'Đơn vị & phòng', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm đơn vị', exact: true }).click();
  await page.getByLabel('Mã', { exact: true }).fill(centerId);
  await page.getByLabel('Tên đơn vị', { exact: true }).fill('Trung tâm thực hành ' + suffix);
  await page.getByLabel('Loại', { exact: true }).selectOption('center');
  await page.getByLabel('Đơn vị cha', { exact: true }).selectOption(faculty.id);
  await page.getByRole('button', { name: 'Lưu đơn vị', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu đơn vị' })).toBeVisible();
  const person = await post('staff', {
    code: 'STAFF_' + suffix,
    fullName: 'Nguyễn Phụ Trách ' + suffix,
    unitId: centerId,
    jobTitle: 'Phụ trách thiết bị trung tâm',
    userId: null,
    version: zero,
  });
  await page.getByRole('button', { name: 'Thêm phòng', exact: true }).click();
  // Reload reference data after creating the person through the API.
  await page.getByRole('button', { name: 'Đóng panel', exact: true }).click();
  await page.getByRole('link', { name: 'Tổng quan', exact: true }).click();
  await page.getByRole('link', { name: 'Đơn vị & phòng', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm phòng', exact: true }).click();
  await page.getByLabel('Mã phòng', { exact: true }).fill('RC_' + suffix);
  await page.getByLabel('Tên phòng', { exact: true }).fill('Phòng thực hành trung tâm ' + suffix);
  await page.getByLabel('Khoa / khối quản lý', { exact: true }).selectOption(faculty.id);
  await page.getByLabel('Đơn vị phụ trách', { exact: true }).selectOption(centerId);
  await page.getByLabel('Người phụ trách', { exact: true }).selectOption(person.id);
  await page.getByRole('button', { name: 'Lưu phòng', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu phòng' })).toBeVisible();
  const response = await request.get('http://127.0.0.1:5180/api/v1/rooms?unitId=' + centerId, {
    headers,
  });
  const room = (await response.json()).items[0];
  const input = (code) => ({
    code,
    name: 'Máy tính ' + code,
    category: 'Máy tính',
    unitId: centerId,
    roomId: null,
    price: 12000000,
    bought: null,
    warranty: null,
    note: 'Dữ liệu kiểm thử riêng',
    version: zero,
  });
  const office = await post('units', { id: 'OFFICE_' + suffix, name: 'Phòng ban ' + suffix, type: 'office', parentId: 'TRUONG', version: zero });
  await page.getByRole('link', { name: 'Tài sản', exact: true }).click();
  const unitFilter = page.getByLabel('Đơn vị', { exact: true });
  await expect(unitFilter.locator('optgroup[label="Trung tâm trực thuộc khoa"] option[value="' + centerId + '"]')).toContainText(faculty.name);
  await expect(unitFilter.locator('optgroup[label="Phòng ban"] option[value="' + office.id + '"]')).toContainText(office.name);
  async function createDevice(unitId, code) {
    await page.getByRole('button', { name: 'Thêm tài sản', exact: true }).click();
    await page.getByLabel('Mã tài sản', { exact: true }).fill(code);
    await page.getByLabel('Tên tài sản', { exact: true }).fill('Máy tính ' + code);
    await page.getByLabel('Loại tài sản', { exact: true }).fill('Máy tính');
    await page.getByLabel('Đơn vị quản lý', { exact: true }).selectOption(unitId);
    await page.getByLabel('Nguyên giá (VND)', { exact: true }).fill('12000000');
    await page.getByRole('button', { name: 'Lưu tài sản', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Đã lưu tài sản' })).toBeVisible();
    await unitFilter.selectOption(unitId);
    await page.getByRole('button', { name: 'Lọc tài sản', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: code })).toBeVisible();
    return (await (await request.get('http://127.0.0.1:5180/api/v1/assets?search=' + code, { headers })).json()).items.find(asset => asset.code === code);
  }
  await createDevice(office.id, 'OFFICE_PC_' + suffix);
  const device = await createDevice(centerId, 'PC_' + suffix);
  await page.screenshot({ path: path.join(images, 'asset-center-units-desktop.png'), fullPage: true });
  await mobileCheck(page, 'asset-center-units');
  const transfer = await post('transfers', {
    assetId: device.id,
    toUnitId: centerId,
    toRoomId: room.id,
    receiver: person.fullName,
    reason: 'Bố trí thiết bị trung tâm',
    version: zero,
  });
  await post('transfers/' + transfer.id + '/confirm', { version: transfer.version }, 200);
  await page.getByRole('link', { name: 'Đơn vị & phòng', exact: true }).click();
  await page.locator('.org-unit-select').filter({ hasText: faculty.name }).click();
  await page.getByRole('button', { name: 'Mở rộng Trung tâm thực hành ' + suffix, exact: true }).click();
  await expect(page.locator('.org-tree')).toContainText(person.fullName);
  const roomRow = page.getByRole('row').filter({ hasText: room.code });
  await expect(roomRow).toContainText(person.fullName);
  await expect(roomRow.locator('.room-device-count')).toHaveText('1');
  await roomRow.getByRole('button', { name: 'Xem thiết bị / phụ trách', exact: true }).click();
  const details = page.getByRole('dialog', { name: 'Phòng và thiết bị', exact: true });
  await expect(details).toContainText(person.fullName);
  await expect(details).toContainText(device.code);
  await page.screenshot({
    path: path.join(images, 'center-room-devices-desktop.png'),
    fullPage: true,
  });
  await mobileCheck(page, 'center-room-devices');
  await details.getByRole('button', { name: 'Đóng panel', exact: true }).click();

  // A technician sees and claims an unassigned report, then sends repair results for approval.
  const email = 'tech-' + suffix.toLowerCase() + '@example.invalid';
  const password = 'Test!Repair-' + suffix + '-Aa1';
  const tech = await post('users', { email, fullName: 'Kỹ thuật viên ' + suffix, password });
  const assigned = await request.put('http://127.0.0.1:5180/api/v1/users/' + tech.id + '/grants', {
    headers,
    data: {
      version: tech.version,
      grants: [{ roleCode: 'technician', unitId: centerId, scope: 2 }],
    },
  });
  assert.equal(assigned.status(), 200);
  const ticket = await post('tickets', {
    assetId: device.id,
    roomId: room.id,
    description: 'Thiết bị trung tâm không lên nguồn ' + suffix,
    version: zero,
  });
  const techContext = await page.context().browser().newContext();
  try {
    const techPage = await techContext.newPage();
    await techPage.goto('http://127.0.0.1:4200/');
    await techPage.getByRole('button', { name: 'Đăng nhập hệ thống', exact: true }).click();
    await techPage.getByLabel('Email', { exact: true }).fill(email);
    await techPage.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await techPage.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(techPage).toHaveURL('http://127.0.0.1:4200/workspace');
    await techPage.getByRole('link', { name: 'Sửa chữa', exact: true }).click();
    const ticketRow = techPage.getByRole('row').filter({ hasText: ticket.description });
    await ticketRow.getByRole('button', { name: 'Tiếp nhận sửa chữa', exact: true }).click();
    await expect(ticketRow).toContainText('Đã phân công');
    await handover(await currentTicket(ticket), 'dispatch');
    await techPage.getByRole('button', { name: 'Làm mới yêu cầu', exact: true }).click();
    await ticketRow.getByRole('button', { name: 'Xem / xử lý', exact: true }).click();
    await techPage.getByLabel('Kết quả / Lý do', { exact: true }).fill('Đang kiểm tra bộ nguồn');
    await techPage.getByRole('button', { name: 'Lưu xử lý', exact: true }).click();
    await expect(ticketRow).toContainText('Đang xử lý');
    await ticketRow.getByRole('button', { name: 'Xem / xử lý', exact: true }).click();
    await techPage.getByLabel('Chuyển sang', { exact: true }).selectOption('waiting');
    await techPage
      .getByLabel('Kết quả / Lý do', { exact: true })
      .fill('Đã thay bộ nguồn, chạy thử ổn định');
    await techPage.getByLabel('Chi phí (VND)', { exact: true }).fill('500000');
    await techPage.getByRole('button', { name: 'Lưu xử lý', exact: true }).click();
    await expect(ticketRow).toContainText('Chờ trả thiết bị');
    await techPage.screenshot({
      path: path.join(images, 'technician-repair-desktop.png'),
      fullPage: true,
    });
    await mobileCheck(techPage, 'technician-repair');
    for (const states of [['broken', 'repair', 'good'], ['retired']]) {
      const stateAsset = await post(
        'assets',
        input('STATE_' + states[0].toUpperCase() + '_' + suffix),
      );
      let stateTicket = await post('tickets', {
        assetId: stateAsset.id,
        roomId: null,
        description: 'Kiểm tra tình trạng ' + stateAsset.code,
        version: zero,
      });
      stateTicket = await post(
        'tickets/' + stateTicket.id + '/assign',
        { technicianId: tech.id, version: stateTicket.version },
        200,
      );
      await handover(stateTicket, 'dispatch');
      await techPage.getByRole('button', { name: 'Làm mới yêu cầu', exact: true }).click();
      const stateRow = techPage.getByRole('row').filter({ hasText: stateTicket.description });
      for (const state of states) {
        await stateRow.getByRole('button', { name: 'Xem / xử lý', exact: true }).click();
        const deviceState = techPage.getByLabel('Tình trạng thiết bị', { exact: true });
        await expect(deviceState.locator('option')).toHaveText([
          'Hoạt động tốt',
          'Hỏng',
          'Đang sửa chữa',
          'Ngừng sử dụng',
        ]);
        await deviceState.selectOption(state);
        await techPage
          .getByLabel('Lý do cập nhật tình trạng', { exact: true })
          .fill('Đã kiểm tra và xác định tình trạng ' + state);
        await techPage.screenshot({
          path: path.join(images, 'technician-device-status-desktop.png'),
          fullPage: true,
        });
        await mobileCheck(techPage, 'technician-device-status');
        await techPage
          .getByRole('button', { name: 'Lưu tình trạng thiết bị', exact: true })
          .click();
        await expect(techPage.getByRole('dialog')).toHaveCount(0);
        await expect(stateRow).toContainText(
          { good: 'Hoạt động tốt', broken: 'Hỏng', repair: 'Đang sửa', retired: 'Ngừng sử dụng' }[
            state
          ],
        );
      }
      await expect(stateRow).toContainText('Chờ trả thiết bị');
      await handover(await currentTicket(stateTicket), 'return');
    }
    await techPage.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  } finally {
    await techContext.close();
  }
  await page.getByRole('link', { name: 'Sửa chữa', exact: true }).click();
  const returnedRow = page.getByRole('row').filter({ hasText: ticket.description });
  await returnedRow.getByRole('button', { name: 'Xem / xử lý', exact: true }).click();
  const pdf = require('./repair-document.cjs')(ticket.version).file;
  await page.getByLabel('Biên bản trả thiết bị đã ký (PDF)', { exact: true }).setInputFiles(pdf);
  await page.getByRole('button', { name: 'Xác nhận đã nhận lại thiết bị', exact: true }).click();
  await expect(returnedRow).toContainText('Đã trả thiết bị');

  const disposalAsset = await post('assets', input('DISPOSE_' + suffix));
  await page.getByRole('link', { name: 'Thanh lý', exact: true }).click();
  await page.getByRole('button', { name: 'Đề nghị thanh lý', exact: true }).click();
  await page
    .getByRole('searchbox', { name: 'Tìm Tài sản đề nghị thanh lý', exact: true })
    .fill(disposalAsset.code);
  const select = page.getByLabel('Tài sản đề nghị thanh lý', { exact: true });
  await expect(select.locator('option').filter({ hasText: disposalAsset.code })).toHaveCount(1);
  await select.selectOption(disposalAsset.id);
  await page.getByLabel('Lý do thanh lý', { exact: true }).fill('Thiết bị cũ hết nhu cầu sử dụng');
  await page.getByLabel('Kết quả kiểm tra hiện trạng', { exact: true }).fill('Đã kiểm tra và ghi nhận thiết bị cũ.');
  await page.getByRole('button', { name: 'Lưu đề nghị', exact: true }).click();
  const disposalRow = page.getByRole('row').filter({ hasText: disposalAsset.code });
  await expect(disposalRow).toContainText('Chờ xác nhận');
  await disposalRow.getByRole('button', { name: 'Xác nhận thanh lý', exact: true }).click();
  const approval = page.getByRole('dialog', { name: 'Xác nhận thanh lý', exact: true });
  await approval.getByLabel('Số quyết định', { exact: true }).fill('QD-' + suffix);
  await approval.getByLabel('Giá trị thu hồi (VND)', { exact: true }).fill('1500000');
  await approval.getByRole('button', { name: 'Xác nhận thanh lý', exact: true }).click();
  await approval.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect(disposalRow).toContainText('Đã thanh lý');
  await page.screenshot({
    path: path.join(images, 'disposal-completed-desktop.png'),
    fullPage: true,
  });
  await mobileCheck(page, 'disposal-completed');
  const finalAsset = await request.get(
    'http://127.0.0.1:5180/api/v1/assets?search=' + disposalAsset.code,
    { headers },
  );
  assert.equal((await finalAsset.json()).items[0].status, 'liquidated');
};
