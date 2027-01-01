const WAIFU = 'https://api.waifu.im';
const WAIFU_MEDIA = 'https://cdn.waifu.im';
const NEKOS = 'https://nekos.best';
const NEKOS_PATH = '/api/v2/';
const MAX_BODY = 512 * 1024;
const cooldownUntil = new Map<string, number>();
export const PAGE_SIZE = 12;
export const MAX_SAVED = 40;
const hiddenTags = new Set(['ero', 'ecchi', 'oppai', 'hentai', 'milf', 'ass', 'paizuri', 'oral']);
const slug = /^[a-z][a-z0-9_-]{1,39}$/;
type JsonObject = Record<string, unknown>;

export type Provider = 'waifu-im' | 'nekosbest';
export type GalleryItem = {
  id: string;
  provider: Provider;
  image: string;
  animated: boolean;
  title: string;
  artist?: string;
  source?: string;
  width?: number;
  height?: number;
};
export type GalleryFilters = {
  provider: 'all' | Provider;
  mode: 'illustrations' | 'reactions';
  query: string;
  tag: string;
  reaction: string;
  orientation: 'All' | 'Portrait' | 'Landscape' | 'Square';
};
export const defaults: GalleryFilters = {
  provider: 'all', mode: 'illustrations', query: '', tag: '', reaction: 'hug', orientation: 'All',
};
type Category = { name: string; format: 'png' | 'gif' };
export type Metadata = { tags: string[]; categories: Category[] };
export type ProviderIssue = { provider: Provider; limited: boolean };

function object(value: unknown): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;
}
function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function plain(value: unknown, size: number) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, size) : '';
}
function size(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 16_000 ? value : undefined;
}
function publicUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) && !/\.(?:localhost|local|internal|test)$/i.test(url.hostname)) return url;
  } catch {
    return;
  }
}
function media(value: unknown, provider: Provider) {
  const url = publicUrl(value);
  if (!url || url.hash || url.search) return;
  if (provider === 'waifu-im' && url.origin !== WAIFU_MEDIA) return;
  if (provider === 'nekosbest' && (url.origin !== NEKOS || !url.pathname.startsWith(NEKOS_PATH))) return;
  if (!/\.(?:jpe?g|png|webp|gif|avif)$/i.test(url.pathname)) return;
  return url;
}

class GalleryError extends Error {
  readonly limited: boolean;
  constructor(limited: boolean) {
    super(limited ? 'GALLERY_RATE_LIMITED' : 'GALLERY_UNAVAILABLE');
    this.limited = limited;
  }
}

