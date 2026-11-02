import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { OperationsApi } from './operations.api';
import { CashflowReport } from './cashflow-report';
import { CashflowPeriod, cashflowParams, localCashDate } from './cashflow.api';

describe('Thu chi theo thời gian', () => {
  const filter: CashflowPeriod = {
    period: 'month',
    year: 2024,
    month: 2,
    from: '2024-02-01',
    to: '2024-02-29',
    unitId: 'faculty',
    roomId: '',
    direction: '',
  };
  const empty = {
    from: '2024-02-01',
    to: '2024-02-29',
    income: 0,
    expense: 0,
    net: 0,
    categories: [],
    entries: { items: [], total: 0, page: 1, pageSize: 20 },
  };
  const get = vi.fn();
  const download = vi.fn();
  beforeEach(() => {
    get.mockReset().mockImplementation(async (route) => (route === 'units' ? [] : empty));
    download.mockReset().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        { provide: OperationsApi, useValue: { get, download } },
        { provide: AuthService, useValue: { has: () => true, actor: signal({ permissions: [] }) } },
      ],
    });
  });
  function create() {
    const page = TestBed.runInInjectionContext(() => new CashflowReport());
    page.filter.setValue(filter);
    return page;
  }
  it('sends month and year filters without stale date range fields', () => {
    expect(cashflowParams(filter)).toEqual({
      period: 'month',
      year: '2024',
      month: '2',
      unitId: 'faculty',
      includeDescendants: 'true',
    });
    expect(cashflowParams({ ...filter, period: 'year', month: 99 })).toEqual({
      period: 'year',
      year: '2024',
      unitId: 'faculty',
      includeDescendants: 'true',
    });
    expect(cashflowParams({ ...filter, period: 'range' })).toEqual({
      period: 'range',
      from: '2024-02-01',
      to: '2024-02-29',
      unitId: 'faculty',
      includeDescendants: 'true',
    });
  });
  it('rejects reversed dates, invalid calendar days and invalid month/year', () => {
    for (const value of [
      { ...filter, month: 13 },
      { ...filter, year: 0 },
      { ...filter, period: 'range', from: '2024-03-01' },
      { ...filter, period: 'range', to: '2023-02-29' },
    ])
      expect(() => cashflowParams(value)).toThrow();
  });
  it('uses the Vietnam calendar date even across a UTC day boundary', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2024-01-31T18:00:00Z'));
      expect(localCashDate()).toBe('2024-02-01');
    } finally {
      vi.useRealTimers();
    }
  });
  it('exports the last displayed filter when the user has edited an unapplied filter', async () => {
    const page = create();
    await page.load();
    page.filter.controls.year.setValue(2025);
    await page.export();
    expect(download).toHaveBeenCalledWith(
      'reports/cashflow/export',
      'ThuChi.xlsx',
      cashflowParams(filter),
    );
  });
  it('does not display old totals or allow export after a loading failure', async () => {
    const page = create();
    await page.load();
    get.mockRejectedValue(new Error('Mất kết nối'));
    await page.load();
    await page.export();
    expect(page.report()).toBeNull();
    expect(page.failedLoad()).toBe(true);
    expect(download).not.toHaveBeenCalled();
  });
  it('ignores a slow response for an earlier period', async () => {
    let resolve!: (value: unknown) => void;
    let requests = 0;
    get.mockImplementation(async (route) =>
      route === 'units'
        ? []
        : ++requests === 1
          ? new Promise((r) => {
              resolve = r;
            })
          : { ...empty, expense: 200 },
    );
    const page = create();
    const first = page.load();
    await vi.waitFor(() => expect(requests).toBe(1));
    page.filter.controls.month.setValue(3);
    await page.load();
    resolve({ ...empty, expense: 100 });
    await first;
    expect(page.report()?.expense).toBe(200);
    expect(page.applied()['month']).toBe('3');
  });
});
