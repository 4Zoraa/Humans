import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/interfaces';
import { PrismaService } from '../prisma/prisma.service';
import { OrganizationProfilesService } from './organization-profiles.service';

const admin: AuthUser = {
  id: 'admin-1',
  username: 'admin',
  role: 'ADMIN' as never,
  sessionId: 'session-1',
};

const mainProfile = {
  id: 'main-1',
  ownerId: null,
  profileType: 'MAIN',
  mainProfileKey: 'MAIN',
  organizationName: 'Main Org',
};

function createService(options: {
  existing?: { id: string } | null;
  create?: () => Promise<unknown>;
} = {}) {
  const prisma = {
    organizationProfile: {
      findFirst: jest.fn().mockResolvedValue(options.existing ?? null),
      create: jest
        .fn()
        .mockImplementation(options.create ?? (() => Promise.resolve(mainProfile))),
    },
  } as unknown as PrismaService;
  const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
  return { service: new OrganizationProfilesService(prisma, {} as never, audit), prisma, audit };
}

describe('OrganizationProfilesService.createMain', () => {
  it('creates and audits the MAIN profile when none exists', async () => {
    const { service, prisma, audit } = createService();

    const created = await service.createMain(admin, {
      organizationName: 'Main Org',
      address: 'Jl. Utama 1',
    });

    expect(created).toBe(mainProfile);
    expect(prisma.organizationProfile.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ownerId: null,
        profileType: 'MAIN',
        mainProfileKey: 'MAIN',
        organizationName: 'Main Org',
        address: 'Jl. Utama 1',
      }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'MAIN_ORGANIZATION_PROFILE_CREATED' }),
    );
  });

  it('returns a conflict without creating when MAIN already exists', async () => {
    const { service, prisma } = createService({ existing: { id: 'main-1' } });

    await expect(
      service.createMain(admin, { organizationName: 'Override' }),
    ).rejects.toThrow('Main organization profile already exists');
    expect(prisma.organizationProfile.create).not.toHaveBeenCalled();
  });

  it('maps a concurrent unique-key violation to the same conflict', async () => {
    const { service } = createService({
      create: () =>
        Promise.reject(
          new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
            code: 'P2002',
            clientVersion: '5.22.0',
          }),
        ),
    });

    await expect(
      service.createMain(admin, { organizationName: 'Main Org' }),
    ).rejects.toThrow('Main organization profile already exists');
  });
});
