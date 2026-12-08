import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActivityQueryDto } from '../common/dto/activity-query.dto';
import { AdminService } from './admin.service';
import { UpdateSettingDto } from './dto';

@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('activity')
  activity(@Query() query: ActivityQueryDto) {
    return this.adminService.listActivity(query);
  }

  @Get('storage/summary')
  storageSummary() {
    return this.adminService.storageSummary();
  }

  @Get('settings')
  settings() {
    return this.adminService.listSettings();
  }

  @Put('settings/:key')
  updateSetting(
    @CurrentUser() admin: AuthUser,
    @Param('key') key: string,
    @Body() dto: UpdateSettingDto,
  ) {
    return this.adminService.upsertSetting(admin, key, dto);
  }

  @Delete('settings/:key')
  @HttpCode(HttpStatus.OK)
  deleteSetting(@CurrentUser() admin: AuthUser, @Param('key') key: string) {
    return this.adminService.deleteSetting(admin, key);
  }
}
