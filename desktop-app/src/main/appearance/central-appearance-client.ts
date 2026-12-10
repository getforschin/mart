/**
 * Main-process client for central appearance GET/PUT (light/dark).
 */
import { posDatabaseService } from '../database/pos-database.service';
import { logger } from '../diagnostics';
import {
  applyCentralAppearanceSettings,
  getAppearanceSettings,
  type AppearanceColorScheme,
  type AppearanceSettings,
} from './appearance-service';

interface CentralAppearanceDto {
  colorScheme: AppearanceColorScheme;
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

function parseDto(text: string): CentralAppearanceDto {
  const parsed = JSON.parse(text) as CentralAppearanceDto;
  if (parsed.colorScheme !== 'light' && parsed.colorScheme !== 'dark') {
    throw new Error('Invalid appearance settings payload from central');
  }
  return parsed;
}

export async function refreshAppearanceFromCentral(): Promise<AppearanceSettings> {
  const result = await centralFetch('GET', '/api/v1/appearance/settings');
  if (!result.ok) {
    throw new Error(
      `Could not load central appearance settings (${result.status}): ${result.text.slice(0, 200)}`,
    );
  }
  const dto = parseDto(result.text);
  const settings = applyCentralAppearanceSettings(dto);
  logger.info('appearance', 'Applied central appearance from refresh', {
    colorScheme: settings.colorScheme,
  });
  return settings;
}

export async function pushAppearanceToCentral(input: {
  colorScheme: AppearanceColorScheme;
}): Promise<AppearanceSettings> {
  // Always persist locally first so re-login keeps the choice offline.
  const local = applyCentralAppearanceSettings({
    colorScheme: input.colorScheme,
    updatedAt: new Date().toISOString(),
  });

  try {
    const result = await centralFetch('PUT', '/api/v1/appearance/settings', {
      colorScheme: input.colorScheme,
    });
    if (!result.ok) {
      logger.warn('appearance', 'Central appearance push failed; kept local', {
        status: result.status,
        body: result.text.slice(0, 200),
      });
      return local;
    }
    const dto = parseDto(result.text);
    const settings = applyCentralAppearanceSettings(dto);
    logger.info('appearance', 'Pushed appearance to central', {
      colorScheme: settings.colorScheme,
    });
    return settings;
  } catch (error) {
    logger.warn('appearance', 'Central appearance push error; kept local', {
      error: error instanceof Error ? error.message : String(error),
    });
    return local;
  }
}

export function getLocalAppearanceSettings(): AppearanceSettings {
  return getAppearanceSettings();
}
