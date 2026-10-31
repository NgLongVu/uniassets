import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { InMemoryWebStorage, User, UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { RUNTIME_CONFIG } from '../config/runtime-config';

export interface PermissionScope { permission: string; allUnits: boolean; unitIds: string[]; }
export interface CurrentAccess {
  userId: string; fullName: string; email: string; sessionId: string;
  roles: { roleCode: string; roleName: string; unitId: string | null; scopeType: string }[];
  permissions: PermissionScope[];
  recordScopes?: { mode: string; scope: PermissionScope }[];
}

export function canAccessRecord(actor: CurrentAccess | null, permission: string, unitId: string, creatorId: string, technicianId?: string | null): boolean {
  return !!actor?.permissions.some(p => p.permission === permission && (p.allUnits || p.unitIds.includes(unitId))) &&
    !!actor.recordScopes?.some(grant => grant.scope.permission === permission &&
      (grant.scope.allUnits || grant.scope.unitIds.includes(unitId)) &&
      (grant.mode === 'unit' || grant.mode === 'owner' && creatorId === actor.userId || grant.mode === 'assigned' && technicianId === actor.userId));
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly config = inject(RUNTIME_CONFIG);
  private readonly http = inject(HttpClient);
  private readonly manager = new UserManager({
    authority: this.config.authority, client_id: this.config.clientId,
    redirect_uri: window.location.origin + '/callback', response_type: 'code',
    scope: 'openid profile offline_access uniassets_api',
    loadUserInfo: false, automaticSilentRenew: false, monitorSession: false,
    // Only short-lived OIDC state/PKCE crosses the redirect; no tokens in web storage.
    stateStore: new WebStorageStateStore({ store: window.sessionStorage, prefix: 'uniassets.oidc.tx.' }),
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
    staleStateAgeInSeconds: 600, requestTimeoutInSeconds: 15,
  });
  private user: User | null = null;
  private refreshing: Promise<User | null> | null = null;
  readonly actor = signal<CurrentAccess | null>(null);

  async login(): Promise<void> {
    await this.manager.clearStaleState();
    await this.manager.signinRedirect();
  }

  async completeLogin(): Promise<void> {
    try {
      this.user = await this.manager.signinRedirectCallback();
      window.history.replaceState(window.history.state, '', '/callback');
      this.actor.set(await firstValueFrom(this.http.get<CurrentAccess>(this.config.apiBaseUrl + '/auth/me')));
    } catch (error) {
      window.history.replaceState(window.history.state, '', '/callback');
      await this.clear(); throw error;
    }
  }

  async accessToken(): Promise<string | null> {
    if (!this.user) return null;
    if ((this.user.expires_in ?? 0) > 45) return this.user.access_token;
    if (!this.user.refresh_token) { await this.clear(); return null; }
    this.refreshing ??= this.manager.signinSilent().then(user => {
      this.user = user; return user;
    }).catch(async () => { await this.clear(); return null; }).finally(() => { this.refreshing = null; });
    return (await this.refreshing)?.access_token ?? null;
  }

  async logout(): Promise<void> {
    // If revocation fails, keep the session available so logout can be retried.
    await firstValueFrom(this.http.post<void>(this.config.apiBaseUrl + '/auth/logout', {}));
    await this.clear();
  }

  async clear(): Promise<void> {
    this.user = null; this.actor.set(null);
    await this.manager.removeUser();
  }

  has(permission: string): boolean {
    return this.actor()?.permissions.some(p => p.permission === permission && (p.allUnits || p.unitIds.length > 0)) ?? false;
  }
}
