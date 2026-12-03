import { describe, expect, it } from 'vitest';
import { parseBuyIn } from './buyIn';

const error = (text: string) => {
  const r = parseBuyIn(text);
  return r.ok ? null : r.error;
};

describe('buy-in input', () => {
  it('accepts whole numbers, with or without thousands commas', () => {
    expect(parseBuyIn('500')).toEqual({ ok: true, amount: 500 });
    expect(parseBuyIn('1,000')).toEqual({ ok: true, amount: 1000 });
    expect(parseBuyIn('  250 ')).toEqual({ ok: true, amount: 250 });
    expect(parseBuyIn('100000')).toEqual({ ok: true, amount: 100_000 });
  });

  it('rejects empty input', () => {
    expect(error('')).toMatch(/Enter an amount/);
    expect(error('   ')).toMatch(/Enter an amount/);
  });

  it('rejects zero', () => {
    expect(error('0')).toMatch(/more than zero/);
    expect(error('000')).toMatch(/more than zero/);
  });

  it('rejects negative amounts', () => {
    expect(error('-50')).toMatch(/more than zero/);
    expect(error('-1,000')).toMatch(/more than zero/);
  });

  it('rejects anything that is not a number', () => {
    expect(error('abc')).toMatch(/Numbers only/);
    expect(error('12abc')).toMatch(/Numbers only/);
    expect(error('1e3')).toMatch(/Numbers only/);
    expect(error('$500')).toMatch(/Numbers only/);
    expect(error('1,00')).toMatch(/Numbers only/); // commas in the wrong place
  });

  it('rejects decimals', () => {
    expect(error('99.5')).toMatch(/no decimals/);
  });

  it('has no maximum: any positive whole number', () => {
    expect(parseBuyIn('1')).toEqual({ ok: true, amount: 1 });
    expect(parseBuyIn('5')).toEqual({ ok: true, amount: 5 });
    expect(parseBuyIn('100001')).toEqual({ ok: true, amount: 100_001 });
    expect(parseBuyIn('25,000,000')).toEqual({ ok: true, amount: 25_000_000 });
    expect(parseBuyIn('1000000000000')).toEqual({ ok: true, amount: 1e12 });
  });

  it('only refuses numbers too large to count exactly', () => {
    expect(parseBuyIn(String(Number.MAX_SAFE_INTEGER)).ok).toBe(true);
    expect(error('99999999999999999999')).toMatch(/too large/);
  });

  it('mid-hand, you must buy at least what the double or split needs', () => {
    expect(parseBuyIn('15', 20)).toEqual({ ok: false, error: 'You need at least 20.' });
    expect(parseBuyIn('20', 20)).toEqual({ ok: true, amount: 20 });
    expect(parseBuyIn('500000', 20)).toEqual({ ok: true, amount: 500_000 });
  });
});
