import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActivityQueryDto } from '../common/dto/activity-query.dto';
import { AdminUsersQueryDto, UpdateAccountStatusDto } from './dto';
import { UsersService } from './users.service';

@Roles(UserRole.ADMIN)
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  list(@Query() query: AdminUsersQueryDto) {
    return this.usersService.adminList(query);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.usersService.adminGet(id);
  }

  @Get(':id/activity')
  activity(@Param('id') id: string, @Query() query: ActivityQueryDto) {
    return this.usersService.adminActivity(id, query);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateAccountStatusDto,
  ) {
    return this.usersService.adminUpdateStatus(admin, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    return this.usersService.adminDelete(admin, id);
  }
}