async function readJson(url: URL, signal: AbortSignal) {
  const now = Date.now();
  if ((cooldownUntil.get(url.origin) ?? 0) > now) throw new GalleryError(true);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
  const response = await fetch(url, {
    signal: deadline, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
  });
  if (response.status === 429) {
    const after = response.headers.get('retry-after');
    const parsed = after && /^\d+$/.test(after) ? now + Number(after) * 1000 : Date.parse(after ?? '');
    cooldownUntil.set(url.origin, Number.isFinite(parsed) ? Math.max(now + 1000, parsed) : now + 60_000);
  }
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_BODY) {
    await response.body?.cancel().catch(() => {});
    throw new GalleryError(response.status === 429);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let content = '';
  let total = 0;
  try {
    for (;;) {
      deadline.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) throw new GalleryError(false);
      content += decoder.decode(value, { stream: true });
    }
    return object(JSON.parse(content + decoder.decode()));
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function normalizeWaifu(value: unknown): GalleryItem | null {
  const row = object(value);
  if (!row || row.isNsfw !== false) return null;
  const image = media(row.url, 'waifu-im');
  const tags = list(row.tags).map(tag => object(tag));
  if (!image || tags.some(tag => tag?.isNsfw === true || hiddenTags.has(plain(tag?.slug, 40).toLowerCase()))) return null;
  const artist = object(list(row.artists)[0]);
  return {
    id: 'waifu-im:' + image.pathname, provider: 'waifu-im', image: image.href,
    animated: row.isAnimated === true || /\.gif$/i.test(image.pathname),
    title: 'Ilustrasi anime', artist: plain(artist?.name, 100) || undefined,
    source: publicUrl(row.source)?.href,
    width: size(row.width), height: size(row.height),
  };
}

export function normalizeNekos(value: unknown, animated: boolean): GalleryItem | null {
  const row = object(value);
  if (!row) return null;
  const image = media(row.url, 'nekosbest');
  if (!image || (/\.gif$/i.test(image.pathname)) !== animated) return null;
  return {
    id: 'nekosbest:' + image.pathname, provider: 'nekosbest', image: image.href, animated,
    title: plain(row.anime_name, 100) || (animated ? 'Reaksi anime' : 'Ilustrasi anime'),
    artist: plain(row.artist_name, 100) || undefined,
    source: publicUrl(row.source_url)?.href ?? publicUrl(row.artist_href)?.href,
  };
}

export async function readMetadata(signal: AbortSignal): Promise<Metadata> {
  const [waifu, nekos] = await Promise.allSettled([
    readJson(new URL('/tags?Page=1&PageSize=100', WAIFU), signal),
    readJson(new URL(NEKOS_PATH + 'endpoints', NEKOS), signal),
  ]);
  signal.throwIfAborted();
  const tags = waifu.status === 'fulfilled' ? list(waifu.value?.items).flatMap(value => {
    const tag = object(value);
    const name = plain(tag?.slug, 40).toLowerCase();
    return slug.test(name) && tag?.isNsfw !== true && !hiddenTags.has(name) ? [name] : [];
  }) : [];
  const categories: Category[] = [];
  if (nekos.status === 'fulfilled' && nekos.value) {
    for (const [name, raw] of Object.entries(nekos.value)) {
      const format = object(raw)?.format;
      if (slug.test(name) && (format === 'png' || format === 'gif')) categories.push({ name, format });
    }
  }
  return { tags: [...new Set(tags)].sort(), categories };
}

export function waifuUrl(filters: GalleryFilters, page: number, metadata: Metadata) {
  const url = new URL('/images', WAIFU);
  const p = url.searchParams;
  p.set('IsNsfw', 'False');
  p.set('IsAnimated', 'False');
  p.set('OrderBy', 'Random');
  p.set('Page', String(page));
  p.set('PageSize', String(PAGE_SIZE));
  if (filters.orientation !== 'All') p.set('Orientation', filters.orientation);
  if (metadata.tags.includes(filters.tag)) p.append('IncludedTags', filters.tag);
  const query = filters.query.trim().toLowerCase();
  if (metadata.tags.includes(query) && query !== filters.tag) p.append('IncludedTags', query);
  return url;
}

async function getWaifu(filters: GalleryFilters, page: number, metadata: Metadata, signal: AbortSignal) {
  const payload = await readJson(waifuUrl(filters, page, metadata), signal);
  if (!Array.isArray(payload?.items)) throw new GalleryError(false);
  const items = payload.items.slice(0, PAGE_SIZE).flatMap(item => {
    const image = normalizeWaifu(item);
    return image && !image.animated ? [image] : [];
  });
  return { items, hasMore: payload.hasNextPage === true };
}

async function getNekos(filters: GalleryFilters, page: number, metadata: Metadata, signal: AbortSignal) {
  const gif = filters.mode === 'reactions';
  const categories = metadata.categories.filter(item => item.format === (gif ? 'gif' : 'png'));
  const category = gif
    ? categories.find(item => item.name === filters.reaction)?.name ?? categories[0]?.name ?? 'hug'
    : categories[(page - 1) % (categories.length || 1)]?.name ?? 'neko';
  const query = filters.query.trim().slice(0, 80);
  const url = new URL(NEKOS_PATH + (query.length >= 2 ? 'search' : category), NEKOS);
  url.searchParams.set('amount', String(PAGE_SIZE));
  if (query.length >= 2) {
    url.searchParams.set('query', query);
    url.searchParams.set('type', gif ? '2' : '1');
    if (gif) url.searchParams.set('category', category);
  }
  const payload = await readJson(url, signal);
  if (!Array.isArray(payload?.results)) throw new GalleryError(false);
  const items = payload.results.slice(0, PAGE_SIZE).flatMap(item => {
    const image = normalizeNekos(item, gif);
    return image ? [image] : [];
  });
  return { items, hasMore: items.length > 0 };
}

export async function readPage(filters: GalleryFilters, page: number, metadata: Metadata, signal: AbortSignal) {
  const query = filters.query.trim().toLowerCase();
  const matchWaifu = !query || metadata.tags.includes(query) || Boolean(filters.tag);
  const jobs: Array<{ provider: Provider; result: Promise<{ items: GalleryItem[]; hasMore: boolean }> }> = [];
  if (filters.mode === 'illustrations' && filters.provider !== 'nekosbest' && matchWaifu) {
    jobs.push({ provider: 'waifu-im', result: getWaifu(filters, page, metadata, signal) });
  }
  if (filters.mode === 'reactions' || (filters.provider !== 'waifu-im' && !filters.tag && filters.orientation === 'All')) {
    jobs.push({ provider: 'nekosbest', result: getNekos(filters, page, metadata, signal) });
  }
  const settled = await Promise.allSettled(jobs.map(job => job.result));
  signal.throwIfAborted();
  const results = settled.flatMap(reply => reply.status === 'fulfilled' ? [reply.value] : []);
  const issues: ProviderIssue[] = settled.flatMap((reply, index) => reply.status === 'rejected'
    ? [{ provider: jobs[index].provider, limited: reply.reason instanceof GalleryError && reply.reason.limited }]
    : []);
  return {
    items: Array.from({ length: PAGE_SIZE }, (_, index) => results.flatMap(result => result.items.slice(index, index + 1))).flat(),
    hasMore: page < 20 && results.some(result => result.hasMore),
    issues,
  };
}

export function restoreSaved(value: unknown): GalleryItem[] {
  return list(value).slice(0, MAX_SAVED).flatMap(raw => {
    const row = object(raw);
    const provider = row?.provider;
    if (!row || (provider !== 'waifu-im' && provider !== 'nekosbest') || typeof row.animated !== 'boolean') return [];
    const image = media(row.image, provider);
    const title = plain(row.title, 100);
    if (!image || !title) return [];
    return [{
      id: provider + ':' + image.pathname, provider, image: image.href, title,
      animated: row.animated || /\.gif$/i.test(image.pathname),
      artist: plain(row.artist, 100) || undefined, source: publicUrl(row.source)?.href,
      width: size(row.width), height: size(row.height),
    }];
  });
}
