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
    // In Phase 1 foundation, database connectivity is optional at boot so that
    // development and testing of service scaffolding can proceed smoothly.
    try {
      if (
        process.env.DATABASE_URL &&
        !process.env.DATABASE_URL.includes('humans_user:humans_password')
      ) {
        await this.$connect();
        this.logger.log('Prisma connected to MySQL database');
      } else {
        this.logger.log(
          'Prisma client initialized (database connection deferred for Phase 1)',
        );
      }
    } catch (error) {
      this.logger.warn(
        `Prisma could not connect to MySQL database: ${(error as Error).message}`,
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
