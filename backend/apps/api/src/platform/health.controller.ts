import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../security/public.decorator';
import { DatabaseService } from './database.module';
import { runningRelease } from './release-metadata';

@Controller('health')
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  /** Liveness: the process is serving HTTP. Never touches dependencies. */
  @Public() @Get('live') live() {
    return { status: 'ok', service: 'operix-api', version: runningRelease().version };
  }

  /** Readiness: 503 when the database is unreachable, so deploys and monitors fail loudly. */
  @Public() @Get() async health() {
    const body = {
      service: 'operix-api',
      version: runningRelease().version,
      timestamp: new Date().toISOString(),
    };
    try {
      await this.db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET LOCAL statement_timeout = '1500ms'`;
          await tx.$queryRaw`SELECT 1`;
        },
        { timeout: 2000, maxWait: 1000 },
      );
    } catch {
      throw new ServiceUnavailableException({
        ...body,
        status: 'degraded',
        database: 'unavailable',
      });
    }
    return { ...body, status: 'ok', database: 'connected' };
  }
}
