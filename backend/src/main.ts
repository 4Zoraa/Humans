import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser = require('cookie-parser');
import helmetModule = require('helmet');
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import {
  bodyLimitErrorHandler,
  jsonBodyParser,
  urlencodedBodyParser,
} from './common/http-body';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { assertMultipartCeiling } from './documents/upload-limits';

function assertSecrets(config: ConfigService) {
  const env = config.get<string>('nodeEnv', 'development');
  if (env !== 'production') return;

  const databaseUrl =
    config.get<string>('database.url') ?? process.env.DATABASE_URL;
  if (
    !databaseUrl ||
    databaseUrl.includes('humans_user:humans_password') ||
    databaseUrl.includes('replace-with')
  ) {
    throw new Error('DATABASE_URL is not configured for production');
  }
  if (!process.env.FRONTEND_URL) {
    throw new Error('FRONTEND_URL must be explicitly configured for production');
  }
  const cookieSecure = (process.env.COOKIE_SECURE ?? '').trim().toLowerCase();
  if (['false', '0', 'no', 'off'].includes(cookieSecure)) {
    throw new Error('COOKIE_SECURE must not be disabled in production');
  }

  const checks: Array<[string, string | undefined]> = [
    ['JWT_ACCESS_SECRET', config.get<string>('jwt.accessSecret')],
    ['JWT_REFRESH_SECRET', config.get<string>('jwt.refreshSecret')],
    ['INITIAL_ADMIN_SETUP_SECRET', config.get<string>('auth.initialAdminSetupSecret')],
    ['TOKEN_ENCRYPTION_KEY', config.get<string>('security.tokenEncryptionKey')],
    ['GOOGLE_CLIENT_ID', config.get<string>('google.clientId')],
    ['GOOGLE_CLIENT_SECRET', config.get<string>('google.clientSecret')],
  ];
  for (const [name, value] of checks) {
    if (!value || value.length < 32 || value.toLowerCase().includes('replace-with')) {
      throw new Error(`Insecure ${name} configuration for production`);
    }
  }
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  // Body parsing is registered explicitly below so the JSON transport limit is
  // configurable (`JSON_BODY_LIMIT`) instead of Express' 100 KB default.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const configService = app.get(ConfigService);
  assertSecrets(configService);
  assertMultipartCeiling(
    configService.get<number>('drive.maxUploadBytes', 26_214_400),
  );

  const port = configService.get<number>('port', 3000);
  const frontendUrl = configService.get<string>('frontendUrl', 'http://localhost:5173');
  const trustProxy = configService.get<boolean>('trustProxy', false);
  if (trustProxy) {
    const instance = app.getHttpAdapter().getInstance();
    instance.set('trust proxy', 1);
  }

  app.setGlobalPrefix('api/v1');
  app.use(helmetModule.default());
  const jsonBodyLimit = configService.get<string>('http.jsonBodyLimit', '2mb');
  app.use(jsonBodyParser(jsonBodyLimit));
  app.use(urlencodedBodyParser(jsonBodyLimit));
  app.use(bodyLimitErrorHandler);
  app.use(cookieParser());

  const isProduction =
    configService.get<string>('nodeEnv', 'development') === 'production';
  const corsOrigins = [
    frontendUrl,
    // Localhost dev origins are trusted only outside production.
    ...(isProduction
      ? []
      : ['http://localhost:5173', 'http://127.0.0.1:5173']),
  ].filter((v, i, a) => !!v && a.indexOf(v) === i);
  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Initial-Admin-Secret'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor());

  // SIGTERM/SIGINT -> app.close(): stop accepting requests, then module
  // destroy (bounded retention drain, Prisma disconnect).
  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(`Humans backend running on port ${port} with global prefix /api/v1`);
}

bootstrap();


