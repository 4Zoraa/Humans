import { LoginEventType } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';

export class LoginHistoryQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(LoginEventType)
  eventType?: LoginEventType;
}
