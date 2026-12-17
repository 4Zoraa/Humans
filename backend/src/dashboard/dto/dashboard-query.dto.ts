import { IsDateString, IsIn, IsOptional } from 'class-validator';

export class DashboardQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsIn(['auto', 'day', 'week', 'month'])
  granularity?: 'auto' | 'day' | 'week' | 'month';
}
