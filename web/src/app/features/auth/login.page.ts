import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-login-page', imports: [MatButtonModule],
  template: `
    <section class="welcome">
      <div class="welcome-copy">
        <p class="eyebrow">KHÔNG GIAN QUẢN LÝ ĐẠI HỌC</p>
        <h1>Hiểu rõ tài sản.<br>Quản lý hiệu quả.</h1>
        <p class="intro">Một không gian làm việc cho cơ sở vật chất và thiết bị của trường. Truy cập đúng vai trò, theo đúng đơn vị phụ trách.</p>
        <div class="welcome-points"><span>Đơn vị & phòng</span><span>Tài sản & bàn giao</span><span>Sửa chữa & kiểm kê</span></div>
      </div>
      <article class="login-card">
        <span class="card-label">CHÀO MỪNG TRỞ LẠI</span>
        <h2>Đăng nhập UniAssets</h2>
        <p>Sử dụng tài khoản được cấp để mở không gian làm việc của bạn.</p>
        @if (error()) { <p class="error-message" role="alert">{{ error() }}</p> }
        <button mat-flat-button (click)="login()" [disabled]="busy()">{{ busy() ? 'Đang chuyển đến đăng nhập…' : 'Đăng nhập hệ thống' }}</button>
        <p class="login-note">Bạn sẽ được chuyển đến trang xác thực bảo mật của UniAssets.</p>
        <div class="card-footer">Cần tài khoản? Liên hệ quản trị viên của trường.</div>
      </article>
    </section>
    <section class="principles" aria-label="Nguyên tắc quản lý">
      <article><span class="number">01</span><h3>Đúng phạm vi</h3><p>Dữ liệu được giới hạn theo vai trò và đơn vị được giao.</p></article>
      <article><span class="number">02</span><h3>Rõ trách nhiệm</h3><p>Từng tài sản gắn với đơn vị quản lý và phòng hiện tại.</p></article>
      <article><span class="number">03</span><h3>Có đối chiếu</h3><p>Thay đổi nghiệp vụ cần được kiểm tra và lưu lịch sử.</p></article>
    </section>
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  readonly busy = signal(false);
  readonly error = signal(inject(ActivatedRoute).snapshot.queryParamMap.has('authError')
    ? 'Không thể hoàn tất đăng nhập. Hãy thử lại; nếu lỗi tiếp diễn, liên hệ quản trị viên.' : '');
  async login(): Promise<void> {
    this.busy.set(true); this.error.set('');
    try { await this.auth.login(); }
    catch { this.error.set('Không thể kết nối máy chủ đăng nhập. Hãy kiểm tra kết nối và thử lại.'); this.busy.set(false); }
  }
}
