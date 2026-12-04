import { Component, inject, OnInit, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { AuthService, CurrentAccess } from '../../core/auth/auth.service';
import { RUNTIME_CONFIG } from '../../core/config/runtime-config';
import { OperationsApi, Summary, Ticket } from '../operations/operations.api';
import { Page } from '../users/users.api';
import { StatusBadge } from '../../shared/status-badge';
import { Icon } from '../../shared/icon';

interface Unit {
  id: string;
  name: string;
  type: string;
  parentId: string | null;
}
@Component({
  selector: 'app-workspace-page',
  imports: [MatButtonModule, RouterLink, CurrencyPipe, StatusBadge, Icon],
  template: `
    <section class="workspace-heading">
      <div>
        <p class="eyebrow">KHÔNG GIAN LÀM VIỆC</p>
        <h1>Xin chào, {{ auth.actor()?.fullName }}</h1>
        <p>Quản lý tài sản, bàn giao, sửa chữa và kiểm kê theo phạm vi được giao.</p>
      </div>
    </section>
    @if (error()) {
      <div class="error-panel" role="alert">
        <p>{{ error() }}</p>
        <button mat-button (click)="load()">Thử tải lại</button>
      </div>
    }
    @if (summary() && !loading() && !error()) {
      <h2 class="section-label">Công việc cần theo dõi</h2>
      <div class="summary-grid dashboard-metrics">
        <section class="panel metric metric-assets">
          <span class="metric-icon" aria-hidden="true"><app-icon name="box" /></span>
          <h2>Tổng tài sản</h2>
          <strong>{{ summary()!.assets }}</strong>
          <p>{{ summary()!.assetValue | currency: 'VND' : 'symbol' : '1.0-2' }}</p>
          <a routerLink="/assets">Quản lý tài sản</a>
        </section>
        <section class="panel metric metric-transfers">
          <span class="metric-icon" aria-hidden="true"><app-icon name="transfer" /></span>
          <h2>Bàn giao chờ nhận</h2>
          <strong>{{ summary()!.pendingTransfers }}</strong
          ><a routerLink="/transfers">Xem phiếu bàn giao</a>
        </section>
        <section class="panel metric metric-tickets">
          <span class="metric-icon" aria-hidden="true"><app-icon name="wrench" /></span>
          <h2>Sự cố đang mở</h2>
          <strong>{{ summary()!.openTickets }}</strong
          ><a routerLink="/tickets">Xử lý sửa chữa</a>
        </section>
        <section class="panel metric metric-inventories">
          <span class="metric-icon" aria-hidden="true"><app-icon name="clipboard" /></span>
          <h2>Kiểm kê đang mở</h2>
          <strong>{{ summary()!.openInventories }}</strong
          ><a routerLink="/inventories">Xem đợt kiểm kê</a>
        </section>
      </div>
    }
    @if (summary() && !loading() && !error()) {
      <div class="dashboard-insights">
        <section class="panel asset-health" aria-labelledby="asset-health-title">
          <div class="toolbar">
            <div>
              <h2 id="asset-health-title">Tình trạng tài sản</h2>
              <p class="section-description">Phân bố trong phạm vi quản lý của bạn</p>
            </div>
            <span class="scope-pill">Hiện tại</span>
          </div>
          @if (summary()!.assets > 0) {
            <div class="health-content">
              <div
                class="health-donut"
                [style.background]="healthGradient()"
                role="img"
                [attr.aria-label]="
                  'Phân bố tình trạng của ' +
                  summary()!.assets +
                  ' tài sản. Chi tiết ở bảng bên cạnh.'
                "
              >
                <div>
                  <strong>{{ summary()!.assets }}</strong
                  ><span>Tổng tài sản</span>
                </div>
              </div>
              <table class="health-legend">
                <caption class="visually-hidden">
                  Số lượng tài sản theo tình trạng
                </caption>
                <thead class="visually-hidden">
                  <tr>
                    <th>Tình trạng</th>
                    <th>Số lượng</th>
                  </tr>
                </thead>
                <tbody>
                  @for (item of healthItems(); track item.key) {
                    <tr>
                      <th scope="row">
                        <span
                          class="legend-dot"
                          [style.background]="item.color"
                          aria-hidden="true"
                        ></span
                        >{{ item.label }}
                      </th>
                      <td>{{ item.count }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <p class="empty-state">Chưa có tài sản trong phạm vi được cấp.</p>
          }
        </section>
        <section class="panel pending-actions">
          <h2>Lối tắt công việc</h2>
          <p class="section-description">Mở danh sách để kiểm tra và xử lý</p>
          @if (auth.has('transfers.read')) {
            <a routerLink="/transfers"
              ><span class="action-icon transfer-icon"><app-icon name="transfer" /></span
              ><span
                ><strong>Bàn giao chờ nhận</strong
                ><small>{{ summary()!.pendingTransfers }} phiếu trong phạm vi</small></span
              ><app-icon name="chevron"
            /></a>
          }
          @if (auth.has('tickets.read')) {
            <a routerLink="/tickets"
              ><span class="action-icon repair-icon"><app-icon name="wrench" /></span
              ><span
                ><strong>Sự cố đang mở</strong
                ><small>{{ summary()!.openTickets }} yêu cầu cần theo dõi</small></span
              ><app-icon name="chevron"
            /></a>
          }
          @if (auth.has('inventories.read')) {
            <a routerLink="/inventories"
              ><span class="action-icon inventory-icon"><app-icon name="clipboard" /></span
              ><span
                ><strong>Kiểm kê đang mở</strong
                ><small>{{ summary()!.openInventories }} đợt trong phạm vi</small></span
              ><app-icon name="chevron"
            /></a>
          }
          @if (
            !auth.has('transfers.read') &&
            !auth.has('tickets.read') &&
            !auth.has('inventories.read')
          ) {
            <p class="muted">Chọn mục Báo cáo trong menu để xem chi tiết theo đơn vị và phòng.</p>
          }
        </section>
      </div>
    }
    @if (!summary() && !loading() && !error()) {
      <section class="panel pending-actions">
        <h2>Lối tắt công việc</h2>
        <p class="section-description">Truy cập nhanh các nghiệp vụ trong phạm vi quyền của bạn</p>
        @if (auth.has('assets.read')) {
          <a routerLink="/assets"
            ><span class="action-icon"><app-icon name="box" /></span
            ><span
              ><strong>Tra cứu tài sản</strong
              ><small>Xem danh mục, vị trí bố trí và lịch sử tài sản</small></span
            ><app-icon name="chevron"
          /></a>
        }
        @if (auth.has('transfers.read')) {
          <a routerLink="/transfers"
            ><span class="action-icon transfer-icon"><app-icon name="transfer" /></span
            ><span
              ><strong>Phiếu bàn giao</strong
              ><small>Theo dõi giao nhận và điều chuyển tài sản</small></span
            ><app-icon name="chevron"
          /></a>
        }
        @if (auth.has('tickets.read')) {
          <a routerLink="/tickets"
            ><span class="action-icon repair-icon"><app-icon name="wrench" /></span
            ><span
              ><strong>Yêu cầu sửa chữa</strong
              ><small>Báo hỏng và xử lý sự cố thiết bị, phòng học</small></span
            ><app-icon name="chevron"
          /></a>
        }
        @if (auth.has('inventories.read')) {
          <a routerLink="/inventories"
            ><span class="action-icon inventory-icon"><app-icon name="clipboard" /></span
            ><span
              ><strong>Kiểm kê tài sản</strong
              ><small>Đối chiếu thực tế tại phòng và lưu ảnh minh chứng</small></span
            ><app-icon name="chevron"
          /></a>
        }
        @if (auth.has('rooms.read')) {
          <a routerLink="/structure"
            ><span class="action-icon"><app-icon name="building" /></span
            ><span
              ><strong>Đơn vị & phòng</strong
              ><small>Tra cứu danh bạ phòng và người phụ trách</small></span
            ><app-icon name="chevron"
          /></a>
        }
      </section>
    }
    @if (!loading() && !error() && auth.has('tickets.read')) {
      <section class="panel recent-jobs">
        <div class="toolbar">
          <h2>Yêu cầu sửa chữa gần đây</h2>
          <a class="section-link" routerLink="/tickets">Xem tất cả yêu cầu →</a>
        </div>
        <ul class="job-list">
          @for (job of jobs(); track job.id) {
            <li>
              <div>
                <strong>{{ job.description }}</strong
                ><small
                  >{{ job.assetName || 'Sự cố phòng' }} · {{ job.roomName || 'Không gắn phòng'
                  }}<br />Người phụ trách: {{ job.technicianName || 'Chưa phân công' }}</small
                >
              </div>
              <app-status-badge [status]="job.status" />
            </li>
          } @empty {
            <li>Chưa có yêu cầu sửa chữa trong phạm vi của bạn.</li>
          }
        </ul>
      </section>
    }
    <div class="workspace-grid">
      <section class="panel">
        <h2>Tài khoản của bạn</h2>
        <p>{{ auth.actor()?.email }}</p>
        <ul class="role-list">
          @for (role of auth.actor()?.roles; track $index) {
            <li>
              <strong>{{ role.roleName }}</strong
              ><span
                >{{ role.unitId ? unitName(role.unitId) : 'Toàn trường' }} ·
                {{ scopeLabel(role.scopeType) }}</span
              >
            </li>
          }
        </ul>
      </section>
      <section class="panel">
        <h2>Đơn vị được phép xem</h2>
        @if (loading()) {
          <p role="status">Đang tải dữ liệu…</p>
        } @else if (!auth.has('units.read')) {
          <p>Bạn chưa được cấp quyền xem danh mục đơn vị.</p>
        } @else if (!error()) {
          <ul class="unit-list">
            @for (unit of units(); track unit.id) {
              <li>
                <span>{{ unit.name }}</span
                ><code>{{ unit.id }}</code>
              </li>
            } @empty {
              <li>Chưa có đơn vị trong phạm vi được cấp.</li>
            }
          </ul>
        }
      </section>
    </div>
  `,
})
export class WorkspacePage implements OnInit {
  readonly auth = inject(AuthService);
  private readonly operations = inject(OperationsApi);
  readonly jobs = signal<Ticket[]>([]);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly config = inject(RUNTIME_CONFIG);
  readonly units = signal<Unit[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly summary = signal<Summary | null>(null);
  healthItems() {
    const value = this.summary();
    if (!value) return [];
    return [
      {
        key: 'good',
        label: 'Hoạt động tốt',
        count: value.good ?? Math.max(0, value.assets - value.broken - value.repair - value.retired - (value.liquidated ?? 0) - (value.unverified ?? 0)),
        color: '#4880ff',
      },
      { key: 'broken', label: 'Hỏng', count: value.broken, color: '#f17878' },
      { key: 'repair', label: 'Đang sửa', count: value.repair, color: '#ffb84d' },
      { key: 'retired', label: 'Ngừng sử dụng', count: value.retired, color: '#8a8ea6' },
      { key: 'liquidated', label: 'Đã thanh lý', count: value.liquidated ?? 0, color: '#64748b' },
      { key: 'unverified', label: 'Chưa đối soát', count: value.unverified ?? 0, color: '#94a3b8' },
    ];
  }
  healthGradient() {
    const total = this.summary()?.assets ?? 0;
    if (!total) return '#edf0f7';
    let position = 0;
    return (
      'conic-gradient(' +
      this.healthItems()
        .map((item) => {
          const start = position;
          position += (item.count / total) * 100;
          return item.color + ' ' + start + '% ' + position + '%';
        })
        .join(',') +
      ')'
    );
  }
  ngOnInit(): void {
    void this.load();
  }
  unitName(id: string) {
    return this.units().find((unit) => unit.id === id)?.name ?? id;
  }
  scopeLabel(scope: string): string {
    return (
      (
        { all: 'Toàn trường', self: 'Đơn vị hiện tại', subtree: 'Cây đơn vị' } as Record<
          string,
          string
        >
      )[scope] ?? scope
    );
  }
  async load(): Promise<void> {
    this.jobs.set([]);
    this.error.set('');
    this.units.set([]);
    this.summary.set(null);
    this.loading.set(true);
    try {
      this.auth.actor.set(
        await firstValueFrom(this.http.get<CurrentAccess>(this.config.apiBaseUrl + '/auth/me')),
      );
      if (this.auth.has('units.read'))
        this.units.set(
          await firstValueFrom(this.http.get<Unit[]>(this.config.apiBaseUrl + '/units')),
        );
      if (this.auth.has('reports.read'))
        this.summary.set(
          await firstValueFrom(this.http.get<Summary>(this.config.apiBaseUrl + '/reports/summary')),
        );
      if (this.auth.has('tickets.read'))
        this.jobs.set(
          (await this.operations.get<Page<Ticket>>('tickets', { page: 1, pageSize: 5 })).items,
        );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        await this.router.navigateByUrl('/');
      } else this.error.set('Không thể tải dữ liệu từ máy chủ. Hãy thử lại.');
    } finally {
      this.loading.set(false);
    }
  }
}
