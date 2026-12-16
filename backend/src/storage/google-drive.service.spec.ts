import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { GoogleDriveApi } from './google-drive.client';
import { GoogleDriveService } from './google-drive.service';

const ENCRYPTION_KEY = 'test-token-encryption-key-32-bytes';

function createService() {
  const prisma = {
    googleDriveConnection: {
      updateMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  };
  const config = {
    get: jest.fn((key: string, fallback?: unknown) =>
      key === 'security.tokenEncryptionKey' ? ENCRYPTION_KEY : fallback,
    ),
  };
  const client = {
    isConfigured: jest.fn().mockReturnValue(true),
    exchangeCode: jest.fn(),
    fetchUserInfo: jest.fn(),
    ensureFolder: jest.fn(),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const settings = {};

  const service = new GoogleDriveService(
    prisma as unknown as PrismaService,
    config as unknown as ConfigService,
    client as unknown as GoogleDriveApi,
    audit as unknown as AuditService,
    settings as unknown as SettingsService,
  );

  return { service, prisma, client, audit };
}

describe('GoogleDriveService.handleCallback state handling', () => {
  it('rejects a callback without a state without touching the database', async () => {
    const { service, prisma, client } = createService();

    const result = await service.handleCallback({ code: 'code' });

    expect(result).toEqual({ status: 'error', reason: 'state' });
    expect(prisma.googleDriveConnection.updateMany).not.toHaveBeenCalled();
    expect(client.exchangeCode).not.toHaveBeenCalled();
  });

  it('rejects a state that was already consumed or has expired', async () => {
    const { service, prisma, client } = createService();
    prisma.googleDriveConnection.updateMany.mockResolvedValue({ count: 0 });

    const result = await service.handleCallback({ code: 'code', state: 'used-state' });

    expect(result).toEqual({ status: 'error', reason: 'state' });
    expect(client.exchangeCode).not.toHaveBeenCalled();
  });

  it('consumes the state atomically before exchanging the code', async () => {
    const { service, prisma, client, audit } = createService();
    prisma.googleDriveConnection.updateMany.mockResolvedValue({ count: 1 });
    prisma.googleDriveConnection.findFirst.mockResolvedValue({
      id: 'conn-1',
      userId: 'admin-1',
      connectedEmail: null,
      folderId: null,
    });
    prisma.googleDriveConnection.update.mockResolvedValue({});
    client.exchangeCode.mockResolvedValue({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresIn: 3600,
      scope: 'drive.file',
    });
    client.fetchUserInfo.mockResolvedValue({ sub: '1', email: 'admin@example.com' });
    client.ensureFolder.mockResolvedValue('folder-1');

    const result = await service.handleCallback({ code: 'code', state: 'state-1' });

    expect(result).toEqual({ status: 'connected' });
    expect(prisma.googleDriveConnection.updateMany).toHaveBeenCalledWith({
      where: {
        oauthState: 'state-1',
        oauthStateExpiresAt: { gt: expect.any(Date) },
      },
      data: {
        oauthState: null,
        oauthStateExpiresAt: null,
        oauthStateUserId: null,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'admin-1', action: 'DRIVE_CONNECTED' }),
    );
  });
});
