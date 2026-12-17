import { DocumentStatus, DocumentType } from '@prisma/client';
import { IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class CreateDocumentDto {
  @IsEnum(DocumentType)
  documentType!: DocumentType;

  @IsString()
  @IsNotEmpty()
  @Length(1, 255)
  title!: string;

  @IsOptional()
  @IsString()
  @Length(1, 128)
  documentNumber?: string;

  @IsOptional()
  @IsString()
  @Length(1, 500)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(65535)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16777215)
  content?: string;

  @IsOptional()
  @IsString()
  @Length(1, 191)
  senderName?: string;

  @IsOptional()
  @IsString()
  @Length(1, 191)
  recipientName?: string;

  @IsOptional()
  @IsDateString()
  documentDate?: string;

  @IsOptional()
  @IsDateString()
  receivedDate?: string;

  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;
}
