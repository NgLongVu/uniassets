import { AuthService } from '../../core/auth/auth.service';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { OperationsApi } from './operations.api';
import { AssetIntakePage } from './asset-intake.page';

describe('Asset intake source browsing', () => {
  const get = vi.fn();
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    TestBed.configureTestingModule({
      imports: [AssetIntakePage],
      providers: [
        { provide: AuthService, useValue: { has: () => false } },
        provideRouter([]),
        { provide: OperationsApi, useValue: { get } },
      ],
    });
  });

  it('handles form submission without native reload and preserves the search in navigation', async () => {
    const fixture = TestBed.createComponent(AssetIntakePage);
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
    const fixture = TestBed.createComponent(AssetIntakePage);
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

describe('Asset intake navigation', () => {
  it('redirects the old source URL into assets while retaining search and page', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: AuthService, useValue: { actor: () => ({ userId: 'user' }), has: () => false } },
        {
          provide: OperationsApi,
          useValue: {
            get: vi.fn().mockResolvedValue({ items: [], total: 0, page: 2, pageSize: 20 }),
          },
        },
      ],
    });
    const harness = await RouterTestingHarness.create('/published-assets?search=may&page=2');
    const router = TestBed.inject(Router);
    const current = router.parseUrl(router.url);
    expect(current.root.children['primary'].segments.map((segment) => segment.path)).toEqual([
      'assets',
      'intake',
    ]);
    expect(current.queryParams).toEqual({ search: 'may', page: '2' });
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Tiếp nhận tài sản',
    );
  });
});
