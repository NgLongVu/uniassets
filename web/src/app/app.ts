import { Component, ElementRef, HostListener, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { A11yModule } from '@angular/cdk/a11y';
import { AuthService } from './core/auth/auth.service';
import { FeatureNav } from './shared/feature-nav';
import { Icon } from './shared/icon';
import { PanelState } from './shared/side-panel';

@Component({
  imports: [RouterOutlet, RouterLink, FeatureNav, Icon, A11yModule],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly panels = inject(PanelState);
  readonly menuOpen = signal(false);
  readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  readonly leaving = signal(false);
  readonly error = signal('');
  readonly title = signal('Tổng quan');
  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.closeMenu();
        const path = event.urlAfterRedirects.split('?')[0];
        this.title.set(
          (
            {
              '/workspace': 'Tổng quan',
              '/assets': 'Tài sản',
              '/assets/intake': 'Tiếp nhận tài sản',
              '/transfers': 'Bàn giao',
              '/tickets': 'Sửa chữa',
              '/inventories': 'Kiểm kê',
              '/reports': 'Báo cáo',
              '/disposals': 'Thanh lý',
              '/structure': 'Đơn vị & phòng',
              '/users': 'Tài khoản',
            } as Record<string, string>
          )[path] ?? 'UniAssets',
        );
      }
    });
  }
  @HostListener('document:keydown.escape') closeMenu() {
    const wasOpen = this.menuOpen();
    this.menuOpen.set(false);
    if (wasOpen) queueMicrotask(() => this.menuButton()?.nativeElement.focus());
  }
  async logout() {
    if (!(await this.panels.mayLeave())) return;
    this.leaving.set(true);
    this.error.set('');
    try {
      await this.auth.logout();
      await this.router.navigateByUrl('/');
    } catch {
      if (!this.auth.actor()) await this.router.navigateByUrl('/');
      else this.error.set('Chưa đăng xuất được. Kiểm tra kết nối và thử lại.');
    } finally {
      this.leaving.set(false);
    }
  }
}
