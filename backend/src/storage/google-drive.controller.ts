import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/interfaces';
import { GoogleDriveService } from './google-drive.service';

@Controller('storage/google')
export class GoogleDriveController {
  constructor(
    private readonly drive: GoogleDriveService,
    private readonly config: ConfigService,
  ) {}

  @Get('status')
  @Roles(UserRole.ADMIN)
  status() {
    return this.drive.getStatus();
  }

  @Post('connect')
  @Roles(UserRole.ADMIN)
  connect(@CurrentUser() admin: AuthUser) {
    return this.drive.beginConnect(admin);
  }

  /**
   * Public browser redirect target for the OAuth flow. Security rests on the
   * single-use, expiry-bound state parameter — never on session cookies.
   */
  @Get('callback')
  @Public()
  async callback(
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') oauthError?: string,
  ) {
    const result = await this.drive.handleCallback({
      code,
      state,
      error: oauthError,
    });
    const frontendUrl = this.config.get<string>('frontendUrl', 'http://localhost:5173');
    if (result.status === 'connected') {
      res.redirect(`${frontendUrl}/pengaturan?drive=connected`);
      return;
    }
    res.redirect(
      `${frontendUrl}/pengaturan?drive=error&reason=${encodeURIComponent(result.reason)}`,
    );
  }

  @Post('disconnect')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  disconnect(@CurrentUser() admin: AuthUser) {
    return this.drive.disconnect(admin);
  }

  @Get('quota')
  @Roles(UserRole.ADMIN)
  quota() {
    return this.drive.getQuota();
  }

  @Get('monitoring')
  @Roles(UserRole.ADMIN)
  monitoring() {
    return this.drive.getMonitoring();
  }

  @Post('sync')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  sync(@CurrentUser() admin: AuthUser) {
    return this.drive.sync(admin);
  }
}
