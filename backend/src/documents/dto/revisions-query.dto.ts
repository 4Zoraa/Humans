import { IsOptional, IsString, Length } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class RevisionsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @Length(36, 36)
  documentId?: string;
}
