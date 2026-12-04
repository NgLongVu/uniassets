import { Pagination, PageSelection } from '../../shared/pagination';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { OperationState } from '../../shared/operation-state';
import { SidePanel } from '../../shared/side-panel';
import { LookupSelect } from '../../shared/lookup-select';
import { errorMessage } from '../users/users.api';
import { OperationPage } from './operations.api';
import {
  CashflowReport as CashflowData,
  CashflowRow,
  cashflowCategories,
  cashflowParams,
  localCashDate,
} from './cashflow.api';
import { unitOptionGroups } from './unit-options';

@Component({
  selector: 'app-cashflow-report',
  imports: [ReactiveFormsModule, CurrencyPipe, DatePipe, OperationState, SidePanel, LookupSelect, Pagination],
  templateUrl: './cashflow-report.html',
  styleUrl: './cashflow-report.scss',
})
export class CashflowReport extends OperationPage implements OnInit {
  ngOnInit() {
    void this.load();
  }
  readonly today = localCashDate();
  readonly report = signal<CashflowData | null>(null);
  readonly applied = signal<Record<string, string>>({});
  readonly currentPage = signal(1);
  readonly pageSize = signal(20);
  readonly entryOpen = signal(false);
  readonly cancelling = signal<CashflowRow | null>(null);
  private request = 0;
  private requestId = '';
  readonly months = Array.from({ length: 12 }, (_, i) => i + 1);
  readonly filter = new FormGroup({
    period: new FormControl('month', { nonNullable: true }),
    year: new FormControl(Number(this.today.slice(0, 4)), { nonNullable: true }),
    month: new FormControl(Number(this.today.slice(5, 7)), { nonNullable: true }),
    from: new FormControl(this.today.slice(0, 7) + '-01', { nonNullable: true }),
    to: new FormControl(this.today, { nonNullable: true }),
    unitId: new FormControl('', { nonNullable: true }),
    roomId: new FormControl('', { nonNullable: true }),
    direction: new FormControl('', { nonNullable: true }),
  });
  readonly entry = new FormGroup({
    occurredOn: new FormControl(this.today, { nonNullable: true, validators: Validators.required }),
    direction: new FormControl('expense', { nonNullable: true }),
    category: new FormControl('repair', { nonNullable: true }),
    unitId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    roomId: new FormControl('', { nonNullable: true }),
    amount: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0.01), Validators.max(9999999999999999.99)],
    }),
    documentNumber: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(80)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3), Validators.maxLength(2000)],
    }),
    counterparty: new FormControl('', { nonNullable: true, validators: Validators.maxLength(150) }),
    reference: new FormControl('', { nonNullable: true, validators: Validators.maxLength(200) }),
  });
  readonly cancellation = new FormGroup({
    reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(5), Validators.maxLength(2000)],
    }),
  });
  categoryName(id: string) {
    return cashflowCategories.find((x) => x.id === id)?.name ?? id;
  }
  categories() {
    return cashflowCategories.filter(
      (x) => !x.direction || x.direction === this.entry.controls.direction.value,
    );
  }
  unitGroups(creating = false) {
    return unitOptionGroups(
      this.units(),
      (unit) => !creating || this.can('finance.record', unit.id),
    );
  }
  async load() {
    let params: Record<string, string>;
    try {
      params = cashflowParams(this.filter.getRawValue());
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Bộ lọc không hợp lệ.');
      return;
    }
    await this.read(params, 1);
  }
  async paginate(selection: PageSelection) {
    this.pageSize.set(selection.pageSize);
    await this.read(this.applied(), selection.page);
  }
  private async read(params: Record<string, string>, page: number) {
    const request = ++this.request;
    this.loading.set(true);
    this.failedLoad.set(false);
    this.error.set('');
    this.report.set(null);
    try {
      await this.references();
      const result = await this.api.get<CashflowData>('reports/cashflow', {
        ...params,
        page,
        pageSize: this.pageSize(),
      });
      if (request !== this.request) return;
      this.report.set(result);
      this.currentPage.set(result.entries.page);
      this.applied.set(params);
    } catch (error) {
      if (request === this.request) {
        this.failedLoad.set(true);
        this.error.set(errorMessage(error));
      }
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  openEntry() {
    this.error.set('');
    this.requestId = crypto.randomUUID();
    const selected = this.filter.controls.unitId.value;
    this.entry.reset({
      occurredOn: this.today,
      direction: 'expense',
      category: 'repair',
      unitId: this.can('finance.record', selected) ? selected : '',
      roomId: '',
      amount: 0,
      documentNumber: '',
      description: '',
      counterparty: '',
      reference: '',
    });
    this.entryOpen.set(true);
  }
  changeDirection() {
    this.entry.controls.category.setValue(
      this.entry.controls.direction.value === 'income' ? 'disposal' : 'repair',
    );
  }
  async saveEntry() {
    if (this.entry.invalid) {
      this.entry.markAllAsTouched();
      return;
    }
    await this.perform(async () => {
      const value = this.entry.getRawValue();
      await this.api.post('reports/cashflow', {
        ...value,
        roomId: value.roomId || null,
        requestId: this.requestId,
      });
      this.entryOpen.set(false);
    }, 'Đã ghi nhận thu chi. Khoản được hiển thị trong kỳ chứa ngày thanh toán đã nhập.');
  }
  openCancellation(row: CashflowRow) {
    this.error.set('');
    this.cancellation.reset({ reason: '' });
    this.cancelling.set(row);
  }
  async cancelEntry() {
    const row = this.cancelling();
    if (!row || this.cancellation.invalid) return;
    await this.perform(async () => {
      await this.api.post('reports/cashflow/' + row.id + '/cancel', {
        version: row.version,
        reason: this.cancellation.controls.reason.value,
      });
      this.cancelling.set(null);
    }, 'Đã hủy ghi nhận; tổng thu chi đã được cập nhật.');
  }
  async export() {
    if (!this.report() || this.loading() || this.busy() || this.failedLoad()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.download('reports/cashflow/export', 'ThuChi.xlsx', this.applied());
      this.notice.set('Đã xuất Excel theo đúng bộ lọc đang hiển thị.');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
