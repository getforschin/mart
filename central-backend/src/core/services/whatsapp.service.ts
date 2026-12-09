import { getDataSource } from '../database/data-source';
import { logError, logInfo } from '../logging/logger';
import { isStopKeyword, normalizeWhatsAppMobile } from '../utils/phone';
import {
  Customer,
  OrderInvoice,
  SmsChannel,
  SmsMessage,
  Tenant,
  TenantWhatsAppSettings,
  WhatsAppBroadcast,
} from '../../models';
import {
  isWhatsAppConfigured,
  sendWhatsAppTemplate,
  sendWhatsAppText,
} from './whatsapp-cloud.client';

export type WhatsAppPurpose = 'INVOICE' | 'DIRECT' | 'BROADCAST' | 'OTHER';

function defaultWhatsAppSettings(): Required<
  Pick<
    TenantWhatsAppSettings,
    'invoiceEnabled' | 'invoiceTemplateName' | 'marketingTemplateName' | 'shopDisplayName' | 'requireOptInForInvoice'
  >
> {
  return {
    invoiceEnabled: false,
    invoiceTemplateName: 'invoice_receipt',
    marketingTemplateName: 'festival_offer',
    shopDisplayName: '',
    requireOptInForInvoice: false,
  };
}

function mergeWhatsAppSettings(meta?: TenantWhatsAppSettings | null): ReturnType<typeof defaultWhatsAppSettings> {
  const base = defaultWhatsAppSettings();
  if (!meta) return base;
  return {
    invoiceEnabled: meta.invoiceEnabled ?? base.invoiceEnabled,
    invoiceTemplateName: meta.invoiceTemplateName?.trim() || base.invoiceTemplateName,
    marketingTemplateName: meta.marketingTemplateName?.trim() || base.marketingTemplateName,
    shopDisplayName: meta.shopDisplayName?.trim() || base.shopDisplayName,
    requireOptInForInvoice: meta.requireOptInForInvoice ?? base.requireOptInForInvoice,
  };
}

class WhatsAppService {
  private outboxTimer: NodeJS.Timeout | null = null;
  private outboxRunning = false;

  startOutboxWorker(): void {
    if (this.outboxTimer) return;
    const intervalMs = Math.max(2000, Number(process.env.WHATSAPP_OUTBOX_INTERVAL_MS ?? 5000));
    this.outboxTimer = setInterval(() => {
      void this.processOutbox();
    }, intervalMs);
    // Kick once on boot
    void this.processOutbox();
    logInfo('WhatsAppService', 'Outbox worker started', { intervalMs });
  }

  stopOutboxWorker(): void {
    if (this.outboxTimer) {
      clearInterval(this.outboxTimer);
      this.outboxTimer = null;
    }
  }

  async getSettings(tenantId: string): Promise<{
    configured: boolean;
    featureEnabled: boolean;
    settings: ReturnType<typeof defaultWhatsAppSettings>;
    optedInCount: number;
  }> {
    const tenant = await getDataSource().getRepository(Tenant).findOne({ where: { id: tenantId } });
    const featureEnabled = Boolean(tenant?.metadata?.featureFlags?.enableWhatsApp);
    const settings = mergeWhatsAppSettings(tenant?.metadata?.whatsapp);
    const optedInCount = await getDataSource().getRepository(Customer).count({
      where: { tenantId, whatsappOptIn: true, isActive: true },
    });
    return {
      configured: isWhatsAppConfigured(),
      featureEnabled,
      settings,
      optedInCount,
    };
  }

