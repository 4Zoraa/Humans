import { IsString, Length, Matches } from 'class-validator';

export class ResetPasswordDto {
  @IsString()
  @Length(16, 512)
  token: string;

  @IsString()
  @Length(12, 128)
  @Matches(/[A-Za-z]/, { message: 'new password must contain at least one letter' })
  @Matches(/[0-9]/, { message: 'new password must contain at least one number' })
  newPassword: string;

  @IsString()
  confirmNewPassword: string;
}
