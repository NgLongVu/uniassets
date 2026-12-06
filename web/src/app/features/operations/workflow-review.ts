import { Component, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { PanelState } from '../../shared/side-panel';
import { errorMessage } from '../users/users.api';
import { OperationsApi } from './operations.api';

export interface WorkflowReview {
  stage: string;
  facultyUnitId?: string | null;
  facultyName?: string | null;
  facultyAt?: string | null;
  schoolName?: string | null;
  schoolAt?: string | null;
  returnReason?: string | null;
}
export function reviewApproved(row: { review?: WorkflowReview | null }) {
  return row.review?.stage === 'approved' || row.review?.stage === 'legacy';
}
export function reviewLabel(review?: WorkflowReview | null) {
  return ({ faculty_pending: 'Chờ khoa duyệt', school_pending: 'Chờ cấp trường phê duyệt',
    approved: 'Đã được phép thực hiện', legacy: 'Hồ sơ xử lý từ phiên bản trước', returned: 'Đã trả lại — cần chỉnh sửa' } as Record<string, string>)[review?.stage ?? ''] ?? 'Chưa có thông tin xét duyệt';
}
@Component({
  selector: 'app-workflow-review',
  imports: [ReactiveFormsModule, DatePipe],
  template: `
    <section class="panel" aria-label="Xét duyệt theo phân cấp">
      <h3>{{ label() }}</h3>
      @if (row().review?.facultyName) {
        <p>Khoa duyệt: {{ row().review?.facultyName }} · {{ row().review?.facultyAt | date:'dd/MM/yyyy HH:mm' }}</p>
      }
      @if (row().review?.schoolName) {
        <p>Cấp trường duyệt: {{ row().review?.schoolName }} · {{ row().review?.schoolAt | date:'dd/MM/yyyy HH:mm' }}</p>
      }
      @if (row().review?.returnReason) { <p>Lý do trả lại: {{ row().review?.returnReason }}</p> }
      @if (error()) { <p class="error-panel" role="alert">{{ error() }}</p> }
      @if (canReview()) {
        <div class="row-actions">
          <button type="button" [disabled]="busy() || saving()" (click)="review(true)">{{ row().review?.stage === 'faculty_pending' ? 'Duyệt chuyển cấp trường' : 'Phê duyệt cho phép thực hiện' }}</button>
        </div>
        <label>Lý do trả lại<textarea aria-label="Lý do trả lại" [formControl]="reason" maxlength="2000"></textarea></label>
        <button type="button" [disabled]="busy() || saving() || reason.value.trim().length < 5" (click)="review(false)">Trả lại yêu cầu</button>
      }
      @if (canResubmit()) {
        <label>{{ kind() === 'inventories' ? 'Tên đợt kiểm kê sau chỉnh sửa' : kind() === 'tickets' ? 'Mô tả sự cố sau chỉnh sửa' : 'Lý do thanh lý sau chỉnh sửa' }}
          <textarea aria-label="Nội dung chỉnh sửa để gửi lại" [formControl]="revision" [maxlength]="kind() === 'inventories' ? 200 : 2000"></textarea>
        </label>
        <button type="button" [disabled]="busy() || saving() || revision.value.trim().length < 5" (click)="resubmit()">Lưu chỉnh sửa và gửi duyệt lại</button>
      }
    </section>
  `,
})
export class WorkflowReviewPanel {
  readonly row = input.required<{ id: string; version: string; unitId: string; review?: WorkflowReview | null; verifiedAt?: string | null; creatorId?: string }>();
  readonly kind = input.required<'disposals' | 'inventories' | 'tickets'>();
  readonly busy = input(false);
  readonly otherDirty = input(false);
  readonly changed = output<void>();
  readonly saving = signal(false);
  readonly error = signal('');
  readonly reason = new FormControl('', { nonNullable: true });
  readonly revision = new FormControl('', { nonNullable: true });
  private readonly auth = inject(AuthService);
  private readonly api = inject(OperationsApi);
  private readonly panels = inject(PanelState);
  label() { return this.kind() === 'tickets' && !this.row().verifiedAt ? 'Chờ bộ môn xác nhận báo hỏng' : reviewLabel(this.row().review); }
  canReview() {
    const row = this.row(), review = row.review;
    if (!review || this.kind() === 'tickets' && !row.verifiedAt) return false;
    const prefix = this.kind() === 'tickets' ? 'repairs' : this.kind();
    const faculty = review.stage === 'faculty_pending';
    if (!faculty && review.stage !== 'school_pending') return false;
    const permission = prefix + (faculty ? '.reviewfaculty' : '.reviewschool');
    const unit = faculty ? review.facultyUnitId ?? row.unitId : row.unitId;
    return !!this.auth.actor()?.permissions.some(p => p.permission === permission && (p.allUnits || p.unitIds.includes(unit)));
  }
  canResubmit() {
    const row = this.row();
    if (row.review?.stage !== 'returned') return false;
    const actor = this.auth.actor();
    return !!actor?.permissions.some(p => p.permission === this.kind() + '.create' && (p.allUnits || p.unitIds.includes(row.unitId))) &&
      (this.kind() !== 'tickets' || row.creatorId === actor.userId || actor.roles.some(r => ['admin', 'manager', 'department'].includes(r.roleCode)));
  }
  async review(approve: boolean) {
    if (!this.canReview() || !approve && this.reason.value.trim().length < 5) return;
    await this.submit('review', { approve, reason: approve ? null : this.reason.value.trim() });
  }
  async resubmit() {
    if (!this.canResubmit() || this.revision.value.trim().length < 5) return;
    await this.submit('resubmit', { revision: this.revision.value.trim() });
  }
  private async submit(action: string, input: object) {
    if (this.busy() || this.saving()) return;
    if (!await this.panels.mayLeave(this.otherDirty(), 'Thao tác xét duyệt sẽ tải lại hồ sơ và bỏ thay đổi chưa lưu. Tiếp tục?')) return;
    this.saving.set(true); this.error.set('');
    try {
      await this.api.post('workflows/' + this.kind() + '/' + this.row().id + '/' + action, { ...input, version: this.row().version });
      this.reason.reset(); this.revision.reset(); this.changed.emit();
    } catch (error) { this.error.set(errorMessage(error)); }
    finally { this.saving.set(false); }
  }
}
