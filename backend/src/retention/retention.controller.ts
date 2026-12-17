import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { RetentionService } from './retention.service';

@Roles(UserRole.ADMIN)
@Controller('admin/retention')
export class RetentionController {
  constructor(private readonly retentionService: RetentionService) {}

  @Post('purge')
  @HttpCode(HttpStatus.OK)
  purge() {
    return this.retentionService.run();
  }

  @Get('status')
  status() {
    return this.retentionService.status();
  }
}
