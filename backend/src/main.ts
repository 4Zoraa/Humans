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
import { applyProxyTrust } from './config/proxy-trust';
import { assertMultipartCeiling } from './documents/upload-limits';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  // Body parsing is registered explicitly below so the JSON transport limit is
  // configurable (`JSON_BODY_LIMIT`) instead of Express' 100 KB default.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const configService = app.get(ConfigService);
  logger.log(`Effective environment: ${configService.get<string>('nodeEnv')}`);
  assertMultipartCeiling(
    configService.get<number>('drive.maxUploadBytes', 26_214_400),
  );

  const port = configService.get<number>('port', 3000);
  const frontendUrl = configService.get<string>('frontendUrl', 'http://localhost:5173');
  const trustProxy = configService.get<boolean>('trustProxy', false);
  applyProxyTrust(app.getHttpAdapter().getInstance(), trustProxy);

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


