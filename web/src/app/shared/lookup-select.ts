import {
  Component,
  computed,
  DestroyRef,
  OnChanges,
  OnInit,
  SimpleChanges,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { LookupApi, LookupKind, LookupOption } from './lookup.api';
import { FieldFeedback } from './field-feedback';
import { errorMessage } from '../features/users/users.api';
let nextId = 0;
@Component({
  selector: 'app-lookup-select',
  imports: [ReactiveFormsModule, FieldFeedback],
  template: ` <div class="lookup-field">
    <label [for]="selectId">{{ label() }}</label>
    @if (!control().disabled) {
      <input
        type="search"
        [attr.aria-label]="'Tìm ' + label()"
        [formControl]="search"
        placeholder="Nhập mã hoặc tên để tìm…"
        maxlength="150"
        (focus)="activate()"
      />
    }
    <fieldset class="lookup-selection" [disabled]="control().disabled || loading() || !!error()">
      <select
        [id]="selectId"
        [attr.aria-label]="label()"
        [formControl]="control()"
        (focus)="activate()"
        (change)="choose()"
      >
        <option value="">{{ emptyLabel() }}</option>
        @if (selectedId() && !hasSelected()) {
          <option [value]="selectedId()">
            {{ selectedText() || 'Đang đọc giá trị đã chọn…' }}
          </option>
        }
        @for (row of rows(); track row.id) {
          <option [value]="row.id">{{ row.label }}</option>
        }
      </select>
    </fieldset>
    @if (suggestions() && active() && !loading() && !error() && !control().disabled) {
      <ul class="lookup-suggestions" [attr.aria-label]="'Gợi ý ' + label()">
        @for (row of rows(); track row.id) {
          <li>
            <button type="button" [class.current]="row.id === control().value" [attr.aria-pressed]="row.id === control().value" (click)="pick(row)">
              {{ row.label }}
            </button>
          </li>
        } @empty {
          <li class="muted">Không có {{ label().toLowerCase() }} phù hợp.</li>
        }
      </ul>
    }
    @if (loading()) {
      <small role="status">Đang tìm {{ label().toLowerCase() }}…</small>
    }
    @if (error()) {
      <small class="field-feedback" role="alert">{{ error() }}</small
      ><button type="button" (click)="reload()">Thử tìm lại</button>
    }
    @if (active() && !loading() && !error() && !control().disabled) {
      <div class="lookup-pager">
        <small>{{ total() }} kết quả · trang {{ page() }}</small
        ><button
          type="button"
          [attr.aria-label]="'Trang trước ' + label()"
          (click)="move(-1)"
          [disabled]="page() <= 1"
        >
          ←</button
        ><button
          type="button"
          [attr.aria-label]="'Trang sau ' + label()"
          (click)="move(1)"
          [disabled]="page() * 20 >= total()"
        >
          →
        </button>
      </div>
    }
  </div>`,
  styles: [
    `
      .lookup-suggestions {
        list-style: none;
        margin: 6px 0 0;
        padding: 4px;
        max-height: 220px;
        overflow-y: auto;
        border: 1px solid var(--border, #d8dee8);
        border-radius: 8px;
      }
      .lookup-suggestions button {
        width: 100%;
        text-align: left;
        padding: 6px 8px;
        min-height: 36px;
        border: 0;
        background: transparent;
      }
      .lookup-suggestions button:hover {
        background: var(--surface-hover, #eef2f8);
      }
      .lookup-suggestions button.current {
        background: var(--accent, #315df5);
        color: white;
      }
    `,
  ],
})
export class LookupSelect implements OnInit, OnChanges {
  readonly control = input.required<FormControl<string>>();
  readonly label = input.required<string>();
  readonly kind = input.required<LookupKind>();
  readonly unitId = input('');
  readonly status = input('');
  readonly roomKind = input('');
  readonly fromUnitId = input('');
  readonly includeDescendants = input(false);
  readonly selectedLabel = input('');
  readonly emptyLabel = input('Chọn một giá trị');
  readonly lazy = input(false);
  // Hiện sẵn danh sách gợi ý để bấm chọn (ngoài ô chọn thả xuống).
  readonly suggestions = input(false);
  readonly chosen = output<LookupOption | null>();
  readonly selectId = 'lookup-' + ++nextId;
  readonly search = new FormControl('', { nonNullable: true });
  readonly rows = signal<LookupOption[]>([]);
  readonly page = signal(1);
  readonly total = signal(0);
  readonly loading = signal(false);
  private readonly searchError = signal('');
  private readonly selectionError = signal('');
  readonly error = computed(() => this.selectionError() || this.searchError());
  readonly active = signal(false);
  readonly selectedId = signal('');
  readonly selectedText = signal('');
  private readonly api = inject(LookupApi);
  private readonly destroy = inject(DestroyRef);
  private readonly requests = new Subject<void>();
  private readonly selection = new Subject<string>();
  private readonly known = new Map<string, LookupOption>();
  private ready = false;
  private initialValue = '';
  ngOnInit() {
    this.initialValue = this.control().value;
    this.requests
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          this.searchError.set('');
          const params: Record<string, string | number> = {
            search: this.search.value,
            page: this.page(),
          };
          if (this.unitId()) params['unitId'] = this.unitId();
          if (this.unitId() && this.includeDescendants()) params['includeDescendants'] = 'true';
          if (this.status()) params['status'] = this.status();
          if (this.roomKind()) params['roomKind'] = this.roomKind();
          if (this.fromUnitId()) params['fromUnitId'] = this.fromUnitId();
          return this.api.page(this.kind(), params).pipe(
            tap((data) => {
              this.rows.set(data.items);
              this.total.set(data.total);
              const selected = this.known.get(this.selectedId());
              this.known.clear();
              if (selected) this.known.set(selected.id, selected);
              for (const row of data.items) this.known.set(row.id, row);
              this.updateText();
            }),
            catchError((e) => {
              this.rows.set([]);
              this.total.set(0);
              this.searchError.set(errorMessage(e));
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe();
    this.selection
      .pipe(
        switchMap((id) => {
          this.selectionError.set('');
          this.selectedId.set(id);
          this.selectedText.set('');
          if (!id) return of(null);
          const known = this.known.get(id);
          if (known) {
            this.selectedText.set(known.label);
            return of(null);
          }
          if (id === this.initialValue && this.selectedLabel()) {
            this.selectedText.set(this.selectedLabel());
            return of(null);
          }
          return this.api.page(this.kind(), { id }).pipe(
            tap((data) => {
              const row = data.items[0];
              if (row) {
                this.known.set(row.id, row);
                this.updateText();
              } else {
                this.selectedText.set('Giá trị không còn trong phạm vi được xem');
              }
            }),
            catchError((e) => {
              this.selectionError.set(errorMessage(e));
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe();
    this.control()
      .valueChanges.pipe(takeUntilDestroyed(this.destroy))
      .subscribe((value) => this.selection.next(value));
    this.search.valueChanges
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroy))
      .subscribe(() => {
        this.page.set(1);
        this.reload();
      });
    this.ready = true;
    this.selection.next(this.initialValue);
    if (!this.lazy() && !this.control().disabled) this.activate();
  }
  ngOnChanges(changes: SimpleChanges) {
    if (this.ready && (changes['unitId'] || changes['status'] || changes['kind'] || changes['roomKind'] || changes['fromUnitId'] || changes['includeDescendants'])) {
      this.page.set(1);
      this.rows.set([]);
      if (this.active()) this.reload();
    }
  }
  updateText() {
    const row = this.known.get(this.selectedId());
    if (row) this.selectedText.set(row.label);
  }
  hasSelected() {
    return this.rows().some((row) => row.id === this.selectedId());
  }
  activate() {
    if (this.active() || this.control().disabled) return;
    this.active.set(true);
    this.requests.next();
  }
  reload() {
    if (this.control().disabled) return;
    if (this.selectionError()) this.selection.next(this.control().value);
    this.active.set(true);
    this.requests.next();
  }
  move(delta: number) {
    this.page.update((page) => Math.max(1, page + delta));
    this.reload();
  }
  choose() {
    this.chosen.emit(this.known.get(this.control().value) ?? null);
  }
  pick(row: LookupOption) {
    this.control().setValue(row.id);
    this.control().markAsDirty();
    this.choose();
  }
}
