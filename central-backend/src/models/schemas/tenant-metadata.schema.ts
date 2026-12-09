import { IsBoolean, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

export class TenantThemeVariables {
  @IsString()
  primaryColor!: string;

  @IsString()
  secondaryColor!: string;

  @IsString()
  accentColor!: string;

  @IsString()
  logoUrl!: string;

  @IsString()
  fontFamily!: string;
}

export class TenantTaxParameters {
  @IsString()
  regionCode!: string;

  @IsNumber()
  @Min(0)
  @Max(100)
  standardVatRate!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  reducedVatRate!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  gstRate!: number;

  @IsBoolean()
  pricesIncludeTax!: boolean;

  @IsString()
  currencyCode!: string;
}

export class TenantFeatureFlags {
  @IsBoolean()
  enableLotTracking!: boolean;

  @IsBoolean()
  enableOfflinePos!: boolean;

  @IsBoolean()
  enableWebStorefront!: boolean;

  @IsBoolean()
  enableExpiryAlerts!: boolean;

  @IsBoolean()
  enableBiometricAttendance!: boolean;

  @IsBoolean()
  enableMultiMrpSelection!: boolean;

  @IsOptional()
  @IsBoolean()
  enableWhatsApp?: boolean;
}

export class TenantWhatsAppSettings {
  @IsOptional()
  @IsBoolean()
  invoiceEnabled?: boolean;

  /** Approved Utility template name in WhatsApp Manager */
  @IsOptional()
  @IsString()
  invoiceTemplateName?: string;

  /** Approved Marketing template name for festive / offers */
  @IsOptional()
  @IsString()
  marketingTemplateName?: string;

  /** Shown as shop name in template body variables */
  @IsOptional()
  @IsString()
  shopDisplayName?: string;

  /** If true, invoice Utility messages only go to opted-in customers */
  @IsOptional()
  @IsBoolean()
  requireOptInForInvoice?: boolean;
}

export class TenantMetadataSchema {
  theme!: TenantThemeVariables;
  taxParameters!: TenantTaxParameters;
  featureFlags!: TenantFeatureFlags;

  @IsOptional()
  @IsString()
  customDomain?: string;

  @IsOptional()
  @IsString()
  supportEmail?: string;

  @IsOptional()
  whatsapp?: TenantWhatsAppSettings;
}

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  altitudeMeters?: number;
  accuracyMeters?: number;
}

export interface CustomerPayload {
  id?: string | null;
  name: string;
  phone?: string;
  email?: string;
  loyaltyId?: string;
  billingAddress?: string;
}
