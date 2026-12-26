const BMKG = Object.freeze({
  latest: 'https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json',
  recent: 'https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json',
  felt: 'https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json',
  weather: 'https://api.bmkg.go.id/publik/prakiraan-cuaca',
  alerts: 'https://www.bmkg.go.id/alerts/nowcast/id',
  openData: 'https://data.bmkg.go.id/',
  quakeDocs: 'https://data.bmkg.go.id/gempabumi/',
  weatherDocs: 'https://data.bmkg.go.id/prakiraan-cuaca/',
  alertDocs: 'https://data.bmkg.go.id/peringatan-dini-cuaca/',
});

type Row = Record<string, unknown>;
function record(value: unknown): value is Row {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function row(value: unknown): Row {
  return record(value) ? value : {};
}
function positiveInteger(value: unknown, fallback: number, max = 600_000) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.min(Math.floor(number), max) : fallback;
}

function config() {
  return {
    timeoutMs: positiveInteger(process.env.BMKG_TIMEOUT_MS, 9_000, 20_000),
    quakeCacheMs: positiveInteger(process.env.BMKG_QUAKE_CACHE_MS, 60_000, 10 * 60_000),
    weatherCacheMs: positiveInteger(process.env.BMKG_WEATHER_CACHE_MS, 10 * 60_000, 30 * 60_000),
    alertCacheMs: positiveInteger(process.env.BMKG_ALERT_CACHE_MS, 2 * 60_000, 10 * 60_000),
  };
}

function safeText(value: unknown, maxLength = 1000) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function decodeXml(value: unknown) {
  return safeText(
    String(value || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<br\s*\/?\s*>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code) || 32)),
    2500,
  );
}

function validAdm4(value: unknown) {
  const normalized = safeText(value, 32);
  return /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(normalized) ? normalized : '';
}

function coordinates(value: unknown) {
  const parts = String(value || '')
    .split(',')
    .map((part) => Number(part.trim()));
  if (parts.length !== 2 || !parts.every(Number.isFinite)) return { lat: null, lon: null };
  return { lat: parts[0], lon: parts[1] };
}

function normalizeQuake(value: unknown) {
  const item = row(value);
  const point = coordinates(item.Coordinates);
  const shake = safeText(item.Shakemap, 180);
  return {
    date: safeText(item.Tanggal, 80),
    time: safeText(item.Jam, 80),
    dateTime: safeText(item.DateTime, 80),
    coordinates: safeText(item.Coordinates, 80),
    latitude: safeText(item.Lintang, 80),
    longitude: safeText(item.Bujur, 80),
    lat: point.lat,
    lon: point.lon,
    magnitude: Number.isFinite(Number(item.Magnitude)) ? Number(item.Magnitude) : null,
    depth: safeText(item.Kedalaman, 80),
    region: safeText(item.Wilayah, 700),
    potential: safeText(item.Potensi, 500),
    felt: safeText(item.Dirasakan, 1200),
    shakemap: shake ? `https://static.bmkg.go.id/${encodeURIComponent(shake).replace(/%2F/gi, '/')}` : '',
  };
}

function flattenForecast(value: unknown, rows: Row[] = [], depth = 0): Row[] {
  if (depth > 16 || rows.length >= 32) return rows;
  if (Array.isArray(value)) {
    for (const item of value) flattenForecast(item, rows, depth + 1);
    return rows;
  }
  if (!record(value)) return rows;
  if (value.local_datetime || value.utc_datetime || value.weather_desc || value.t !== undefined)
    rows.push(value);
  return rows;
}

