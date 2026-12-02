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

  it('enforces a sensible minimum and maximum', () => {
    expect(error('5')).toMatch(/minimum buy-in is 10/);
    expect(error('100001')).toMatch(/maximum buy-in is 100,000/);
  });
});
