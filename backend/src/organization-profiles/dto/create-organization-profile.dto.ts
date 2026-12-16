import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class CreateOrganizationProfileDto {
  @IsString()
  @IsNotEmpty()
  @Length(1, 255)
  organizationName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  logoReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(191)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  responsiblePerson?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  letterheadInfo?: string;
}
