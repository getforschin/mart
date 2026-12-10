/**
 * Main-process client for central receipt format GET/PUT.
 * Uses the same sync login / device-key credentials as the sync worker.
 */
import { posDatabaseService } from '../database/pos-database.service';
import { logger } from '../diagnostics';
import {
  applyCentralReceiptFormatSettings,
  type CentralReceiptFormatPayload,
  type ReceiptFormatSyncMeta,
  getReceiptFormatSyncMeta,
  getReceiptPrintSettings,
} from './print-service';
import type { ReceiptPrintSettings } from '../../shared/print-types';

interface CentralReceiptDto {
  paperWidthMm: 58 | 80;
  templateId: 'gst-classic' | 'compact-58' | 'upi-fast-pay';
  shopProfile: ReceiptPrintSettings['shopProfile'];
  updatedAt: string | null;
  updatedByUserId: string | null;
}

function syncCredentials(): { username: string; password: string; deviceKey: string } {
  return {
    username: process.env.POS_SYNC_USERNAME ?? process.env.POS_ADMIN_USERNAME ?? 'admin',
    password: process.env.POS_SYNC_PASSWORD ?? process.env.POS_ADMIN_PASSWORD ?? 'admin123',
    deviceKey: process.env.POS_DEVICE_KEY ?? process.env.SYNC_DEVICE_KEY ?? '',
  };
}

async function loginBearer(apiBaseUrl: string, tenantId: string): Promise<string | null> {
  const { username, password } = syncCredentials();
  if (!username || !password) return null;
  const response = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/api/v1/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-Id': tenantId,
    },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { token?: string };
  return data.token?.trim() || null;
}

async function centralFetch(
  method: 'GET' | 'PUT',
  path: string,
  body?: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; text: string }> {
  const config = posDatabaseService.getConfig();
  const apiBaseUrl = config.apiBaseUrl.replace(/\/$/, '');
  const tenantId = config.tenantId;
  const { deviceKey } = syncCredentials();
  const bearer = await loginBearer(apiBaseUrl, tenantId);
  const url = `${apiBaseUrl}${path}${path.includes('?') ? '&' : '?'}tenantId=${encodeURIComponent(tenantId)}`;

  const response = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-Id': tenantId,
      ...(deviceKey ? { 'X-Device-Key': deviceKey } : {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { ok: response.ok, status: response.status, text: await response.text() };
}

function parseDto(text: string): CentralReceiptDto {
  const parsed = JSON.parse(text) as CentralReceiptDto;
  if (
    (parsed.paperWidthMm !== 58 && parsed.paperWidthMm !== 80) ||
    !parsed.templateId ||
    !parsed.shopProfile
  ) {
    throw new Error('Invalid receipt print settings payload from central');
  }
  return parsed;
}

export async function refreshReceiptFormatFromCentral(): Promise<{
  settings: ReceiptPrintSettings;
  syncMeta: ReceiptFormatSyncMeta;
}> {
  const result = await centralFetch('GET', '/api/v1/receipt-print/settings');
  if (!result.ok) {
    throw new Error(
      `Could not load central receipt settings (${result.status}): ${result.text.slice(0, 200)}`,
    );
  }
  const dto = parseDto(result.text);
  const settings = applyCentralReceiptFormatSettings(dto);
  logger.info('print', 'Applied central receipt format from refresh', {
    templateId: settings.templateId,
    paperWidthMm: settings.paperWidthMm,
  });
  return { settings, syncMeta: getReceiptFormatSyncMeta() };
}

export async function pushReceiptFormatToCentral(
  input: CentralReceiptFormatPayload,
): Promise<{
  settings: ReceiptPrintSettings;
  syncMeta: ReceiptFormatSyncMeta;
}> {
  const current = getReceiptPrintSettings();
  const body = {
    paperWidthMm: input.paperWidthMm ?? current.paperWidthMm,
    templateId: input.templateId ?? current.templateId,
    shopProfile: {
      ...current.shopProfile,
      ...(input.shopProfile ?? {}),
    },
  };
  const result = await centralFetch('PUT', '/api/v1/receipt-print/settings', body);
  if (!result.ok) {
    throw new Error(
      `Could not save receipt settings to central (${result.status}): ${result.text.slice(0, 240)}`,
    );
  }
  const dto = parseDto(result.text);
  const settings = applyCentralReceiptFormatSettings(dto);
  logger.info('print', 'Pushed receipt format to central', {
    templateId: settings.templateId,
    paperWidthMm: settings.paperWidthMm,
  });
  return { settings, syncMeta: getReceiptFormatSyncMeta() };
}
