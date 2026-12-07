import { describe, expect, it, beforeEach } from 'vitest';
import { createAccessToken, verifyAccessToken } from './jwt';

describe('jwt HS256', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = 'unit-test-secret';
    process.env.NODE_ENV = 'test';
  });

  it('signs and verifies a token', () => {
    const token = createAccessToken({
      sub: 'user-1',
      tenantId: 'tenant-1',
      role: 'MART_ADMIN',
      email: 'a@b.c',
    });
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe('user-1');
    expect(payload.tenantId).toBe('tenant-1');
    expect(payload.role).toBe('MART_ADMIN');
  });

  it('rejects alg:none style unsigned tokens', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({
        sub: 'x',
        tenantId: 't',
        role: 'MART_ADMIN',
        email: 'x@y.z',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    expect(() => verifyAccessToken(`${header}.${body}.dev`)).toThrow(/algorithm|signature/i);
  });

  it('rejects tampered payloads', () => {
    const token = createAccessToken({
      sub: 'user-1',
      tenantId: 'tenant-1',
      role: 'CASHIER',
      email: 'a@b.c',
    });
    const parts = token.split('.');
    const tamperedBody = Buffer.from(
      JSON.stringify({
        sub: 'user-1',
        tenantId: 'other-tenant',
        role: 'MART_ADMIN',
        email: 'a@b.c',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString('base64url');
    expect(() => verifyAccessToken(`${parts[0]}.${tamperedBody}.${parts[2]}`)).toThrow(
      /signature/i,
    );
  });
});
