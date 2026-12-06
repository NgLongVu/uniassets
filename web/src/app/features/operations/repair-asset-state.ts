import { Component, OnChanges, SimpleChanges, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PanelState } from '../../shared/side-panel';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage } from '../users/users.api';
import { OperationsApi, Ticket } from './operations.api';
import { reviewApproved } from './workflow-review';

@Component({
  selector: 'app-repair-asset-state',
  imports: [ReactiveFormsModule],
  template: `
    @if (canUpdate()) {
      <section class="panel" aria-label="Cập nhật tình trạng thiết bị">
        <h3>Cập nhật tình trạng thiết bị</h3>
        <p>Cập nhật tình trạng, lý do và chi phí trong cùng một lần lưu. Thông tin được lưu cùng lịch sử phiếu sửa chữa.</p>
        @if (error()) {
          <p class="error-panel" role="alert">{{ error() }}</p>
        }
        <form class="form-grid" [formGroup]="form" (ngSubmit)="save()">
          <label
            >Tình trạng thiết bị<select aria-label="Tình trạng thiết bị" formControlName="status">
              <option value="good">Hoạt động tốt</option>
              <option value="broken">Hỏng</option>
              <option value="repair">Đang sửa chữa</option>
              <option value="retired">Ngừng sử dụng</option>
            </select></label
          >
          <label
            >Lý do cập nhật tình trạng<textarea
              aria-label="Lý do cập nhật tình trạng"
              formControlName="reason"
              minlength="5"
              maxlength="2000"
            ></textarea>
          </label>
          <label>Chi phí sửa chữa (VND)<input aria-label="Chi phí sửa chữa (VND)"
            formControlName="cost" type="number" min="0" max="9999999999999999.99" step="0.01" /></label>
          <p>
            {{ ticket().requiresHandover
              ? 'Chọn Hoạt động tốt hoặc Ngừng sử dụng để chuyển phiếu sang Chờ trả.'
              : 'Chọn Hoạt động tốt hoặc Ngừng sử dụng để kết thúc phiếu.' }}
          </p>
          <button
            [disabled]="
              busy() ||
              saving() ||
              form.invalid ||
              !hasChanges()
            "
          >
            Lưu tình trạng, lý do và chi phí
          </button>
        </form>
      </section>
    } @else if (awaitingHandover()) {
      <section class="panel" aria-label="Cập nhật tình trạng thiết bị">
        <h3>Cập nhật tình trạng thiết bị</h3>
        <p>Chưa bàn giao thiết bị đi sửa nên chưa thể cập nhật tình trạng, lý do và chi phí.
          Admin hoặc cán bộ quản lý cần tải biên bản PDF đã ký và bấm Xác nhận giao đi sửa ở mục Biên bản giao nhận sửa chữa bên dưới.
          Sau đó kỹ thuật viên được phân công hoặc admin có thể cập nhật tại đây.</p>
      </section>
    }
  `,
})
export class RepairAssetState implements OnChanges {
  readonly ticket = input.required<Ticket>();
  readonly busy = input(false);
  readonly otherDirty = input(false);
  readonly saved = output<void>();
  readonly dirtyChanged = output<boolean>();
  readonly busyChanged = output<boolean>();
  private readonly auth = inject(AuthService);
  private readonly api = inject(OperationsApi);
  private readonly panels = inject(PanelState);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly form = new FormGroup({
    status: new FormControl('repair', { nonNullable: true }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        (control) => (String(control.value ?? '').trim().length >= 5 ? null : { minlength: true }),
        Validators.maxLength(2000),
      ],
    }),
    cost: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(9999999999999999.99),
        (control) => Number.isFinite(control.value) && Math.abs(control.value * 100 - Math.round(control.value * 100)) < 0.000001 ? null : { precision: true }],
    }),
  });
  constructor() {
    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.dirtyChanged.emit(this.form.dirty));
  }
  currentStatus() {
    const ticket = this.ticket();
    return ticket.status === 'waiting' && ticket.repairOutcome
      ? ticket.repairOutcome
      : (ticket.assetStatus ?? 'repair');
  }
  ngOnChanges(changes: SimpleChanges) {
    if (!changes['ticket']) return;
    this.form.reset({ status: this.currentStatus(), reason: '', cost: this.ticket().cost });
    this.dirtyChanged.emit(false);
    this.error.set('');
  }
  private can(permission: string, unit: string) {
    return (
      this.auth
        .actor()
        ?.permissions.some(
          (p) => p.permission === permission && (p.allUnits || p.unitIds.includes(unit)),
        ) ?? false
    );
  }
  canUpdate() {
    const ticket = this.ticket();
    return (
      reviewApproved(ticket) &&
      !!ticket.assetId &&
      !!ticket.assetVersion &&
      (!ticket.requiresHandover || !!ticket.sentAt) &&
      ['received', 'progress', 'waiting'].includes(ticket.status) &&
      this.can('repairs.update', ticket.unitId) &&
      (ticket.technicianId === this.auth.actor()?.userId ||
        this.can('repairs.assign', ticket.unitId))
    );
  }
  awaitingHandover() {
    const ticket = this.ticket();
    return !!ticket.assetId && !!ticket.requiresHandover && !ticket.sentAt && ticket.status === 'received' &&
      this.can('repairs.update', ticket.unitId) &&
      (ticket.technicianId === this.auth.actor()?.userId || this.can('repairs.assign', ticket.unitId));
  }
  hasChanges() {
    return this.form.controls.status.value !== this.currentStatus() ||
      this.form.controls.cost.value !== this.ticket().cost ||
      (this.form.controls.reason.dirty && this.form.controls.reason.value.trim() !== this.ticket().result);
  }
  async save() {
    if (
      !this.canUpdate() ||
      this.busy() ||
      this.saving() ||
      this.form.invalid ||
      !this.hasChanges()
    )
      return;
    if (
      !(await this.panels.mayLeave(
        this.otherDirty(),
        'Lưu tình trạng thiết bị sẽ bỏ các thay đổi chưa lưu ở tiến độ, phân công hoặc nội dung phiếu. Tiếp tục?',
      ))
    )
      return;
    this.saving.set(true);
    this.busyChanged.emit(true);
    this.error.set('');
    try {
      const ticket = this.ticket();
      await this.api.post('tickets/' + ticket.id + '/asset-status', {
        ...this.form.getRawValue(),
        ticketVersion: ticket.version,
        assetVersion: ticket.assetVersion,
      });
      this.form.markAsPristine();
      this.dirtyChanged.emit(false);
      this.saved.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.saving.set(false);
      this.busyChanged.emit(false);
    }
  }
}
