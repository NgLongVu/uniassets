import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { RUNTIME_CONFIG } from '../../core/config/runtime-config';

export interface Grant {
  roleCode: string;
  roleName?: string;
  unitId: string | null;
  scopeType: string;
}
export interface UserRow {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  createdAt: string;
  version: string;
  grants: Grant[];
}
export interface RoleRow {
  code: string;
  name: string;
  permissions: string[];
}
export interface UnitRow {
  id: string;
  name: string;
  type: string;
  parentId: string | null;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'Không kết nối được máy chủ. Hãy kiểm tra kết nối và thử lại.';
    if (error.status === 401) return 'Phiên đăng nhập đã hết hiệu lực. Hãy đăng nhập lại.';
    if (error.error?.errors)
      return Object.values(error.error.errors as Record<string, string[]>)
        .flat()
        .join(' ');
    return error.error?.title ?? 'Không thể thực hiện thao tác. Hãy tải lại dữ liệu.';
  }
  return 'Không thể thực hiện thao tác.';
}
@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(RUNTIME_CONFIG).apiBaseUrl;
  list(search: string, page: number, pageSize = 20) {
    return firstValueFrom(
      this.http.get<Page<UserRow>>(this.base + '/users', { params: { search, page, pageSize } }),
    );
  }
  roles() {
    return firstValueFrom(this.http.get<RoleRow[]>(this.base + '/roles'));
  }
  units() {
    return firstValueFrom(this.http.get<UnitRow[]>(this.base + '/units'));
  }
  create(input: { email: string; fullName: string; password: string }) {
    return firstValueFrom(this.http.post<UserRow>(this.base + '/users', input));
  }
  update(id: string, action: string, input: unknown) {
    return firstValueFrom(
      this.http.put<UserRow | null>(
        `${this.base}/users/${encodeURIComponent(id)}/${action}`,
        input,
      ),
    );
  }
  delete(user: UserRow) {
    return firstValueFrom(
      this.http.delete(`${this.base}/users/${encodeURIComponent(user.id)}`, {
        params: { version: user.version },
      }),
    );
  }
  permissions(code: string, permissions: string[]) {
    return firstValueFrom(
      this.http.put<RoleRow>(`${this.base}/roles/${encodeURIComponent(code)}/permissions`, {
        permissions,
      }),
    );
  }
}
