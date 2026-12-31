import { bounded, record, type PuterSdk } from '../runtime/puter-types.ts';
import { curated, models, type Model } from './model-catalog.ts';

const TTL = 5 * 60_000;
export type Discovery = { models: readonly Model[]; live: boolean };
export const fallbackCatalog: Discovery = { models: curated, live: false };

export function intersectCatalog(value: unknown): readonly Model[] | null {
  const rows = Array.isArray(value) ? value : record(value)?.result;
  if (!Array.isArray(rows)) return null;
  const names = new Set<string>();
  for (const row of rows.slice(0, 10_000)) {
    const model = record(row);
    const aliases = Array.isArray(model?.aliases) ? model.aliases.slice(0, 32) : [];
    const keys: unknown[] = typeof row === 'string' ? [row] : [model?.id, model?.puterId, model?.name, model?.model, ...aliases];
    for (const key of keys) if (typeof key === 'string' && key.length <= 256) names.add(key.trim().toLowerCase());
  }
  return models.filter(model => [model.id, ...model.aliases].some(id => names.has(id.toLowerCase())));
}

export function createDiscovery(now = Date.now) {
  const cache = new Map<string, { expires: number; pending: Promise<Discovery> }>();
  return function discover(sdk: PuterSdk, accountId: string): Promise<Discovery> {
    const time = now();
    for (const [id, item] of cache) if (item.expires <= time || id !== accountId) cache.delete(id);
    const existing = cache.get(accountId);
    if (existing) return existing.pending;
    const entry = { expires: time + TTL, pending: Promise.resolve().then(async () => {
      if (typeof sdk.drivers?.call !== 'function') return fallbackCatalog;
      try {
        const result = intersectCatalog(await bounded(sdk.drivers.call('puter-image-generation', 'models', {}), 10_000, 'PUTER_DISCOVERY_TIMEOUT'));
        return result === null ? fallbackCatalog : { models: result, live: true };
      } catch {
        return fallbackCatalog;
      }
    }) };
    cache.set(accountId, entry);
    return entry.pending;
  };
}

export const discoverModels = createDiscovery();
