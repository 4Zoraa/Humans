import { IsOptional, IsString, Length } from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';

export class ActivityQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @Length(1, 128)
  action?: string;

  @IsOptional()
  @IsString()
  @Length(1, 128)
  entityType?: string;
}
