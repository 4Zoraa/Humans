export class HealthResponseDto {
  status: 'ok' | 'error';
}

export class HealthDiagnosticsDto {
  status: 'ok' | 'error';
  service: string;
  database: 'up' | 'down';
  databaseLatencyMs: number;
  uptimeSeconds: number;
  timestamp: string;
}
