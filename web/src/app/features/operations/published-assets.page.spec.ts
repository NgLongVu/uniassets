import { AuthService } from '../../core/auth/auth.service';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { OperationsApi } from './operations.api';
import { PublishedAssetsPage } from './published-assets.page';

describe('Published source browsing', () => {
  const get = vi.fn();
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    TestBed.configureTestingModule({
      imports: [PublishedAssetsPage],
      providers: [{ provide: AuthService, useValue: { has: () => false } }, provideRouter([]), { provide: OperationsApi, useValue: { get } }],
    });
  });

  it('handles form submission without native reload and preserves the search in navigation', async () => {
    const fixture = TestBed.createComponent(PublishedAssetsPage);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.componentInstance.search.setValue('máy tính');
    const event = new Event('submit', { bubbles: true, cancelable: true });
    fixture.nativeElement.querySelector('form').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { search: 'máy tính', page: null } }),
    );
  });

  it('clears stale data and allows retry after an API failure', async () => {
    const fixture = TestBed.createComponent(PublishedAssetsPage);
    await fixture.whenStable();
    get.mockRejectedValueOnce(new Error('Mất kết nối'));
    await fixture.componentInstance.load();
    fixture.detectChanges();
    expect(fixture.componentInstance.rows()).toEqual([]);
    expect(fixture.componentInstance.total()).toBe(0);
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();
    await fixture.componentInstance.load();
    fixture.detectChanges();
    expect(fixture.componentInstance.error()).toBe('');
  });
});
