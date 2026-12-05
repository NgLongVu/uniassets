import { Component, effect, inject, input, signal, Injector } from '@angular/core';
import { OperationsApi } from './operations.api';

@Component({
  selector: 'app-evidence-image',
  template: `@if (loading()) {
      <p role="status">Đang tải ảnh…</p>
    }
    @if (url()) {
      <button
        type="button"
        class="evidence-button"
        [attr.aria-label]="'Phóng to minh chứng ' + description()"
        (click)="preview()"
      >
        <img
          [src]="url()"
          [alt]="'Minh chứng ' + description()"
          width="140"
          height="100"
          loading="lazy"
          style="object-fit:contain;border:1px solid #dce4ee;border-radius:6px"
          (error)="failed()"
        />
      </button>
    }
    @if (error()) {
      <p class="error-message">Không tải được ảnh minh chứng.</p>
    }`,
})
export class EvidenceImage {
  readonly id = input.required<string>();
  readonly description = input('kiểm kê');
  readonly url = signal('');
  readonly loading = signal(false);
  readonly error = signal(false);
  private readonly api = inject(OperationsApi);
  constructor() {
    effect((cleanup) => {
      const id = this.id();
      let active = true;
      let objectUrl = '';
      this.url.set('');
      this.loading.set(true);
      this.error.set(false);
      void this.api
        .blob('attachments/' + id)
        .then((blob) => {
          if (!active) return;
          objectUrl = URL.createObjectURL(blob);
          this.url.set(objectUrl);
        })
        .catch(() => {
          if (active) this.error.set(true);
        })
        .finally(() => {
          if (active) this.loading.set(false);
        });
      cleanup(() => {
        active = false;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      });
    });
  }
  private readonly injector = inject(Injector);
  async preview() {
    const [{ MatDialog }, { ImagePreview }] = await Promise.all([
      import('@angular/material/dialog'),
      import('./image-preview'),
    ]);
    this.injector.get(MatDialog).open(ImagePreview, {
      data: { url: this.url(), description: this.description() },
      width: '1000px',
      maxWidth: '95vw',
      restoreFocus: true,
    });
  }
  failed() {
    this.error.set(true);
    this.url.set('');
  }
}
