import { Page } from '../users/users.api';

export interface CashflowRow {
  id: string;
  version: string;
  occurredOn: string;
  direction: string;
  category: string;
  amount: number;
  documentNumber: string;
  description: string;
  counterparty: string;
  reference: string;
  unitId: string;
  unitName: string;
  roomId: string | null;
  roomName: string | null;
}
export interface CashflowReport {
  from: string;
  to: string;
  income: number;
  expense: number;
  net: number;
  categories: { direction: string; category: string; amount: number; count: number }[];
  entries: Page<CashflowRow>;
}
export const cashflowCategories = [
  { id: 'purchase', name: 'Mua sắm', direction: 'expense' },
  { id: 'repair', name: 'Sửa chữa', direction: 'expense' },
  { id: 'maintenance', name: 'Bảo trì', direction: 'expense' },
  { id: 'disposal', name: 'Thu thanh lý', direction: 'income' },
  { id: 'funding', name: 'Kinh phí tiếp nhận', direction: 'income' },
  { id: 'other', name: 'Khác', direction: '' },
];
export function localCashDate() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
export interface CashflowPeriod {
  period: string;
  year: number;
  month: number;
  from: string;
  to: string;
  unitId: string;
  roomId: string;
  direction: string;
}
export function cashflowParams(value: CashflowPeriod): Record<string, string> {
  if (!['month', 'year', 'range'].includes(value.period))
    throw new Error('Chọn cách lọc thời gian.');
  const params: Record<string, string> = { period: value.period, includeDescendants: 'true' };
  if (value.period === 'range') {
    const validDate = (date: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number(date.slice(0, 4)) >= 1900 &&
      Number(date.slice(0, 4)) <= 2200 &&
      !isNaN(Date.parse(date)) &&
      new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date;
    if (!validDate(value.from) || !validDate(value.to) || value.from > value.to)
      throw new Error('Chọn khoảng ngày hợp lệ; từ ngày không được sau đến ngày.');
    params['from'] = value.from;
    params['to'] = value.to;
  } else {
    if (!Number.isInteger(value.year) || value.year < 1900 || value.year > 2200)
      throw new Error('Năm phải từ 1900 đến 2200.');
    params['year'] = String(value.year);
    if (value.period === 'month') {
      if (!Number.isInteger(value.month) || value.month < 1 || value.month > 12)
        throw new Error('Tháng phải từ 1 đến 12.');
      params['month'] = String(value.month);
    }
  }
  for (const key of ['unitId', 'roomId', 'direction'] as const)
    if (value[key]) params[key] = value[key];
  return params;
}
