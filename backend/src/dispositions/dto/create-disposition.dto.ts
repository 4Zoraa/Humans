import { DispositionType } from '@prisma/client';
import { ArrayNotEmpty, IsArray, IsEnum, IsNotEmpty, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class CreateDispositionDto {
  @IsString()
  @IsNotEmpty()
  @Length(36, 36)
  documentId!: string;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  recipientUserIds?: string[];

  @IsEnum(DispositionType)
  dispositionType!: DispositionType;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  instruction?: string;
}