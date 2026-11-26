import { isApiRequest } from './runtime-config';

describe('Bearer token destination allowlist', () => {
  const origin = 'https://uniassets.example';
  it('allows API routes and query parameters on the configured origin', () => {
    expect(isApiRequest('/api/v1/auth/me', '/api/v1', origin)).toBe(true);
    expect(isApiRequest('/api/v1/units?search=a', '/api/v1', origin)).toBe(true);
  });
  it('never sends tokens to another host or a lookalike path', () => {
    expect(isApiRequest('https://other.example/api/v1/auth/me', '/api/v1', origin)).toBe(false);
    expect(isApiRequest('//other.example/api/v1', '/api/v1', origin)).toBe(false);
    expect(isApiRequest('/api/v10/accounts', '/api/v1', origin)).toBe(false);
    expect(isApiRequest('/api/v1/../../outside', '/api/v1', origin)).toBe(false);
  });
});
