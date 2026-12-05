import { LookupSelect } from '../../shared/lookup-select';
import { FieldFeedback } from '../../shared/field-feedback';
import { Component, OnInit, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { OperationState } from '../../shared/operation-state';
import { OperationPage, Summary } from './operations.api';

@Component({
  selector: 'app-reports-page',
  imports: [LookupSelect, FieldFeedback, OperationState, ReactiveFormsModule, CurrencyPipe],
  template: `
    <h1>Báo cáo tài sản và sửa chữa</h1>
    <p class="page-description">
      Theo dõi tình trạng tài sản và chi phí sửa chữa theo đơn vị, phòng.
    </p>
    <h2>Tổng quan tài sản và sửa chữa</h2>
    <app-operation-state
      [loadFailed]="failedLoad()"
      (retry)="load()"
      [error]="error()"
      [notice]="notice()"
      [loading]="loading()"
    />
    <section class="panel">
      <form class="toolbar" [formGroup]="filter" (ngSubmit)="load()">
        <label
          >Đơn vị<select aria-label="Đơn vị" formControlName="unitId">
            <option value="">Tất cả trong phạm vi</option>
            @for (unit of units(); track unit.id) {
              <option [value]="unit.id">{{ unit.name }}</option>
            }
          </select></label
        ><app-lookup-select
          kind="rooms"
          [control]="filter.controls.roomId"
          [unitId]="filter.controls.unitId.value"
          [includeDescendants]="true"
          label="Phòng"
          emptyLabel="Tất cả"
        /><button [disabled]="busy() || loading()">Xem báo cáo</button>
        @if (auth.has('reports.export')) {
          <button type="button" (click)="export()" [disabled]="busy() || loading() || !summary()">
            Xuất Excel
          </button>
        }
      </form>
      <p class="muted">
        Bao gồm sự cố phòng không gắn tài sản. Chi phí dự kiến và chi phí đã xác nhận được tính
        riêng. Chọn khoa hoặc đơn vị cấp trên sẽ tổng hợp cả các đơn vị trực thuộc trong phạm vi quyền.
      </p>
    </section>
    @if (summary() && !loading() && !failedLoad()) {
      <div class="summary-grid">
        <section class="panel metric">
          <h2>Tổng tài sản</h2>
          <strong>{{ summary()!.assets }}</strong
          ><span
            >Nguyên giá {{ summary()!.assetValue | currency: 'VND' : 'symbol' : '1.0-2' }}</span
          >
        </section>
        <section class="panel metric">
          <h2>Tài sản hỏng</h2>
          <strong>{{ summary()!.broken }}</strong>
        </section>
        <section class="panel metric">
          <h2>Đang sửa</h2>
          <strong>{{ summary()!.repair }}</strong>
        </section>
        <section class="panel metric">
          <h2>Ngừng sử dụng</h2>
          <strong>{{ summary()!.retired }}</strong>
        </section>
        <section class="panel metric">
          <h2>Đã thanh lý</h2>
          <strong>{{ summary()!.liquidated ?? 0 }}</strong>
        </section>
        <section class="panel metric">
          <h2>Sự cố đang mở</h2>
          <strong>{{ summary()!.openTickets }}</strong>
        </section>
        <section class="panel metric">
          <h2>Chi phí dự kiến</h2>
          <strong>{{
            summary()!.estimatedRepairCost | currency: 'VND' : 'symbol' : '1.0-2'
          }}</strong>
        </section>
        <section class="panel metric">
          <h2>Chi phí đã xác nhận</h2>
          <strong>{{
            summary()!.confirmedRepairCost | currency: 'VND' : 'symbol' : '1.0-2'
          }}</strong>
        </section>
        <section class="panel metric">
          <h2>Bàn giao chờ nhận</h2>
          <strong>{{ summary()!.pendingTransfers }}</strong>
        </section>
        <section class="panel metric">
          <h2>Kiểm kê đang mở</h2>
          <strong>{{ summary()!.openInventories }}</strong>
        </section>
      </div>
    }
  `,
})
export class ReportsPage extends OperationPage implements OnInit {
  readonly summary = signal<Summary | null>(null);
  readonly applied = signal<Record<string, string>>({});
  readonly filter = new FormGroup({
    unitId: new FormControl('', { nonNullable: true }),
    roomId: new FormControl('', { nonNullable: true }),
  });
  async ngOnInit() {
    await this.load();
  }
  async load() {
    this.summary.set(null);
    await this.fetch(async () => {
      await this.references();
      const params: Record<string, string> = Object.fromEntries(
        Object.entries(this.filter.getRawValue()).filter(([, v]) => v),
      );
      if (params['unitId']) params['includeDescendants'] = 'true';
      this.summary.set(await this.api.get<Summary>('reports/summary', params));
      this.applied.set(params);
    });
  }
  async export() {
    await this.perform(
      () => this.api.download('reports/export', 'UniAssets.xlsx', this.applied()),
      'Đã tải báo cáo Excel với bộ lọc đang hiển thị.',
    );
  }
}
