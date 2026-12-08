import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser = require('cookie-parser');
import helmetModule = require('helmet');
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

function assertSecrets(config: ConfigService) {
  const env = config.get<string>('nodeEnv', 'development');
  if (env !== 'production') return;
  const checks: Array<[string, string | undefined]> = [
    ['JWT_ACCESS_SECRET', config.get<string>('jwt.accessSecret')],
    ['JWT_REFRESH_SECRET', config.get<string>('jwt.refreshSecret')],
    ['INITIAL_ADMIN_SETUP_SECRET', config.get<string>('auth.initialAdminSetupSecret')],
  ];
  for (const [name, value] of checks) {
    if (!value || value.length < 32 || value.toLowerCase().includes('replace-with')) {
      throw new Error(`Insecure ${name} configuration for production`);
    }
  }
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  assertSecrets(configService);

  const port = configService.get<number>('port', 3000);
  const frontendUrl = configService.get<string>('frontendUrl', 'http://localhost:5173');
  const trustProxy = configService.get<boolean>('trustProxy', false);
  if (trustProxy) {
    const instance = app.getHttpAdapter().getInstance();
    instance.set('trust proxy', 1);
  }

  app.setGlobalPrefix('api/v1');
  app.use(helmetModule.default());
  app.use(cookieParser());

  const corsOrigins = [frontendUrl, 'http://localhost:5173', 'http://127.0.0.1:5173']
    .filter((v, i, a) => !!v && a.indexOf(v) === i);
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

  await app.listen(port);
  logger.log(`Humans backend running on port ${port} with global prefix /api/v1`);
}

bootstrap();


