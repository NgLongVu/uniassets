import { Directive, Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { RUNTIME_CONFIG } from '../../core/config/runtime-config';
import { AuthService, canAccessRecord } from '../../core/auth/auth.service';
import { errorMessage, Page } from '../users/users.api';
import type { WorkflowReview } from './workflow-review';

export interface Versioned {
  review?: WorkflowReview | null;
  id: string;
  version: string;
  createdAt: string;
  updatedAt: string;
}
export interface OrgUnit {
  isContext?: boolean;
  directRooms?: number;
  subtreeRooms?: number;
  id: string;
  name: string;
  type: string;
  parentId: string | null;
  version: string;
}
export interface Building extends Versioned {
  code: string;
  name: string;
  unitId: string;
  address: string;
}
export interface StaffMember extends Versioned {
  code: string;
  fullName: string;
  unitId: string;
  jobTitle: string;
  userId: string | null;
}
export interface Room extends Versioned {
  responsiblePerson?: { code: string; fullName: string; jobTitle: string; email: string | null } | null;
  assetCount?: number | null;
  buildingId?: string | null;
  responsibleStaffId?: string | null;
  kind?: string;
  capacity?: number;
  code: string;
  name: string;
  unitId: string;
}
export interface RoomDirectoryRow {
  room: Room;
  responsiblePerson: Room['responsiblePerson'];
  assetCount: number | null;
}
export interface Asset extends Versioned {
  kind?: string;
  roomName?: string;
  code: string;
  name: string;
  category: string;
  unitId: string;
  roomId: string | null;
  status: string;
  price: number;
  bought: string | null;
  receivedOn?: string | null;
  serialNumber?: string | null;
  receiptReference?: string | null;
  warranty: string | null;
  note: string;
}
export interface Transfer extends Versioned {
  assetCode?: string | null;
  assetCategory?: string | null;
  assetPrice?: number | null;
  assetStatus?: string | null;
  creatorName?: string | null;
  processedByName?: string | null;
  recipients?: string[] | null;
  processedAt?: string | null;
  assetName?: string;
  fromUnitName?: string;
  fromRoomName?: string;
  toUnitName?: string;
  toRoomName?: string;
  assetId: string;
  fromUnitId: string;
  fromRoomId: string | null;
  toUnitId: string;
  toRoomId: string | null;
  receiver: string;
  reason: string;
  status: string;
  creatorId: string;
  processedBy: string | null;
}
export interface Ticket extends Versioned {
  assetCode?: string | null;
  assetPrice?: number | null;
  sentByName?: string | null;
  sentById?: string | null;
  returnedToName?: string | null;
  repairOutcome?: string | null;
  requiresHandover?: boolean;
  verifiedAt?: string | null;
  nextStep?: string | null;
  sentAt?: string | null;
  returnedAt?: string | null;
  assetVersion?: string;
  assetStatus?: string;
  assetName?: string;
  roomName?: string;
  unitName?: string;
  technicianName?: string;
  creatorName?: string | null;
  unitId: string;
  assetId: string | null;
  roomId: string | null;
  description: string;
  creatorId: string;
  technicianId: string | null;
  status: string;
  cost: number;
  result: string;
}
export interface Inventory extends Versioned {
  roomName?: string;
  name: string;
  roomId: string;
  unitId: string;
  unitIds: string[];
  status: string;
  finalizedBy?: string | null;
  finalizedAt?: string | null;
}
export interface InventoryItem {
  assetCode?: string | null;
  price?: number;
  id: string;
  assetId: string;
  unitId: string;
  name: string;
  expectedStatus: string;
  isActive: boolean;
  result: string | null;
  actualStatus: string | null;
  observedRoomId: string | null;
  observedRoomName?: string;
  note: string;
  attachments: string[];
}
export interface InventoryDetail {
  roomName?: string;
  creatorName?: string | null;
  finalizedByName?: string | null;
  header: Inventory;
  items: InventoryItem[];
  extras: { id: string; description: string; resolved: boolean; resolution: string }[];
}
export interface Summary {
  liquidated?: number;
  good?: number;
  unverified?: number;
  assets: number;
  assetValue: number;
  broken: number;
  repair: number;
  retired: number;
  openTickets: number;
  estimatedRepairCost: number;
  confirmedRepairCost: number;
  pendingTransfers: number;
  openInventories: number;
}
export interface History {
  id: string;
  actorId: string;
  action: string;
  detail: string;
  createdAt: string;
}
export const emptyVersion = '00000000-0000-0000-0000-000000000000';
// Số phiếu sửa chữa hiển thị cho người dùng, rút từ mã định danh của phiếu.
export const ticketNumber = (id: string) => 'SC-' + id.replace(/-/g, '').slice(0, 8).toUpperCase();
export const statusLabel = (value: string) =>
  (
    ({
      unverified: 'Chưa đối soát',
      good: 'Hoạt động tốt',
      broken: 'Hỏng',
      repair: 'Đang sửa',
      retired: 'Ngừng sử dụng',
      liquidated: 'Đã thanh lý',
      completed: 'Đã thanh lý',
      pending: 'Chờ nhận',
      confirmed: 'Đã nhận',
      cancelled: 'Đã hủy',
      new: 'Mới gửi',
      received: 'Đã phân công',
      progress: 'Đang xử lý',
      waiting: 'Chờ xác nhận',
      done: 'Hoàn tất',
      rejected: 'Từ chối',
      open: 'Đang mở',
      finalized: 'Đã chốt',
      present: 'Có mặt',
      missing: 'Thiếu',
      extra: 'Thừa',
    }) as Record<string, string>
  )[value] ?? value;
@Injectable({ providedIn: 'root' })
export class OperationsApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(RUNTIME_CONFIG).apiBaseUrl;
  get<T>(path: string, params: Record<string, string | number> = {}) {
    return firstValueFrom(this.http.get<T>(this.base + '/' + path, { params }));
  }
  post<T>(path: string, input: unknown) {
    return firstValueFrom(this.http.post<T>(this.base + '/' + path, input));
  }
  put<T>(path: string, input: unknown) {
    return firstValueFrom(this.http.put<T>(this.base + '/' + path, input));
  }
  delete(path: string, version: string) {
    return firstValueFrom(this.http.delete(this.base + '/' + path, { params: { version } }));
  }
  blob(path: string) {
    return firstValueFrom(this.http.get(this.base + '/' + path, { responseType: 'blob' }));
  }
  async all<T>(path: string, params: Record<string, string | number> = {}) {
    const rows: T[] = [];
    for (let page = 1; page <= 50; page++) {
      const data = await this.get<Page<T>>(path, { ...params, page, pageSize: 100 });
      rows.push(...data.items);
      if (rows.length >= data.total) return rows;
    }
    throw new Error('Danh mục quá lớn để chọn trực tiếp. Cần thu hẹp phạm vi.');
  }
  async download(path: string, filename: string, params: Record<string, string> = {}) {
    const blob = await firstValueFrom(
      this.http.get(this.base + '/' + path, { params, responseType: 'blob' }),
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
@Directive()
export abstract class OperationPage {
  readonly api = inject(OperationsApi);
  readonly auth = inject(AuthService);
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly failedLoad = signal(false);
  readonly units = signal<OrgUnit[]>([]);
  readonly rooms = signal<Room[]>([]);
  readonly assets = signal<Asset[]>([]);
  readonly statusLabel = statusLabel;
  readonly confirmation = signal<{ message: string; run: () => Promise<void> } | null>(null);
  abstract load(): Promise<void>;
  async references() {
    const units = this.auth.has('units.read')
      ? await this.api.get<OrgUnit[]>('units')
      : (this.auth
          .actor()
          ?.permissions.flatMap((p) => p.unitIds)
          .filter((x, i, a) => a.indexOf(x) === i)
          .map((id) => ({ id, name: id, type: '', parentId: null, version: '' })) ?? []);
    this.units.set(units);
  }
  async perform(run: () => Promise<unknown>, message: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await run();
      this.confirmation.set(null);
      await this.load();
      this.notice.set(message);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  async confirm() {
    const action = this.confirmation();
    if (action) {
      this.confirmation.set(null);
      await action.run();
    }
  }
  can(permission: string, unitId: string) {
    return (
      this.auth
        .actor()
        ?.permissions.some(
          (p) => p.permission === permission && (p.allUnits || p.unitIds.includes(unitId)),
        ) ?? false
    );
  }
  canRecord(permission: string, unitId: string, creatorId: string, technicianId?: string | null) {
    return canAccessRecord(this.auth.actor(), permission, unitId, creatorId, technicianId);
  }
  ticketNumber(id: string) {
    return ticketNumber(id);
  }
  unitName(id: string) {
    return this.units().find((x) => x.id === id)?.name ?? id;
  }
  roomName(id: string | null) {
    if (!id) return 'Chưa bố trí';
    const room = this.rooms().find((x) => x.id === id);
    return room ? room.code + ' · ' + room.name : id;
  }
  assetName(id: string | null) {
    if (!id) return 'Sự cố phòng';
    const asset = this.assets().find((x) => x.id === id);
    return asset ? asset.code + ' · ' + asset.name : id;
  }
  async fetch(run: () => Promise<void>) {
    this.loading.set(true);
    this.failedLoad.set(false);
    this.error.set('');
    try {
      await run();
    } catch (e) {
      this.failedLoad.set(true);
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
