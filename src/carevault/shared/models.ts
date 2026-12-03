/** Providers and models a user may choose. The server only accepts ids from this list. */
export const PROVIDERS = ['anthropic', 'gemini'] as const;
export type Provider = (typeof PROVIDERS)[number];

export interface ModelOption {
  provider: Provider;
  id: string;
  label: string;
  hint: string;
}

export const PROVIDER_LABEL: Record<Provider, string> = {
  anthropic: 'Anthropic (Claude)',
  gemini: 'Google (Gemini)',
};

/**
 * Keep in step with what the providers currently offer. Ids are checked by the server, so a
 * model that a provider has retired is simply reported as unavailable.
 */
export const MODEL_CATALOG: ModelOption[] = [
  {
    provider: 'gemini',
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    hint: 'Recommended. Fast and accurate, good on photos and handwriting.',
  },
  {
    provider: 'gemini',
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    hint: 'Fastest and lowest cost. Best for clear printed papers.',
  },
];

/** Providers that have at least one model in the catalog (shown in Settings). */
export const ACTIVE_PROVIDERS: Provider[] = PROVIDERS.filter((p) =>
  MODEL_CATALOG.some((m) => m.provider === p),
);

export const DEFAULT_MODEL: ModelOption = MODEL_CATALOG[0];

/** If a saved choice is no longer in the catalog (renamed or retired), fall back to the default. */
export function normalizeChoice(
  provider: string,
  id: string,
): { provider: Provider; model: string } {
  const m = findModel(provider, id);
  return m
    ? { provider: m.provider, model: m.id }
    : { provider: DEFAULT_MODEL.provider, model: DEFAULT_MODEL.id };
}

export function isAllowedModel(provider: string, id: string): boolean {
  return MODEL_CATALOG.some((m) => m.provider === provider && m.id === id);
}

export function findModel(provider: string, id: string): ModelOption | null {
  return MODEL_CATALOG.find((m) => m.provider === provider && m.id === id) ?? null;
}
