import { Test, TestingModule } from '@nestjs/testing';
import { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { HealthAdminController } from './health-admin.controller';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  let controller: HealthController;
  let adminController: HealthAdminController;
  const queryRaw = jest.fn();

  beforeEach(async () => {
    queryRaw.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController, HealthAdminController],
      providers: [
        HealthService,
        { provide: PrismaService, useValue: { $queryRaw: queryRaw } },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
    adminController = module.get<HealthAdminController>(HealthAdminController);
  });

  function res(statusCode = 200): Response {
    return { statusCode } as unknown as Response;
  }

  it('should be defined', () => {
    expect(controller).toBeDefined();
    expect(adminController).toBeDefined();
  });

  it('returns only minimal status when healthy', async () => {
    queryRaw.mockResolvedValue([{ '1': 1 }]);
    const response = res();
    const result = await controller.getHealth(response);
    expect(result).toEqual({ status: 'ok' });
    expect(response.statusCode).toBe(200);
  });

  it('reports an error and 503 when the database is unreachable', async () => {
    queryRaw.mockRejectedValue(new Error('connection refused'));
    const response = res();
    const result = await controller.getHealth(response);
    expect(result).toEqual({ status: 'error' });
    expect(response.statusCode).toBe(503);
  });

  it('never exposes database or dependency details publicly', async () => {
    queryRaw.mockResolvedValue([{ '1': 1 }]);
    const result = await controller.getHealth(res());
    expect(Object.keys(result)).toEqual(['status']);
    expect(JSON.stringify(result)).not.toMatch(/database|latency|mysql|password/i);
  });

  it('returns diagnostic detail only through the admin service', async () => {
    queryRaw.mockResolvedValue([{ '1': 1 }]);
    const response = res();
    const result = await adminController.diagnostics(response);
    expect(result.status).toBe('ok');
    expect(result.service).toBe('humans-backend');
    expect(result.database).toBe('up');
    expect(typeof result.databaseLatencyMs).toBe('number');
    expect(typeof result.uptimeSeconds).toBe('number');
    expect(typeof result.timestamp).toBe('string');
    expect(response.statusCode).toBe(200);
    expect(JSON.stringify(result)).not.toMatch(/mysql|password|secret|token/i);
  });

  it('flags the admin diagnostics endpoint as unhealthy on database failure', async () => {
    queryRaw.mockRejectedValue(new Error('down'));
    const response = res();
    const result = await adminController.diagnostics(response);
    expect(result.status).toBe('error');
    expect(result.database).toBe('down');
    expect(response.statusCode).toBe(503);
  });
});
