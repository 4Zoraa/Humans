import { Controller, Get, Query } from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ActivityQueryDto } from '../common/dto/activity-query.dto';
import { LoginHistoryQueryDto } from '../common/dto/login-history-query.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.usersService.me(user);
  }

  @Get('me/login-history')
  loginHistory(
    @CurrentUser() user: AuthUser,
    @Query() query: LoginHistoryQueryDto,
  ) {
    return this.usersService.loginHistory(user, query);
  }

  @Get('me/activity')
  activity(@CurrentUser() user: AuthUser, @Query() query: ActivityQueryDto) {
    return this.usersService.activity(user, query);
  }
}
