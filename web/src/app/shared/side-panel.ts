import {
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  inject,
  input,
  output,
  Injectable,
  Injector,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { firstValueFrom } from 'rxjs';
import { CanDeactivateFn } from '@angular/router';
import { Icon } from './icon';

@Injectable({ providedIn: 'root' })
export class PanelState {
  private readonly injector = inject(Injector);
  private readonly panels = new Set<SidePanel>();
  private pending: Promise<boolean> | null = null;
  private async confirmDiscard(message?: string) {
    const [{ MatDialog }, { DiscardDialog }] = await Promise.all([
      import('@angular/material/dialog'),
      import('./discard-dialog'),
    ]);
    return (
      (await firstValueFrom(
        this.injector
          .get(MatDialog)
          .open(DiscardDialog, {
            data: message,
            width: '440px',
            autoFocus: 'first-tabbable',
            restoreFocus: true,
          })
          .afterClosed(),
      )) === true
    );
  }
  register(panel: SidePanel) {
    this.panels.add(panel);
  }
  unregister(panel: SidePanel) {
    this.panels.delete(panel);
  }
  dirty() {
    return [...this.panels].some((panel) => panel.dirty());
  }
  busy() {
    return [...this.panels].some((panel) => panel.busy());
  }
  async mayLeave(dirty = this.dirty(), message?: string): Promise<boolean> {
    if (this.busy()) return false;
    if (!dirty) return true;
    if (!this.pending)
      this.pending = this.confirmDiscard(message).finally(() => (this.pending = null));
    return this.pending;
  }
}

export const unsavedChangesGuard: CanDeactivateFn<unknown> = () => inject(PanelState).mayLeave();

@Component({
  selector: 'app-side-panel',
  imports: [A11yModule, Icon],
  template: `<div class="sheet-backdrop" (click)="requestClose()" aria-hidden="true"></div>
    <section
      class="side-panel"
      [class.side-panel-wide]="wide()"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="title()"
      cdkTrapFocus
      [cdkTrapFocusAutoCapture]="true"
    >
      <header class="sheet-header">
        <div>
          <p class="eyebrow">{{ eyebrow() }}</p>
          <h2>{{ title() }}</h2>
        </div>
        <button
          type="button"
          class="icon-button"
          aria-label="Đóng panel"
          (click)="requestClose()"
          [disabled]="busy()"
        >
          <app-icon name="close" />
        </button>
      </header>
      <div class="sheet-body">
        @if (error()) {
          <div class="error-panel">
            <p role="alert">{{ error() }}</p>
            <button type="button" (click)="reload()" [disabled]="busy()">
              Đóng và tải lại dữ liệu
            </button>
          </div>
        }
        <ng-content />
      </div>
    </section>`,
})
export class SidePanel implements OnInit, OnDestroy {
  readonly title = input.required<string>();
  readonly eyebrow = input('CHI TIẾT & THAO TÁC');
  readonly dirty = input(false);
  readonly busy = input(false);
  readonly error = input('');
  readonly wide = input(false);
  readonly closed = output();
  readonly reloadRequested = output();
  async reload() {
    if (await this.state.mayLeave(this.dirty())) this.reloadRequested.emit();
  }
  private readonly state = inject(PanelState);
  ngOnInit() {
    this.state.register(this);
    document.body.classList.add('has-panel');
  }
  ngOnDestroy() {
    this.state.unregister(this);
    document.body.classList.remove('has-panel');
  }
  @HostListener('document:keydown.escape', ['$event']) escape(event: Event) {
    if (!document.querySelector('mat-dialog-container')) {
      event.preventDefault();
      void this.requestClose();
    }
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.dirty()) event.preventDefault();
  }
  async requestClose() {
    if (await this.state.mayLeave(this.dirty())) this.closed.emit();
  }
}
