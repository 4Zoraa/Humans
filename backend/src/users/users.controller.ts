import { Controller, Get, Query } from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ActivityQueryDto } from '../common/dto/activity-query.dto';
import { LoginHistoryQueryDto } from '../common/dto/login-history-query.dto';
import { UserDirectoryQueryDto } from './dto';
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

  /**
   * Search-only directory used by recipient pickers. Returns only id and
   * username for active accounts, never lists without a search term, and
   * excludes the caller.
   */
  @Get('directory')
  directory(
    @CurrentUser() user: AuthUser,
    @Query() query: UserDirectoryQueryDto,
  ) {
    return this.usersService.directory(user, query);
  }
}
