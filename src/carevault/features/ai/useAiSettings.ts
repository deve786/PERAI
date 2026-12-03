import { useDb } from '@cv/db/DbProvider';
import { useDbQuery } from '@cv/db/useDbQuery';
import { DEFAULT_MODEL, normalizeChoice } from '@shared/models';

import { getSetting, setSetting } from '@cv/features/settings/queries';

export interface AiSettings {
  enabled: boolean;
  sendImages: boolean;
  offerSeen: boolean;
  provider: string;
  model: string;
  loaded: boolean;
  setEnabled: (on: boolean) => Promise<void>;
  setSendImages: (on: boolean) => Promise<void>;
  markOfferSeen: () => Promise<void>;
  setModel: (provider: string, model: string) => Promise<void>;
}

export function useAiSettings(): AiSettings {
  const db = useDb();
  const q = useDbQuery(
    async (d) => ({
      enabled: (await getSetting(d, 'ai_enabled')) === 'true',
      sendImages: (await getSetting(d, 'ai_send_images')) === 'true',
      offerSeen: (await getSetting(d, 'ai_offer_seen')) === 'true',
      provider: await getSetting(d, 'ai_provider'),
      model: await getSetting(d, 'ai_model'),
    }),
    [],
  );
  const set = async (key: 'ai_enabled' | 'ai_send_images' | 'ai_offer_seen', on: boolean) => {
    await setSetting(db, key, on ? 'true' : 'false');
    q.refresh();
  };
  return {
    enabled: q.data?.enabled ?? false,
    sendImages: q.data?.sendImages ?? false,
    offerSeen: q.data?.offerSeen ?? false,
    ...(q.data
      ? normalizeChoice(q.data.provider, q.data.model)
      : { provider: DEFAULT_MODEL.provider, model: DEFAULT_MODEL.id }),
    loaded: q.data !== undefined,
    setEnabled: (on) => set('ai_enabled', on),
    setSendImages: (on) => set('ai_send_images', on),
    markOfferSeen: () => set('ai_offer_seen', true),
    setModel: async (provider, model) => {
      await setSetting(db, 'ai_provider', provider);
      await setSetting(db, 'ai_model', model);
      q.refresh();
    },
  };
}
