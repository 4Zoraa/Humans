import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';

describe('NODE_ENV startup validation (e2e)', () => {
  const original = process.env.NODE_ENV;

  afterEach(() => {
    jest.restoreAllMocks();
    if (original === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = original;
    }
  });

  it('rejects an unsupported NODE_ENV before the application or Prisma initializes', async () => {
    process.env.NODE_ENV = 'staging';
    const connect = jest.spyOn(PrismaClient.prototype, '$connect');

    // AppModule is loaded dynamically so ConfigModule.forRoot() evaluates with
    // the mutated environment; compiling the testing module consumes the
    // resulting rejection. A rejection proves initialization never started,
    // and the spy proves no Prisma connection was attempted.
    const { AppModule } = require('../src/app.module');

    await expect(
      Test.createTestingModule({ imports: [AppModule] }).compile(),
    ).rejects.toThrow(/Invalid NODE_ENV/);
    expect(connect).not.toHaveBeenCalled();
  });
});
