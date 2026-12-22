import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, NotFoundException, UnauthorizedException } from '@nestjs/common';

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_DISABLED'
  | 'ACCOUNT_DELETED'
  | 'ACCOUNT_ALREADY_DELETED'
  | 'USERNAME_TAKEN'
  | 'PASSWORD_MISMATCH'
  | 'PASSWORD_CHANGED_CONCURRENTLY'
  | 'INVALID_RESET_TOKEN'
  | 'SETUP_ALREADY_COMPLETED'
  | 'INVALID_SETUP_SECRET'
  | 'SESSION_REVOKED'
  | 'TOKEN_EXPIRED'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'CANNOT_MODIFY_SELF'
  | 'LAST_ADMIN_PROTECTED'
  | 'INVALID_ACCOUNT_STATUS'
  | 'RESERVED_SETTING'
  | 'MAIN_PROFILE_EXISTS'
  | 'DRIVE_NOT_CONFIGURED'
  | 'DRIVE_NOT_CONNECTED'
  | 'DRIVE_OAUTH_FAILED'
  | 'DRIVE_OAUTH_STATE_INVALID'
  | 'DRIVE_TOKEN_REFRESH_FAILED'
  | 'DRIVE_UPLOAD_FAILED'
  | 'DRIVE_DOWNLOAD_FAILED'
  | 'DRIVE_QUOTA_EXCEEDED'
  | 'DRIVE_RATE_LIMITED'
  | 'DRIVE_API_ERROR'
  | 'DRIVE_FILE_MISSING'
  | 'FILE_TOO_LARGE'
  | 'FILE_REQUIRED'
  | 'INVALID_FILE_TYPE'
  | 'FILE_TYPE_MISMATCH'
  | 'INVALID_FILE_CONTENT'
  | 'IMPORT_INVALID_FILE'
  | 'IMPORT_TOO_MANY_ROWS'
  | 'IMPORT_ALREADY_COMMITTED'
  | 'EXPORT_NOT_READY'
  | 'REPORT_INVALID_RANGE';

export class AuthError {
  static unauthorized(code: AuthErrorCode, message: string): HttpException {
    return new UnauthorizedException({ code, message });
  }

  static forbidden(code: AuthErrorCode, message: string): HttpException {
    return new ForbiddenException({ code, message });
  }

  static conflict(code: AuthErrorCode, message: string): HttpException {
    return new ConflictException({ code, message });
  }

  static badRequest(code: AuthErrorCode, message: string): HttpException {
    return new BadRequestException({ code, message });
  }

  static notFound(message = 'Resource not found'): HttpException {
    return new NotFoundException({ code: 'NOT_FOUND', message });
  }

  static tooManyRequests(retryAfterSeconds?: number): HttpException {
    return new HttpException(
      {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
        ...(retryAfterSeconds !== undefined ? { retryAfter: retryAfterSeconds } : {}),
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  static withStatus(status: HttpStatus, code: AuthErrorCode, message: string): HttpException {
    return new HttpException({ code, message }, status);
  }
}
