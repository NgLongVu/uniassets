import { Component, OnChanges, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { OperationsApi, Asset, Room } from './operations.api';
import { Page, errorMessage } from '../users/users.api';
import { SidePanel } from '../../shared/side-panel';
import { StatusBadge } from '../../shared/status-badge';
import { Pagination, PageSelection } from '../../shared/pagination';

interface Contents {
  room: Room;
  responsiblePerson: {
    code: string;
    fullName: string;
    jobTitle: string;
    email: string | null;
  } | null;
  canViewAssets: boolean;
  assets: Page<Asset>;
}
@Component({
  selector: 'app-room-contents',
  imports: [SidePanel, StatusBadge, RouterLink, CurrencyPipe, Pagination],
  template: `<app-side-panel
    title="Phòng và thiết bị"
    [dirty]="false"
    [busy]="false"
    [error]="error()"
    (closed)="closed.emit()"
  >
    @if (loading()) {
      <p role="status">Đang tải thiết bị trong phòng…</p>
    }
    @if (error()) {
      <button (click)="load()">Thử tải lại</button>
    }
    @if (data(); as view) {
        <p><strong>{{ view.room.code }} · {{ view.room.name }}</strong></p>
      <p>{{ unitPath() }}</p>
      <section class="panel" aria-label="Người chịu trách nhiệm phòng">
        <h3>Người chịu trách nhiệm phòng</h3>
        @if (view.responsiblePerson; as person) {
          <p>
            <strong>{{ person.fullName }}</strong> · {{ person.code }}
          </p>
          <p>{{ person.jobTitle }}</p>
          @if (person.email) {
            <p>Liên hệ: {{ person.email }}</p>
          }
        } @else {
          <p>Chưa phân công người phụ trách. Cập nhật tại Sửa phòng.</p>
        }
      </section>
      <h3>Thiết bị trong phòng</h3>
      @if (view.canViewAssets) {
        <p>{{ view.assets.total }} tài sản trong phạm vi bạn được xem.</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Mã / Tên thiết bị</th>
                <th>Tình trạng</th>
                <th>Nguyên giá</th>
              </tr>
            </thead>
            <tbody>
              @for (asset of view.assets.items; track asset.id) {
                <tr>
                  <td>{{ asset.code }}<br />{{ asset.name }}</td>
                  <td><app-status-badge [status]="asset.status" /></td>
                  <td>{{ asset.price | currency: 'VND' : 'symbol' : '1.0-0' }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="3">Chưa có tài sản trong phòng thuộc phạm vi được xem.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination
          [page]="page()"
          [pageSize]="pageSize()"
          [total]="view.assets.total"
          [disabled]="loading()"
          label="tài sản"
          (changed)="changePage($event)"
        />
        <a routerLink="/assets" [queryParams]="{ roomId: roomId() }"
          >Mở danh sách tài sản của phòng</a
        >
        <p>
          Bố trí thêm hoặc chuyển thiết bị qua phiếu bàn giao; chỉ cập nhật vị trí sau khi bên nhận
          xác nhận.
        </p>
        <a routerLink="/transfers">Lập phiếu bàn giao thiết bị</a>
      } @else {
        <p>Bạn chưa có quyền đọc tài sản trong phòng.</p>
      }
    }
  </app-side-panel>`,
})
export class RoomContents implements OnChanges {
  readonly roomId = input.required<string>();
  readonly unitPath = input('');
  readonly closed = output<void>();
  private readonly api = inject(OperationsApi);
  readonly data = signal<Contents | null>(null);
  readonly error = signal('');
  readonly loading = signal(false);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  private request = 0;
  ngOnChanges() {
    this.page.set(1);
    void this.load();
  }
  async changePage(selection: PageSelection) {
    this.page.set(selection.page);
    this.pageSize.set(selection.pageSize);
    await this.load();
  }
  async load() {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set('');
    this.data.set(null);
    try {
      const data = await this.api.get<Contents>('rooms/' + this.roomId() + '/contents', {
        page: this.page(),
        pageSize: this.pageSize(),
      });
      if (request === this.request) this.data.set(data);
    } catch (error) {
      if (request === this.request) this.error.set(errorMessage(error));
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }
}