  async updateSettings(
    tenantId: string,
    payload: {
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
    settings: ReturnType<typeof defaultWhatsAppSettings>;
    optedInCount: number;
  }> {
    const repo = getDataSource().getRepository(Tenant);
    const tenant = await repo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw Object.assign(new Error('Tenant not found'), { status: 404 });
    }

    const metadata = { ...tenant.metadata };
    metadata.featureFlags = {
      ...metadata.featureFlags,
      enableWhatsApp:
        payload.enableWhatsApp !== undefined
          ? payload.enableWhatsApp
          : Boolean(metadata.featureFlags?.enableWhatsApp),
    };
    const current = mergeWhatsAppSettings(metadata.whatsapp);
    metadata.whatsapp = {
      invoiceEnabled:
        payload.invoiceEnabled !== undefined ? payload.invoiceEnabled : current.invoiceEnabled,
      invoiceTemplateName:
        payload.invoiceTemplateName !== undefined
          ? payload.invoiceTemplateName.trim()
          : current.invoiceTemplateName,
      marketingTemplateName:
        payload.marketingTemplateName !== undefined
          ? payload.marketingTemplateName.trim()
          : current.marketingTemplateName,
      shopDisplayName:
        payload.shopDisplayName !== undefined
          ? payload.shopDisplayName.trim()
          : current.shopDisplayName,
      requireOptInForInvoice:
        payload.requireOptInForInvoice !== undefined
          ? payload.requireOptInForInvoice
          : current.requireOptInForInvoice,
    };
    tenant.metadata = metadata;
    await repo.save(tenant);
    return this.getSettings(tenantId);
  }

  async listMessages(tenantId: string, limit = 200): Promise<SmsMessage[]> {
    return getDataSource()
      .getRepository(SmsMessage)
      .find({
        where: { tenantId, channel: SmsChannel.WHATSAPP },
        order: { createdAt: 'DESC' },
        take: Math.min(500, Math.max(1, limit)),
      });
  }

  async enqueueDirect(input: {
    tenantId: string;
    mobile: string;
    message?: string;
    templateName?: string;
    templateParams?: string[];
  }): Promise<SmsMessage> {
    const mobile = normalizeWhatsAppMobile(input.mobile);
    if (!mobile) {
      throw Object.assign(new Error('Invalid mobile number'), { status: 400 });
    }
    if (!input.templateName && !input.message?.trim()) {
      throw Object.assign(new Error('Provide templateName or message'), { status: 400 });
    }

    const repo = getDataSource().getRepository(SmsMessage);
    const row = repo.create({
      tenantId: input.tenantId,
      channel: SmsChannel.WHATSAPP,
      mobile,
      message: input.message?.trim() || `template:${input.templateName}`,
      templateName: input.templateName?.trim() || null,
      templateParams: input.templateParams ?? null,
      purpose: 'DIRECT',
      status: 'QUEUED',
      invoiceId: null,
      broadcastId: null,
      providerMessageId: null,
      errorMessage: null,
    });
    return repo.save(row);
  }

  /**
   * Idempotent invoice Utility enqueue. Safe to call from createSale + sync.
   */
  async enqueueInvoiceNotification(tenantId: string, invoice: OrderInvoice): Promise<SmsMessage | null> {
    try {
      if (invoice.saleType === 'RETURN' || invoice.status !== 'COMPLETED') return null;

      const tenant = await getDataSource().getRepository(Tenant).findOne({ where: { id: tenantId } });
      if (!tenant?.metadata?.featureFlags?.enableWhatsApp) return null;
      const settings = mergeWhatsAppSettings(tenant.metadata.whatsapp);
      if (!settings.invoiceEnabled || !settings.invoiceTemplateName) return null;

      const mobile = normalizeWhatsAppMobile(
        invoice.customerMobile || invoice.customerPayload?.phone || null,
      );
      if (!mobile) return null;

      let customer: Customer | null = null;
      if (invoice.customerPayload?.id) {
        customer = await getDataSource().getRepository(Customer).findOne({
          where: { id: String(invoice.customerPayload.id), tenantId },
        });
      }
      if (!customer) {
        // Try last-10 national match
        const national = mobile.slice(-10);
        customer = await getDataSource().getRepository(Customer).findOne({
          where: { tenantId, mobile: national },
        });
      }

      if (settings.requireOptInForInvoice && !customer?.whatsappOptIn) {
        return null;
      }

      const existing = await getDataSource().getRepository(SmsMessage).findOne({
        where: {
          tenantId,
          invoiceId: invoice.id,
          purpose: 'INVOICE',
          channel: SmsChannel.WHATSAPP,
        },
      });
      if (existing) return existing;

      const customerName = String(
        invoice.customerPayload?.name || customer?.name || 'Customer',
      );
      const shopName = String(settings.shopDisplayName || tenant.name || 'Mart');
      const invoiceNo = String(invoice.invoiceNumber || invoice.id);
      const amount = Number(invoice.finalPayable ?? 0).toFixed(2);
      const params: string[] = [customerName, shopName, invoiceNo, amount];

      const repo = getDataSource().getRepository(SmsMessage);
      const row = repo.create({
        tenantId,
        channel: SmsChannel.WHATSAPP,
        mobile,
        message: `Invoice ${invoiceNo} ₹${amount}`,
        templateName: settings.invoiceTemplateName,
        templateParams: params,
        purpose: 'INVOICE',
        status: 'QUEUED',
        invoiceId: invoice.id,
        broadcastId: null,
        providerMessageId: null,
        errorMessage: null,
      });
      return repo.save(row);
    } catch (error) {
      logError('WhatsAppService.enqueueInvoiceNotification', error, {
        tenantId,
        invoiceId: invoice.id,
      });
      return null;
    }
  }

