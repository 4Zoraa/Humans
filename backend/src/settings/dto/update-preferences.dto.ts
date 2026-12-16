import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import {
  DENSITY_VALUES,
  LOCALE_VALUES,
  THEME_VALUES,
} from '../settings.constants';

export class UpdatePreferencesDto {
  @IsOptional()
  @IsIn(THEME_VALUES)
  theme?: (typeof THEME_VALUES)[number];

  @IsOptional()
  @IsIn(LOCALE_VALUES)
  locale?: (typeof LOCALE_VALUES)[number];

  @IsOptional()
  @IsIn(DENSITY_VALUES)
  density?: (typeof DENSITY_VALUES)[number];

  @IsOptional()
  @IsBoolean()
  inAppNotifications?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyDispositionReceived?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyDispositionUpdated?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyDocumentShared?: boolean;

  @IsOptional()
  @IsBoolean()
  notifySystemNotice?: boolean;
}
