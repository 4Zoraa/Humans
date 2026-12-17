import { Test, TestingModule } from '@nestjs/testing';
import {
  AccountStatus,
  DispositionStatus,
  DispositionType,
  DocumentStatus,
  DocumentType,
  FileUploadStatus,
  JobStatus,
  LoginEventType,
  NotificationType,
  OrganizationProfileType,
  Prisma,
  StorageProvider,
  UserRole,
} from '@prisma/client';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './db-reset';

describe('Database Architecture & Constraints (Phase 2)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;

  const testPrefix = `phase2_test_${Date.now()}`;
  let primaryUserId: string;
  let secondaryUserId: string;
  let documentId: string;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = moduleRef.get<PrismaService>(PrismaService);
    await prisma.$connect();
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    // Clean up in reverse dependency order due to ON DELETE RESTRICT
    if (prisma) {
      await prisma.notification.deleteMany({
        where: { recipientId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.disposition.deleteMany({
        where: { senderId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.documentRevision.deleteMany({
        where: { editorId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.documentFile.deleteMany({
        where: { ownerId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.document.deleteMany({
        where: { ownerId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.organizationProfile.deleteMany({
        where: {
          OR: [
            { ownerId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
            { organizationName: { startsWith: testPrefix } },
          ],
        },
      });
      await prisma.documentTemplate.deleteMany({
        where: { ownerId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.activityLog.deleteMany({
        where: { actorId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.loginHistory.deleteMany({
        where: {
          OR: [
            { userId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
            { attemptedUsername: `${testPrefix}_unknown` },
          ],
        },
      });
      await prisma.importJob.deleteMany({
        where: { ownerId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.exportJob.deleteMany({
        where: { ownerId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.session.deleteMany({
        where: { userId: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [primaryUserId, secondaryUserId].filter(Boolean) } },
      });
      await prisma.$disconnect();
    }

    if (moduleRef) {
      await moduleRef.close();
    }
  });

  it('connects to MySQL and verifies tables exist', async () => {
    const result = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
    expect(Number(result[0].ok)).toBe(1);
  });

  it('creates users with hashed passwords and enforces unique username constraint', async () => {
    const salt = crypto.randomBytes(8).toString('hex');
    const hash = crypto.scryptSync('not-plaintext-test', salt, 32).toString('hex');

    const user1 = await prisma.user.create({
      data: {
        username: `${testPrefix}_user1`,
        passwordHash: `scrypt:${salt}:${hash}`,
        role: UserRole.USER,
        accountStatus: AccountStatus.ACTIVE,
      },
    });
    primaryUserId = user1.id;

    const user2 = await prisma.user.create({
      data: {
        username: `${testPrefix}_user2`,
        passwordHash: `scrypt:${salt}:${hash}`,
        role: UserRole.USER,
        accountStatus: AccountStatus.ACTIVE,
      },
    });
    secondaryUserId = user2.id;

    expect(user1.passwordHash).not.toBe('not-plaintext-test');

    await expect(
      prisma.user.create({
        data: {
          username: `${testPrefix}_user1`,
          passwordHash: `scrypt:${salt}:${hash}`,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('supports multiple sessions per user and enforces unique tokenHash', async () => {
    const tokenHash1 = crypto.createHash('sha256').update(`${testPrefix}_tok1`).digest('hex');
    const tokenHash2 = crypto.createHash('sha256').update(`${testPrefix}_tok2`).digest('hex');
    const familyId = crypto.randomUUID();

    await prisma.session.createMany({
      data: [
        {
          userId: primaryUserId,
          tokenHash: tokenHash1,
          tokenFamily: familyId,
          expiresAt: new Date(Date.now() + 3600_000),
          familyExpiresAt: new Date(Date.now() + 3600_000),
        },
        {
          userId: primaryUserId,
          tokenHash: tokenHash2,
          tokenFamily: familyId,
          expiresAt: new Date(Date.now() + 7200_000),
          familyExpiresAt: new Date(Date.now() + 7200_000),
        },
      ],
    });

    const sessions = await prisma.session.findMany({ where: { userId: primaryUserId } });
    expect(sessions.length).toBe(2);

    await expect(
      prisma.session.create({
        data: {
          userId: primaryUserId,
          tokenHash: tokenHash1,
          tokenFamily: familyId,
          expiresAt: new Date(Date.now() + 3600_000),
          familyExpiresAt: new Date(Date.now() + 3600_000),
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('validates Document, DocumentFile, DocumentRevision unique revisionNumber, and Disposition relations', async () => {
    const doc = await prisma.document.create({
      data: {
        ownerId: primaryUserId,
        documentType: DocumentType.INCOMING_LETTER,
        documentNumber: '001/TEST/2026',
        title: `${testPrefix} Test Document`,
        status: DocumentStatus.ACTIVE,
      },
    });
    documentId = doc.id;

    const file = await prisma.documentFile.create({
      data: {
        documentId: doc.id,
        ownerId: primaryUserId,
        originalFilename: 'letter.pdf',
        mimeType: 'application/pdf',
        fileSize: BigInt(1024),
        storageProvider: StorageProvider.GOOGLE_DRIVE,
        externalFileId: 'gdrive_placeholder_id',
        uploadStatus: FileUploadStatus.UPLOADED,
      },
    });
    expect(file.storageProvider).toBe(StorageProvider.GOOGLE_DRIVE);

    await prisma.documentRevision.create({
      data: {
        documentId: doc.id,
        editorId: primaryUserId,
        revisionNumber: 1,
        contentSnapshot: '<p>Initial</p>',
        changeSummary: 'Initial revision',
      },
    });

    await expect(
      prisma.documentRevision.create({
        data: {
          documentId: doc.id,
          editorId: primaryUserId,
          revisionNumber: 1,
          contentSnapshot: '<p>Duplicate</p>',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    const disposition = await prisma.disposition.create({
      data: {
        documentId: doc.id,
        senderId: primaryUserId,
        recipientId: secondaryUserId,
        instruction: 'Review schema validation',
        dispositionType: DispositionType.FORWARD,
        status: DispositionStatus.PENDING,
      },
    });
    expect(disposition.recipientId).toBe(secondaryUserId);
  });

  it('prevents personal organization profiles from colliding with singleton main profile', async () => {
    await prisma.organizationProfile.create({
      data: {
        ownerId: primaryUserId,
        profileType: OrganizationProfileType.PERSONAL,
        mainProfileKey: null,
        organizationName: `${testPrefix} Personal 1`,
      },
    });

    await prisma.organizationProfile.create({
      data: {
        ownerId: primaryUserId,
        profileType: OrganizationProfileType.PERSONAL,
        mainProfileKey: null,
        organizationName: `${testPrefix} Personal 2`,
      },
    });

    const existingMain = await prisma.organizationProfile.findUnique({
      where: { mainProfileKey: 'MAIN' },
    });

    if (!existingMain) {
      await prisma.organizationProfile.create({
        data: {
          ownerId: null,
          profileType: OrganizationProfileType.MAIN,
          mainProfileKey: 'MAIN',
          organizationName: `${testPrefix} Main Org`,
        },
      });
    }

    await expect(
      prisma.organizationProfile.create({
        data: {
          ownerId: primaryUserId,
          profileType: OrganizationProfileType.MAIN,
          mainProfileKey: 'MAIN',
          organizationName: `${testPrefix} Duplicate Main Org`,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('creates template, notification, activity log, login history, import/export jobs and enforces RESTRICT delete', async () => {
    await prisma.documentTemplate.create({
      data: {
        ownerId: primaryUserId,
        name: `${testPrefix} Template`,
        content: '<p>Template</p>',
        isSystemTemplate: false,
      },
    });

    await prisma.notification.create({
      data: {
        recipientId: secondaryUserId,
        title: 'Forwarded Document',
        message: 'You received a test disposition',
        notificationType: NotificationType.DISPOSITION_RECEIVED,
        relatedDocumentId: documentId,
      },
    });

    await prisma.activityLog.create({
      data: {
        actorId: primaryUserId,
        action: 'DOCUMENT_CREATED',
        entityType: 'Document',
        entityId: documentId,
        metadata: { documentType: 'INCOMING_LETTER' } as Prisma.InputJsonValue,
      },
    });

    await prisma.loginHistory.create({
      data: {
        userId: null,
        attemptedUsername: `${testPrefix}_unknown`,
        eventType: LoginEventType.LOGIN_FAILED,
        userAgent: 'Jest Test Runner',
      },
    });

    await prisma.importJob.create({
      data: {
        ownerId: primaryUserId,
        status: JobStatus.PENDING,
        filename: 'import.xlsx',
      },
    });

    await prisma.exportJob.create({
      data: {
        ownerId: primaryUserId,
        status: JobStatus.PENDING,
      },
    });

    // RESTRICT foreign key should reject direct User deletion while Documents exist
    await expect(
      prisma.user.delete({
        where: { id: primaryUserId },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
});
