const messages: Record<string, string> = {
  BMKG_TIMEOUT: 'BMKG belum merespons. Coba lagi.',
  BMKG_WEATHER_EMPTY: 'Prakiraan tidak ditemukan.',
  INVALID_ADM4: 'Kode ADM4 tidak valid.',
  TOOL_ACCESS_DENIED: 'Akses tidak diizinkan.',
  TOOL_MAINTENANCE: 'Tool sedang dalam pemeliharaan.',
};
type Row = Record<string, unknown>;
function record(v: unknown): v is Row {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
export function field(r: Row, k: string) {
  const v = r[k];
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
}
export async function load(section: string, adm4: string, signal: AbortSignal) {
  const response = await fetch('/api/tools/bmkg/execute', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(section === 'weather' ? { section, adm4 } : { section }),
    signal,
  });
  const data: unknown = await response.json();
  if (!record(data)) throw Error();
  if (response.status === 429) throw Error('Terlalu banyak permintaan. Tunggu satu menit.');
  if (!response.ok) throw Error(messages[field(data, 'error')] || 'Data BMKG belum tersedia.');
  const list: unknown =
    data[section === 'weather' ? 'forecasts' : section === 'alerts' ? 'alerts' : 'quakes'];
  if (data.section !== section || !Array.isArray(list) || !list.every(record)) throw Error();
  const place = record(data.location) ? data.location : {};
  return {
    list,
    location: ['village', 'district', 'city', 'province']
      .map((k) => field(place, k))
      .filter(Boolean)
      .join(', '),
  };
}
