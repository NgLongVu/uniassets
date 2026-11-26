import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({ selector: 'app-callback-page', template: '<section class="state-panel" role="status"><h1>Đang xác thực</h1><p>Vui lòng chờ trong khi hệ thống kiểm tra tài khoản và quyền truy cập.</p></section>' })
export class CallbackPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  async ngOnInit(): Promise<void> {
    try { await this.auth.completeLogin(); await this.router.navigateByUrl('/workspace', { replaceUrl: true }); }
    catch { await this.router.navigate(['/'], { queryParams: { authError: '1' }, replaceUrl: true }); }
  }
}
