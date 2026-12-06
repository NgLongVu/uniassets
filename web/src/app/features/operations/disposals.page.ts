import { Component, OnInit, signal } from '@angular/core';
import { WorkflowReview, WorkflowReviewPanel, reviewApproved, reviewLabel } from './workflow-review';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { OperationPage } from './operations.api';
import { Page } from '../users/users.api';
import { LookupSelect } from '../../shared/lookup-select';
import { LookupOption } from '../../shared/lookup.api';
import { SidePanel } from '../../shared/side-panel';
import { OperationState } from '../../shared/operation-state';
import { Pagination, PageSelection, loadPage } from '../../shared/pagination';
import { buildDisposalDocumentHtml, openLegalDocumentPreview } from '../../shared/legal-document';

interface Disposal {
  review?: WorkflowReview | null;
  id: string;
  version: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  unitId: string;
  reason: string;
  status: string;
  decisionNumber: string;
  contractNumber: string | null;
  inspectionResult: string | null;
  inspectedStatus: string | null;
  inspectedAt: string | null;
  proceeds: number;
  requestedByName: string;
  processedByName: string | null;
  createdAt: string;
  processedAt: string | null;
  assetCategory?: string | null;
  assetPrice?: number;
}
@Component({
  selector: 'app-disposals-page',
  imports: [WorkflowReviewPanel, CurrencyPipe, DatePipe, ReactiveFormsModule, LookupSelect, SidePanel, OperationState, Pagination],
  templateUrl: './disposals.page.html',
})
export class DisposalsPage extends OperationPage implements OnInit {
  readonly reviewApproved = reviewApproved;
  readonly reviewLabel = reviewLabel;
  readonly rows = signal<Disposal[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly creating = signal(false);
  readonly selected = signal<Disposal | null>(null);
  readonly chosen = signal<LookupOption | null>(null);
  readonly form = new FormGroup({
    assetId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    inspectionResult: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(5), Validators.maxLength(2000)] }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(5), Validators.maxLength(2000)],
    }),
  });
  readonly completion = new FormGroup({
    contractNumber: new FormControl('', { nonNullable: true, validators: Validators.maxLength(100) }),
    decisionNumber: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2), Validators.maxLength(100)],
    }),
    proceeds: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0)],
    }),
  });
  ngOnInit() {
    void this.load();
  }
  async load() {
    await this.fetch(async () => {
      await this.references();
      const data = await loadPage(
        (page, pageSize) => this.api.get<Page<Disposal>>('disposals', { page, pageSize }),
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
  printDocument(row: Disposal) {
    const html = buildDisposalDocumentHtml({ ...row, unitName: this.unitName(row.unitId) });
    openLegalDocumentPreview(html, 'Biên bản thanh lý tài sản');
  }
  openCreate() {
    this.form.reset();
    this.chosen.set(null);
    this.creating.set(true);
  }
  openCompletion(row: Disposal) {
    this.completion.reset({ decisionNumber: '', contractNumber: '', proceeds: 0 });
    this.selected.set(row);
  }
  async create() {
    if (
      this.form.invalid ||
      !this.chosen()?.version ||
      this.form.controls.assetId.value !== this.chosen()?.id
    )
      return;
    await this.perform(async () => {
      await this.api.post('disposals', {
        ...this.form.getRawValue(),
        assetVersion: this.chosen()!.version,
      });
      this.creating.set(false);
      this.page.set(1);
    }, 'Đã lập đề nghị thanh lý. Tài sản chưa bị thanh lý cho đến khi xác nhận.');
  }
  complete() {
    const row = this.selected();
    if (!row || this.completion.invalid) return;
    const values = this.completion.getRawValue();
    this.confirmation.set({
      message:
        'Xác nhận thanh lý ' +
        row.assetCode +
        '? Thiết bị sẽ ngừng lưu hành và được gỡ khỏi phòng; hồ sơ và lịch sử vẫn được giữ.',
      run: () =>
        this.perform(async () => {
          await this.api.post('disposals/' + row.id + '/complete', {
            ...values,
            version: row.version,
          });
          this.selected.set(null);
        }, 'Đã xác nhận thanh lý và cập nhật thiết bị.'),
    });
  }
  cancel(row: Disposal) {
    this.confirmation.set({
      message: 'Hủy đề nghị thanh lý ' + row.assetCode + '?',
      run: () =>
        this.perform(
          () => this.api.post('disposals/' + row.id + '/cancel', { version: row.version }),
          'Đã hủy đề nghị thanh lý.',
        ),
    });
  }
  label(status: string) {
    return (
      (
        { pending: 'Chờ xác nhận', completed: 'Đã thanh lý', cancelled: 'Đã hủy' } as Record<
          string,
          string
        >
      )[status] ?? status
    );
  }
}
