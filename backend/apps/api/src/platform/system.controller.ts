import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Injectable,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from './database.module';
import { SubscriptionBillingService } from './subscription-billing.service';
import { RequirePermissions } from '../security/permissions.decorator';
import { Public } from '../security/public.decorator';
import type { AuthenticatedRequest } from '../security/request-context';
import {
  metadata,
  readJson,
  releaseComparison,
  releaseEvents,
  runningRelease,
  frontendBuildId,
} from './release-metadata';
import { config } from './config';

@Injectable()
export class SystemStatus {
  constructor(private readonly db: DatabaseService) {}
  frontend(buildId: string | undefined) {
    if (!buildId || !/^[a-f0-9]{64}$/.test(buildId)) return metadata(null);
    return (
      [runningRelease(), ...this.journal().events.map((event) => event.metadata)].find(
        (value) => frontendBuildId(value) === buildId,
      ) ?? metadata(null)
    );
  }
  observedServices() {
    const value = readJson(process.env.OPERIX_SERVICE_OBSERVATIONS) as {
      observedAt?: string;
      releaseId?: string;
      services?: Record<string, string>;
    } | null;
    const age = value?.observedAt ? Date.now() - Date.parse(value.observedAt) : NaN;
    if (
      !Number.isFinite(age) ||
      age < 0 ||
      age > 300_000 ||
      !value?.releaseId ||
      value.releaseId !== runningRelease().releaseId
    )
      return {};
    return Object.fromEntries(
      ['frontend', 'redis', 'workers'].flatMap((key) => {
        const status = value.services?.[key];
        return status &&
          ['operational', 'degraded', 'unavailable', 'notConfigured', 'unknown'].includes(status)
          ? [[key, status]]
          : [];
      }),
    );
  }
  async database() {
    try {
      await this.db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET LOCAL statement_timeout = '1500ms'`;
          await tx.$queryRaw`SELECT 1`;
        },
        { timeout: 2000, maxWait: 1000 },
      );
      return 'operational';
    } catch {
      return 'unavailable';
    }
  }
  journal() {
    // A root-owned, read-only mount populated by the deployment runner. No HTTP write API.
    const raw = readJson(process.env.OPERIX_RELEASE_JOURNAL) as {
      events?: unknown;
      syncedAt?: unknown;
    } | null;
    const syncedAt =
      typeof raw?.syncedAt === 'string' && Number.isFinite(Date.parse(raw.syncedAt))
        ? raw.syncedAt
        : null;
    const fresh =
      !!syncedAt &&
      Date.now() - Date.parse(syncedAt) >= 0 &&
      Date.now() - Date.parse(syncedAt) < 600_000;
    return { events: releaseEvents(raw?.events), syncedAt, fresh };
  }
  identity() {
    const build = runningRelease();
    const events = this.journal().events;
    const receipt = events.find(
      (e) =>
        e.phase === 'deployment' &&
        e.result === 'succeeded' &&
        e.metadata.releaseId === build.releaseId &&
        e.metadata.commitSha === build.commitSha &&
        e.metadata.environment === build.environment,
    );
    return { ...build, deployedAt: receipt?.at ?? null };
  }
  async migrations() {
    // Production deliberately denies the API role access to Prisma internals.
    // A fresh host observation supplies only the migration verdict, never rows.
    const observed = readJson(process.env.OPERIX_SERVICE_OBSERVATIONS) as {
      observedAt?: string;
      releaseId?: string;
      migrationStatus?: string;
    } | null;
    const age = observed?.observedAt ? Date.now() - Date.parse(observed.observedAt) : NaN;
    if (
      observed?.releaseId &&
      observed.releaseId === runningRelease().releaseId &&
      age >= 0 &&
      age <= 300_000 &&
      ['current', 'pending', 'failed'].includes(observed.migrationStatus ?? '')
    )
      return observed.migrationStatus;
    const expected = readJson(process.env.OPERIX_MIGRATION_MANIFEST);
    if (
      !Array.isArray(expected) ||
      !expected.length ||
      expected.some((v) => typeof v !== 'string' || !/^\d{14}_[a-zA-Z0-9_]+$/.test(v))
    )
      return 'unknown';
    try {
      const rows = await this.db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET LOCAL statement_timeout = '1500ms'`;
          return tx.$queryRaw<
            { migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]
          >`SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"`;
        },
        { timeout: 2000, maxWait: 1000 },
      );
      if (rows.some((r) => !r.finished_at && !r.rolled_back_at)) return 'failed';
      return expected.every((v) =>
        rows.some((r) => r.migration_name === v && r.finished_at && !r.rolled_back_at),
      )
        ? 'current'
        : 'pending';
    } catch {
      return 'unknown';
    }
  }
}

