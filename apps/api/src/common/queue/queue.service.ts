import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EnvService } from '../../config/env.service';

/**
 * Background job queue with two drivers:
 *  - `inline` (default when REDIS_URL is unset): executes the handler
 *    immediately in-process — fine for development and single-node setups.
 *  - `redis` (BullMQ when REDIS_URL is set): durable queue with retries.
 *
 * Jobs are registered by name with a handler; producers call enqueue(name, data).
 */
export type JobHandler = (data: Record<string, unknown>) => Promise<void>;

export const JOB_NAMES = {
  WEBHOOK_PROCESS: 'webhook.process',
  LEAD_DISTRIBUTE: 'lead.distribute',
  LEAD_SLA_CHECK: 'lead.sla-check',
  TASK_REMINDERS: 'tasks.reminders',
  BILLING_EXPIRY: 'billing.expiry',
  DORMANT_SCAN: 'leads.dormant-scan',
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];

@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly handlers = new Map<string, JobHandler>();
  private queue: import('bullmq').Queue | null = null;
  private worker: import('bullmq').Worker | null = null;

  constructor(private readonly env: EnvService) {}

  get driver(): 'inline' | 'redis' {
    return this.env.redisUrl ? 'redis' : 'inline';
  }

  async onModuleInit(): Promise<void> {
    if (this.driver !== 'redis') return;
    const { Queue, Worker } = await import('bullmq');
    const connection = { url: this.env.redisUrl } as never;
    this.queue = new Queue('insent-jobs', { connection });
    this.worker = new Worker(
      'insent-jobs',
      async (job) => {
        const handler = this.handlers.get(job.name);
        if (!handler) {
          this.logger.warn(`no handler for job ${job.name}`);
          return;
        }
        await handler(job.data as Record<string, unknown>);
      },
      { connection, concurrency: 4 },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`job ${job?.name} failed (attempt ${job?.attemptsMade}): ${err.message}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  register(name: JobName | string, handler: JobHandler): void {
    this.handlers.set(name, handler);
  }

  async enqueue(name: JobName | string, data: Record<string, unknown> = {}): Promise<void> {
    if (this.driver === 'redis' && this.queue) {
      await this.queue.add(name, data, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 500,
        removeOnFail: 1000,
      });
      return;
    }
    const handler = this.handlers.get(name);
    if (!handler) {
      this.logger.warn(`enqueue ignored — no handler for ${name}`);
      return;
    }
    try {
      await handler(data);
    } catch (err) {
      this.logger.error(`inline job ${name} failed: ${err instanceof Error ? err.message : err}`);
    }
  }
}
