import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthError } from '../../common/auth-error';

interface Bucket {
  failures: number;
  pending: number;
  resetAt: number;
}

@Injectable()
export class LoginThrottleService {
  private readonly buckets = new Map<string, Bucket>();
  private readonly maxBuckets: number;

  constructor(private readonly config: ConfigService) {
    this.maxBuckets = Math.max(
      1,
      this.config.get<number>('throttle.loginMaxBuckets', 10_000),
    );
  }

  get size(): number {
    return this.buckets.size;
  }

  has(key: string): boolean {
    return this.buckets.has(key);
  }

  acquire(key: string): void {
    const now = Date.now();
    const ttl = this.config.get<number>('throttle.loginTtlMs', 60_000);
    const limit = this.config.get<number>('throttle.loginLimit', 5);
    let bucket = this.buckets.get(key);

    if (bucket && bucket.resetAt <= now) {
      this.buckets.delete(key);
      bucket = undefined;
    }

    if (!bucket) {
      this.ensureCapacity(now);
      this.buckets.set(key, { failures: 0, pending: 1, resetAt: now + ttl });
      return;
    }

    if (bucket.failures + bucket.pending >= limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      throw AuthError.tooManyRequests(retryAfter);
    }

    bucket.pending += 1;
    this.touch(key);
  }

  recordFailure(key: string): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    bucket.pending = Math.max(0, bucket.pending - 1);
    bucket.failures += 1;
  }

  recordSuccess(key: string): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    bucket.pending = Math.max(0, bucket.pending - 1);
    bucket.failures = 0;
    if (bucket.pending === 0) {
      this.buckets.delete(key);
    }
  }

  release(key: string): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    bucket.pending = Math.max(0, bucket.pending - 1);
    if (bucket.pending === 0 && bucket.failures === 0) {
      this.buckets.delete(key);
    }
  }

  reset(): void {
    this.buckets.clear();
  }

  private touch(key: string): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    this.buckets.delete(key);
    this.buckets.set(key, bucket);
  }

  private ensureCapacity(now: number): void {
    if (this.buckets.size < this.maxBuckets) return;

    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }

    while (this.buckets.size >= this.maxBuckets) {
      const victim = this.oldestEvictable();
      if (victim === undefined) break;
      this.buckets.delete(victim);
    }
  }

  private oldestEvictable(): string | undefined {
    for (const [key, bucket] of this.buckets) {
      if (bucket.pending === 0) return key;
    }
    const first = this.buckets.keys().next();
    return first.done ? undefined : first.value;
  }
}
