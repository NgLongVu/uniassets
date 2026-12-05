import { Pagination, PageSelection, validPageSize, loadPage } from '../../shared/pagination';
import { LookupSelect } from '../../shared/lookup-select';
import { FieldFeedback } from '../../shared/field-feedback';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SidePanel, PanelState } from '../../shared/side-panel';
import { StatusBadge } from '../../shared/status-badge';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { OperationState } from '../../shared/operation-state';
import { errorMessage, Page } from '../users/users.api';
import { Asset, emptyVersion, History, OperationPage, Ticket, Transfer } from './operations.api';
import { unitOptionGroups, unitPath, unitTypeLabel } from './unit-options';

// Phòng Quản trị cơ sở vật chất: nơi tiếp nhận tài sản mua mới trước khi bàn giao xuống đơn vị.
const CENTRAL_INTAKE_UNIT = 'P_QUANTRI';

@Component({
  selector: 'app-assets-page',
  imports: [
    Pagination,
    RouterLink,
    LookupSelect,
    FieldFeedback,
    SidePanel,
    StatusBadge,
    OperationState,
    ReactiveFormsModule,
    CurrencyPipe,
    DatePipe,
  ],
  templateUrl: './assets.page.html',
})
export class AssetsPage extends OperationPage implements OnInit {
  readonly unitGroups = computed(() => unitOptionGroups(this.units()));
  readonly createUnitGroups = computed(() => unitOptionGroups(this.units(), unit =>
    this.can('assets.create', unit.id) || unit.id === this.selected()?.unitId));
  unitPath(id: string) { return unitPath(this.units(), id); }
  unitType(id: string) { return unitTypeLabel(this.units().find(unit => unit.id === id)?.type ?? ''); }
  readonly rows = signal<Asset[]>([]);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly total = signal(0);
  readonly editing = signal(false);
  readonly selected = signal<Asset | null>(null);
  readonly history = signal<History[]>([]);
  readonly showHistory = signal(false);
  readonly filter = new FormGroup({
    search: new FormControl('', { nonNullable: true }),
    unitId: new FormControl('', { nonNullable: true }),
    status: new FormControl('', { nonNullable: true }),
    roomId: new FormControl('', { nonNullable: true }),
  });
  readonly form = new FormGroup({
    kind: new FormControl('equipment', { nonNullable: true }),
    code: new FormControl('', { nonNullable: true, validators: Validators.required }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    category: new FormControl('', { nonNullable: true, validators: Validators.required }),
    unitId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    price: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0)],
    }),
    bought: new FormControl('', { nonNullable: true }),
    receivedOn: new FormControl('', { nonNullable: true }),
    serialNumber: new FormControl('', { nonNullable: true, validators: Validators.maxLength(150) }),
    receiptReference: new FormControl('', { nonNullable: true, validators: Validators.maxLength(200) }),
    warranty: new FormControl('', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true }),
  });
  readonly state = new FormGroup({
    status: new FormControl('broken', { nonNullable: true }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3)],
    }),
  });
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly panels = inject(PanelState);
  private appliedFilter = { search: '', unitId: '', status: '', roomId: '' };
  private request = 0;
  private relatedRequest = 0;
  readonly tab = signal('info');
  readonly relatedLoading = signal(false);
  readonly relatedError = signal('');
  readonly transfers = signal<Transfer[]>([]);
  readonly tickets = signal<Ticket[]>([]);
  ngOnInit() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.filter.reset({
        search: params.get('search') ?? '',
        unitId: params.get('unitId') ?? '',
        status: params.get('status') ?? '',
        roomId: params.get('roomId') ?? '',
      });
      this.appliedFilter = this.filter.getRawValue();
      this.pageSize.set(validPageSize(params.get('pageSize')));
      const page = Number(params.get('page'));
      this.page.set(Number.isSafeInteger(page) && page > 0 ? page : 1);
      void this.load();
    });
  }
  async load() {
    const request = ++this.request;
    this.loading.set(true);
    this.failedLoad.set(false);
    this.error.set('');
    const filter: Record<string, string> = Object.fromEntries(
      Object.entries(this.appliedFilter).filter(([, v]) => v),
    );
    if (filter['unitId']) filter['includeDescendants'] = 'true';
    const page = this.page();
    try {
      await this.references();
      const data = await loadPage(
        (requestedPage, pageSize) =>
          this.api.get<Page<Asset>>('assets', { ...filter, page: requestedPage, pageSize }),
        page,
        this.pageSize(),
      );
      if (request !== this.request) return;
      this.page.set(data.page);
      if (data.page !== page)
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { page: data.page > 1 ? data.page : null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      this.rows.set(data.items);
      this.total.set(data.total);
    } catch (e) {
      if (request === this.request) {
        this.failedLoad.set(true);
        this.error.set(errorMessage(e));
      }
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  async apply(page = 1, filter = this.filter.getRawValue()) {
    const queryParams = {
      ...Object.fromEntries(Object.entries(filter).filter(([, v]) => v)),
      page: page > 1 ? page : null,
      ...(this.pageSize() !== 20 ? { pageSize: this.pageSize() } : {}),
    };
    const changed = await this.router.navigate([], { relativeTo: this.route, queryParams });
    if (!changed) await this.load();
  }
  async find() {
    await this.apply();
  }
  async paginate(selection: PageSelection) {
    this.pageSize.set(selection.pageSize);
    await this.apply(selection.page, this.appliedFilter);
  }
  async clearFilters() {
    this.filter.reset({ search: '', unitId: '', roomId: '', status: '' });
    await this.apply();
  }
  async inspect(row: Asset) {
    this.edit(row);
    this.tab.set('info');
  }
  async downloadRepairDocument(row: Ticket, stage: 'dispatch' | 'return') {
    await this.fetch(() => this.api.download('tickets/' + row.id + '/handover/' + stage, `${row.id}-${stage}.pdf`));
  }

  async selectTab(tab: string) {
    if (this.tab() === tab) return;
    if (this.tab() === 'edit' && !(await this.panels.mayLeave(this.form.dirty || this.state.dirty)))
      return;
    if (this.tab() === 'edit' && (this.form.dirty || this.state.dirty)) this.edit(this.selected());
    this.relatedRequest++;
    this.relatedLoading.set(false);
    this.relatedError.set('');
    this.tab.set(tab);
    const row = this.selected();
    if (!row || ['info', 'edit'].includes(tab)) return;
    const request = ++this.relatedRequest;
    this.relatedLoading.set(true);
    this.relatedError.set('');
    try {
      if (tab === 'history') {
        const history = await this.api.get<History[]>('assets/' + row.id + '/history');
        if (request === this.relatedRequest) this.history.set(history);
      } else if (tab === 'transfers') {
        const rows = await this.api.all<Transfer>('transfers', { assetId: row.id });
        if (request === this.relatedRequest)
          this.transfers.set(rows.filter((x) => x.assetId === row.id));
      } else if (tab === 'tickets') {
        const rows = await this.api.all<Ticket>('tickets', { assetId: row.id });
        if (request === this.relatedRequest)
          this.tickets.set(rows.filter((x) => x.assetId === row.id));
      }
    } catch (e) {
      if (request === this.relatedRequest) this.relatedError.set(errorMessage(e));
    } finally {
      if (request === this.relatedRequest) this.relatedLoading.set(false);
    }
  }
  actionLabel(action: string) {
    return (
      (
        {
          create: 'Tạo hồ sơ tài sản',
          update: 'Cập nhật thông tin',
          status: 'Đổi tình trạng',
          delete: 'Xóa tài sản',
          transfer: 'Xác nhận bàn giao',
          correct_transfer: 'Điều chỉnh bàn giao',
          simulation_profile: 'Bổ sung hồ sơ vận hành mô phỏng',
          import_source_unverified: 'Nhập hồ sơ nguồn để đối chiếu',
          repair_new: 'Ghi nhận báo hỏng',
          repair_received: 'Tiếp nhận sửa chữa',
          repair_progress: 'Thực hiện sửa chữa',
          repair_waiting: 'Chờ nghiệm thu sửa chữa',
          repair_done: 'Hoàn tất sửa chữa',
          repair_rejected: 'Từ chối yêu cầu sửa chữa',
          condition_review: 'Rà soát tình trạng tài sản',
        } as Record<string, string>
      )[action] ?? 'Cập nhật hồ sơ'
    );
  }
  historyFields(detail: string) {
    try {
      const value = JSON.parse(detail) as Record<string, unknown>;
      const labels: Record<string, string> = {
        Code: 'Mã tài sản',
        Name: 'Tên',
        Price: 'Nguyên giá',
        Category: 'Loại',
        Bought: 'Ngày mua',
        Warranty: 'Bảo hành',
        Note: 'Ghi chú',
        previous: 'Trạng thái trước',
        Status: 'Trạng thái sau',
        reason: 'Lý do',
      };
      const fields = Object.entries(value)
        .filter(([key]) => labels[key])
        .filter(([, v]) => typeof v !== 'object' || v === null)
        .map(([key, v]) => ({
          label: labels[key],
          value: ['previous', 'Status'].includes(key)
            ? this.statusLabel(String(v))
            : String(v ?? '—'),
        }));
      for (const key of ['previous', 'next']) {
        const state = value[key];
        if (!state || typeof state !== 'object') continue;
        const record = state as Record<string, unknown>;
        const label = key === 'previous' ? 'Trước' : 'Sau';
        if (typeof record['Status'] === 'string')
          fields.push({
            label: label + ' · Tình trạng',
            value: this.statusLabel(record['Status']),
          });
        if (typeof record['UnitId'] === 'string')
          fields.push({ label: label + ' · Đơn vị', value: this.unitName(record['UnitId']) });
        if ('RoomId' in record)
          fields.push({
            label: label + ' · Phòng',
            value: this.roomName(record['RoomId'] as string | null),
          });
      }
      if (value['simulation'])
        fields.push({ label: 'Nguồn bổ sung', value: 'Dữ liệu vận hành mô phỏng để kiểm thử' });
      return fields;
    } catch {
      return [];
    }
  }
  edit(row: Asset | null) {
    this.selected.set(row);
    this.form.enable();
    // Tài sản mới mặc định nhập vào đơn vị quản lý tài sản của trường rồi mới bàn giao xuống;
    // người chỉ được tạo ở một đơn vị thì chọn sẵn đơn vị đó.
    const creatable = row ? [] : this.createUnitGroups().flatMap(group => group.options);
    const intakeUnit = creatable.find(unit => unit.id === CENTRAL_INTAKE_UNIT) ?? (creatable.length === 1 ? creatable[0] : null);
    this.form.reset({
      kind: row?.kind ?? 'equipment',
      code: row?.code ?? '',
      name: row?.name ?? '',
      category: row?.category ?? '',
      unitId: row?.unitId ?? intakeUnit?.id ?? '',
      price: row?.price ?? 0,
      bought: row?.bought ?? '',
      receivedOn: row?.receivedOn ?? '',
      serialNumber: row?.serialNumber ?? '',
      receiptReference: row?.receiptReference ?? '',
      warranty: row?.warranty ?? '',
      note: row?.note ?? '',
    });
    if (row) this.form.controls.unitId.disable();
    this.state.reset({ status: 'broken', reason: '' });
    this.editing.set(true);
    this.tab.set('edit');
    this.showHistory.set(false);
    this.relatedRequest++;
    this.relatedLoading.set(false);
    this.relatedError.set('');
  }
  async save() {
    if (this.form.invalid) return;
    if (
      !(await this.panels.mayLeave(
        this.state.dirty,
        'Lưu thông tin tài sản sẽ bỏ các thay đổi chưa lưu ở phần Đổi tình trạng. Tiếp tục?',
      ))
    )
      return;
    const row = this.selected();
    const v = this.form.getRawValue();
    await this.perform(async () => {
      const input = {
        ...v,
        bought: v.bought || null,
        receivedOn: v.receivedOn || null,
        warranty: v.warranty || null,
        roomId: row?.roomId ?? null,
        version: row?.version ?? emptyVersion,
      };
      if (row) await this.api.put('assets/' + row.id, input);
      else await this.api.post('assets', input);
      this.editing.set(false);
    }, 'Đã lưu tài sản.');
  }
  async changeStatus() {
    const row = this.selected();
    if (!row || this.state.invalid) return;
    if (
      !(await this.panels.mayLeave(
        this.form.dirty,
        'Lưu tình trạng sẽ bỏ các thay đổi chưa lưu ở phần Thông tin tài sản. Tiếp tục?',
      ))
    )
      return;
    await this.perform(async () => {
      await this.api.post('assets/' + row.id + '/status', {
        ...this.state.getRawValue(),
        version: row.version,
      });
      this.editing.set(false);
    }, 'Đã cập nhật tình trạng và lưu lịch sử.');
  }
  remove(row: Asset) {
    this.confirmation.set({
      message: 'Xóa ' + row.code + '? Tài sản có lịch sử hoặc liên kết không được xóa.',
      run: () =>
        this.perform(() => this.api.delete('assets/' + row.id, row.version), 'Đã xóa tài sản.'),
    });
  }
  async viewHistory(row: Asset) {
    this.edit(row);
    this.tab.set('info');
    await this.selectTab('history');
  }
}
