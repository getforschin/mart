import { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const windowMs = Math.max(1000, Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000));
  const max = Math.max(10, Number(process.env.RATE_LIMIT_MAX ?? 300));
  const key = `${req.ip || 'unknown'}:${req.path.split('/').slice(0, 4).join('/')}`;
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  res.setHeader('X-RateLimit-Limit', String(max));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
  if (bucket.count > max) {
    res.status(429).json({
      success: false,
      errorCode: 'RATE_LIMITED',
      message: 'Too many requests — slow down and retry',
      timestamp: new Date().toISOString(),
    });
    return;
  }
  next();
}

// Opportunistic cleanup to avoid unbounded growth in long-lived processes.
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60_000).unref?.();
