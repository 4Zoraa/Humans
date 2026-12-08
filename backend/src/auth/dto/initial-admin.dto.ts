import { IsString, Length, Matches } from 'class-validator';

export class InitialAdminDto {
  @IsString()
  @Length(3, 32)
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message: 'username may only contain letters, numbers, dot, underscore, and hyphen',
  })
  username: string;

  @IsString()
  @Length(12, 128)
  @Matches(/[A-Za-z]/, { message: 'password must contain at least one letter' })
  @Matches(/[0-9]/, { message: 'password must contain at least one number' })
  password: string;

  @IsString()
  confirmPassword: string;
}
