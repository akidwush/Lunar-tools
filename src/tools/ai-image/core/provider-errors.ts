import { record } from '../runtime/puter-types.ts';

export class ImageToolError extends Error {}

export function providerError(value: unknown) {
  const root = record(value);
  const nested = record(root?.error) ?? root;
  const codes = [nested?.errorCode, nested?.code, nested?.error, root?.code, root?.errorCode].filter((x): x is string => typeof x === 'string');
  const status = Number(nested?.status ?? nested?.statusCode ?? root?.status ?? root?.statusCode ?? 0);
  const text = [...codes, nested?.message, nested?.msg, root?.message, typeof value === 'string' ? value : '']
    .filter((x): x is string => typeof x === 'string').map(x => x.slice(0, 400)).join(' ').toLowerCase();
  return { status, codes: codes.map(x => x.toLowerCase()), text };
}

const routeCodes = new Set(['model_not_found', 'unknown_model', 'unsupported_model', 'excluded_route', 'unsupported_provider_route', 'provider_route_unavailable', 'no_provider_for_model']);
const routeMessage = /\b(?:model not found|unknown model|excluded route|unsupported provider route|no provider (?:found |available )?for (?:this |the )?model)\b/;
const definitiveStop = /allowance|credit|quota|insufficient|funds|payment|safety|moderation|filtered|cancel|closed|denied|unauthorized|authentication|rate.?limit|too many|network|failed to fetch|offline|invalid.image|unsupported.image|mime|upstream_failed|unknown_error/;

export function canRecover(value: unknown) {
  const { status, codes, text } = providerError(value);
  if ([401, 402, 403, 429].includes(status) || status >= 500 || definitiveStop.test(text)) return false;
  return codes.some(code => routeCodes.has(code)) || routeMessage.test(text);
}

export function errorMessage(value: unknown) {
  if (value instanceof ImageToolError) return value.message;
  const { status, text } = providerError(value);
  if (/puter_sdk/.test(text)) return 'SDK Puter gagal dimuat. Periksa koneksi lalu coba lagi.';
  if (/popup_blocked|popup.*blocked/.test(text)) return 'Jendela Puter diblokir. Izinkan pop-up untuk Lunar Tools.';
  if (/email_must_be_confirmed|confirm.*email|email.*confirm/.test(text)) return 'Konfirmasi email akun Puter sebelum mencoba lagi.';
  if (/auth_window_closed|auth_canceled|cancel|auth_timeout/.test(text)) return 'Login Puter dibatalkan atau melewati batas waktu.';
  if (/puter_account_unavailable/.test(text)) return 'Identitas akun Puter belum dapat diverifikasi.';
  if (/site_maintenance|tool_maintenance/.test(text)) return 'Lunar AI Image sedang maintenance.';
  if (/tool_access_denied|tool_not_found/.test(text)) return 'Akses Lunar AI Image tidak tersedia untuk akun ini.';
  if (status === 401 || status === 403 || /unauthorized|authentication|not signed/.test(text)) return 'Hubungkan akun Puter untuk melanjutkan.';
  if (status === 402 || /allowance|credit|quota|insufficient|payment|funds/.test(text)) return 'Allowance atau saldo akun Puter tidak mencukupi.';
  if (status === 429 || /rate.?limit|too many|concurren/.test(text)) return 'Batas permintaan Puter tercapai. Coba lagi nanti.';
  if (/moderation|safety|filtered|content.policy/.test(text)) return 'Permintaan ditolak oleh filter keamanan Puter.';
  if (canRecover(value)) return 'Rute model ini tidak tersedia di Puter.';
  if (/network|failed to fetch|offline|upstream|unknown_error|internal_error/.test(text) || status >= 500) {
    return 'Status permintaan Puter belum dapat dipastikan. Periksa penggunaan akun sebelum mencoba lagi.';
  }
  if (/invalid.image|unsupported.image|mime/.test(text)) return 'Gambar tidak valid atau tidak didukung oleh Puter.';
  return 'Puter belum bisa menyelesaikan permintaan.';
}
