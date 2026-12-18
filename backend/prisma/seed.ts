import { PrismaClient, UserRole, AccountStatus, OrganizationProfileType } from '@prisma/client';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import { NodeEnv, resolveNodeEnv } from '../src/config/env.validation';

const prisma = new PrismaClient();

const DEV_USER_USERNAME = 'dev_user_01';
const DEV_MAIN_ORG_NAME = 'Humans Development Organization (Dev Seed)';
const DEV_PERSONAL_ORG_NAME = 'Dev User Personal Workspace (Dev Seed)';
const DEV_TEMPLATE_NAME = 'Standard Letter Template (Dev Seed)';

/**
 * Hashes development seed passwords using the same Argon2id policy as Phase 3 auth.
 */
async function hashDevPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}
async function cleanupSeedData() {
  console.log('Removing Phase 2 development seed data...');

  await prisma.documentTemplate.deleteMany({
    where: { name: DEV_TEMPLATE_NAME },
  });

  await prisma.organizationProfile.deleteMany({
    where: {
      organizationName: {
        in: [DEV_MAIN_ORG_NAME, DEV_PERSONAL_ORG_NAME],
      },
    },
  });

  await prisma.user.deleteMany({
    where: { username: DEV_USER_USERNAME },
  });

  console.log('Development seed data removed successfully.');
}

async function main() {
  let nodeEnv: NodeEnv;
  try {
    nodeEnv = resolveNodeEnv(process.env.NODE_ENV);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
  if (nodeEnv === 'production') {
    console.error('Refusing to run development seed script in production environment.');
    process.exit(1);
  }

  if (process.argv.includes('--cleanup')) {
    await cleanupSeedData();
    return;
  }

  console.log('Seeding Phase 2 development foundation data...');

  // 1. Clearly marked development standard user (never creates a default production Admin)
  const providedPassword = process.env.DEV_SEED_PASSWORD;
  const devPassword = providedPassword || crypto.randomBytes(16).toString('hex');
  const devPasswordHash = await hashDevPassword(devPassword);
  const devUser = await prisma.user.upsert({
    where: { username: DEV_USER_USERNAME },
    update: providedPassword ? { passwordHash: devPasswordHash } : {},
    create: {
      username: DEV_USER_USERNAME,
      passwordHash: devPasswordHash,
      role: UserRole.USER,
      accountStatus: AccountStatus.ACTIVE,
    },
  });

  // 2. Main Organization Profile (singleton enforced by mainProfileKey = 'MAIN')
  await prisma.organizationProfile.upsert({
    where: { mainProfileKey: 'MAIN' },
    update: {},
    create: {
      ownerId: null,
      profileType: OrganizationProfileType.MAIN,
      mainProfileKey: 'MAIN',
      organizationName: DEV_MAIN_ORG_NAME,
      address: 'Jl. Development Foundation No. 1, Jakarta',
      phone: '+62-21-0000-0000',
      email: 'dev-org@example.invalid',
      responsiblePerson: 'Development Coordinator',
      letterheadInfo: 'HUMANS DEVELOPMENT ENVIRONMENT',
    },
  });

  // 3. Personal Organization Profile owned by dev_user_01
  const existingPersonalProfile = await prisma.organizationProfile.findFirst({
    where: {
      ownerId: devUser.id,
      profileType: OrganizationProfileType.PERSONAL,
      organizationName: DEV_PERSONAL_ORG_NAME,
    },
  });

  if (!existingPersonalProfile) {
    await prisma.organizationProfile.create({
      data: {
        ownerId: devUser.id,
        profileType: OrganizationProfileType.PERSONAL,
        mainProfileKey: null,
        organizationName: DEV_PERSONAL_ORG_NAME,
        responsiblePerson: 'Dev User 01',
      },
    });
  }

  // 4. System Document Template placeholder (no real documents seeded)
  const existingTemplate = await prisma.documentTemplate.findFirst({
    where: {
      name: DEV_TEMPLATE_NAME,
      isSystemTemplate: true,
    },
  });

  if (!existingTemplate) {
    await prisma.documentTemplate.create({
      data: {
        ownerId: null,
        name: DEV_TEMPLATE_NAME,
        description: 'Development placeholder template for Phase 2 schema verification.',
        content: '<h1>{{title}}</h1><p>{{body}}</p>',
        isSystemTemplate: true,
      },
    });
  }

  console.log('Phase 2 development seed completed.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
