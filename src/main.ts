// OTel MUST be the very first import
import './otel';

import { NestFactory, Reflector } from '@nestjs/core';
import { ValidationPipe, ClassSerializerInterceptor, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { NestExpressApplication } from '@nestjs/platform-express';   // ← Added
import { join } from 'path';                                       // ← Added

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  // Create app with Express platform (required for static file serving)
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
    rawBody: true,
  });

  const cfg = app.get(ConfigService);
  const isDev = cfg.get<boolean>('app.isDev') ?? false;
  const prefix = cfg.get<string>('app.apiPrefix') ?? 'api/v1';
  const frontendUrl = cfg.get<string>('app.frontendUrl') ?? 'http://localhost:3000';
  const port = cfg.get<number>('app.port') ?? 3000;

  // ── Serve Static Frontend (public/ folder) ─────────────────────
  // This serves index.html, styles.css, app.js, images, etc. at root
  app.useStaticAssets(join(__dirname, '..', 'public'), {
    index: 'index.html',           // Default file when accessing /
    setHeaders: (res, path) => {
      // Ensure correct MIME types for CSS and JS (important on cPanel)
      if (path.endsWith('.css')) {
        res.setHeader('Content-Type', 'text/css');
      }
      if (path.endsWith('.js')) {
        res.setHeader('Content-Type', 'application/javascript');
      }
    },
  });

  // ── Security ──────────────────────────────────────────────────
  app.use(helmet({
    contentSecurityPolicy: isDev
      ? false
      : {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'cdn.plaid.com', 'https://cdnjs.cloudflare.com', 'https://js.stripe.com', 'https://www.paypal.com', 'https://www.paypalobjects.com'],
          scriptSrcAttr: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'", 'https://api.anthropic.com', 'https://api.stripe.com', 'https://api-m.paypal.com', 'https://api-m.sandbox.paypal.com', 'https://www.paypal.com'],
          frameSrc: ['https://js.stripe.com', 'https://hooks.stripe.com', 'https://www.paypal.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: [],
        },
      },
    frameguard: isDev ? false : { action: 'deny' },
  }));

  // ── CORS ──────────────────────────────────────────────────────
  app.enableCors({
    origin: [
      frontendUrl,
      'https://monivo.ai',
      'https://www.monivo.ai',
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  });

  // ── Cookies ───────────────────────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  app.use(require('cookie-parser')());

  // ── Request logging ───────────────────────────────────────────
  if (isDev) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    app.use(require('morgan')(':method :url :status :response-time ms'));
  }

  // ── Global prefix — excludes health probes ────────────────────
  app.setGlobalPrefix(prefix, {
    exclude: ['health/live', 'health/ready'],
  });

  // ── Validation ────────────────────────────────────────────────
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  }));

  // ── Serialisation ─────────────────────────────────────────────
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  // ── Swagger (dev only) ────────────────────────────────────────
  if (isDev) {
    const doc = new DocumentBuilder()
      .setTitle('MONIVO API')
      .setDescription('Daily spending intelligence — REST API')
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth('access_token')
      .build();
    SwaggerModule.setup(`${prefix}/docs`, app, SwaggerModule.createDocument(app, doc), {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  // ── Listen ────────────────────────────────────────────────────
  await app.listen(port, '0.0.0.0');
  logger.log(`MONIVO running at http://localhost:${port}  [${isDev ? 'dev' : 'prod'}]`);
  if (isDev) logger.log(`Swagger:  http://localhost:${port}/${prefix}/docs`);
}

bootstrap().catch((err: Error) => {
  console.error('[MONIVO] Bootstrap error:', err.message);
  process.exit(1);
});
