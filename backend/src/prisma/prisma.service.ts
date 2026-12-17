import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    // Database connectivity is optional at boot in development/testing so
    // service scaffolding can proceed smoothly, but production must fail
    // fast: serving traffic without a database only hides outages behind 500s.
    const isProduction = process.env.NODE_ENV === 'production';
    const databaseUrl = process.env.DATABASE_URL;
    const isPlaceholder =
      !databaseUrl || databaseUrl.includes('humans_user:humans_password');

    if (isProduction && isPlaceholder) {
      throw new Error(
        'DATABASE_URL is not configured for production (missing or placeholder value)',
      );
    }

    try {
      if (!isPlaceholder) {
        await this.$connect();
        this.logger.log('Prisma connected to MySQL database');
      } else {
        this.logger.log(
          'Prisma client initialized (database connection deferred for development)',
        );
      }
    } catch (error) {
      if (isProduction) {
        const wrapped = new Error(
          `Prisma could not connect to MySQL database in production: ${(error as Error).message}`,
        ) as Error & { cause?: unknown };
        wrapped.cause = error;
        throw wrapped;
      }
      this.logger.warn(
        `Prisma could not connect to MySQL database: ${(error as Error).message}`,
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('Prisma disconnected from MySQL database');
  }
}
