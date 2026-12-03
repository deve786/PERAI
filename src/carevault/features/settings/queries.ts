import { eq } from 'drizzle-orm';

import type { Db } from '@cv/db/client';
import { settings } from '@cv/db/schema';

export const SETTING_DEFAULTS = {
  auto_lock_seconds: '60',
  follow_up_reminder_time: '19:00',
  onboarding_done: 'false',
  theme: 'system',
  block_screenshots: 'true',
  biometrics_enabled: 'false',
  pin_enabled: 'true',
  /** PERAI's Ask may read health records. On by default; switch off in CareVault settings. */
  ask_include_health: 'true',
  cloud_wifi_only: 'true',
  last_backup_at: '',
  recent_searches: '[]',
  last_cleanup_at: '',
  // Phase 2: smart reading is opt-in; nothing is sent until the user turns it on.
  ai_enabled: 'false',
  ai_send_images: 'false',
  ai_offer_seen: 'false',
  ai_provider: 'gemini',
  ai_model: 'gemini-3.8-flash',
  slot_time_morning: '08:00',
  slot_time_afternoon: '13:00',
  slot_time_evening: '18:00',
  slot_time_night: '21:00',
  missed_dose_after_minutes: '60',
  // Phase 3
  assistant_enabled: 'false',
  voice_transcription_enabled: 'false',
  weight_unit: 'kg',
  temperature_unit: 'F',
  sugar_unit: 'mg/dL',
  height_cm: '',
  include_chats_in_backup: 'true',
  voice_recording_notice_seen: 'false',
  explain_cache: '{}',
  vital_reminder_bp: '',
  vital_reminder_sugar: '',
  vital_reminder_weight: '',
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSetting(db: Db, key: SettingKey): Promise<string> {
  const row = await db.select().from(settings).where(eq(settings.key, key)).get();
  return row?.value ?? SETTING_DEFAULTS[key];
}

export async function setSetting(db: Db, key: SettingKey, value: string): Promise<void> {
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
}
