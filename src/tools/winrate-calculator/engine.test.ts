import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateWinrate } from './engine.ts';

test('FF and ML input variants agree for an exact match rate', () => {
  assert.deepEqual(
    calculateWinrate({ mode: 'wins', total: '100', wins: '50', target: '60' }),
    calculateWinrate({ mode: 'rate', total: '100', rate: '50.00', target: '60' }),
  );
  const result = calculateWinrate({ mode: 'wins', total: '100', wins: '50', target: '60' });
  assert.equal(result.needed, 25);
  assert.equal(result.projectedRate, 60);
});

test('uses the shortest win streak and supports an estimated 2-decimal input', () => {
  for (const target of ['50.01', '54.37', '65', '98.19', '99.99']) {
    const result = calculateWinrate({ mode: 'rate', total: '1001', rate: '50', target });
    assert.equal(result.status, 'play');
    assert.ok(result.needed !== null && result.projectedRate !== null && result.projectedRate >= Number(target));
    assert.ok((500.5 + result.needed - 1) / (1001 + result.needed - 1) * 100 < Number(target));
  }
});

test('handles reached, impossible, and malformed inputs without coercing them into matches', () => {
  assert.equal(calculateWinrate({ mode: 'wins', total: '10', wins: '9', target: '90' }).status, 'reached');
  assert.equal(calculateWinrate({ mode: 'wins', total: '10', wins: '9', target: '100' }).status, 'unreachable');
  for (const bad of [
    { total: '0', wins: '0', target: '50' },
    { total: '10', wins: '11', target: '50' },
    { total: '10', wins: '', target: '50' },
    { total: '10', wins: '1', target: '99.999' },
  ]) assert.throws(() => calculateWinrate({ mode: 'wins', ...bad }));
});
