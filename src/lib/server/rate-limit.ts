// Simple sliding-window rate limiter per participant/IP for bid requests
const buckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests = 12, windowMs = 3000): boolean {
  const now = Date.now();
  const prev = buckets.get(key) || [];
  const valid = prev.filter((ts) => now - ts < windowMs);
  if (valid.length >= maxRequests) {
    buckets.set(key, valid);
    return false;
  }
  valid.push(now);
  buckets.set(key, valid);
  return true;
}
