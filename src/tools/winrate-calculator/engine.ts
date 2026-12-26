export type WinrateInput = {
  total: string;
  target: string;
} & ({ mode: 'wins'; wins: string } | { mode: 'rate'; rate: string });

function integer(value: string, low: number, high: number, error: string) {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < low || number > high) throw new Error(error);
  return BigInt(number);
}

// Use basis points for percentages so a result at an exact win boundary never rounds up.
function percent(value: string, minimum: number, error: string) {
  const match = /^(\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match || !value) throw new Error(error);
  const units = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(units) || units < minimum || units > 10_000) throw new Error(error);
  return BigInt(units);
}

export function calculateWinrate(input: WinrateInput) {
  const total = integer(input.total, 1, 10_000_000, 'Jumlah pertandingan harus 1–10.000.000.');
  const target = percent(input.target, 1, 'Target win rate harus 0,01–100% dengan maksimal dua desimal.');
  const scale = 10_000n;
  const wins = input.mode === 'wins'
    ? integer(input.wins, 0, Number(total), 'Jumlah kemenangan harus antara nol dan jumlah pertandingan.') * scale
    : percent(input.rate, 0, 'Win rate saat ini harus 0–100% dengan maksimal dua desimal.') * total;
  const currentRate = Number(wins) / Number(total) / 100;
  const deficit = target * total - wins;
  if (deficit <= 0n) return { status: 'reached' as const, needed: 0, currentRate, projectedRate: currentRate };
  if (target === scale) return { status: 'unreachable' as const, needed: null, currentRate, projectedRate: null };
  const gap = scale - target;
  const needed = (deficit + gap - 1n) / gap;
  const projectedRate = Number(wins + needed * scale) / Number(total + needed) / 100;
  return { status: 'play' as const, needed: Number(needed), currentRate, projectedRate };
}
