import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthError } from '../../common/auth-error';

interface Bucket {
  count: number;
  resetAt: number;
}

@Injectable()
export class LoginThrottleService {
  private readonly buckets = new Map<string, Bucket>();
  private readonly maxBuckets = 10_000;

  constructor(private readonly config: ConfigService) {}

  assertAllowed(key: string): void {
    const now = Date.now();
    const ttl = this.config.get<number>('throttle.loginTtlMs', 60_000);
    const limit = this.config.get<number>('throttle.loginLimit', 5);
    const existing = this.buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      if (this.buckets.size >= this.maxBuckets) {
        this.prune(now);
      }
      if (this.buckets.size >= this.maxBuckets) {
        this.buckets.clear();
      }
      this.buckets.set(key, { count: 1, resetAt: now + ttl });
      return;
    }

    existing.count += 1;
    if (existing.count > limit) {
      throw AuthError.tooManyRequests();
    }
  }

  reset(): void {
    this.buckets.clear();
  }

  private prune(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}
