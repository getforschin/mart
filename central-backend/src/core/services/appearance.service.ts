import { getDataSource } from '../database/data-source';
import { createAppError } from '../interceptors/error-handler.middleware';
import { Tenant, type TenantAppearanceSettings } from '../../models';

export type AppearanceColorScheme = 'light' | 'dark';

export interface AppearanceSettingsDto {
  colorScheme: AppearanceColorScheme;
  updatedAt: string | null;
  updatedByUserId: string | null;
}

const DEFAULT_SETTINGS: AppearanceSettingsDto = {
  colorScheme: 'light',
  updatedAt: null,
  updatedByUserId: null,
};

function mergeSettings(meta?: TenantAppearanceSettings | null): AppearanceSettingsDto {
  const colorScheme = meta?.colorScheme === 'dark' ? 'dark' : 'light';
  return {
    colorScheme,
    updatedAt: meta?.updatedAt?.trim() || null,
    updatedByUserId: meta?.updatedByUserId?.trim() || null,
  };
}

class AppearanceService {
  async getSettings(tenantId: string): Promise<AppearanceSettingsDto> {
    const tenant = await getDataSource().getRepository(Tenant).findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw createAppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
    }
    return mergeSettings(tenant.metadata?.appearance);
  }

  async updateSettings(
    tenantId: string,
    actor: { userId: string; role: string },
    payload: { colorScheme?: AppearanceColorScheme },
  ): Promise<AppearanceSettingsDto> {
    void actor.role;
    const repo = getDataSource().getRepository(Tenant);
    const tenant = await repo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw createAppError('Tenant not found', 404, 'TENANT_NOT_FOUND');
    }

    const current = mergeSettings(tenant.metadata?.appearance);
    const colorScheme =
      payload.colorScheme === 'dark' || payload.colorScheme === 'light'
        ? payload.colorScheme
        : current.colorScheme;

    if (colorScheme !== 'light' && colorScheme !== 'dark') {
      throw createAppError('colorScheme must be light or dark', 400, 'VALIDATION_ERROR');
    }

    const next: TenantAppearanceSettings = {
      colorScheme,
      updatedAt: new Date().toISOString(),
      updatedByUserId: actor.userId,
    };

    tenant.metadata = {
      ...tenant.metadata,
      appearance: next,
    };
    await repo.save(tenant);
    return mergeSettings(next);
  }
}

export const appearanceService = new AppearanceService();
export { DEFAULT_SETTINGS as DEFAULT_APPEARANCE_SETTINGS };
