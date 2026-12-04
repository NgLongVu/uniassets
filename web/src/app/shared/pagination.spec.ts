import { TestBed } from '@angular/core/testing';
import { loadPage, pageCount, Pagination, validPageSize } from './pagination';

describe('pagination', () => {
  it('chỉ nhận cỡ trang hợp lệ, mặc định 20', () => {
    expect(validPageSize('50')).toBe(50);
    expect(validPageSize('1000')).toBe(20);
    expect(validPageSize(null)).toBe(20);
  });

  it('luôn có ít nhất một trang', () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(41, 20)).toBe(3);
  });

  it('tải lại trang cuối khi trang yêu cầu vượt quá tổng', async () => {
    const calls: number[] = [];
    const data = await loadPage(
      async (page, pageSize) => {
        calls.push(page);
        return { items: [], total: 25, page, pageSize };
      },
      9,
      20,
    );
    expect(calls).toEqual([9, 2]);
    expect(data.page).toBe(2);
  });

  it('ô số dòng hiển thị đúng cỡ trang hiện tại', () => {
    const fixture = TestBed.createComponent(Pagination);
    fixture.componentRef.setInput('pageSize', 20);
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('select') as HTMLSelectElement).value).toBe('20');
    fixture.componentRef.setInput('pageSize', 50);
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('select') as HTMLSelectElement).value).toBe('50');
  });

  it('hiển thị dấu … khi có nhiều trang', () => {
    const fixture = TestBed.createComponent(Pagination);
    fixture.componentRef.setInput('total', 200);
    fixture.componentRef.setInput('page', 5);
    expect(fixture.componentInstance.numbers()).toEqual([1, 0, 4, 5, 6, 0, 10]);
  });
});
