import { DocumentType } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class UpdateTemplateDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Length(1, 191)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(65535)
  description?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(16777215)
  content?: string;

  @IsOptional()
  @IsEnum(DocumentType)
  documentType?: DocumentType;
}
