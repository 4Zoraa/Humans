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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { AuthUser } from '../auth/interfaces';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateDocumentDto, DocumentsQueryDto, UpdateDocumentDto, UploadedFile as UploadedFileShape } from './dto';
import { DocumentsService } from './documents.service';

const uploadPositiveInt = (key: string, fallback: number) => (): number => {
  const parsed = Number.parseInt(process.env[key] ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const uploadThrottle = () => ({
  default: {
    limit: uploadPositiveInt('THROTTLE_UPLOAD_LIMIT', 30),
    ttl: uploadPositiveInt('THROTTLE_UPLOAD_TTL_MS', 60_000),
  },
});

@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: DocumentsQueryDto) {
    return this.documentsService.list(user, query);
  }

  @Get('deleted')
  listDeleted(@CurrentUser() user: AuthUser, @Query() query: PaginationQueryDto) {
    return this.documentsService.listDeleted(user, query);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDocumentDto) {
    return this.documentsService.create(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documentsService.get(user, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.documentsService.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documentsService.softDelete(user, id);
  }

  @Post(':id/restore')
  restore(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documentsService.restore(user, id);
  }

  @Get(':id/files')
  listFiles(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.documentsService.listFiles(user, id, query);
  }

  @Post(':id/files')
  @Throttle(uploadThrottle())
  @UseInterceptors(FileInterceptor('file'))
  uploadFile(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @UploadedFile() file?: UploadedFileShape,
  ) {
    return this.documentsService.uploadFile(user, id, file);
  }

  @Get(':id/revisions')
  listRevisions(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.documentsService.listRevisions(user, id, query);
  }
}
