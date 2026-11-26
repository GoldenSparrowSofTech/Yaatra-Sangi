import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    try {
      this.logger.log('Connecting to PostgreSQL database via Prisma...');
      await this.$connect();
      this.logger.log('Successfully connected to PostgreSQL database.');
    } catch (error: any) {
      const isProduction = process.env.NODE_ENV === 'production';
      this.logger.error(`Database connection failed: ${error?.message || error}`);

      if (isProduction) {
        throw new Error(
          `[FAIL-FAST] Production database connection failed. Ensure DATABASE_URL is properly configured and PostgreSQL is reachable. Error: ${error?.message || error}`,
        );
      }

      this.logger.warn(
        'Running in non-production mode without persistent database connection. Start PostgreSQL with: docker compose up -d postgres',
      );
    }
  }

  async onModuleDestroy() {
    this.logger.log('Draining connection pool and disconnecting from database...');
    await this.$disconnect();
    this.logger.log('Database disconnected cleanly.');
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      this.logger.warn(`Database health check failed: ${error}`);
      return false;
    }
  }
}
