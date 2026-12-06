import { Pagination, PageSelection, loadPage } from '../../shared/pagination';
import { FieldFeedback } from '../../shared/field-feedback';
import { SidePanel, PanelState } from '../../shared/side-panel';
import { StatusBadge } from '../../shared/status-badge';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage, Grant, RoleRow, UnitRow, UserRow, UsersApi } from './users.api';

@Component({
  selector: 'app-users-page',
  imports: [
    Pagination,
    FieldFeedback,
    SidePanel,
    StatusBadge,
    ReactiveFormsModule,
    DatePipe,
    RouterLink,
  ],
  templateUrl: './users.page.html',
})
export class UsersPage implements OnInit {
  readonly auth = inject(AuthService);
  private readonly panels = inject(PanelState);
  private readonly api = inject(UsersApi);
  readonly rows = signal<UserRow[]>([]);
  readonly roles = signal<RoleRow[]>([]);
  readonly units = signal<UnitRow[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  private appliedSearch = '';
  private request = 0;
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly selected = signal<UserRow | null>(null);
  readonly accountTab = signal('profile');
  readonly editing = signal(false);
  readonly pending = signal<'active' | 'delete' | null>(null);
  readonly grants = signal<Grant[]>([]);
  readonly roleEditing = signal<RoleRow | null>(null);
  readonly permissionDraft = signal<string[]>([]);
  readonly search = new FormControl('', { nonNullable: true });
  readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(256)],
    }),
    fullName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(12), Validators.maxLength(128)],
    }),
  });
  readonly profile = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
  });
  readonly password = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(12), Validators.maxLength(128)],
  });
  readonly grant = new FormGroup({
    roleCode: new FormControl('lecturer', { nonNullable: true }),
    scopeType: new FormControl('self', { nonNullable: true }),
    unitId: new FormControl('', { nonNullable: true }),
  });
  scopeLabel(scope: string) {
    return (
      ({ all: 'Toàn trường', self: 'Một đơn vị', subtree: 'Cây đơn vị' } as Record<string, string>)[
        scope
      ] ?? scope
    );
  }
  unitLabel(id: string | null) {
    return id ? (this.units().find((unit) => unit.id === id)?.name ?? id) : 'Toàn trường';
  }
  roleLabel(code: string) {
    return this.roles().find((role) => role.code === code)?.name ?? code;
  }
  permissionLabel(permission: string) {
    const [area, action] = permission.split('.');
    return (
      ((
        {
          users: 'Tài khoản',
          units: 'Đơn vị',
          rooms: 'Phòng',
          assets: 'Tài sản',
          transfers: 'Bàn giao',
          tickets: 'Yêu cầu sửa chữa',
          repairs: 'Xử lý sửa chữa',
          inventories: 'Kiểm kê',
          reports: 'Báo cáo',
          disposals: 'Thanh lý',
          roles: 'Vai trò',
          permissions: 'Phân quyền',
        } as Record<string, string>
      )[area] ?? area) +
      ' · ' +
      ((
        {
          read: 'Xem',
          create: 'Tạo',
          update: 'Cập nhật',
          delete: 'Xóa',
          disable: 'Khóa / mở',
          assign_role: 'Cấp vai trò',
          update_status: 'Đổi tình trạng',
          confirm: 'Xác nhận',
          reviewfaculty: 'Khoa duyệt chuyển cấp trường',
          reviewschool: 'Cấp trường phê duyệt thực hiện',
          cancel: 'Hủy',
          assign: 'Phân công',
          record: 'Ghi kết quả',
          finalize: 'Chốt',
          export: 'Xuất dữ liệu',
          verify: 'Xác nhận báo hỏng',
          manage: 'Quản lý cấu hình',
        } as Record<string, string>
      )[action] ?? action)
    );
  }
  roleDirty() {
    return (
      JSON.stringify([...this.permissionDraft()].sort()) !==
      JSON.stringify([...(this.roleEditing()?.permissions ?? [])].sort())
    );
  }
  grantsDirty() {
    return JSON.stringify(this.grants()) !== JSON.stringify(this.selected()?.grants ?? []);
  }
  async switchTab(tab: string) {
    if (this.accountTab() === tab || this.busy()) return;
    if (
      !(await this.panels.mayLeave(
        this.userDirty(),
        'Đổi mục sẽ bỏ các thay đổi chưa lưu trong tài khoản này. Tiếp tục?',
      ))
    )
      return;
    const user = this.selected();
    if (!user) return;
    this.profile.reset(user.fullName);
    this.password.reset();
    this.grants.set(user.grants.map((grant) => ({ ...grant })));
    this.grant.reset({ roleCode: 'lecturer', scopeType: 'self', unitId: '' });
    this.pending.set(null);
    this.accountTab.set(tab);
  }
  userDirty() {
    const selected = this.selected();
    return selected
      ? this.profile.dirty ||
          this.password.dirty ||
          this.grant.dirty ||
          JSON.stringify(this.grants()) !== JSON.stringify(selected.grants)
      : this.form.dirty;
  }
  readonly admin = () =>
    this.auth.actor()?.roles.some((r) => r.roleCode === 'admin' && r.scopeType === 'all') ?? false;
  async ngOnInit() {
    await this.load();
  }
  async load() {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      const [data, roles, units] = await Promise.all([
        loadPage(
          (page, size) => this.api.list(this.appliedSearch, page, size),
          this.page(),
          this.pageSize(),
        ),
        this.api.roles(),
        this.auth.has('units.read') ? this.api.units() : Promise.resolve([]),
      ]);
      if (request !== this.request) return;
      this.page.set(data.page);
      this.rows.set(data.items);
      this.total.set(data.total);
      this.roles.set(roles);
      this.units.set(units);
    } catch (e) {
      if (request !== this.request) return;
      this.rows.set([]);
      this.error.set(errorMessage(e));
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  async find() {
    this.appliedSearch = this.search.value;
    this.page.set(1);
    await this.load();
  }
  async paginate(selection: PageSelection) {
    this.page.set(selection.page);
    this.pageSize.set(selection.pageSize);
    await this.load();
  }
  open(user: UserRow) {
    this.accountTab.set('profile');
    this.grant.reset({ roleCode: 'lecturer', scopeType: 'self', unitId: '' });
    this.selected.set(user);
    this.profile.reset(user.fullName);
    this.password.reset();
    this.grants.set(user.grants.map((x) => ({ ...x })));
    this.pending.set(null);
    this.notice.set('');
    this.error.set('');
    this.editing.set(true);
  }
  createForm() {
    this.accountTab.set('profile');
    this.selected.set(null);
    this.form.reset();
    this.pending.set(null);
    this.editing.set(true);
    this.error.set('');
  }
  async perform(action: () => Promise<unknown>, message: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await action();
      this.editing.set(false);
      this.pending.set(null);
      this.roleEditing.set(null);
      this.form.controls.password.reset();
      this.password.reset();
      await this.load();
      this.notice.set(message);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  async create() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    await this.perform(
      () => this.api.create(this.form.getRawValue()),
      'Đã tạo tài khoản. Mở tài khoản để cấp vai trò phù hợp.',
    );
  }
  async saveProfile() {
    const user = this.selected();
    if (!user || this.profile.invalid) return;
    await this.perform(
      () =>
        this.api.update(user.id, 'profile', {
          fullName: this.profile.value,
          version: user.version,
        }),
      'Đã lưu họ tên.',
    );
  }
  async savePassword() {
    const user = this.selected();
    if (!user || this.password.invalid) return;
    await this.perform(
      () =>
        this.api.update(user.id, 'password', {
          password: this.password.value,
          version: user.version,
        }),
      'Đã đặt lại mật khẩu và thu hồi phiên cũ.',
    );
  }
  addGrant() {
    const value = this.grant.getRawValue();
    if (!value.roleCode || (value.scopeType !== 'all' && !value.unitId)) return;
    const next = { ...value, unitId: value.scopeType === 'all' ? null : value.unitId };
    if (
      !this.grants().some(
        (g) =>
          g.roleCode === next.roleCode &&
          g.unitId === next.unitId &&
          g.scopeType === next.scopeType,
      )
    )
      this.grants.update((g) => [...g, next]);
    this.grant.markAsPristine();
  }
  removeGrant(index: number) {
    this.grants.update((g) => g.filter((_, i) => i !== index));
  }
  async saveGrants() {
    const user = this.selected();
    if (!user) return;
    if (
      !(await this.panels.mayLeave(
        this.grant.dirty,
        'Có vai trò đang nhập nhưng chưa thêm vào danh sách. Lưu danh sách hiện tại sẽ bỏ phần nhập này. Tiếp tục?',
      ))
    )
      return;
    await this.perform(
      () =>
        this.api.update(user.id, 'grants', {
          version: user.version,
          grants: this.grants().map((g) => ({
            roleCode: g.roleCode,
            unitId: g.unitId,
            scope: ({ all: 1, self: 2, subtree: 3 } as Record<string, number>)[g.scopeType],
          })),
        }),
      'Đã cập nhật vai trò và phạm vi.',
    );
  }
  async confirm() {
    const user = this.selected();
    if (!user) return;
    if (this.pending() === 'delete')
      await this.perform(() => this.api.delete(user), 'Đã xóa tài khoản chưa có lịch sử.');
    else
      await this.perform(
        () =>
          this.api.update(user.id, 'active', { isActive: !user.isActive, version: user.version }),
        'Đã cập nhật trạng thái và thu hồi phiên cũ.',
      );
  }
  openRole(role: RoleRow) {
    this.roleEditing.set(role);
    this.permissionDraft.set([...role.permissions]);
  }
  toggle(permission: string, checked: boolean) {
    this.permissionDraft.update((p) =>
      checked ? [...p, permission] : p.filter((x) => x !== permission),
    );
  }
  permissions() {
    return (
      this.roles()
        .find((r) => r.code === 'admin')
        ?.permissions.filter(
          (p) =>
            !['roles.manage', 'permissions.manage', 'users.assign_role', 'users.delete'].includes(
              p,
            ),
        ) ?? []
    );
  }
  async saveRole() {
    const role = this.roleEditing();
    if (!role) return;
    await this.perform(
      () => this.api.permissions(role.code, this.permissionDraft()),
      'Đã cập nhật quyền vai trò. Các phiên dùng quyền mới ở yêu cầu tiếp theo.',
    );
  }
}
