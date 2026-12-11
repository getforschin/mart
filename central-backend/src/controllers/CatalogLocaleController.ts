import { Body, Controller, Get, Post, Query, Route, Security, Tags } from 'tsoa';
import {
  catalogLocaleService,
  type CatalogTranslateResult,
} from '../core/services/catalog-locale.service';

interface TranslateCatalogBody {
  force?: boolean;
  limit?: number;
}

@Route('api/v1/admin/catalog')
@Tags('CatalogLocale')
export class CatalogLocaleController extends Controller {
  @Get('locale-status')
  @Security('tenantHeader')
  public async localeStatus(
    @Query() tenantId: string,
  ): Promise<{ missingNameHi: number }> {
    const missingNameHi = await catalogLocaleService.missingHiCount(tenantId);
    return { missingNameHi };
  }

  /**
   * Batch-fill Hindi catalog fields via Gemini Flash.
   * Idempotent: skips rows that already have nameHi unless force=true.
   */
  @Post('translate-hi')
  @Security('tenantHeader')
  public async translateHi(
    @Query() tenantId: string,
    @Body() body: TranslateCatalogBody,
  ): Promise<CatalogTranslateResult> {
    return catalogLocaleService.translateTenantCatalog(tenantId, {
      force: body.force,
      limit: body.limit,
    });
  }
}
