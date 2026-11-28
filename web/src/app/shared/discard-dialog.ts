import { Component, inject } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { MatDialogModule, MAT_DIALOG_DATA } from '@angular/material/dialog';
@Component({
  imports: [MatDialogModule, A11yModule],
  template: `<h2 mat-dialog-title>Bỏ thay đổi chưa lưu?</h2>
    <mat-dialog-content>{{ message }}</mat-dialog-content
    ><mat-dialog-actions align="end"
      ><button [mat-dialog-close]="false" cdkFocusInitial>Tiếp tục sửa</button
      ><button class="danger" [mat-dialog-close]="true">Bỏ thay đổi</button></mat-dialog-actions
    >`,
})
export class DiscardDialog {
  readonly message =
    inject<string | null>(MAT_DIALOG_DATA) ||
    'Dữ liệu bạn vừa nhập chưa được lưu. Bạn có thể tiếp tục chỉnh sửa hoặc bỏ các thay đổi này.';
}
