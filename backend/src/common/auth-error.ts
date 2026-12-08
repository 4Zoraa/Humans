import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, NotFoundException, UnauthorizedException } from '@nestjs/common';

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_DISABLED'
  | 'ACCOUNT_DELETED'
  | 'ACCOUNT_ALREADY_DELETED'
  | 'USERNAME_TAKEN'
  | 'PASSWORD_MISMATCH'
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
  | 'RESERVED_SETTING';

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

  static tooManyRequests(): HttpException {
    return new HttpException(
      { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
