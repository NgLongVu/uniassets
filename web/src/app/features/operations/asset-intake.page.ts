import { Pagination, PageSelection, validPageSize, loadPage } from '../../shared/pagination';
import { AuthService } from '../../core/auth/auth.service';
import { PublicationIntake } from './publication-intake';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { OperationState } from '../../shared/operation-state';
import { OperationsApi } from './operations.api';
import { errorMessage, Page } from '../users/users.api';

interface IntakeSource {
  id: string;
  organization: string;
  reportYear: number;
  sourceUrl: string;
  sourcePage: number;
  sourceRow: string;
  section: string;
  name: string;
  quantityRaw: string;
  areaRaw: string;
  originalValueRaw: string;
  remainingValueRaw: string;
  usedCorrectPurposeRaw: string;
  usedWrongPurposeRaw: string;
  unusedRaw: string;
  brokenRaw: string;
  noteRaw: string;
}

@Component({
  selector: 'app-asset-intake-page',
  imports: [Pagination, PublicationIntake, ReactiveFormsModule, RouterLink, OperationState],
  template: `
    <a routerLink="/assets">← Quản lý tài sản</a>
    <h1>Tiếp nhận tài sản</h1>
    <p class="page-description">
      Chọn hồ sơ nguồn, đối soát một tài sản cụ thể rồi tiếp nhận vào danh sách tài sản quản lý.
      Nguồn hiện có: tài liệu công khai của Trường Đại học Tây Nguyên, kỳ 2025.
    </p>
    <section class="panel">
      <p>
        Một dòng nguồn có thể là cả một lô. Kiểm tra mã, nguyên giá, tình trạng và đơn vị quản lý
        của từng tài sản trước khi xác nhận. Tài sản tiếp nhận thành công sẽ xuất hiện trong mục Tài
        sản để bàn giao, sửa chữa và kiểm kê; hồ sơ nguồn được giữ để tra cứu căn cứ.
      </p>
      <form class="toolbar" [formGroup]="filter" (ngSubmit)="find()">
        <label
          >Tìm hồ sơ<input
            type="search"
            aria-label="Tìm hồ sơ nguồn"
            [formControl]="search"
            maxlength="150"
            placeholder="Tên hoặc nhóm tài sản"
        /></label>
        <button class="primary" [disabled]="loading()">Tìm kiếm</button>
        <button type="button" [disabled]="loading()" (click)="clear()">Xóa tìm kiếm</button>
      </form>
    </section>
    <app-operation-state
      [loading]="loading()"
      [error]="error()"
      [loadFailed]="!!error()"
      (retry)="load()"
    />
    <section class="panel" [hidden]="loading() || !!error()">
      <p>{{ total() }} hồ sơ nguồn trong phạm vi được xem · Trang {{ page() }}</p>
      <p class="muted">
        Cuộn ngang để xem đủ các cột. Mở “Chi tiết nguồn” để đối chiếu hiện trạng và trang PDF.
      </p>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Hồ sơ / nhóm</th>
              <th>Số lượng gốc</th>
              <th>Nguyên giá gốc</th>
              <th>Giá trị còn lại gốc</th>
              <th>Đối chiếu nguồn</th>
            </tr>
          </thead>
          <tbody>
            @for (row of rows(); track row.id) {
              <tr>
                <td>
                  <strong>{{ row.name }}</strong
                  ><small>{{ row.section }}</small>
                </td>
                <td>{{ row.quantityRaw || 'Không ghi' }}</td>
                <td>{{ row.originalValueRaw || 'Không ghi' }}</td>
                <td>{{ row.remainingValueRaw || 'Không ghi' }}</td>
                <td>
                  <details>
                    <summary>Chi tiết nguồn · trang {{ row.sourcePage }}</summary>
                    <dl>
                      <dt>Đơn vị công bố</dt>
                      <dd>{{ row.organization }} · {{ row.reportYear }}</dd>
                      <dt>STT trong bảng</dt>
                      <dd>{{ row.sourceRow }}</dd>
                      <dt>Diện tích gốc</dt>
                      <dd>{{ row.areaRaw || 'Không ghi' }}</dd>
                      <dt>Sử dụng đúng mục đích</dt>
                      <dd>{{ row.usedCorrectPurposeRaw || 'Không ghi' }}</dd>
                      <dt>Sử dụng không đúng mục đích</dt>
                      <dd>{{ row.usedWrongPurposeRaw || 'Không ghi' }}</dd>
                      <dt>Bỏ trống / không sử dụng</dt>
                      <dd>{{ row.unusedRaw || 'Không ghi' }}</dd>
                      <dt>Hỏng / không sử dụng được</dt>
                      <dd>{{ row.brokenRaw || 'Không ghi' }}</dd>
                      <dt>Ghi chú nguồn</dt>
                      <dd>{{ row.noteRaw || 'Không ghi' }}</dd>
                    </dl>
                    @if (sourceHref(row); as href) {
                      <a [href]="href" target="_blank" rel="noopener noreferrer"
                        >Mở PDF trang {{ row.sourcePage }}</a
                      >
                    }
                  </details>
                  @if (auth.has('assets.create')) {
                    <button type="button" (click)="intake.set(row)">Đối soát và tiếp nhận</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="empty-state">
                  Không có hồ sơ khớp từ khóa trong phạm vi được xem.
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <app-pagination
        [page]="page()"
        [pageSize]="pageSize()"
        [total]="total()"
        [disabled]="loading() || !!error()"
        label="hồ sơ"
        (changed)="paginate($event)"
      />
    </section>
    @if (intake(); as source) {
      <app-publication-intake [source]="source" (closed)="intake.set(null)" />
    }
  `,
  styles: [
    `
      table {
        min-width: 1000px;
      }
      td:first-child {
        min-width: 280px;
        max-width: 450px;
      }
      td:last-child {
        min-width: 260px;
      }
      td {
        vertical-align: top;
      }
      details[open] {
        max-height: 320px;
        overflow: auto;
      }
      dl {
        display: grid;
        grid-template-columns: minmax(110px, 1fr) minmax(100px, 1fr);
        gap: 6px 10px;
        font-size: 12px;
      }
      dt {
        font-weight: 600;
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
      summary {
        cursor: pointer;
      }
    `,
  ],
})
export class AssetIntakePage {
  readonly auth = inject(AuthService);
  readonly intake = signal<IntakeSource | null>(null);
  private readonly api = inject(OperationsApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly search = new FormControl('', { nonNullable: true });
  readonly filter = new FormGroup({ search: this.search });
  readonly rows = signal<IntakeSource[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  private appliedSearch = '';
  readonly loading = signal(false);
  readonly error = signal('');
  private request = 0;
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.appliedSearch = params.get('search') ?? '';
      this.search.setValue(this.appliedSearch);
      this.pageSize.set(validPageSize(params.get('pageSize')));
      const page = Number(params.get('page'));
      this.page.set(Number.isSafeInteger(page) && page > 0 ? page : 1);
      void this.load();
    });
  }

  async load() {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    try {
      const requestedPage = this.page();
      const data = await loadPage(
        (page, pageSize) =>
          this.api.get<Page<IntakeSource>>('published-assets', {
            search: this.appliedSearch,
            page,
            pageSize,
          }),
        requestedPage,
        this.pageSize(),
      );
      if (request !== this.request) return;
      this.page.set(data.page);
      if (data.page !== requestedPage)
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
        this.rows.set([]);
        this.total.set(0);
        this.error.set(errorMessage(e));
      }
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
  async find(page = 1, search = this.search.value) {
    const changed = await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        search: search || null,
        page: page > 1 ? page : null,
        ...(this.pageSize() !== 20 ? { pageSize: this.pageSize() } : {}),
      },
    });
    if (!changed) await this.load();
  }
  async clear() {
    this.search.setValue('');
    await this.find();
  }
  async paginate(selection: PageSelection) {
    this.pageSize.set(selection.pageSize);
    await this.find(selection.page, this.appliedSearch);
  }
  sourceHref(row: IntakeSource) {
    try {
      const url = new URL(row.sourceUrl);
      return url.protocol === 'https:' && url.hostname === 'www.ttn.edu.vn'
        ? url.href + '#page=' + row.sourcePage
        : null;
    } catch {
      return null;
    }
  }
}
