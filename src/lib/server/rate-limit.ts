// Bounded sliding-window rate limiter per participant/IP to prevent memory leaks
const buckets = new Map<string, number[]>();
const MAX_BUCKETS = 4000;
const STALE_MS = 5 * 60 * 1000;
let ops = 0;

function pruneStale(now: number) {
  for (const [key, timestamps] of buckets) {
    const newest = timestamps[timestamps.length - 1] ?? 0;
    if (now - newest > STALE_MS) {
      buckets.delete(key);
    }
  }
  while (buckets.size > MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

export function checkRateLimit(key: string, maxRequests = 12, windowMs = 3000): boolean {
  const now = Date.now();
  ops++;
  if (ops % 200 === 0 || buckets.size > MAX_BUCKETS) {
    pruneStale(now);
  }
  const prev = buckets.get(key) || [];
  const valid = prev.filter((ts) => now - ts < windowMs);
  if (valid.length >= maxRequests) {
    buckets.set(key, valid);
    return false;
  }
  valid.push(now);
  // Refresh insertion order for FIFO eviction safety
  buckets.delete(key);
  buckets.set(key, valid);
  return true;
}

export function __getRateLimitBucketCount(): number {
  return buckets.size;
}
