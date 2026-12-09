import { logError, logInfo, logWarn } from '../logging/logger';

export interface WhatsAppTemplateSendInput {
  toE164: string;
  templateName: string;
  languageCode?: string;
  bodyParams?: string[];
}

export interface WhatsAppTextSendInput {
  toE164: string;
  text: string;
}

export interface WhatsAppSendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  raw?: unknown;
}

function graphBase(): string {
  const version = process.env.WHATSAPP_GRAPH_VERSION?.trim() || 'v21.0';
  return `https://graph.facebook.com/${version}`;
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
  );
}

export function getWhatsAppPhoneNumberId(): string | null {
  return process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || null;
}

async function postMessages(body: Record<string, unknown>): Promise<WhatsAppSendResult> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) {
    return { ok: false, error: 'WhatsApp Cloud API is not configured' };
  }

  const url = `${graphBase()}/${phoneNumberId}/messages`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
    });
    const raw = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; error_user_msg?: string };
    };

    if (!response.ok) {
      const error =
        raw.error?.error_user_msg || raw.error?.message || `WhatsApp API HTTP ${response.status}`;
      logWarn('WhatsAppCloudClient', 'Send failed', { status: response.status, error });
      return { ok: false, error, raw };
    }

    const messageId = raw.messages?.[0]?.id;
    logInfo('WhatsAppCloudClient', 'Message accepted', { messageId, to: body.to });
    return { ok: true, messageId, raw };
  } catch (error) {
    logError('WhatsAppCloudClient', error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'WhatsApp network error',
    };
  }
}

export async function sendWhatsAppTemplate(input: WhatsAppTemplateSendInput): Promise<WhatsAppSendResult> {
  const components =
    input.bodyParams && input.bodyParams.length > 0
      ? [
          {
            type: 'body',
            parameters: input.bodyParams.map((text) => ({ type: 'text', text: String(text) })),
          },
        ]
      : undefined;

  return postMessages({
    to: input.toE164,
    type: 'template',
    template: {
      name: input.templateName,
      language: { code: input.languageCode || 'en' },
      ...(components ? { components } : {}),
    },
  });
}

export async function sendWhatsAppText(input: WhatsAppTextSendInput): Promise<WhatsAppSendResult> {
  return postMessages({
    to: input.toE164,
    type: 'text',
    text: { preview_url: false, body: input.text },
  });
}
