import { InjectionToken } from '@angular/core';

export interface RuntimeConfig { authority: string; clientId: string; apiBaseUrl: string; }
export const RUNTIME_CONFIG = new InjectionToken<RuntimeConfig>('UniAssets runtime configuration');

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  const response = await fetch('/config.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('Không tải được cấu hình ứng dụng.');
  const config = await response.json() as RuntimeConfig;
  const authority = new URL(config.authority);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(authority.hostname);
  if ((authority.protocol !== 'https:' && !(authority.protocol === 'http:' && loopback)) ||
      !config.clientId || !config.apiBaseUrl.startsWith('/api/')) throw new Error('Cấu hình ứng dụng không hợp lệ.');
  return config;
}

export function isApiRequest(url: string, base: string, origin: string): boolean {
  const target = new URL(url, origin);
  const api = new URL(base, origin);
  return target.origin === api.origin && (target.pathname === api.pathname || target.pathname.startsWith(api.pathname + '/'));
}
