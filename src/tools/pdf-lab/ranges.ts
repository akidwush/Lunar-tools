export function ranges(v: string, max: number) {
  return String(v || '')
    .split(';')
    .map((g) => g.trim())
    .filter(Boolean)
    .map((g) => {
      const out: number[] = [];
      g.split(',').forEach((t) => {
        const m = t.trim().match(/^(\d+)(?:-(\d+))?$/);
        if (!m) return;
        let a = +m[1],
          b = +(m[2] || m[1]);
        if (a > b) [a, b] = [b, a];
        for (let n = a; n <= b && n <= max; n++) if (n > 0) out.push(n - 1);
      });
      return [...new Set(out)];
    })
    .filter((x) => x.length);
}
