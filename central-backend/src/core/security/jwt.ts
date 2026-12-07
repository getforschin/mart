import { createHmac, timingSafeEqual } from 'crypto';
import { JwtPayload } from './authentication';

function toBase64Url(value: string | Buffer): string {
  const buf = typeof value === 'string' ? Buffer.from(value, 'utf-8') : value;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(value: string): Buffer {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLength), 'base64');
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret === 'change-this-to-a-secure-random-string-in-production') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET must be set to a strong value in production');
    }
    // Deterministic local-dev fallback so login works out of the box.
    return 'mart-dev-only-jwt-secret-do-not-use-in-prod';
  }
  return secret;
}

export function createAccessToken(
  payload: Omit<JwtPayload, 'iat' | 'exp'>,
  expiresInSeconds = 86400,
): string {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = toBase64Url(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + expiresInSeconds,
    }),
  );
  const signingInput = `${header}.${body}`;
  const signature = createHmac('sha256', getJwtSecret()).update(signingInput).digest();
  return `${signingInput}.${toBase64Url(signature)}`;
}

export function verifyAccessToken(token: string): JwtPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT token structure');
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  let header: { alg?: string; typ?: string };
  try {
    header = JSON.parse(fromBase64Url(headerSegment).toString('utf-8')) as {
      alg?: string;
      typ?: string;
    };
  } catch {
    throw new Error('Malformed JWT header');
  }

  if (header.alg !== 'HS256') {
    throw new Error('Unsupported or insecure JWT algorithm');
  }

  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expected = createHmac('sha256', getJwtSecret()).update(signingInput).digest();
  const actual = fromBase64Url(signatureSegment);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new Error('JWT signature verification failed');
  }

  const payload = JSON.parse(fromBase64Url(payloadSegment).toString('utf-8')) as JwtPayload;
  if (!payload.sub || !payload.tenantId || !payload.role) {
    throw new Error('JWT payload missing required claims');
  }
  if (payload.exp !== undefined && payload.exp * 1000 < Date.now()) {
    throw new Error('JWT token has expired');
  }
  return payload;
}
