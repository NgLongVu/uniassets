import { Component, inject } from '@angular/core';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';
import { Icon } from './icon';
@Component({
  selector: 'app-feature-nav',
  imports: [RouterLink, RouterLinkActive, Icon],
  template: `<nav class="feature-nav" aria-label="Chức năng">
    <p class="nav-section">KHÔNG GIAN LÀM VIỆC</p>
    <a routerLink="/workspace" routerLinkActive="active" ariaCurrentWhenActive="page"
      ><app-icon name="dashboard" />Tổng quan</a
    >
    @for (item of business; track item.path) {
      @if (auth.has(item.permission)) {
        <a
          [routerLink]="item.path"
          routerLinkActive="active"
          [routerLinkActiveOptions]="item.path === '/assets' ? exactPath : subset"
          ariaCurrentWhenActive="page"
          ><app-icon [name]="item.icon" />{{ item.label }}</a
        >
      }
    }
    @if (auth.has('users.read') || auth.has('rooms.read')) {
      <p class="nav-section">QUẢN TRỊ</p>
    }
    @for (item of administration; track item.path) {
      @if (auth.has(item.permission)) {
        <a [routerLink]="item.path" routerLinkActive="active" ariaCurrentWhenActive="page"
          ><app-icon [name]="item.icon" />{{ item.label }}</a
        >
      }
    }
  </nav>`,
})
export class FeatureNav {
  readonly auth = inject(AuthService);
  // /assets không sáng khi ở /assets/intake nhưng vẫn sáng với ?page=…
  readonly exactPath: IsActiveMatchOptions = { paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' };
  readonly subset: IsActiveMatchOptions = { paths: 'subset', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' };
  readonly business = [
    { path: '/assets', label: 'Tài sản', permission: 'assets.read', icon: 'box' },
    { path: '/assets/intake', label: 'Tiếp nhận', permission: 'assets.create', icon: 'inbox' },
    { path: '/transfers', label: 'Bàn giao', permission: 'transfers.read', icon: 'transfer' },
    { path: '/tickets', label: 'Sửa chữa', permission: 'tickets.read', icon: 'wrench' },
    { path: '/inventories', label: 'Kiểm kê', permission: 'inventories.read', icon: 'clipboard' },
    { path: '/disposals', label: 'Thanh lý', permission: 'disposals.read', icon: 'box' },
    { path: '/reports', label: 'Báo cáo', permission: 'reports.read', icon: 'chart' },
  ];
  readonly administration = [
    { path: '/structure', label: 'Đơn vị & phòng', permission: 'rooms.read', icon: 'building' },
    { path: '/users', label: 'Tài khoản', permission: 'users.read', icon: 'users' },
  ];
}
