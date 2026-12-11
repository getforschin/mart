import { timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { createAppError } from '../interceptors/error-handler.middleware';
import { verifyAccessToken } from './jwt';

export interface AuthenticatedRequest extends Request {
  tenantId?: string;
  userId?: string;
  userRole?: string;
  authMethod?: 'jwt' | 'device' | 'legacy';
}

export interface JwtPayload {
  sub: string;
  tenantId: string;
  role: string;
  email: string;
  iat?: number;
  exp?: number;
}

function headerValue(request: Request, name: string): string | undefined {
  const raw = request.headers[name.toLowerCase()];
  if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
  return undefined;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function requireTenantId(request: AuthenticatedRequest): string {
  const tenantId = headerValue(request, 'x-tenant-id');
  if (!tenantId) {
    throw new Error('Missing or invalid X-Tenant-Id header');
  }
  request.tenantId = tenantId;
  return tenantId;
}

function authRequireToken(): boolean {
  const mode = (process.env.AUTH_REQUIRE_TOKEN ?? 'true').toLowerCase();
  return mode !== 'false' && mode !== '0' && mode !== 'off';
}

function allowDevToken(): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  const flag = (process.env.ALLOW_DEV_TOKEN ?? 'false').toLowerCase();
  return flag === 'true' || flag === '1' || flag === 'on';
}

function tryDeviceKey(request: AuthenticatedRequest, tenantId: string): boolean {
  const provided =
    headerValue(request, 'x-device-key') ?? headerValue(request, 'x-sync-key');
  const expected = process.env.SYNC_DEVICE_KEY?.trim();
  if (!provided || !expected) return false;
  if (!safeEqual(provided, expected)) return false;
  request.tenantId = tenantId;
  request.userId = 'device-sync';
  request.userRole = 'DEVICE_SYNC';
  request.authMethod = 'device';
  return true;
}

function authenticateBearer(
  request: AuthenticatedRequest,
  tenantId: string,
  token: string,
): JwtPayload {
  if (token === 'dev') {
    if (!allowDevToken()) {
      throw new Error('Dev bearer token is disabled');
    }
    const payload: JwtPayload = {
      sub: '00000000-0000-0000-0000-000000000003',
      tenantId,
      role: 'MART_ADMIN',
      email: 'admin@demo-mart.local',
    };
    request.tenantId = payload.tenantId;
    request.userId = payload.sub;
    request.userRole = payload.role;
    request.authMethod = 'legacy';
    return payload;
  }

  const payload = verifyAccessToken(token);
  if (payload.tenantId !== tenantId) {
    throw new Error('JWT tenantId does not match X-Tenant-Id');
  }
  request.tenantId = payload.tenantId;
  request.userId = payload.sub;
  request.userRole = payload.role;
  request.authMethod = 'jwt';
  return payload;
}

/** Read catalog / validate cart / place or track order without JWT (tenant header only). */
function isPublicStorefrontPath(method: string, path: string): boolean {
  const m = method.toUpperCase();
  const p = path.split('?')[0] || '';

  // Customer storefront product browse / name search (read-only).
  if (m === 'GET' && p.includes('/api/v1/catalog/products')) {
    return true;
  }

  if (!p.includes('/api/v1/ecommerce')) return false;
  if (m === 'GET' && (p.includes('/ecommerce/catalog') || /\/ecommerce\/orders\/[^/]+$/.test(p))) {
    return true;
  }
  if (m === 'POST' && (p.includes('/ecommerce/cart/validate') || /\/ecommerce\/orders\/?$/.test(p))) {
    return true;
  }
  return false;
}

/**
 * tenantHeader is the primary TSOA scheme used by controllers.
 * Hardened behavior:
 *  - Always requires X-Tenant-Id
 *  - When AUTH_REQUIRE_TOKEN=true (default): also requires Bearer JWT or X-Device-Key
 *  - Bearer tokens are HS256-verified; unsigned / alg:none tokens are rejected
 */
export function expressAuthentication(
  request: AuthenticatedRequest,
  securityName: string,
  _scopes?: string[],
): Promise<JwtPayload | Record<string, string>> {
  try {
    if (securityName === 'tenantHeader' || securityName === 'apiAccess') {
      const tenantId = requireTenantId(request);

      const authHeader = headerValue(request, 'authorization');
      if (authHeader?.toLowerCase().startsWith('bearer ')) {
        const token = authHeader.slice(7).trim();
        if (!token) {
          return Promise.reject(new Error('Empty bearer token'));
        }
        return Promise.resolve(authenticateBearer(request, tenantId, token));
      }

      if (tryDeviceKey(request, tenantId)) {
        return Promise.resolve({
          tenantId,
          sub: 'device-sync',
          role: 'DEVICE_SYNC',
          email: 'device@local',
        });
      }

      // Public storefront barcode resolve (read-only) may proceed with tenant header alone.
      const publicBarcode =
        (process.env.PUBLIC_BARCODE_RESOLVE ?? 'true').toLowerCase() !== 'false';
      const path = request.path || request.url || '';
      if (
        publicBarcode &&
        request.method === 'GET' &&
        (path.includes('/barcode/resolve') || path.includes('/api/v1/barcode/'))
      ) {
        request.authMethod = 'legacy';
        return Promise.resolve({ tenantId });
      }

      // Public Q-commerce read + cart validate + place (SPA embeds tenant; place still
      // preferred with device key when AUTH_REQUIRE_TOKEN + SYNC_DEVICE_KEY are set).
      const publicStorefront =
        (process.env.PUBLIC_STOREFRONT_API ?? 'true').toLowerCase() !== 'false';
      if (publicStorefront && isPublicStorefrontPath(request.method, path)) {
        request.authMethod = 'legacy';
        return Promise.resolve({ tenantId });
      }

      if (!authRequireToken()) {
        request.authMethod = 'legacy';
        return Promise.resolve({ tenantId });
      }

      const deviceKeyConfigured = Boolean(process.env.SYNC_DEVICE_KEY?.trim());
      return Promise.reject(
        createAppError(
          deviceKeyConfigured
            ? 'Authentication required: Bearer JWT or matching X-Device-Key'
            : 'Authentication required: Bearer JWT (SYNC_DEVICE_KEY is not set on API)',
          401,
          'UNAUTHORIZED',
          { deviceKeyConfigured },
        ),
      );
    }

    if (securityName === 'bearerAuth') {
      const tenantId = requireTenantId(request);
      const authHeader = headerValue(request, 'authorization');
      if (!authHeader?.toLowerCase().startsWith('bearer ')) {
        return Promise.reject(
          createAppError('Missing or invalid Authorization header', 401, 'UNAUTHORIZED'),
        );
      }
      const token = authHeader.slice(7).trim();
      if (!token) {
        return Promise.reject(createAppError('Empty bearer token', 401, 'UNAUTHORIZED'));
      }
      return Promise.resolve(authenticateBearer(request, tenantId, token));
    }

    return Promise.reject(
      createAppError(`Unsupported security scheme: ${securityName}`, 401, 'UNAUTHORIZED'),
    );
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) {
      return Promise.reject(error);
    }
    return Promise.reject(
      createAppError(
        error instanceof Error ? error.message : 'Authentication failed',
        401,
        'UNAUTHORIZED',
      ),
    );
  }
}
