import {
  Body,
  Controller,
  Get,
  Put,
  Query,
  Request,
  Route,
  Security,
  Tags,
} from 'tsoa';
import type { Request as ExpressRequest } from 'express';
import type { AuthenticatedRequest } from '../core/security/authentication';
import { createAppError } from '../core/interceptors/error-handler.middleware';
import {
  receiptPrintService,
  type ReceiptPrintSettingsDto,
  type ReceiptShopProfileDto,
  type ReceiptTemplateMetaDto,
} from '../core/services/receipt-print.service';

interface UpdateReceiptPrintBody {
  paperWidthMm?: 58 | 80;
  templateId?: 'gst-classic' | 'compact-58' | 'upi-fast-pay';
  shopProfile?: Partial<ReceiptShopProfileDto>;
}

function actorFromRequest(req: ExpressRequest): { userId: string; role: string; tenantId: string } {
  const auth = req as AuthenticatedRequest;
  if (!auth.userId || !auth.userRole || !auth.tenantId) {
    throw createAppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return {
    userId: auth.userId,
    role: auth.userRole,
    tenantId: auth.tenantId,
  };
}

@Route('api/v1/receipt-print')
@Tags('ReceiptPrint')
export class ReceiptPrintController extends Controller {
  @Get('templates')
  @Security('tenantHeader')
  public async listTemplates(@Query() tenantId: string): Promise<ReceiptTemplateMetaDto[]> {
    void tenantId;
    return receiptPrintService.listTemplates();
  }

  @Get('settings')
  @Security('tenantHeader')
  public async getSettings(@Query() tenantId: string): Promise<ReceiptPrintSettingsDto> {
    return receiptPrintService.getSettings(tenantId);
  }

  @Put('settings')
  @Security('tenantHeader')
  public async updateSettings(
    @Request() req: ExpressRequest,
    @Query() tenantId: string,
    @Body() body: UpdateReceiptPrintBody,
  ): Promise<ReceiptPrintSettingsDto> {
    const actor = actorFromRequest(req);
    return receiptPrintService.updateSettings(tenantId, actor, body);
  }
}
