import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { UpdateOrganizationProfileDto } from './dto';
import { OrganizationProfilesService } from './organization-profiles.service';

@Controller('organization-profiles')
export class OrganizationProfilesController {
  constructor(
    private readonly organizationProfilesService: OrganizationProfilesService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: PaginationQueryDto) {
    return this.organizationProfilesService.listMine(user, query);
  }

  @Get('main')
  getMain(@CurrentUser() _user: AuthUser) {
    return this.organizationProfilesService.getMain();
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.organizationProfilesService.get(user, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateOrganizationProfileDto,
  ) {
    return this.organizationProfilesService.update(user, id, dto);
  }
}
