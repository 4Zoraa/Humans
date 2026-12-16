import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class UpdateStorageSettingsDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  warning?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  critical?: number;
}