  async createBroadcast(input: {
    tenantId: string;
    templateName?: string;
    templateParams?: string[];
    notes?: string;
  }): Promise<WhatsAppBroadcast> {
    const tenant = await getDataSource().getRepository(Tenant).findOne({ where: { id: input.tenantId } });
    if (!tenant?.metadata?.featureFlags?.enableWhatsApp) {
      throw Object.assign(new Error('WhatsApp is disabled for this tenant'), { status: 400 });
    }
    if (!isWhatsAppConfigured()) {
      throw Object.assign(new Error('WhatsApp Cloud API is not configured on the server'), {
        status: 503,
      });
    }

    const settings = mergeWhatsAppSettings(tenant.metadata.whatsapp);
    const templateName = (input.templateName?.trim() || settings.marketingTemplateName).trim();
    if (!templateName) {
      throw Object.assign(new Error('Marketing template name is required'), { status: 400 });
    }

    const customers = await getDataSource().getRepository(Customer).find({
      where: { tenantId: input.tenantId, whatsappOptIn: true, isActive: true },
    });

    const recipients: Array<{ mobile: string; name: string }> = [];
    const seen = new Set<string>();
    for (const c of customers) {
      const mobile = normalizeWhatsAppMobile(c.mobile);
      if (!mobile || seen.has(mobile)) continue;
      seen.add(mobile);
      recipients.push({ mobile, name: c.name });
    }

    if (recipients.length === 0) {
      throw Object.assign(new Error('No opted-in customers with valid mobiles'), { status: 400 });
    }

    const ds = getDataSource();
    return ds.transaction(async (manager) => {
      const broadcast = await manager.save(
        manager.create(WhatsAppBroadcast, {
          tenantId: input.tenantId,
          templateName,
          templateParams: input.templateParams ?? null,
          status: 'QUEUED',
          totalRecipients: recipients.length,
          sentCount: 0,
          failedCount: 0,
          notes: input.notes?.trim() || null,
          startedAt: null,
          completedAt: null,
        }),
      );

      const shopName = settings.shopDisplayName || tenant.name || 'Mart';
      const baseParams = input.templateParams ?? [];
      // Convention: {{1}}=customer name, remaining params follow; if empty, use [name, shop, …]
      const rows = recipients.map((r) => {
        const params =
          baseParams.length > 0
            ? [r.name, ...baseParams]
            : [r.name, shopName];
        return manager.create(SmsMessage, {
          tenantId: input.tenantId,
          channel: SmsChannel.WHATSAPP,
          mobile: r.mobile,
          message: `broadcast:${templateName}`,
          templateName,
          templateParams: params,
          purpose: 'BROADCAST',
          status: 'QUEUED',
          invoiceId: null,
          broadcastId: broadcast.id,
          providerMessageId: null,
          errorMessage: null,
        });
      });

      // Insert in chunks
      const chunk = 100;
      for (let i = 0; i < rows.length; i += chunk) {
        await manager.save(rows.slice(i, i + chunk));
      }

      return broadcast;
    });
  }

