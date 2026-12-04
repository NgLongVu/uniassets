import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
@Component({
  imports: [MatDialogModule],
  template: `<h2 mat-dialog-title>Minh chứng: {{ data.description }}</h2>
    <mat-dialog-content
      ><img
        class="image-preview"
        [src]="data.url"
        [alt]="'Ảnh phóng to ' + data.description" /></mat-dialog-content
    ><mat-dialog-actions align="end"
      ><button mat-dialog-close>Đóng ảnh</button></mat-dialog-actions
    >`,
})
export class ImagePreview {
  readonly data = inject<{ url: string; description: string }>(MAT_DIALOG_DATA);
}
