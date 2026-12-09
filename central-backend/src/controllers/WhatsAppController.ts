import {
  Body,
  Controller,
  Get,
  Path,
  Post,
  Put,
  Query,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from 'tsoa';
import { SmsMessage, WhatsAppBroadcast } from '../models';
import { whatsappService } from '../core/services/whatsapp.service';

@Route('api/v1/whatsapp')
@Tags('WhatsApp')
export class WhatsAppController extends Controller {
  @Get('settings')
  @Security('tenantHeader')
  public async getSettings(@Query() tenantId: string): Promise<{
    configured: boolean;
    featureEnabled: boolean;
    settings: {
      invoiceEnabled: boolean;
      invoiceTemplateName: string;
      marketingTemplateName: string;
      shopDisplayName: string;
      requireOptInForInvoice: boolean;
    };
    optedInCount: number;
  }> {
    return whatsappService.getSettings(tenantId);
  }

  @Put('settings')
  @Security('tenantHeader')
  public async updateSettings(
    @Query() tenantId: string,
    @Body()
    body: {
      enableWhatsApp?: boolean;
      invoiceEnabled?: boolean;
      invoiceTemplateName?: string;
      marketingTemplateName?: string;
      shopDisplayName?: string;
      requireOptInForInvoice?: boolean;
    },
  ): Promise<{
    configured: boolean;
    featureEnabled: boolean;
    settings: {
      invoiceEnabled: boolean;
      invoiceTemplateName: string;
      marketingTemplateName: string;
      shopDisplayName: string;
      requireOptInForInvoice: boolean;
    };
    optedInCount: number;
  }> {
    return whatsappService.updateSettings(tenantId, body);
  }

  @Get('messages')
  @Security('tenantHeader')
  public async listMessages(
    @Query() tenantId: string,
    @Query() limit?: number,
  ): Promise<SmsMessage[]> {
    return whatsappService.listMessages(tenantId, limit ?? 200);
  }

  @Post('send')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Queued')
  public async send(
    @Query() tenantId: string,
    @Body()
    body: {
      mobile: string;
      message?: string;
      templateName?: string;
      templateParams?: string[];
    },
  ): Promise<SmsMessage> {
    this.setStatus(201);
    return whatsappService.enqueueDirect({ tenantId, ...body });
  }

  @Get('broadcasts')
  @Security('tenantHeader')
  public async listBroadcasts(@Query() tenantId: string): Promise<WhatsAppBroadcast[]> {
    return whatsappService.listBroadcasts(tenantId);
  }

  @Post('broadcasts')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async createBroadcast(
    @Query() tenantId: string,
    @Body()
    body: {
      templateName?: string;
      templateParams?: string[];
      notes?: string;
    },
  ): Promise<WhatsAppBroadcast> {
    this.setStatus(201);
    return whatsappService.createBroadcast({ tenantId, ...body });
  }

  @Post('broadcasts/{broadcastId}/cancel')
  @Security('tenantHeader')
  public async cancelBroadcast(
    @Query() tenantId: string,
    @Path() broadcastId: string,
  ): Promise<WhatsAppBroadcast> {
    return whatsappService.cancelBroadcast(tenantId, broadcastId);
  }
}