  async listBroadcasts(tenantId: string): Promise<WhatsAppBroadcast[]> {
    return getDataSource()
      .getRepository(WhatsAppBroadcast)
      .find({ where: { tenantId }, order: { createdAt: 'DESC' }, take: 50 });
  }

  async cancelBroadcast(tenantId: string, broadcastId: string): Promise<WhatsAppBroadcast> {
    const repo = getDataSource().getRepository(WhatsAppBroadcast);
    const broadcast = await repo.findOne({ where: { id: broadcastId, tenantId } });
    if (!broadcast) {
      throw Object.assign(new Error('Broadcast not found'), { status: 404 });
    }
    if (broadcast.status === 'COMPLETED' || broadcast.status === 'CANCELLED') {
      return broadcast;
    }

    broadcast.status = 'CANCELLED';
    broadcast.completedAt = new Date();
    await repo.save(broadcast);

    await getDataSource()
      .getRepository(SmsMessage)
      .update(
        { tenantId, broadcastId, status: 'QUEUED' },
        { status: 'CANCELLED', errorMessage: 'Broadcast cancelled' },
      );

    return broadcast;
  }

  async processOutbox(): Promise<void> {
    if (this.outboxRunning) return;
    this.outboxRunning = true;
    try {
      if (!isWhatsAppConfigured()) return;

      const batchSize = Math.max(1, Number(process.env.WHATSAPP_OUTBOX_BATCH_SIZE ?? 20));
      const repo = getDataSource().getRepository(SmsMessage);
      const queued = await repo.find({
        where: { channel: SmsChannel.WHATSAPP, status: 'QUEUED' },
        order: { createdAt: 'ASC' },
        take: batchSize,
      });
      if (queued.length === 0) return;

      const broadcastIds = new Set(
        queued.map((q) => q.broadcastId).filter((id): id is string => Boolean(id)),
      );
      for (const id of broadcastIds) {
        const bcRepo = getDataSource().getRepository(WhatsAppBroadcast);
        const bc = await bcRepo.findOne({ where: { id } });
        if (bc && (bc.status === 'QUEUED' || bc.status === 'PENDING')) {
          bc.status = 'RUNNING';
          bc.startedAt = bc.startedAt ?? new Date();
          await bcRepo.save(bc);
        }
      }

      for (const row of queued) {
        if (row.broadcastId) {
          const bc = await getDataSource().getRepository(WhatsAppBroadcast).findOne({
            where: { id: row.broadcastId },
          });
          if (bc?.status === 'CANCELLED') {
            row.status = 'CANCELLED';
            row.errorMessage = 'Broadcast cancelled';
            await repo.save(row);
            continue;
          }
        }

        const result = row.templateName
          ? await sendWhatsAppTemplate({
              toE164: row.mobile,
              templateName: row.templateName,
              bodyParams: row.templateParams ?? undefined,
            })
          : await sendWhatsAppText({
              toE164: row.mobile,
              text: row.message,
            });

        if (result.ok) {
          row.status = 'SENT';
          row.providerMessageId = result.messageId ?? null;
          row.errorMessage = null;
          if (row.broadcastId) {
            await getDataSource()
              .getRepository(WhatsAppBroadcast)
              .increment({ id: row.broadcastId }, 'sentCount', 1);
          }
        } else {
          row.status = 'FAILED';
          row.errorMessage = result.error ?? 'Send failed';
          if (row.broadcastId) {
            await getDataSource()
              .getRepository(WhatsAppBroadcast)
              .increment({ id: row.broadcastId }, 'failedCount', 1);
          }
        }
        await repo.save(row);
      }

      // Close finished broadcasts
      for (const id of broadcastIds) {
        const remaining = await repo.count({
          where: { broadcastId: id, status: 'QUEUED' },
        });
        if (remaining === 0) {
          const bcRepo = getDataSource().getRepository(WhatsAppBroadcast);
          const bc = await bcRepo.findOne({ where: { id } });
          if (bc && bc.status !== 'CANCELLED') {
            bc.status = 'COMPLETED';
            bc.completedAt = new Date();
            await bcRepo.save(bc);
          }
        }
      }
    } catch (error) {
      logError('WhatsAppService.processOutbox', error);
    } finally {
      this.outboxRunning = false;
    }
  }