function normalizeWeather(payload: Row) {
  const data: unknown[] = Array.isArray(payload.data) ? payload.data : [];
  const first = row(data[0]);
  const location = Object.keys(row(first.lokasi)).length ? row(first.lokasi) : row(payload.lokasi);
  const forecasts = flattenForecast(first.cuaca || data.map((item) => row(item).cuaca || []))
    .slice(0, 32)
    .map((item) => ({
      utcDateTime: safeText(item.utc_datetime, 80),
      localDateTime: safeText(item.local_datetime, 80),
      temperatureC: Number.isFinite(Number(item.t)) ? Number(item.t) : null,
      humidityPct: Number.isFinite(Number(item.hu)) ? Number(item.hu) : null,
      weather: safeText(item.weather_desc, 160),
      weatherEn: safeText(item.weather_desc_en, 160),
      windKmh: Number.isFinite(Number(item.ws)) ? Number(item.ws) : null,
      windDirection: safeText(item.wd, 80),
      cloudPct: Number.isFinite(Number(item.tcc)) ? Number(item.tcc) : null,
      visibility: safeText(item.vs_text, 80),
      precipitationMm: Number.isFinite(Number(item.tp)) ? Number(item.tp) : null,
      analysisDate: safeText(item.analysis_date, 80),
      image: safeText(item.image, 400),
    }));

  return {
    location: {
      adm1: safeText(location.adm1, 32),
      province: safeText(location.provinsi, 120),
      adm2: safeText(location.adm2, 32),
      city: safeText(location.kotkab, 160),
      adm3: safeText(location.adm3, 32),
      district: safeText(location.kecamatan, 160),
      adm4: safeText(location.adm4, 32),
      village: safeText(location.desa, 160),
      longitude: Number.isFinite(Number(location.lon)) ? Number(location.lon) : null,
      latitude: Number.isFinite(Number(location.lat)) ? Number(location.lat) : null,
      timezone: safeText(location.timezone, 32),
    },
    forecasts,
  };
}

function xmlTag(block: string, tag: string) {
  const escaped = String(tag).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = String(block || '').match(
    new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'),
  );
  return match ? decodeXml(match[1]) : '';
}

function normalizeAlerts(xml: string) {
  const source = String(xml || '');
  const items = [...source.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)]
    .slice(0, 80)
    .map((match) => {
      const block = match[1];
      return {
        title: xmlTag(block, 'title'),
        link: xmlTag(block, 'link'),
        description: xmlTag(block, 'description'),
        author: xmlTag(block, 'author') || xmlTag(block, 'dc:creator'),
        publishedAt: xmlTag(block, 'pubDate'),
        guid: xmlTag(block, 'guid'),
      };
    })
    .filter((item) => item.title || item.description);

  return {
    title: xmlTag(source, 'title') || 'Peringatan Dini Cuaca BMKG',
    lastBuildDate: xmlTag(source, 'lastBuildDate'),
    alerts: items,
  };
}

function meta(sourceUrl: string, cached: boolean) {
  return {
    provider: 'BMKG',
    source: 'BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)',
    sourceUrl,
    accessedAt: new Date().toISOString(),
    cached: Boolean(cached),
    apiKeyRequired: false,
    publicRateLimit: '60 permintaan/menit/IP',
    attribution: 'Sumber: BMKG',
  };
}

export class BmkgError extends Error {
  status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}
export type Section = 'latest' | 'recent' | 'felt' | 'alerts' | 'weather';
function normalize(section: Section, raw: string) {
  if (section === 'alerts') {
    if (!/<channel[\s>]/i.test(raw)) throw new BmkgError(502, 'BMKG_INVALID_XML');
    return normalizeAlerts(raw);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new BmkgError(502, 'BMKG_INVALID_JSON');
  }
  if (section === 'weather') {
    const data = normalizeWeather(row(body));
    if (!data.forecasts.length) throw new BmkgError(404, 'BMKG_WEATHER_EMPTY');
    return data;
  }
  const root = row(row(body).Infogempa).gempa;
  const quakes = (Array.isArray(root) ? root : [root]).filter(record).map(normalizeQuake);
  if (!quakes.length) throw new BmkgError(502, 'BMKG_UPSTREAM_ERROR');
  return { quakes };
}
type Data = ReturnType<typeof normalize>;
const cache = new Map<string, { expiresAt: number; data: Data }>();
type Pending = { task: Promise<Data>; controller: AbortController; users: number };
const inflight = new Map<string, Pending>();
const requests: number[] = [];

