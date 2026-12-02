import { describe, expect, it } from 'vitest';
import { parseCardList, readDevOptions } from './devOptions';

describe('address options', () => {
  it('parses a card list, case-insensitive with spaces', () => {
    expect(parseCardList('8, k ,A,10')?.map((c) => c.rank)).toEqual(['8', 'K', 'A', '10']);
  });

  it('rejects anything that is not a rank', () => {
    expect(parseCardList('8,11')).toBeNull();
    expect(parseCardList('')).toBeNull();
  });

  it('reads a seed', () => {
    expect(readDevOptions('?seed=32', false).seed).toBe(32);
    expect(readDevOptions('?seed=abc', false).seed).toBeUndefined();
  });

  it('only allows switching animations off in development', () => {
    expect(readDevOptions('?motion=off', true).noMotion).toBe(true);
    expect(readDevOptions('?motion=off', false).noMotion).toBe(false);
  });

  it('only allows choosing cards in development', () => {
    expect(readDevOptions('?cards=8,8', true).stackedCards).toHaveLength(2);
    expect(readDevOptions('?cards=8,8', false).stackedCards).toBeUndefined();
  });
});
