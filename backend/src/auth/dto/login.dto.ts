import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class LoginDto {
  @IsString()
  @Length(1, 191)
  username: string;

  @IsString()
  @Length(1, 128)
  password: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}
