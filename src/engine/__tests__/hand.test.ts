import { describe, expect, it } from 'vitest';
import { cardValue, createDeck } from '../cards';
import { handValue, isBlackjack, isBust } from '../hand';
import { cards } from './helpers';

describe('cards', () => {
  it('a deck has 52 unique cards', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => c.rank + c.suit)).size).toBe(52);
  });

  it('face cards are worth 10 and aces 1 (before soft logic)', () => {
    expect(cards('J', 'Q', 'K', '10', 'A', '7').map(cardValue)).toEqual([10, 10, 10, 10, 1, 7]);
  });
});

describe('hand values with aces', () => {
  it('A+A is soft 12', () => {
    expect(handValue(cards('A', 'A'))).toEqual({ total: 12, soft: true });
  });

  it('A+A+9 is soft 21', () => {
    expect(handValue(cards('A', 'A', '9'))).toEqual({ total: 21, soft: true });
  });

  it('A+A+A+8 is soft 21', () => {
    expect(handValue(cards('A', 'A', 'A', '8'))).toEqual({ total: 21, soft: true });
  });

  it('A+6 is soft 17, and becomes hard 17 after a ten', () => {
    expect(handValue(cards('A', '6'))).toEqual({ total: 17, soft: true });
    expect(handValue(cards('A', '6', 'K'))).toEqual({ total: 17, soft: false });
  });

  it('four aces and a 7 is soft 21; adding a ten makes hard 21', () => {
    expect(handValue(cards('A', 'A', 'A', 'A', '7'))).toEqual({ total: 21, soft: true });
    expect(handValue(cards('A', 'A', 'A', 'A', '7', '10'))).toEqual({ total: 21, soft: false });
  });

  it('hard totals without aces', () => {
    expect(handValue(cards('10', '6'))).toEqual({ total: 16, soft: false });
  });

  it('busts over 21', () => {
    expect(isBust(cards('K', 'Q', '5'))).toBe(true);
    expect(isBust(cards('K', 'Q', 'A'))).toBe(false);
  });
});

describe('blackjack detection', () => {
  it('ace + ten-value card is blackjack', () => {
    expect(isBlackjack(cards('A', 'K'))).toBe(true);
    expect(isBlackjack(cards('10', 'A'))).toBe(true);
  });

  it('a three-card 21 is not blackjack', () => {
    expect(isBlackjack(cards('7', '7', '7'))).toBe(false);
    expect(isBlackjack(cards('A', '5', '5'))).toBe(false);
  });
});
