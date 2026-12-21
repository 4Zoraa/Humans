describe('NODE_ENV startup validation (e2e)', () => {
  const ENV_KEYS = [
    'NODE_ENV',
    'COOKIE_SECURE',
    'TRUST_PROXY',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
  ] as const;
  const originalEnv: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) originalEnv[key] = process.env[key];

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of ENV_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  async function expectBootstrapRejection(
    setup: () => void,
    message: RegExp,
  ): Promise<void> {
    jest.resetModules();
    setup();

    // Everything is required after resetModules so the Nest testing helpers,
    // Prisma client, and AppModule share one module registry. This keeps the
    // $connect spy effective while proving initialization never started.
    const { Test } = require('@nestjs/testing');
    const { PrismaClient } = require('@prisma/client');
    const connect = jest.spyOn(PrismaClient.prototype, '$connect');
    const { AppModule } = require('../src/app.module');

    await expect(
      Test.createTestingModule({ imports: [AppModule] }).compile(),
    ).rejects.toThrow(message);
    expect(connect).not.toHaveBeenCalled();
  }

  it('rejects an unsupported NODE_ENV before the application or Prisma initializes', async () => {
    await expectBootstrapRejection(() => {
      process.env.NODE_ENV = 'staging';
    }, /Invalid NODE_ENV/);
  });

  it('rejects an invalid production COOKIE_SECURE before the application or Prisma initializes', async () => {
    await expectBootstrapRejection(() => {
      process.env.NODE_ENV = 'production';
      process.env.COOKIE_SECURE = ' ';
      process.env.GOOGLE_CLIENT_ID = 'production-google-client-id-0123456789abcdef';
      process.env.GOOGLE_CLIENT_SECRET = 'production-google-client-secret-0123456789abcdef';
    }, /COOKIE_SECURE must be a recognized boolean value in production/);
  });

  it.each(['', '   ', 'ture', '2'])(
    'rejects an invalid TRUST_PROXY value %p before the application or Prisma initializes',
    async (value) => {
      await expectBootstrapRejection(() => {
        process.env.NODE_ENV = 'test';
        process.env.TRUST_PROXY = value;
      }, /Invalid TRUST_PROXY/);
    },
  );
});
