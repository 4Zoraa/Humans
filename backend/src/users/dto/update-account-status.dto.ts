import { AccountStatus } from '@prisma/client';
import { IsIn } from 'class-validator';

export class UpdateAccountStatusDto {
  @IsIn([AccountStatus.ACTIVE, AccountStatus.DISABLED], {
    message: 'status must be ACTIVE or DISABLED',
  })
  status: AccountStatus;
}
