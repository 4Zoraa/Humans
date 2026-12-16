import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateOrganizationProfileDto, UpdateOrganizationProfileDto } from './dto';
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

  /** ADMIN-only, create-once provisioning of the singleton MAIN profile. */
  @Post('main')
  @Roles(UserRole.ADMIN)
  createMain(
    @CurrentUser() admin: AuthUser,
    @Body() dto: CreateOrganizationProfileDto,
  ) {
    return this.organizationProfilesService.createMain(admin, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.organizationProfilesService.get(user, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateOrganizationProfileDto,
  ) {
    return this.organizationProfilesService.create(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateOrganizationProfileDto,
  ) {
    return this.organizationProfilesService.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.organizationProfilesService.delete(user, id);
  }
}
