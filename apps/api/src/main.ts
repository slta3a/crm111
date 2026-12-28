import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { VersioningType } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { EnvService } from './config/env.service';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { CsrfMiddleware } from './common/middleware/csrf.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // rawBody exposes the exact request bytes for webhook HMAC verification
    rawBody: true,
    logger: process.env.LOG_LEVEL === 'debug' ? ['log', 'error', 'warn', 'debug'] : ['log', 'error', 'warn'],
  });

  const env = app.get(EnvService);

  // --- security headers -----------------------------------------------------
  app.use(
    helmet({
      // The API only serves JSON to trusted browser apps; a restrictive
      // CSP for API responses (no full documents) is not required.
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );

  app.use(cookieParser());

  // --- strict CORS ----------------------------------------------------------
  app.enableCors({
    origin: env.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Insent-Client', 'X-Request-Id'],
    maxAge: 600,
  });

  // --- CSRF protection for cookie-authenticated mutations --------------------
  app.use(new CsrfMiddleware(env.corsOrigins).use);

  app.setGlobalPrefix('v1');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  // Body/query validation is enforced per-endpoint with ZodValidationPipe
  // (see common/pipes/zod-validation.pipe.ts) — a single validation library
  // shared with the frontend.
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  // --- OpenAPI ---------------------------------------------------------------
  if (env.swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('Insent CRM API')
      .setDescription('Multi-tenant real estate SaaS CRM — main tenant API')
      .setVersion('2026.1.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'access-token')
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('docs', app, document);
  }

  await app.listen(env.apiPort, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`Insent CRM API listening on :${env.apiPort} (env=${env.nodeEnv})`);
}

bootstrap();
