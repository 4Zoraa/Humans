import { DispositionStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateDispositionDto {
  @IsOptional()
  @IsEnum(DispositionStatus)
  status?: DispositionStatus;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  instruction?: string;
}