import { Component, input } from '@angular/core';
import { statusLabel } from '../features/operations/operations.api';

@Component({
  selector: 'app-status-badge',
  template: `<span class="status-badge" [attr.data-status]="status()"
    ><span aria-hidden="true"></span>{{ label() || statusLabel(status()) }}</span
  >`,
})
export class StatusBadge {
  readonly status = input.required<string>();
  readonly label = input('');
  readonly statusLabel = statusLabel;
}
