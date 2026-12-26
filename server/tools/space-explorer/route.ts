const ARCHIVE = 'https://images-api.nasa.gov/search';
const MISSIONS = {
  perseverance: 'Perseverance rover Mars',
  curiosity: 'Curiosity rover Mars',
  ingenuity: 'Ingenuity helicopter Mars',
  orbiter: 'Mars Reconnaissance Orbiter',
};
const LIMIT = 2_500_000;
const TTL = 15 * 60_000;
const STALE = 24 * 60 * 60_000;
const cache = new Map<string, { gallery: Gallery; at: number }>();
let inFlight = 0;

type Item = { nasaId: string; title: string; description: string; dateCreated: string; center: string;
  photographer: string; keywords: string[]; image: string; detailsUrl: string };
type Gallery = { section: 'mars'; mission: keyof typeof MISSIONS; page: number; total: number;
  items: Item[]; provider: string; fetchedAt: string; stale?: boolean };

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
}
function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}
function isMission(value: unknown): value is keyof typeof MISSIONS {
  return typeof value === 'string' && Object.hasOwn(MISSIONS, value);
}

function thumbnail(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const url = new URL(value);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname === 'images-assets.nasa.gov' &&
        !url.username && !url.password && !url.port && url.pathname.startsWith('/image/') && /\.(?:jpe?g|png|webp)$/i.test(url.pathname)) {
      url.protocol = 'https:';
      url.search = '';
      url.hash = '';
      return url.href;
    }
  } catch { /* Unusable source media is skipped. */ }
  return '';
}

function normalize(row: unknown): Item | undefined {
  const { data, links } = object(row);
  const metadata = object(Array.isArray(data) ? data[0] : undefined);
  const preview = (Array.isArray(links) ? links : []).map(object).find(({ rel, render }) => rel === 'preview' && render === 'image');
  const image = thumbnail(preview?.href);
  const nasaId = text(metadata.nasa_id, 160);
  if (!/^[a-z\d._() -]+$/i.test(nasaId) || nasaId === '.' || nasaId === '..' || !image) return;
  return {
    nasaId, title: text(metadata.title, 400) || 'Mars mission image',
    description: text(metadata.description_508, 3000) || text(metadata.description, 3000),
    dateCreated: text(metadata.date_created, 50), center: text(metadata.center, 80),
    photographer: text(metadata.photographer, 160) || text(metadata.secondary_creator, 160),
    keywords: (Array.isArray(metadata.keywords) ? metadata.keywords : []).slice(0, 8).map((value) => text(value, 80)).filter(Boolean),
    image, detailsUrl: new URL('/details/' + encodeURIComponent(nasaId), 'https://images.nasa.gov').href,
  };
}

async function readBounded(response: Response) {
  if (Number(response.headers.get('content-length')) > LIMIT || !response.body) throw Error('SPACE_ARCHIVE_SIZE');
  const stream = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, body = '';
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.length;
      if (size > LIMIT) throw Error('SPACE_ARCHIVE_SIZE');
      body += decoder.decode(value, { stream: true });
    }
    const data: unknown = JSON.parse(body + decoder.decode());
    return data;
  } finally {
    await stream.cancel().catch(() => {});
    stream.releaseLock();
  }
}

export async function runSpaceExplorer(body: Record<string, unknown>, { signal }: { signal: AbortSignal },
  fetcher: typeof fetch = fetch) {
  const mission = body.mission ?? 'perseverance';
  const page = body.page ?? 1;
  if (body.section !== 'mars' || !isMission(mission) || typeof page !== 'number' ||
      !Number.isInteger(page) || page < 1 || page > 10) {
    return { status: 400, body: { error: 'INVALID_SPACE_REQUEST' } };
  }
  if (signal.aborted) return { status: 499, body: { error: 'CANCELLED' } };
  const key = mission + ':' + page;
  const previous = cache.get(key);
  if (previous && Date.now() - previous.at <= TTL) return { status: 200, body: previous.gallery };
  if (inFlight >= 8) return { status: 503, body: { error: 'SPACE_ARCHIVE_BUSY' } };
  const timeout = AbortSignal.timeout(10_000);
  inFlight++;
  try {
    const url = new URL(ARCHIVE);
    url.search = new URLSearchParams({ q: MISSIONS[mission], media_type: 'image', page_size: '24', page: String(page) }).toString();
    const response = await fetcher(url, { redirect: 'error', headers: { Accept: 'application/json' },
      signal: AbortSignal.any([signal, timeout]) });
    if (!response.ok) throw Error('SPACE_ARCHIVE_UNAVAILABLE');
    const payload = object(await readBounded(response));
    const collection = object(payload.collection);
    if (!Array.isArray(collection.items)) throw Error('SPACE_ARCHIVE_INVALID');
    const items = collection.items.slice(0, 24).map(normalize).filter((item): item is Item => !!item);
    const count = object(collection.metadata).total_hits;
    const gallery: Gallery = { section: 'mars', mission, page, total: typeof count === 'number' && count >= 0 ? count : items.length,
      items, provider: 'NASA Image and Video Library', fetchedAt: new Date().toISOString() };
    cache.set(key, { at: Date.now(), gallery });
    return { status: 200, body: gallery };
  } catch {
    if (signal.aborted) return { status: 499, body: { error: 'CANCELLED' } };
    if (previous && Date.now() - previous.at <= STALE) return { status: 200, body: { ...previous.gallery, stale: true } };
    return { status: timeout.aborted ? 504 : 502, body: { error: 'SPACE_ARCHIVE_UNAVAILABLE' } };
  } finally {
    inFlight--;
  }
}
