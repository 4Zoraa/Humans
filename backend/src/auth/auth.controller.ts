import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { Roles } from './decorators/roles.decorator';
import {
  AdminResetInitiateDto,
  ChangePasswordDto,
  InitialAdminDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
} from './dto';
import { AuthUser } from './interfaces';

const envPositiveInt = (key: string, fallback: number) => (): number => {
  const parsed = Number.parseInt(process.env[key] ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const authThrottle = (name: string, limit: number, ttlMs: number) => ({
  default: {
    limit: envPositiveInt(`THROTTLE_AUTH_${name}_LIMIT`, limit),
    ttl: envPositiveInt(`THROTTLE_AUTH_${name}_TTL_MS`, ttlMs),
  },
});

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle(authThrottle('REGISTER', 5, 60_000))
  @Post('register')
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    return this.authService.register(dto, req);
  }

  @Public()
  @Throttle(authThrottle('INITIAL_ADMIN', 5, 60_000))
  @Post('initial-admin')
  initialAdmin(
    @Body() dto: InitialAdminDto,
    @Headers('x-initial-admin-secret') setupSecret: string | undefined,
    @Req() req: Request,
  ) {
    return this.authService.initialAdmin(dto, setupSecret, req);
  }

  @Public()
  @Throttle(authThrottle('LOGIN', 20, 60_000))
  @HttpCode(HttpStatus.OK)
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.authService.login(dto, req, res);
  }

  @Public()
  @Throttle(authThrottle('REFRESH', 60, 60_000))
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-csrf-token') csrfToken: string | undefined,
  ) {
    return this.authService.refresh(req, res, csrfToken);
  }

  @HttpCode(HttpStatus.OK)
  @Post('logout')
  logout(@CurrentUser() user: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.authService.logout(user, req, res);
  }

  @HttpCode(HttpStatus.OK)
  @Post('logout-all')
  logoutAll(
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.logoutAll(user, req, res);
  }

  @HttpCode(HttpStatus.OK)
  @Post('change-password')
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto, @Req() req: Request) {
    return this.authService.changePassword(user, dto, req);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user);
  }

  @Roles(UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @HttpCode(HttpStatus.OK)
  @Post('admin-reset-initiate')
  adminResetInitiate(
    @CurrentUser() admin: AuthUser,
    @Body() dto: AdminResetInitiateDto,
    @Req() req: Request,
  ) {
    return this.authService.adminResetInitiate(admin, dto, req);
  }

  @Public()
  @Throttle(authThrottle('RESET', 5, 60_000))
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @HttpCode(HttpStatus.OK)
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    return this.authService.resetPassword(dto, req);
  }
}

