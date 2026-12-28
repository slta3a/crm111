import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.module';
import { EnvService } from '../../config/env.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly env: EnvService,
  ) {}

  /** Liveness + dependency readiness (used by Docker/Nginx health checks). */
  @Public()
  @Get()
  async health() {
    const checks: Record<string, string> = {};
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = 'ok';
    } catch {
      checks.database = 'down';
    }
    // Redis is optional (queue driver falls back to inline); report only.
    checks.queue = this.env.redisUrl ? 'optional-redis' : 'inline';

    const healthy = checks.database === 'ok';
    return {
      status: healthy ? 'ok' : 'degraded',
      checks,
      version: '2026.1.0',
      time: new Date().toISOString(),
    };
  }
}
