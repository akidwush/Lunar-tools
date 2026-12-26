import { query, BmkgError } from './engine.ts';
export async function runBmkg(body: Record<string, unknown>, { signal }: { signal: AbortSignal }) {
  const section = body.section ?? 'latest';
  if (
    section !== 'latest' &&
    section !== 'recent' &&
    section !== 'felt' &&
    section !== 'weather' &&
    section !== 'alerts'
  )
    return { status: 400, body: { error: 'UNSUPPORTED_SECTION' } };
  try {
    return { status: 200, body: await query(section, body.adm4, signal) };
  } catch (e) {
    if (signal.aborted) return { status: 499, body: { error: 'CANCELLED' } };
    if (e instanceof BmkgError) return { status: e.status, body: { error: e.message } };
    return { status: 502, body: { error: 'BMKG_UPSTREAM_ERROR' } };
  }
}
