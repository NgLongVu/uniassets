import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, CurrentAccess } from '../../core/auth/auth.service';
import { PanelState } from '../../shared/side-panel';
import { AssetsPage } from './assets.page';
import { TicketsPage } from './tickets.page';
import { InventoriesPage } from './inventories.page';
import { Asset, OperationsApi, Ticket } from './operations.api';
import { UsersPage } from '../users/users.page';
import { UserRow, UsersApi } from '../users/users.api';

describe('Operation draft and permission regressions', () => {
  let actor: ReturnType<typeof signal<CurrentAccess>>;
  let discardAllowed: boolean;
  let writes: number;
  const asset: Asset = {
    id: 'asset',
    version: 'v',
    createdAt: '',
    updatedAt: '',
    code: 'TS01',
    name: 'Máy tính',
    category: 'Máy tính',
    unitId: 'B',
    roomId: null,
    status: 'good',
    price: 1,
    bought: null,
    warranty: null,
    note: '',
  };
  const ticket: Ticket = {
    review: { stage: 'approved' },
    id: 'ticket',
    version: 'v',
    createdAt: '',
    updatedAt: '',
    unitId: 'B',
    assetId: 'asset',
    roomId: null,
    description: 'Sự cố thiết bị',
    creatorId: 'creator',
    technicianId: 'me',
    status: 'waiting',
    cost: 0,
    result: '',
  };
  const user: UserRow = {
    id: 'user',
    version: 'v',
    createdAt: '',
    email: 'user@example.invalid',
    fullName: 'Người dùng',
    isActive: true,
    grants: [],
  };
  beforeEach(() => {
    discardAllowed = false;
    writes = 0;
    actor = signal<CurrentAccess>({
      userId: 'me',
      fullName: 'Người thử',
      email: '',
      sessionId: '',
      roles: [],
      permissions: [
        { permission: 'repairs.update', allUnits: false, unitIds: ['B'] },
        { permission: 'repairs.confirm', allUnits: false, unitIds: ['A'] },
      ],
    });
    const api = {
      get: async () => [],
      all: async () => [],
      put: async () => {
        writes++;
      },
      post: async () => {
        writes++;
      },
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            actor,
            has: (permission: string) =>
              actor().permissions.some((p) => p.permission === permission),
          },
        },
        { provide: OperationsApi, useValue: api },
        { provide: UsersApi, useValue: api },
        {
          provide: PanelState,
          useValue: { mayLeave: async (dirty: boolean) => !dirty || discardAllowed },
        },
        { provide: Router, useValue: {} },
        { provide: ActivatedRoute, useValue: {} },
      ],
    });
  });
  function create<T>(type: new () => T) {
    return TestBed.runInInjectionContext(() => new type());
  }
  it('renders historical state objects and simulation provenance as readable fields', () => {
    const page = create(AssetsPage);
    page.units.set([
      {
        id: 'B',
        name: 'Bộ môn Hệ thống thông tin',
        type: 'department',
        parentId: null,
        version: 'v',
      },
    ]);
    const fields = page.historyFields(
      JSON.stringify({
        simulation: 'university-simulation-v1',
        previous: { Status: 'good', UnitId: 'B', RoomId: null },
        next: { Status: 'repair', UnitId: 'B', RoomId: null },
      }),
    );
    expect(fields).toContainEqual({ label: 'Trước · Tình trạng', value: page.statusLabel('good') });
    expect(fields).toContainEqual({ label: 'Sau · Tình trạng', value: page.statusLabel('repair') });
    expect(fields).toContainEqual({ label: 'Sau · Đơn vị', value: 'Bộ môn Hệ thống thông tin' });
    expect(fields.some((x) => x.value.includes('[object Object]'))).toBe(false);
    expect(fields.some((x) => x.value.includes('mô phỏng'))).toBe(true);
  });
  it('chooses a waiting transition using the ticket unit, not a confirmation grant elsewhere', async () => {
    const page = create(TicketsPage);
    await page.edit(ticket);
    expect(page.transitions()).toEqual(['progress']);
    expect(page.progress.controls.status.value).toBe('progress');
  });
  it('does not offer technician updates on a ticket assigned to someone else', async () => {
    const page = create(TicketsPage);
    await page.edit({ ...ticket, status: 'received', technicianId: 'other' });
    expect(page.transitions()).toEqual([]);
  });
  it('only lets the original dispatcher confirm the returned equipment', () => {
    const page = create(TicketsPage);
    actor.update(a => ({ ...a, permissions: [
      { permission: 'repairs.confirm', allUnits: true, unitIds: [] },
    ] }));
    expect(page.canReceiveReturn({ ...ticket, sentById: 'other' })).toBe(false);
    expect(page.canReceiveReturn({ ...ticket, sentById: 'me' })).toBe(true);
    expect(page.canReceiveReturn({ ...ticket, sentById: null })).toBe(false);
  });
  it('blocks uploading a return PDF from a different dispatcher account', async () => {
    const page = create(TicketsPage);
    page.selected.set({ ...ticket, requiresHandover: true, sentById: 'other' });
    await page.uploadHandover('return', new File(['%PDF-test'], 'return.pdf', { type: 'application/pdf' }));
    expect(writes).toBe(0);
    expect(page.error()).toContain('đúng tài khoản');
  });
  it('initializes a new ticket to rejection only when confirmation is allowed and requires a reason', async () => {
    actor.update((a) => ({
      ...a,
      permissions: [{ permission: 'repairs.confirm', allUnits: false, unitIds: ['B'] }],
    }));
    const page = create(TicketsPage);
    await page.edit({ ...ticket, status: 'new' });
    expect(page.progress.controls.status.value).toBe('rejected');
    expect(page.progress.invalid).toBe(true);
    page.progress.controls.result.setValue('   ');
    expect(page.progress.invalid).toBe(true);
    page.progress.controls.result.setValue('Không thể sửa chữa');
    expect(page.progress.valid).toBe(true);
  });
  it('keeps lecturer writes owner-only when faculty can read the same unit', () => {
    actor.update((a) => ({
      ...a,
      roles: [
        { roleCode: 'lecturer', roleName: '', unitId: 'B', scopeType: 'self' },
        { roleCode: 'faculty', roleName: '', unitId: 'B', scopeType: 'self' },
      ],
      permissions: [{ permission: 'tickets.update', allUnits: false, unitIds: ['B'] }],
      recordScopes: [
        { mode: 'owner', scope: { permission: 'tickets.update', allUnits: false, unitIds: ['B'] } },
        { mode: 'unit', scope: { permission: 'tickets.read', allUnits: false, unitIds: ['B'] } },
      ],
    }));
    const page = create(TicketsPage);
    expect(page.canEdit({ ...ticket, status: 'new', creatorId: 'other' })).toBe(false);
    expect(page.canEdit({ ...ticket, status: 'new', creatorId: 'me' })).toBe(true);
  });
  it('locks an existing asset unit while allowing a new asset unit', () => {
    const page = create(AssetsPage);
    page.edit(asset);
    expect(page.form.controls.unitId.disabled).toBe(true);
    page.edit(null);
    expect(page.form.controls.unitId.enabled).toBe(true);
  });
  it('does not submit metadata when another asset form has a draft and discard was cancelled', async () => {
    const page = create(AssetsPage);
    page.edit(asset);
    page.state.controls.reason.setValue('Lý do đang nhập');
    page.state.markAsDirty();
    await page.save();
    expect(writes).toBe(0);
    expect(page.state.controls.reason.value).toBe('Lý do đang nhập');
    expect(page.editing()).toBe(true);
  });
  it('does not assign a technician while discarding edited ticket content was cancelled', async () => {
    const page = create(TicketsPage);
    await page.edit({ ...ticket, status: 'new' });
    page.form.controls.description.setValue('Nội dung chưa lưu');
    page.form.markAsDirty();
    page.technician.setValue('new-tech');
    await page.assign();
    expect(writes).toBe(0);
    expect(page.form.controls.description.value).toBe('Nội dung chưa lưu');
  });
  it('keeps the current account tab and input when discard is cancelled, then resets on confirmed switch', async () => {
    const page = create(UsersPage);
    page.open(user);
    page.profile.setValue('Tên đang nhập');
    page.profile.markAsDirty();
    await page.switchTab('roles');
    expect(page.accountTab()).toBe('profile');
    expect(page.profile.value).toBe('Tên đang nhập');
    discardAllowed = true;
    await page.switchTab('roles');
    expect(page.accountTab()).toBe('roles');
    expect(page.profile.value).toBe(user.fullName);
    expect(page.userDirty()).toBe(false);
  });
  it('protects a role being entered before it has been added to the account grant list', () => {
    const page = create(UsersPage);
    page.open(user);
    page.grant.markAsDirty();
    expect(page.userDirty()).toBe(true);
    expect(page.grantsDirty()).toBe(false);
  });
  it('shows unresolved extras separately from checked inventory rows', () => {
    const page = create(InventoriesPage);
    page.selected.set({
      header: {
        id: 'inv',
        version: 'v',
        createdAt: '',
        updatedAt: '',
        name: 'Đợt',
        roomId: 'room',
        unitId: 'B',
        unitIds: ['B'],
        status: 'open',
      },
      items: [],
      extras: [
        { id: '1', description: 'Thừa', resolved: false, resolution: '' },
        { id: '2', description: 'Đã trả', resolved: true, resolution: 'Đã xử lý' },
      ],
    });
    expect(page.counts().discrepancy).toBe(0);
    expect(page.counts().unresolvedExtras).toBe(1);
  });
  it('translates all disposal, verification and security permissions to Vietnamese', () => {
    const page = create(UsersPage);
    expect(page.permissionLabel('disposals.create')).toBe('Thanh lý · Tạo');
    expect(page.permissionLabel('disposals.confirm')).toBe('Thanh lý · Xác nhận');
    expect(page.permissionLabel('tickets.verify')).toBe('Yêu cầu sửa chữa · Xác nhận báo hỏng');
    expect(page.permissionLabel('roles.manage')).toBe('Vai trò · Quản lý cấu hình');
    expect(page.permissionLabel('permissions.manage')).toBe('Phân quyền · Quản lý cấu hình');
  });
});
