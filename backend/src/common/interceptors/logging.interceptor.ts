import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

export function sanitizeRequestPath(url: string): string {
  const queryIndex = url.indexOf('?');
  const withoutQuery = queryIndex === -1 ? url : url.slice(0, queryIndex);
  const hashIndex = withoutQuery.indexOf('#');
  return hashIndex === -1 ? withoutQuery : withoutQuery.slice(0, hashIndex);
}

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const method = String(req.method ?? 'UNKNOWN');
    const path = sanitizeRequestPath(String(req.originalUrl ?? req.url ?? ''));
    const now = Date.now();

    return next
      .handle()
      .pipe(
        tap(() =>
          this.logger.log(`${method} ${path} completed in ${Date.now() - now}ms`),
        ),
      );
  }
}
