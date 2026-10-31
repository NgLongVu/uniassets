import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RUNTIME_CONFIG } from '../core/config/runtime-config';
import { Page } from '../features/users/users.api';
export interface LookupOption {
  version?: string;
  id: string;
  label: string;
  unitId: string;
  roomId: string | null;
  status: string | null;
}
@Injectable({ providedIn: 'root' })
export class LookupApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(RUNTIME_CONFIG);
  page(kind: 'assets' | 'rooms', params: Record<string, string | number>) {
    return this.http.get<Page<LookupOption>>(this.config.apiBaseUrl + '/lookups/' + kind, {
      params: { pageSize: 20, ...params },
    });
  }
}
