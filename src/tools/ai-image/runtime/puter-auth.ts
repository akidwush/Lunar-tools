import { bounded, record, type PuterSdk } from './puter-types.ts';

export type Account = { id: string; name: string; remaining: number | null };

export function allowancePercent(usage: unknown): number | null {
  const info = record(record(usage)?.allowanceInfo);
  const total = info?.monthUsageAllowance;
  const remaining = info?.remaining;
  if (typeof total !== 'number' || !Number.isFinite(total) || total <= 0 ||
      typeof remaining !== 'number' || !Number.isFinite(remaining)) return null;
  return Math.round(Math.min(1, Math.max(0, remaining / total)) * 100);
}

export async function identity(sdk: PuterSdk): Promise<Omit<Account, 'remaining'> | null> {
  if (sdk.auth.isSignedIn() !== true) return null;
  const user = record(await bounded(sdk.auth.getUser(), 12_000, 'PUTER_ACCOUNT_UNAVAILABLE'));
  const id = user?.uuid ?? user?.id ?? user?.username;
  if (typeof id !== 'string' || !id.trim() || id.length > 256) throw new Error('PUTER_ACCOUNT_UNAVAILABLE');
  const name = typeof user?.username === 'string' ? user.username.slice(0, 80) : 'Akun Puter';
  return { id, name };
}

export async function remainingAllowance(sdk: PuterSdk) {
  try {
    if (typeof sdk.auth.getMonthlyUsage !== 'function') return null;
    return allowancePercent(await bounded(sdk.auth.getMonthlyUsage(), 8_000, 'PUTER_USAGE_UNAVAILABLE'));
  } catch {
    return null;
  }
}