@Controller()
export class VersionController {
  constructor(private readonly status: SystemStatus) {}
  @Public() @Get('version') @Header('Cache-Control', 'no-store') version() {
    return { version: runningRelease().version };
  }
  @Public() @Get('ready') async ready() {
    if ((await this.status.database()) !== 'operational')
      throw new ServiceUnavailableException({ status: 'unavailable' });
    return { status: 'operational' };
  }
}

@Controller('admin/system')
@RequirePermissions('platform.health.view')
export class SystemController {
  constructor(
    private readonly status: SystemStatus,
    private readonly billing: SubscriptionBillingService,
  ) {}
  @Get('identity') @Header('Cache-Control', 'no-store') async identity(
    @Req() req: AuthenticatedRequest,
    @Query('buildId') buildId: string | undefined,
  ) {
    await this.billing.control(req.auth);
    return { ...this.status.identity(), frontend: this.status.frontend(buildId) };
  }
  @Get('status') @Header('Cache-Control', 'no-store') async get(
    @Req() req: AuthenticatedRequest,
    @Query() query: Record<string, string>,
  ) {
    await this.billing.control(req.auth);
    const page = Number(query.page ?? 1);
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 100 ||
      (query.environment &&
        !['development', 'test', 'staging', 'production'].includes(query.environment)) ||
      (query.result && !['succeeded', 'failed', 'started'].includes(query.result))
    )
      throw new BadRequestException('Invalid history filter');
    const frontend = this.status.frontend(query.buildId);
    const backend = this.status.identity(),
      journal = this.status.journal();
    const comparison = releaseComparison(frontend, backend, journal.events);
    if (!journal.fresh) {
      comparison.warnings = comparison.warnings.filter((w) => w !== 'publishedUndeployed');
      comparison.newerReleaseAvailable = false;
    }
    const [database, migrationStatus] = await Promise.all([
      this.status.database(),
      this.status.migrations(),
    ]);
    const mail = config().mail,
      modules = config().moduleAllowlist;
    const moduleState = (key: string) =>
      modules.length && !modules.includes(key) ? 'restricted' : 'available';
    const events = journal.events.filter(
      (e) =>
        (!query.environment || e.metadata.environment === query.environment) &&
        (!query.result || e.result === query.result),
    );
    return {
      product: 'Operix',
      frontend,
      backend,
      ...comparison,
      migrationStatus,
      journal: { syncedAt: journal.syncedAt, status: journal.fresh ? 'operational' : 'unknown' },
      services: {
        frontend: 'unknown',
        api: 'operational',
        postgres: database,
        redis: 'unknown',
        workers: 'notConfigured',
        documents: 'unknown',
        notifications: mail.driver === 'smtp' ? 'unknown' : 'notConfigured',
        storage: 'notConfigured',
        ...this.status.observedServices(),
      },
      capabilities: {
        pilot: 'restricted',
        subscriptions: 'available',
        finance: moduleState('finance'),
        inventory: moduleState('inventory'),
        documents: moduleState('sales'),
        onlinePayments: 'underDevelopment',
        email: mail.driver === 'smtp' ? 'available' : 'notConfigured',
        push: 'notConfigured',
        ai: 'underDevelopment',
      },
      history: {
        items: events.slice((page - 1) * 20, page * 20).map((event) => ({
          ...event,
          publishedAt:
            journal.events.find(
              (e) =>
                e.metadata.releaseId === event.metadata.releaseId &&
                e.phase === 'published' &&
                e.result === 'succeeded',
            )?.at ?? null,
          deployedAt:
            event.phase === 'deployment' && event.result === 'succeeded' ? event.at : null,
        })),
        total: events.length,
        page,
        pageSize: 20,
      },
      refreshedAt: new Date().toISOString(),
    };
  }
}
