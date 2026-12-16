import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class UpdateOrganizationProfileDto {
  @IsOptional()
  @IsString()
  @Length(1, 255)
  organizationName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  logoReference?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  address?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  phone?: string | null;

  @IsOptional()
  @IsEmail()
  @MaxLength(191)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  responsiblePerson?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  letterheadInfo?: string | null;
}
