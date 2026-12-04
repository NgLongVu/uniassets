import { Component, OnChanges, SimpleChanges, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PanelState } from '../../shared/side-panel';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { errorMessage } from '../users/users.api';
import { OperationsApi, Ticket } from './operations.api';

@Component({
  selector: 'app-repair-asset-state',
  imports: [ReactiveFormsModule],
  template: `
    @if (canUpdate()) {
      <section class="panel" aria-label="Cập nhật tình trạng thiết bị">
        <h3>Cập nhật tình trạng thiết bị</h3>
        <p>Đây là tình trạng của thiết bị, được lưu cùng lịch sử phiếu sửa chữa.</p>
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
              form.controls.status.value === currentStatus()
            "
          >
            Lưu tình trạng thiết bị
          </button>
        </form>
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
    this.form.reset({ status: this.currentStatus(), reason: '' });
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
      !!ticket.assetId &&
      !!ticket.assetVersion &&
      (!ticket.requiresHandover || !!ticket.sentAt) &&
      ['received', 'progress', 'waiting'].includes(ticket.status) &&
      this.can('repairs.update', ticket.unitId) &&
      (ticket.technicianId === this.auth.actor()?.userId ||
        this.can('repairs.assign', ticket.unitId))
    );
  }
  async save() {
    if (
      !this.canUpdate() ||
      this.busy() ||
      this.saving() ||
      this.form.invalid ||
      this.form.controls.status.value === this.currentStatus()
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
