import { Component, input, output } from '@angular/core';
@Component({
  selector: 'app-operation-state',
  template: `
    @if (error()) {
      <p class="error-panel" role="alert">{{ error() }}</p>
    }
    @if (loadFailed()) {
      <button (click)="retry.emit()" [disabled]="busy() || loading()">Thử tải lại</button>
    }
    @if (notice()) {
      <p class="success-panel" role="status">{{ notice() }}</p>
    }
    @if (loading()) {
      <p role="status">Đang tải dữ liệu…</p>
    }
    @if (busy()) {
      <p role="status">Đang xử lý yêu cầu…</p>
    }
    @if (confirmation()) {
      <section class="confirmation" role="alert">
        <p>{{ confirmation() }}</p>
        <button (click)="confirmed.emit()" [disabled]="busy()">Xác nhận</button>
        <button (click)="cancelled.emit()" [disabled]="busy()">Hủy</button>
      </section>
    }
  `,
})
export class OperationState {
  readonly error = input('');
  readonly notice = input('');
  readonly loading = input(false);
  readonly busy = input(false);
  readonly loadFailed = input(false);
  readonly confirmation = input('');
  readonly confirmed = output();
  readonly cancelled = output();
  readonly retry = output();
}
