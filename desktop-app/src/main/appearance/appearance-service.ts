import { posDatabaseService } from '../database/pos-database.service';

export type AppearanceColorScheme = 'light' | 'dark';

export interface AppearanceSettings {
  colorScheme: AppearanceColorScheme;
  updatedAt: string | null;
  updatedByUserId: string | null;
}

const SETTINGS_KEY = 'appearanceSettings';

const DEFAULT_SETTINGS: AppearanceSettings = {
  colorScheme: 'light',
  updatedAt: null,
  updatedByUserId: null,
};

function normalize(value: unknown): AppearanceColorScheme {
  return value === 'dark' ? 'dark' : 'light';
}

export function getAppearanceSettings(): AppearanceSettings {
  const raw = posDatabaseService.getConfigValue(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    return {
      colorScheme: normalize(parsed.colorScheme),
      updatedAt: parsed.updatedAt?.trim() || null,
      updatedByUserId: parsed.updatedByUserId?.trim() || null,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveAppearanceSettings(input: {
  colorScheme: AppearanceColorScheme;
  updatedAt?: string | null;
  updatedByUserId?: string | null;
}): AppearanceSettings {
  const next: AppearanceSettings = {
    colorScheme: normalize(input.colorScheme),
    updatedAt: input.updatedAt?.trim() || new Date().toISOString(),
    updatedByUserId: input.updatedByUserId?.trim() || null,
  };
  posDatabaseService.setConfigValue(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

export function applyCentralAppearanceSettings(input: {
  colorScheme?: AppearanceColorScheme;
  updatedAt?: string | null;
  updatedByUserId?: string | null;
}): AppearanceSettings {
  return saveAppearanceSettings({
    colorScheme: normalize(input.colorScheme),
    updatedAt: input.updatedAt ?? null,
    updatedByUserId: input.updatedByUserId ?? null,
  });
}
