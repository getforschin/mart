import { Body, Controller, Get, Path, Post, Query, Route, Security, SuccessResponse, Tags } from 'tsoa';
import {
  barcodeLookupService,
  type BarcodeLookupResult,
} from '../core/services/barcode-lookup.service';
import { erpService } from '../core/services/erp.service';
import {
  imageEnrichmentService,
  type EnrichImagesResult,
} from '../core/services/image-enrichment.service';
import { Product, ProductKind, UserRole } from '../models';

interface ProductBody {
  id?: string;
  name: string;
  nameHi?: string | null;
  sku: string;
  baseBarcode: string;
  company?: string;
  companyHi?: string | null;
  category?: string;
  categoryHi?: string | null;
  brand?: string;
  brandHi?: string | null;
  subCategory?: string;
  subCategoryHi?: string | null;
  unit?: string;
  unitHi?: string | null;
  size?: string;
  sizeHi?: string | null;
  color?: string;
  colorHi?: string | null;
  hsnCode?: string;
  gstPercent?: number;
  saleRate?: number;
  mrp?: number;
  purchaseRate?: number;
  minStock?: number;
  maxStock?: number;
  description?: string;
  descriptionHi?: string | null;
  imageUrl?: string;
  showOnEcommerce?: boolean;
  isActive?: boolean;
  productKind?: ProductKind;
  packInputProductId?: string | null;
  packInputQtyPerOutput?: number | null;
  packWastagePercent?: number;
}

interface OperatorBody {
  id?: string;
  email: string;
  username?: string;
  fullName: string;
  mobile?: string;
  role: UserRole;
  password?: string;
  isActive?: boolean;
}

@Route('api/v1/catalog')
@Tags('Catalog')
export class CatalogController extends Controller {
  @Get('products')
  @Security('tenantHeader')
  public async listProducts(
    @Query() tenantId: string,
    @Query() ecommerceOnly?: boolean,
    /** Name / brand / barcode search for storefront & POS helpers. */
    @Query() q?: string,
    @Query() limit?: number,
  ): Promise<Array<Product & { lastSoldAt: string | null; aisleShelfLocation: string | null }>> {
    return erpService.listProducts(tenantId, ecommerceOnly === true, { q, limit });
  }

  /**
   * Autofill helper for new product entry.
   * Checks Mart catalog first, then public Open Food Facts for EAN/UPC barcodes.
   * MRP from remote sources is usually null — cashier must confirm rates.
   */
  @Get('barcode-lookup/{barcode}')
  @Security('tenantHeader')
  public async lookupBarcode(
    @Query() tenantId: string,
    @Path() barcode: string,
  ): Promise<BarcodeLookupResult> {
    return barcodeLookupService.lookup(tenantId, barcode);
  }

  @Post('products')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async upsertProduct(@Query() tenantId: string, @Body() body: ProductBody): Promise<Product> {
    this.setStatus(201);
    return erpService.upsertProduct(tenantId, body);
  }

  @Get('dead-stock')
  @Security('tenantHeader')
  public async listDeadStock(
    @Query() tenantId: string,
    @Query() facilityId?: string,
    @Query() idleDays?: number,
  ) {
    return erpService.listDeadStock(tenantId, { facilityId, idleDays });
  }

  @Post('products/{productId}/discard')
  @Security('tenantHeader')
  public async discardProduct(
    @Query() tenantId: string,
    @Path() productId: string,
    @Body() body?: { reason?: string },
  ): Promise<Product> {
    return erpService.discardProduct(tenantId, productId, body?.reason);
  }

  @Post('products/{productId}/restore')
  @Security('tenantHeader')
  public async restoreProduct(
    @Query() tenantId: string,
    @Path() productId: string,
  ): Promise<Product> {
    return erpService.restoreProduct(tenantId, productId);
  }

  @Get('operators')
  @Security('tenantHeader')
  public async listOperators(@Query() tenantId: string) {
    return erpService.listOperators(tenantId);
  }

  @Post('operators')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async upsertOperator(@Query() tenantId: string, @Body() body: OperatorBody) {
    this.setStatus(201);
    return erpService.upsertOperator(tenantId, body);
  }

  @Get('facilities')
  @Security('tenantHeader')
  public async listFacilities(@Query() tenantId: string) {
    return erpService.listFacilities(tenantId);
  }

  @Get('sessions')
  @Security('tenantHeader')
  public async listSessions(@Query() tenantId: string) {
    return erpService.listSessions(tenantId);
  }

  /**
   * Admin-triggerable image waterfall for ecommerce SKUs missing packshots.
   * Tier 1: barcode / Open Food Facts; Tier 2: Serper/Brave; Tier 3: EMPTY meta.
   */
  @Post('enrich-images')
  @Security('tenantHeader')
  public async enrichImages(
    @Query() tenantId: string,
    @Body()
    body?: {
      limit?: number;
      productIds?: string[];
      force?: boolean;
    },
  ): Promise<EnrichImagesResult> {
    return imageEnrichmentService.enrichMissingImages(tenantId, body);
  }
}
