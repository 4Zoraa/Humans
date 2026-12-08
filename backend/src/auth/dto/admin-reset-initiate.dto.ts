import { IsUUID } from 'class-validator';

export class AdminResetInitiateDto {
  @IsUUID()
  userId: string;
}