  async handleWebhookVerify(mode: string, token: string, challenge: string): Promise<string | null> {
    const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim();
    if (mode === 'subscribe' && expected && token === expected) {
      return challenge;
    }
    return null;
  }

  async handleWebhookPayload(body: unknown): Promise<void> {
    try {
      const payload = body as {
        entry?: Array<{
          changes?: Array<{
            value?: {
              statuses?: Array<{ id?: string; status?: string; errors?: Array<{ message?: string }> }>;
              messages?: Array<{ from?: string; type?: string; text?: { body?: string } }>;
              contacts?: Array<{ wa_id?: string }>;
            };
          }>;
        }>;
      };

      for (const entry of payload.entry ?? []) {
        for (const change of entry.changes ?? []) {
          const value = change.value;
          if (!value) continue;

          for (const status of value.statuses ?? []) {
            if (!status.id || !status.status) continue;
            const mapped =
              status.status === 'delivered'
                ? 'DELIVERED'
                : status.status === 'read'
                  ? 'READ'
                  : status.status === 'failed'
                    ? 'FAILED'
                    : status.status === 'sent'
                      ? 'SENT'
                      : null;
            if (!mapped) continue;
            const repo = getDataSource().getRepository(SmsMessage);
            const row = await repo.findOne({ where: { providerMessageId: status.id } });
            if (!row) continue;
            row.status = mapped;
            if (status.status === 'failed') {
              row.errorMessage = status.errors?.[0]?.message ?? row.errorMessage ?? 'Failed';
            }
            await repo.save(row);
          }

          for (const message of value.messages ?? []) {
            if (message.type !== 'text') continue;
            if (!isStopKeyword(message.text?.body)) continue;
            const from = normalizeWhatsAppMobile(message.from);
            if (!from) continue;
            await this.optOutByMobile(from);
          }
        }
      }
    } catch (error) {
      logError('WhatsAppService.handleWebhookPayload', error);
    }
  }

  private async optOutByMobile(e164: string): Promise<void> {
    const national = e164.slice(-10);
    const repo = getDataSource().getRepository(Customer);
    const matches = await repo.find({
      where: [{ mobile: e164 }, { mobile: national }],
    });
    // Also match stored 10-digit across tenants when only national form is stored
    const more =
      national.length === 10
        ? await repo
            .createQueryBuilder('c')
            .where('c.mobile LIKE :suffix', { suffix: `%${national}` })
            .getMany()
        : [];
    const byId = new Map<string, Customer>();
    for (const c of [...matches, ...more]) byId.set(c.id, c);

    for (const customer of byId.values()) {
      if (!customer.whatsappOptIn) continue;
      customer.whatsappOptIn = false;
      customer.whatsappOptInAt = null;
      await repo.save(customer);
      logInfo('WhatsAppService', 'Customer opted out via STOP', {
        customerId: customer.id,
        tenantId: customer.tenantId,
      });
    }
  }

  /** Legacy SMS stub path — WhatsApp goes through enqueue; SMS stays log-only. */
  async sendLegacySms(input: {
    tenantId: string;
    channel: SmsChannel;
    mobile: string;
    message: string;
    templateName?: string;
  }): Promise<SmsMessage> {
    if (input.channel === SmsChannel.WHATSAPP) {
      return this.enqueueDirect({
        tenantId: input.tenantId,
        mobile: input.mobile,
        message: input.message,
        templateName: input.templateName,
      });
    }

    const mobile = normalizeWhatsAppMobile(input.mobile) ?? input.mobile.replace(/\D/g, '');
    const repo = getDataSource().getRepository(SmsMessage);
    return repo.save(
      repo.create({
        tenantId: input.tenantId,
        channel: SmsChannel.SMS,
        mobile,
        message: input.message,
        templateName: input.templateName ?? null,
        purpose: 'OTHER',
        status: 'SENT',
        invoiceId: null,
        broadcastId: null,
        providerMessageId: null,
        errorMessage: null,
        templateParams: null,
      }),
    );
  }
}

export const whatsappService = new WhatsAppService();
