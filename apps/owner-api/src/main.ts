import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { UnauthorizedException, VersioningType } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { EnvService } from './config/env.service';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { IpAllowlistMiddleware } from './common/middleware/ip-allowlist.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    logger: process.env.LOG_LEVEL === 'debug' ? ['log', 'error', 'warn', 'debug'] : ['log', 'error', 'warn'],
  });

  const env = app.get(EnvService);

  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());

  // Network-level isolation: optional IP allowlist for the owner console.
  if (env.ownerIpAllowlist.length > 0) {
    app.use(new IpAllowlistMiddleware(env.ownerIpAllowlist).use);
  }

  // Strict CORS: ONLY the owner console origin — never the customer app.
  app.enableCors({
    origin: [env.publicOwnerUrl],
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Insent-Client'],
    maxAge: 600,
  });

  app.setGlobalPrefix('v1');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  await app.listen(env.ownerApiPort, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`Insent CRM OWNER API listening on :${env.ownerApiPort} (isolated realm)`);
}

bootstrap();
