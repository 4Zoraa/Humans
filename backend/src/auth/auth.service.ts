import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccountStatus,
  LoginEventType,
  Prisma,
  Session,
  User,
  UserRole,
} from '@prisma/client';
import * as crypto from 'crypto';
import { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthError } from '../common/auth-error';
import {
  AdminResetInitiateDto,
  ChangePasswordDto,
  InitialAdminDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
} from './dto';
import { AuthUser, SafeUser } from './interfaces';
import {
  CookieService,
  LoginHistoryService,
  LoginThrottleService,
  PasswordService,
  SessionService,
  TokenService,
} from './services';
import { RequestMeta } from './services/login-history.service';

const INITIAL_ADMIN_KEY = 'initial_admin_completed';
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
    private readonly sessionService: SessionService,
    private readonly cookieService: CookieService,
    private readonly loginHistory: LoginHistoryService,
    private readonly loginThrottle: LoginThrottleService,
    private readonly audit: AuditService,
  ) {}

  private safeUser(user: Pick<User, 'id' | 'username' | 'role' | 'accountStatus' | 'createdAt'>): SafeUser {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      accountStatus: user.accountStatus,
      createdAt: user.createdAt,
    };
  }

  private normalizeUsername(username: string): string {
    return username.trim();
  }

  private assertPasswordMatch(password: string, confirmation: string, field = 'Password'): void {
    if (password !== confirmation) {
      throw AuthError.badRequest('PASSWORD_MISMATCH', `${field} confirmation does not match`);
    }
  }

  private cookieMaxAge(session: { expiresAt: Date }): number {
    return Math.max(0, session.expiresAt.getTime() - Date.now());
  }

  private assertCsrf(req: Request, csrfHeader: string | undefined): void {
    const cookieName = this.config.get<string>('cookie.csrfName', 'humans_csrf');
    const cookieToken = req.cookies?.[cookieName];
    if (!cookieToken || !csrfHeader || !this.tokenService.safeEqual(cookieToken, csrfHeader)) {
      throw AuthError.forbidden('FORBIDDEN', 'Invalid CSRF token');
    }
  }

  private assertOrigin(req: Request): void {
    const isProduction = this.config.get<string>('nodeEnv') === 'production';
    if (!isProduction) {
      return;
    }

    const origin = req.headers.origin;
    if (!origin) {
      throw AuthError.forbidden('FORBIDDEN', 'Missing request origin');
    }

    const frontendUrl = this.config.get<string>('frontendUrl', '');
    if (!frontendUrl || this.normalizeOrigin(origin) !== this.normalizeOrigin(frontendUrl)) {
      throw AuthError.forbidden('FORBIDDEN', 'Origin not allowed');
    }
  }

  private normalizeOrigin(value: string): string {
    return value.trim().replace(/\/+$/, '');
  }

  async register(dto: RegisterDto, req: Request): Promise<SafeUser> {
    this.assertOrigin(req);
    this.assertPasswordMatch(dto.password, dto.confirmPassword);
    const username = this.normalizeUsername(dto.username);

    const existing = await this.prisma.user.findUnique({ where: { username } });
    if (existing) {
      throw AuthError.conflict('USERNAME_TAKEN', 'Username is already taken');
    }

    const passwordHash = await this.passwordService.hash(dto.password);
    try {
      const user = await this.prisma.user.create({
        data: {
          username,
          passwordHash,
          role: UserRole.USER,
          accountStatus: AccountStatus.ACTIVE,
        },
      });
      return this.safeUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw AuthError.conflict('USERNAME_TAKEN', 'Username is already taken');
      }
      throw error;
    }
  }

  async initialAdmin(
    dto: InitialAdminDto,
    setupSecret: string | undefined,
    req: Request,
  ): Promise<SafeUser> {
    this.assertOrigin(req);
    const expectedSecret = this.config.get<string>('auth.initialAdminSetupSecret');
    if (!expectedSecret || !setupSecret || !this.tokenService.safeEqual(expectedSecret, setupSecret)) {
      throw AuthError.forbidden('INVALID_SETUP_SECRET', 'Invalid setup secret');
    }

    this.assertPasswordMatch(dto.password, dto.confirmPassword);
    const username = this.normalizeUsername(dto.username);
    const passwordHash = await this.passwordService.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const completed = await tx.systemSetting.findUnique({ where: { key: INITIAL_ADMIN_KEY } });
        if (completed) {
          throw AuthError.conflict('SETUP_ALREADY_COMPLETED', 'Initial admin setup is already completed');
        }

        const adminCount = await tx.user.count({ where: { role: UserRole.ADMIN } });
        if (adminCount > 0) {
          await tx.systemSetting.upsert({
            where: { key: INITIAL_ADMIN_KEY },
            update: { value: { completedAt: new Date().toISOString() } },
            create: { key: INITIAL_ADMIN_KEY, value: { completedAt: new Date().toISOString() } },
          });
          throw AuthError.conflict('SETUP_ALREADY_COMPLETED', 'Initial admin setup is already completed');
        }

        const user = await tx.user.create({
          data: {
            username,
            passwordHash,
            role: UserRole.ADMIN,
            accountStatus: AccountStatus.ACTIVE,
          },
        });

        await tx.systemSetting.create({
          data: {
            key: INITIAL_ADMIN_KEY,
            value: { completedAt: new Date().toISOString(), adminUserId: user.id },
          },
        });

        return this.safeUser(user);
      });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = String(error.meta?.target ?? '');
        if (target.includes('system_settings') || target.includes('key')) {
          throw AuthError.conflict('SETUP_ALREADY_COMPLETED', 'Initial admin setup is already completed');
        }
        throw AuthError.conflict('USERNAME_TAKEN', 'Username is already taken');
      }
      throw error;
    }
  }

  async login(dto: LoginDto, req: Request, res: Response) {
    this.assertOrigin(req);
    const username = this.normalizeUsername(dto.username);
    const meta = this.loginHistory.fromRequest(req);
    const throttleKey = `${meta.ipAddress ?? 'unknown'}:${username.toLowerCase()}`;
    this.loginThrottle.acquire(throttleKey);

    let succeeded = false;
    try {
      const user = await this.prisma.user.findUnique({ where: { username } });

      if (!user) {
        await this.passwordService.verifyDummy(dto.password);
        await this.recordFailure(null, username, meta);
        throw AuthError.unauthorized('INVALID_CREDENTIALS', 'Invalid username or password');
      }

      if (user.accountStatus !== AccountStatus.ACTIVE || user.deletedAt) {
        // Equalize timing with the unknown-username path so the response does
        // not disclose that the account exists but is disabled/deleted.
        await this.passwordService.verifyDummy(dto.password);
        await this.recordFailure(user.id, username, meta);
        throw AuthError.unauthorized('INVALID_CREDENTIALS', 'Invalid username or password');
      }

      const valid = await this.passwordService.verify(user.passwordHash, dto.password);
      if (!valid) {
        await this.recordFailure(user.id, username, meta);
        throw AuthError.unauthorized('INVALID_CREDENTIALS', 'Invalid username or password');
      }

      const rememberMe = dto.rememberMe === true;
      const refreshToken = this.tokenService.generateRefreshToken();
      const session = await this.sessionService.create({
        userId: user.id,
        refreshToken,
        rememberMe,
        meta,
      });

      const accessToken = await this.tokenService.signAccessToken(user.id, user.role, session.id);
      const csrfToken = this.tokenService.generateCsrfToken();
      const maxAge = this.cookieMaxAge(session);
      this.cookieService.setRefreshToken(res, refreshToken, maxAge);
      this.cookieService.setCsrfToken(res, csrfToken, maxAge);

      await this.loginHistory.record({
        userId: user.id,
        attemptedUsername: username,
        eventType: LoginEventType.LOGIN_SUCCESS,
        meta,
      });

      succeeded = true;
      return { accessToken, csrfToken, user: this.safeUser(user) };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === HttpStatus.UNAUTHORIZED) {
        this.loginThrottle.recordFailure(throttleKey);
      } else {
        this.loginThrottle.release(throttleKey);
      }
      throw error;
    } finally {
      if (succeeded) {
        this.loginThrottle.recordSuccess(throttleKey);
      }
    }
  }

  async refresh(req: Request, res: Response, csrfHeader: string | undefined) {
    this.assertOrigin(req);
    this.assertCsrf(req, csrfHeader);

    const cookieName = this.config.get<string>('cookie.refreshName', 'humans_refresh_token');
    const refreshToken = req.cookies?.[cookieName];
    if (!refreshToken) {
      throw AuthError.unauthorized('UNAUTHENTICATED', 'Refresh token is missing');
    }

    const tokenHash = this.tokenService.hashToken(refreshToken);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session) {
      throw AuthError.unauthorized('UNAUTHENTICATED', 'Invalid refresh token');
    }

    const now = new Date();
    if (session.revokedAt) {
      const grace = await this.sessionService.resolveRefreshGrace(session, now);
      if (grace) {
        return this.issueGraceSession(session, grace, req);
      }
      await this.sessionService.revokeFamily(session.tokenFamily, 'REUSE_DETECTED');
      throw AuthError.unauthorized('SESSION_REVOKED', 'Session is no longer valid');
    }

    if (session.expiresAt <= now || session.familyExpiresAt <= now) {
      await this.sessionService.revoke(session.id, 'EXPIRED');
      throw AuthError.unauthorized('TOKEN_EXPIRED', 'Session has expired');
    }

    if (session.user.accountStatus !== AccountStatus.ACTIVE || session.user.deletedAt) {
      await this.sessionService.revokeAll(
        session.userId,
        session.user.accountStatus === AccountStatus.DELETED ? 'ACCOUNT_DELETED' : 'ACCOUNT_DISABLED',
      );
      throw AuthError.unauthorized('INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const meta = this.loginHistory.fromRequest(req);
    const newRefreshToken = this.tokenService.generateRefreshToken();
    const rotation = await this.sessionService.rotate({
      session,
      refreshToken: newRefreshToken,
      meta,
    });

    if (rotation.status === 'grace') {
      return this.issueGraceSession(session, rotation.session, req);
    }

    const rotated = rotation.session;
    const accessToken = await this.tokenService.signAccessToken(
      rotated.userId,
      session.user.role,
      rotated.id,
    );
    const csrfToken = this.tokenService.generateCsrfToken();
    const maxAge = this.cookieMaxAge(rotated);
    this.cookieService.setRefreshToken(res, newRefreshToken, maxAge);
    this.cookieService.setCsrfToken(res, csrfToken, maxAge);

    await this.loginHistory.record({
      userId: session.userId,
      attemptedUsername: session.user.username,
      eventType: LoginEventType.TOKEN_REFRESH,
      meta,
    });

    return { accessToken, csrfToken, user: this.safeUser(session.user) };
  }

  /**
   * Access-token-only grace response for a refresh token that was rotated
   * moments ago (multi-tab race). The successor session remains the single
   * valid refresh lineage: no cookie is written and no session row changes.
   */
  private async issueGraceSession(
    session: Session & { user: User },
    successor: Session,
    req: Request,
  ): Promise<{ accessToken: string; csrfToken: string; user: SafeUser }> {
    const accessToken = await this.tokenService.signAccessToken(
      successor.userId,
      session.user.role,
      successor.id,
    );
    const csrfName = this.config.get<string>('cookie.csrfName', 'humans_csrf');
    return {
      accessToken,
      csrfToken: req.cookies?.[csrfName] ?? '',
      user: this.safeUser(session.user),
    };
  }

  async logout(user: AuthUser, req: Request, res: Response) {
    await this.sessionService.revoke(user.sessionId, 'LOGOUT');
    this.cookieService.clearRefreshToken(res);
    this.cookieService.clearCsrfToken(res);
    await this.loginHistory.record({
      userId: user.id,
      attemptedUsername: user.username,
      eventType: LoginEventType.LOGOUT,
      meta: this.loginHistory.fromRequest(req),
    });
    return { success: true };
  }

  async logoutAll(user: AuthUser, req: Request, res: Response) {
    const revoked = await this.sessionService.revokeAll(user.id, 'LOGOUT_ALL');
    this.cookieService.clearRefreshToken(res);
    this.cookieService.clearCsrfToken(res);
    await this.loginHistory.record({
      userId: user.id,
      attemptedUsername: user.username,
      eventType: LoginEventType.LOGOUT_ALL,
      meta: this.loginHistory.fromRequest(req),
    });
    return { success: true, revoked };
  }

  async changePassword(user: AuthUser, dto: ChangePasswordDto, req: Request) {
    this.assertPasswordMatch(dto.newPassword, dto.confirmNewPassword, 'New password');
    if (dto.currentPassword === dto.newPassword) {
      throw AuthError.badRequest('PASSWORD_MISMATCH', 'New password must be different from current password');
    }

    const dbUser = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser || dbUser.accountStatus !== AccountStatus.ACTIVE || dbUser.deletedAt) {
      throw AuthError.unauthorized('UNAUTHENTICATED', 'Authentication required');
    }

    const valid = await this.passwordService.verify(dbUser.passwordHash, dto.currentPassword);
    if (!valid) {
      throw AuthError.badRequest('INVALID_CREDENTIALS', 'Current password is incorrect');
    }

    const passwordHash = await this.passwordService.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const updated = await tx.user.updateMany({
        where: { id: user.id, passwordHash: dbUser.passwordHash },
        data: { passwordHash },
      });
      if (updated.count === 0) {
        throw AuthError.conflict(
          'PASSWORD_CHANGED_CONCURRENTLY',
          'Password was changed by another request. Please sign in again.',
        );
      }

      // A password change invalidates any outstanding admin-issued reset
      // tokens for this account.
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });

      await this.sessionService.revokeAll(user.id, 'PASSWORD_CHANGED', user.sessionId, tx);
    });

    await this.loginHistory.record({
      userId: user.id,
      attemptedUsername: user.username,
      eventType: LoginEventType.PASSWORD_CHANGED,
      meta: this.loginHistory.fromRequest(req),
    });

    return { success: true };
  }

  async adminResetInitiate(admin: AuthUser, dto: AdminResetInitiateDto, req: Request) {
    const target = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!target || target.accountStatus === AccountStatus.DELETED) {
      throw AuthError.notFound('User not found');
    }
    // An admin-initiated reset hands the caller a working credential for the
    // target account, so it must never be usable against administrators:
    // admins change their own password via change-password, and peer-admin
    // recovery stays a break-glass (direct database) operation.
    if (target.id === admin.id) {
      throw AuthError.forbidden(
        'CANNOT_MODIFY_SELF',
        'Use change-password to change your own password',
      );
    }
    if (target.role === UserRole.ADMIN) {
      throw AuthError.forbidden(
        'FORBIDDEN',
        'Administrator accounts cannot be reset by another administrator',
      );
    }

    const resetToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = this.tokenService.hashToken(resetToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: target.id, usedAt: null },
        data: { usedAt: now },
      });
      await tx.passwordResetToken.create({
        data: {
          userId: target.id,
          tokenHash,
          expiresAt,
          createdById: admin.id,
        },
      });
      await this.sessionService.revokeAll(target.id, 'ADMIN_RESET', undefined, tx);
    });

    await this.loginHistory.record({
      userId: target.id,
      attemptedUsername: target.username,
      eventType: LoginEventType.PASSWORD_RESET_REQUESTED,
      meta: this.loginHistory.fromRequest(req),
    });
    await this.audit.record({
      actorId: admin.id,
      action: 'ADMIN_PASSWORD_RESET_INITIATED',
      entityType: 'User',
      entityId: target.id,
      metadata: { targetRole: target.role },
    });

    return { userId: target.id, resetToken, expiresAt };
  }

  async resetPassword(dto: ResetPasswordDto, req: Request) {
    this.assertOrigin(req);
    this.assertPasswordMatch(dto.newPassword, dto.confirmNewPassword, 'New password');

    const tokenHash = this.tokenService.hashToken(dto.token);
    const reset = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!reset || reset.usedAt || reset.expiresAt <= new Date()) {
      throw AuthError.badRequest('INVALID_RESET_TOKEN', 'Reset token is invalid or expired');
    }

    if (reset.user.accountStatus === AccountStatus.DELETED || reset.user.deletedAt) {
      throw AuthError.badRequest('INVALID_RESET_TOKEN', 'Reset token is invalid or expired');
    }

    const passwordHash = await this.passwordService.hash(dto.newPassword);
    const now = new Date();
    const completed = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: reset.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count === 0) {
        return false;
      }

      // Re-check the target inside the transaction: the account may have been
      // disabled, deleted, or promoted to ADMIN after the token was issued.
      const target = await tx.user.findUnique({ where: { id: reset.userId } });
      if (
        !target ||
        target.accountStatus !== AccountStatus.ACTIVE ||
        target.deletedAt ||
        target.role === UserRole.ADMIN
      ) {
        throw AuthError.badRequest('INVALID_RESET_TOKEN', 'Reset token is invalid or expired');
      }

      await tx.user.update({
        where: { id: reset.userId },
        data: { passwordHash },
      });

      await tx.passwordResetToken.updateMany({
        where: { userId: reset.userId, usedAt: null },
        data: { usedAt: now },
      });

      await this.sessionService.revokeAll(reset.userId, 'ADMIN_RESET', undefined, tx);

      return true;
    });

    if (!completed) {
      throw AuthError.badRequest('INVALID_RESET_TOKEN', 'Reset token is invalid or expired');
    }

    await this.loginHistory.record({
      userId: reset.userId,
      attemptedUsername: reset.user.username,
      eventType: LoginEventType.PASSWORD_RESET_COMPLETED,
      meta: this.loginHistory.fromRequest(req),
    });

    return { success: true };
  }

  async me(user: AuthUser): Promise<SafeUser> {
    const dbUser = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser || dbUser.accountStatus !== AccountStatus.ACTIVE || dbUser.deletedAt) {
      throw AuthError.unauthorized('UNAUTHENTICATED', 'Authentication required');
    }
    return this.safeUser(dbUser);
  }

  private async recordFailure(userId: string | null, username: string, meta: RequestMeta) {
    await this.loginHistory.record({
      userId,
      attemptedUsername: username,
      eventType: LoginEventType.LOGIN_FAILED,
      meta,
    });
  }
}

