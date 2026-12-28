/**
 * Integration-test application factory.
 *
 * Boots the REAL AppModule (guards, RLS, services) against the test
 * database specified by DATABASE_URL_TEST. The test runner
 * (test/run-integration.sh) creates a fresh schema + RLS policies first.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from '../../src/app.module';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

export interface TestClient {
  app: INestApplication;
  server: import('http').Server;
}

export async function createTestApp(): Promise<TestClient> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication({ rawBody: true });
  app.use(cookieParser());
  app.setGlobalPrefix('v1');
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.init();
  return { app, server: app.getHttpServer() };
}

export async function destroyTestApp(app: INestApplication): Promise<void> {
  await app.close();
}
