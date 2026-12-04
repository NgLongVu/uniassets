import { Component, computed, input, output } from '@angular/core';

export interface PageSelection {
  page: number;
  pageSize: number;
}
interface PageResult<T> extends PageSelection {
  items: T[];
  total: number;
}
export const pageSizes = [10, 20, 50, 100] as const;
export function validPageSize(value: unknown): number {
  const size = Number(value);
  return pageSizes.some((x) => x === size) ? size : 20;
}
export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}
// Re-fetch the last valid page after deletion or a stale/deep-linked page number.
export async function loadPage<T>(
  read: (page: number, size: number) => Promise<PageResult<T>>,
  page: number,
  size: number,
): Promise<PageResult<T>> {
  const data = await read(page, size);
  const last = pageCount(data.total, size);
  return data.page > last ? read(last, size) : data;
}

@Component({
  selector: 'app-pagination',
  template: `
    <nav class="pager" [attr.aria-label]="'Phân trang ' + label()">
      <span class="summary" aria-live="polite"
        >{{ start() }}–{{ end() }} / {{ total() }} {{ label() }}</span
      >
      <label class="size"
        >Số dòng/trang
        <select [disabled]="disabled()" (change)="resize($event)">
          @for (size of sizes; track size) {
            <option [value]="size" [selected]="size === pageSize()">{{ size }}</option>
          }
        </select>
      </label>
      <div class="pages">
        <button
          type="button"
          (click)="go(1)"
          [disabled]="disabled() || page() <= 1"
          aria-label="Trang đầu"
          title="Trang đầu"
        >
          «
        </button>
        <button
          type="button"
          (click)="go(page() - 1)"
          [disabled]="disabled() || page() <= 1"
          aria-label="Trang trước"
          title="Trang trước"
        >
          ‹
        </button>
        @for (item of numbers(); track $index) {
          @if (item === 0) {
            <span class="gap" aria-hidden="true">…</span>
          } @else {
            <button
              type="button"
              (click)="go(item)"
              [disabled]="disabled()"
              [class.current]="item === page()"
              [attr.aria-current]="item === page() ? 'page' : null"
              [attr.aria-label]="'Trang ' + item"
            >
              {{ item }}
            </button>
          }
        }
        <button
          type="button"
          (click)="go(page() + 1)"
          [disabled]="disabled() || page() >= pages()"
          aria-label="Trang sau"
          title="Trang sau"
        >
          ›
        </button>
        <button
          type="button"
          (click)="go(pages())"
          [disabled]="disabled() || page() >= pages()"
          aria-label="Trang cuối"
          title="Trang cuối"
        >
          »
        </button>
      </div>
    </nav>
  `,
  styles: [
    `
      :host {
        display: block;
        margin-top: 16px;
      }
      .pager {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .summary {
        font-size: 13px;
        color: var(--muted, #526078);
      }
      .size {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12px;
        white-space: nowrap;
      }
      select {
        width: auto;
        min-width: 66px;
        min-height: 40px;
        padding: 8px;
      }
      .pages {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px;
      }
      button {
        min-width: 40px;
        min-height: 40px;
        padding: 6px 8px;
      }
      .current {
        color: white;
        background: var(--accent, #315df5);
        border-color: var(--accent, #315df5);
        font-weight: 600;
      }
      .gap {
        padding: 0 4px;
      }
      @media (max-width: 600px) {
        .pages {
          width: 100%;
        }
        button {
          min-width: 36px;
          min-height: 44px;
        }
      }
    `,
  ],
})
export class Pagination {
  readonly page = input(1);
  readonly pageSize = input(20);
  readonly total = input(0);
  readonly disabled = input(false);
  readonly label = input('bản ghi');
  readonly changed = output<PageSelection>();
  readonly sizes = pageSizes;
  readonly pages = computed(() => pageCount(this.total(), this.pageSize()));
  readonly start = computed(() =>
    this.total() === 0 ? 0 : (this.page() - 1) * this.pageSize() + 1,
  );
  readonly end = computed(() => Math.min(this.page() * this.pageSize(), this.total()));
  readonly numbers = computed(() => {
    const last = this.pages(),
      current = this.page();
    if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
    const visible = new Set([1, last]);
    const start = Math.max(2, Math.min(current - 1, last - 3));
    for (let n = start; n <= Math.min(last - 1, start + 2); n++) visible.add(n);
    const result: number[] = [];
    for (const n of [...visible].sort((a, b) => a - b)) {
      if (result.length && n - result[result.length - 1] === 2) result.push(n - 1);
      else if (result.length && n - result[result.length - 1] > 2) result.push(0);
      result.push(n);
    }
    return result;
  });
  go(page: number) {
    if (this.disabled() || page < 1 || page > this.pages() || page === this.page()) return;
    this.changed.emit({ page, pageSize: this.pageSize() });
  }
  resize(event: Event) {
    if (this.disabled()) return;
    const size = validPageSize((event.target as HTMLSelectElement).value);
    if (size !== this.pageSize()) this.changed.emit({ page: 1, pageSize: size });
  }
}
