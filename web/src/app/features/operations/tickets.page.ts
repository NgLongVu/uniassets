import { Pagination, PageSelection, loadPage } from '../../shared/pagination';
import { LookupOption } from '../../shared/lookup.api';
import { LookupSelect } from '../../shared/lookup-select';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FieldFeedback } from '../../shared/field-feedback';
import { SidePanel, PanelState } from '../../shared/side-panel';
import { StatusBadge } from '../../shared/status-badge';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { OperationState } from '../../shared/operation-state';
import { Page } from '../users/users.api';
import { emptyVersion, OperationPage, Ticket } from './operations.api';
import { RepairAssetState } from './repair-asset-state';
import { WorkflowReviewPanel, reviewApproved, reviewLabel } from './workflow-review';
import { buildRepairDocumentHtml, openLegalDocumentPreview } from '../../shared/legal-document';

@Component({
  selector: 'app-tickets-page',
  imports: [
    WorkflowReviewPanel,
    RepairAssetState,
    Pagination,
    LookupSelect,
    FieldFeedback,
    SidePanel,
    StatusBadge,
    OperationState,
    ReactiveFormsModule,
    CurrencyPipe,
    DatePipe,
  ],
  templateUrl: './tickets.page.html',
})
export class TicketsPage extends OperationPage implements OnInit {
  readonly reviewApproved = reviewApproved;
  readonly reviewLabel = reviewLabel;
  readonly assetStateDirty = signal(false);
  canClaim(row: Ticket) {
    if (!reviewApproved(row)) return false;
    return row.status === 'new' && !!row.verifiedAt && !row.technicianId && this.can('repairs.update', row.unitId) &&
      (this.can('repairs.assign', row.unitId) || !!this.auth.actor()?.recordScopes?.some(grant =>
        grant.mode === 'assigned' && grant.scope.permission === 'repairs.update' &&
        (grant.scope.allUnits || grant.scope.unitIds.includes(row.unitId))));
  }
  async claim(row: Ticket) {
    await this.perform(async () => {
      await this.api.post('tickets/' + row.id + '/claim', { version: row.version });
      this.editing.set(false);
    }, 'Đã tiếp nhận công việc. Mở Xem / xử lý để bắt đầu sửa chữa.');
  }
  private readonly panels = inject(PanelState);
  private readonly destroyRef = inject(DestroyRef);
  readonly rows = signal<Ticket[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly editing = signal(false);
  readonly selected = signal<Ticket | null>(null);
  readonly technicians = signal<{ id: string; fullName: string; email: string }[]>([]);
  readonly form = new FormGroup({
    assetId: new FormControl('', { nonNullable: true }),
    roomId: new FormControl('', { nonNullable: true }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(5)],
    }),
  });
  readonly technician = new FormControl('', { nonNullable: true, validators: Validators.required });
  readonly verifyReason = new FormControl('', { nonNullable: true });
  readonly progress = new FormGroup({
    status: new FormControl('progress', { nonNullable: true, validators: Validators.required }),
    result: new FormControl('', { nonNullable: true }),
    cost: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0)],
    }),
  });
  constructor() {
    super();
    this.progress.controls.status.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.validateResult());
  }
  validateResult() {
    const required =
      ['waiting', 'done', 'rejected'].includes(this.progress.controls.status.value) ||
      this.selected()?.status === 'waiting';
    this.progress.controls.result.setValidators(
      required
        ? [
            (control) =>
              String(control.value ?? '').trim().length >= 3
                ? null
                : { minlength: { requiredLength: 3 } },
          ]
        : [],
    );
    this.progress.controls.result.updateValueAndValidity({ emitEvent: false });
  }
  canEdit(row: Ticket) {
    return (
      row.status === 'new' &&
      this.canRecord('tickets.update', row.unitId, row.creatorId, row.technicianId)
    );
  }
  async ngOnInit() {
    await this.load();
  }
  async load() {
    await this.fetch(async () => {
      await this.references();
      const data = await loadPage(
        (page, pageSize) => this.api.get<Page<Ticket>>('tickets', { page, pageSize }),
        this.page(),
        this.pageSize(),
      );
      this.page.set(data.page);
      this.rows.set(data.items);
      this.total.set(data.total);
    });
  }
  async paginate(selection: PageSelection) {
    this.page.set(selection.page);
    this.pageSize.set(selection.pageSize);
    await this.load();
  }
  async edit(row: Ticket | null) {
    this.assetStateDirty.set(false);
    this.selected.set(row);
    this.form.reset({
      assetId: row?.assetId ?? '',
      roomId: row?.roomId ?? '',
      description: row?.description ?? '',
    });
    this.progress.reset({
      status: this.transitions().includes('done') ? 'done' : (this.transitions()[0] ?? ''),
      result: row?.result ?? '',
      cost: row?.cost ?? 0,
    });
    this.validateResult();
    this.technician.reset(row?.technicianId ?? '');
    this.technicians.set([]);
    this.editing.set(true);
    if (row && this.can('repairs.assign', row.unitId))
      await this.fetch(async () =>
        this.technicians.set(await this.api.get('technicians', { unitId: row.unitId })),
      );
  }
  assetChosen(asset: LookupOption | null) {
    this.form.controls.roomId.setValue(asset?.roomId ?? '');
  }
  async save() {
    if (this.form.invalid) return;
    if (
      !(await this.panels.mayLeave(
        this.progress.dirty || this.technician.dirty || this.assetStateDirty(),
        'Lưu nội dung yêu cầu sẽ bỏ thay đổi chưa lưu ở phần Phân công, Tiến độ và Tình trạng thiết bị. Tiếp tục?',
      ))
    )
      return;
    const row = this.selected();
    const v = this.form.getRawValue();
    await this.perform(async () => {
      const input = {
        ...v,
        assetId: v.assetId || null,
        roomId: v.roomId || null,
        version: row?.version ?? emptyVersion,
      };
      if (row) await this.api.put('tickets/' + row.id, input);
      else await this.api.post('tickets', input);
      this.editing.set(false);
    }, 'Đã lưu yêu cầu sửa chữa.');
  }
  // Đơn vị sử dụng xác nhận hoặc từ chối báo hỏng của giảng viên.
  async verify(approve: boolean) {
    const row = this.selected();
    if (!row) return;
    await this.perform(async () => {
      await this.api.post('tickets/' + row.id + '/verify', {
        approve,
        reason: approve ? null : this.verifyReason.value.trim(),
        version: row.version,
      });
      this.verifyReason.reset();
      this.editing.set(false);
    }, approve ? 'Đã xác nhận báo hỏng, chờ Phòng Quản trị phân công.' : 'Đã từ chối báo hỏng.');
  }
  async assign() {
    const row = this.selected();
    if (!row || this.technician.invalid) return;
    if (
      !(await this.panels.mayLeave(
        this.form.dirty || this.progress.dirty || this.assetStateDirty(),
        'Phân công sẽ bỏ thay đổi chưa lưu ở nội dung yêu cầu, Tiến độ và Tình trạng thiết bị. Tiếp tục?',
      ))
    )
      return;
    await this.perform(async () => {
      await this.api.post('tickets/' + row.id + '/assign', {
        technicianId: this.technician.value,
        version: row.version,
      });
      this.editing.set(false);
    }, 'Đã phân công kỹ thuật viên.');
  }
  transitions() {
    const row = this.selected();
    if (!row) return [];
    if (!reviewApproved(row)) return [];
    const states: string[] = [];
    if (
      this.can('repairs.update', row.unitId) &&
      (row.technicianId === this.auth.actor()?.userId || this.can('repairs.assign', row.unitId))
    ) {
      if (row.status === 'received' && (!row.requiresHandover || row.sentAt)) states.push('progress');
      if (row.status === 'progress') states.push('waiting');
      if (row.status === 'waiting') states.push('progress');
    }
    if (this.can('repairs.confirm', row.unitId)) {
      if (row.status === 'waiting' && !row.requiresHandover) states.push('done');
      if (['new', 'received'].includes(row.status) && !row.sentAt) states.push('rejected');
    }
    return states;
  }
  canReceiveReturn(row: Ticket) {
    return this.can('repairs.confirm', row.unitId) && !!row.sentById &&
      row.sentById === this.auth.actor()?.userId;
  }
  async uploadHandover(stage: 'dispatch' | 'return', file: File | undefined) {
    const row = this.selected();
    if (!row || !file) return;
    if (stage === 'return' && !this.canReceiveReturn(row)) {
      this.error.set('Chỉ đúng tài khoản đã giao thiết bị đi sửa được xác nhận nhận lại thiết bị.');
      return;
    }
    if (!(await this.panels.mayLeave(this.form.dirty || this.progress.dirty || this.technician.dirty || this.assetStateDirty(),
      'Lưu biên bản sẽ đóng phiếu và bỏ các thay đổi chưa lưu. Tiếp tục?'))) return;
    const input = new FormData();
    input.append('file', file);
    input.append('version', row.version);
    await this.perform(async () => {
      await this.api.post('tickets/' + row.id + '/handover/' + stage, input);
      this.editing.set(false);
    }, stage === 'dispatch' ? 'Đã ghi nhận giao thiết bị đi sửa.' : 'Đã xác nhận trả thiết bị.');
  }
  printHandoverTemplate(row: Ticket, stage: 'dispatch' | 'return') {
    const html = buildRepairDocumentHtml({
      ...row,
      unitName: row.unitName || this.unitName(row.unitId),
      sentByName: row.sentByName || (stage === 'dispatch' && this.can('repairs.assign', row.unitId)
        ? this.auth.actor()?.fullName : null),
    }, stage);
    openLegalDocumentPreview(
      html,
      stage === 'dispatch' ? 'Biên bản bàn giao thiết bị đi sửa chữa' : 'Biên bản nghiệm thu, bàn giao lại thiết bị',
    );
  }
  async downloadHandover(row: Ticket, stage: 'dispatch' | 'return') {
    await this.perform(() => this.api.download('tickets/' + row.id + '/handover/' + stage, `${row.id}-${stage}.pdf`), 'Đã tải biên bản.');
  }
  async saveProgress() {
    const row = this.selected();
    if (
      !row ||
      this.progress.invalid ||
      !this.transitions().includes(this.progress.controls.status.value)
    )
      return;
    if (
      !(await this.panels.mayLeave(
        this.form.dirty || this.technician.dirty || this.assetStateDirty(),
        'Lưu xử lý sẽ bỏ thay đổi chưa lưu ở nội dung yêu cầu, phần Phân công và Tình trạng thiết bị. Tiếp tục?',
      ))
    )
      return;
    await this.perform(async () => {
      await this.api.post('tickets/' + row.id + '/progress', {
        ...this.progress.getRawValue(),
        version: row.version,
      });
      this.editing.set(false);
    }, 'Đã cập nhật xử lý sửa chữa.');
  }
  remove(row: Ticket) {
    this.confirmation.set({
      message: 'Xóa yêu cầu chưa tiếp nhận này?',
      run: () =>
        this.perform(() => this.api.delete('tickets/' + row.id, row.version), 'Đã xóa yêu cầu.'),
    });
  }
}