async function read(section: Section, url: string, signal: AbortSignal) {
  const now = Date.now();
  while (requests.length && requests[0] <= now - 60000) requests.shift();
  if (requests.length >= 60 || inflight.size >= 10) throw new BmkgError(429, 'BMKG_RATE_LIMITED');
  requests.push(now);
  const init: RequestInit = {
    signal,
    redirect: 'manual',
    cache: 'no-store',
    headers: {
      Accept: section === 'alerts' ? 'application/xml,text/xml;q=0.9,*/*;q=0.5' : 'application/json',
      'User-Agent': 'Lunar-Tools-BMKG-Open-Data/1.0',
    },
  };
  let response = await fetch(url, init);
  if ([301, 302, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    const destination = response.headers.get('location');
    const expected = {
      latest: 'gempa',
      recent: 'gempa/m5',
      felt: 'gempa/dirasakan',
      weather: 'cuaca/' + new URL(url).searchParams.get('adm4'),
      alerts: null,
    }[section];
    if (!expected || destination !== 'https://www.bmkg.go.id/publik/' + expected)
      throw new BmkgError(502, 'BMKG_REDIRECT');
    response = await fetch(destination, init);
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if (response.status === 429) throw new BmkgError(429, 'BMKG_RATE_LIMITED');
    throw new BmkgError(502, 'BMKG_UPSTREAM_ERROR');
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let length = 0,
    raw = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 2 * 1024 * 1024) {
        await reader.cancel();
        throw new BmkgError(502, 'BMKG_SIZE_LIMIT');
      }
      raw += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return normalize(section, raw + decoder.decode());
}

export async function query(section: Section, adm4: unknown, signal: AbortSignal) {
  const code = validAdm4(adm4);
  if (section === 'weather' && !code) throw new BmkgError(400, 'INVALID_ADM4');
  signal.throwIfAborted();
  const url = section === 'weather' ? BMKG.weather + '?adm4=' + code : BMKG[section];
  const source =
    section === 'weather'
      ? BMKG.weatherDocs
      : section === 'alerts'
        ? BMKG.alertDocs
        : section === 'latest'
          ? BMKG.quakeDocs
          : url;
  const options = config();
  const ttl =
    section === 'weather'
      ? options.weatherCacheMs
      : section === 'alerts'
        ? options.alertCacheMs
        : options.quakeCacheMs;
  for (const [key, entry] of cache) if (entry.expiresAt <= Date.now()) cache.delete(key);
  const hit = cache.get(url);
  if (hit) return { ok: true, section, ...hit.data, meta: meta(source, true) };
  let pending = inflight.get(url);
  if (!pending) {
    const controller = new AbortController();
    const deadline = AbortSignal.timeout(options.timeoutMs);
    const task = read(section, url, AbortSignal.any([controller.signal, deadline]))
      .then((data) => {
        if (!controller.signal.aborted) {
          if (cache.size >= 80) cache.delete(cache.keys().next().value!);
          cache.set(url, { data, expiresAt: Date.now() + ttl });
        }
        return data;
      })
      .catch((error) => {
        if (deadline.aborted) throw new BmkgError(504, 'BMKG_TIMEOUT');
        throw error;
      })
      .finally(() => {
        if (inflight.get(url)?.controller === controller) inflight.delete(url);
      });
    pending = { task, controller, users: 0 };
    inflight.set(url, pending);
  }
  // One disconnected client must not cancel the same feed for another user.
  pending.users++;
  let abort: () => void = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    const data = await Promise.race([pending.task, cancelled]);
    return { ok: true, section, ...data, meta: meta(source, false) };
  } finally {
    signal.removeEventListener('abort', abort);
    if (--pending.users === 0 && inflight.get(url) === pending) {
      inflight.delete(url);
      pending.controller.abort();
    }
  }
}
