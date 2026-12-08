import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CookieOptions, Response } from 'express';

@Injectable()
export class CookieService {
  constructor(private readonly config: ConfigService) {}

  private baseOptions(): CookieOptions {
    return {
      secure: this.config.get<boolean>('cookie.secure', false),
      sameSite: this.config.get<'lax' | 'strict' | 'none'>('cookie.sameSite', 'lax'),
      domain: this.config.get<string>('cookie.domain') || undefined,
    };
  }

  setRefreshToken(res: Response, token: string, maxAgeMs: number): void {
    res.cookie(this.config.get<string>('cookie.refreshName', 'humans_refresh_token'), token, {
      ...this.baseOptions(),
      httpOnly: true,
      path: '/api/v1/auth',
      maxAge: maxAgeMs,
    });
  }

  clearRefreshToken(res: Response): void {
    res.clearCookie(
      this.config.get<string>('cookie.refreshName', 'humans_refresh_token'),
      {
        ...this.baseOptions(),
        httpOnly: true,
        path: '/api/v1/auth',
      },
    );
  }

  setCsrfToken(res: Response, token: string, maxAgeMs: number): void {
    res.cookie(this.config.get<string>('cookie.csrfName', 'humans_csrf'), token, {
      ...this.baseOptions(),
      httpOnly: false,
      path: '/',
      maxAge: maxAgeMs,
    });
  }

  clearCsrfToken(res: Response): void {
    res.clearCookie(this.config.get<string>('cookie.csrfName', 'humans_csrf'), {
      ...this.baseOptions(),
      httpOnly: false,
      path: '/',
    });
  }
}
