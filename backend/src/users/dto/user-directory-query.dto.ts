import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

/**
 * Search-only user lookup for pickers. A non-empty search term is required so
 * this can never be used to enumerate the whole account list.
 */
export class UserDirectoryQueryDto {
  @IsString()
  @Length(2, 64)
  search!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit?: number = 10;
}
