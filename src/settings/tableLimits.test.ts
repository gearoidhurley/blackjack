import { describe, expect, it } from 'vitest';
import { formatLimit, isValidTableLimits, parseTableLimits } from './tableLimits';

const error = (min: string, max: string | null) => {
  const r = parseTableLimits(min, max);
  return r.ok ? null : `${r.field}: ${r.error}`;
};

describe('table limit validation', () => {
  it('accepts whole numbers with the maximum above the minimum', () => {
    expect(parseTableLimits('25', '1,000')).toEqual({ ok: true, minBet: 25, maxBet: 1000 });
    expect(parseTableLimits(' 1 ', '2')).toEqual({ ok: true, minBet: 1, maxBet: 2 });
  });

  it('rejects a maximum equal to or below the minimum', () => {
    expect(error('100', '100')).toBe('max: The maximum bet must be greater than the minimum (100).');
    expect(error('500', '50')).toMatch(/^max: .*greater than the minimum/);
  });

  it('rejects empty boxes', () => {
    expect(error('', '500')).toBe('min: Enter a minimum bet.');
    expect(error('10', '')).toBe('max: Enter a maximum bet.');
  });

  it('rejects non-numbers, decimals, zero and negatives', () => {
    expect(error('ten', '500')).toMatch(/^min: .*must be a number/);
    expect(error('10', '5e2')).toMatch(/^max: .*must be a number/);
    expect(error('7.5', '500')).toMatch(/^min: .*whole number/);
    expect(error('0', '500')).toMatch(/^min: .*at least 1/);
    expect(error('-10', '500')).toMatch(/^min: .*at least 1/);
  });

  it('keeps the maximum within 100,000', () => {
    expect(error('10', '250000')).toMatch(/^max: .*at most 100,000/);
  });

  it('the maximum can be No limit', () => {
    expect(parseTableLimits('25', null)).toEqual({ ok: true, minBet: 25, maxBet: Infinity });
    expect(error('', null)).toBe('min: Enter a minimum bet.');
    expect(isValidTableLimits(10, Infinity)).toBe(true);
    expect(formatLimit(Infinity)).toBe('No limit');
    expect(formatLimit(5000)).toBe('5,000');
  });

  it('checks saved values too', () => {
    expect(isValidTableLimits(10, 500)).toBe(true);
    expect(isValidTableLimits(500, 10)).toBe(false);
    expect(isValidTableLimits('10', 500)).toBe(false);
    expect(isValidTableLimits(10.5, 500)).toBe(false);
  });
});
