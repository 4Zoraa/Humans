import { DispositionStatus, DispositionType } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class ListDispositionsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DispositionStatus)
  status?: DispositionStatus;

  @IsOptional()
  @IsEnum(DispositionType)
  dispositionType?: DispositionType;

  @IsOptional()
  @IsString()
  @Length(36, 36)
  documentId?: string;

  @IsOptional()
  @IsString()
  @Length(36, 36)
  recipientId?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}