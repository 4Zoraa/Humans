import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateDispositionDto } from './dto';
import { UpdateDispositionDto } from './dto';
import { ListDispositionsQueryDto } from './dto';
import { DispositionsService } from './dispositions.service';

@Controller('dispositions')
export class DispositionsController {
  constructor(private readonly dispositionsService: DispositionsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDispositionDto) {
    return this.dispositionsService.create(user, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListDispositionsQueryDto) {
    return this.dispositionsService.list(user, query);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.dispositionsService.get(user, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateDispositionDto,
  ) {
    return this.dispositionsService.update(user, id, dto);
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  revoke(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.dispositionsService.revoke(user, id);
  }
}