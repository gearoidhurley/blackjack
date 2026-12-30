import { describe, expect, it } from 'vitest';
import { formatCard, parseCards } from '../cards';
import { shuffledDeck } from '../deck';
import { categoryOf, evaluate, HAND_CATEGORIES, type HandCategory } from '../evaluator';

const score = (cards: string) => evaluate(parseCards(cards));
const category = (cards: string) => categoryOf(score(cards));

describe('hand evaluator', () => {
  // Expected numbers are from SPEC.md. Never change them to make this pass.
  it('classifies all 2,598,960 five-card hands exactly', () => {
    const counts = Object.fromEntries(HAND_CATEGORIES.map((name) => [name, 0])) as Record<HandCategory, number>;
    const hand = [0, 0, 0, 0, 0];
    let total = 0;
    for (hand[0] = 0; hand[0] < 52; hand[0]++)
      for (hand[1] = hand[0] + 1; hand[1] < 52; hand[1]++)
        for (hand[2] = hand[1] + 1; hand[2] < 52; hand[2]++)
          for (hand[3] = hand[2] + 1; hand[3] < 52; hand[3]++)
            for (hand[4] = hand[3] + 1; hand[4] < 52; hand[4]++) {
              counts[categoryOf(evaluate(hand))]++;
              total++;
            }
    expect(total).toBe(2_598_960);
    expect(counts).toEqual({
      'straight flush': 40,
      'four of a kind': 624,
      'full house': 3_744,
      flush: 5_108,
      straight: 10_200,
      'three of a kind': 54_912,
      'two pair': 123_552,
      'one pair': 1_098_240,
      'high card': 1_302_540,
    });
  }, 60_000);

  it('ranks the ace-low straight as the lowest straight', () => {
    expect(category('Ah 2c 3d 4s 5h')).toBe('straight');
    expect(score('Ah 2c 3d 4s 5h')).toBeLessThan(score('2c 3d 4s 5h 6h'));
    expect(score('Ah 2c 3d 4s 5h')).toBeGreaterThan(score('Ah Ac Ad Ks Qh'));
    expect(category('Ah 2h 3h 4h 5h')).toBe('straight flush');
    expect(score('Ah 2h 3h 4h 5h')).toBeLessThan(score('2h 3h 4h 5h 6h'));
    // In seven cards, the six-high straight must win over the wheel inside it.
    expect(score('Ah 2c 3d 4s 5h 6h Kd')).toBe(score('2c 3d 4s 5h 6h'));
  });

  it('does not let a straight wrap around the ace', () => {
    expect(category('Qh Kc Ad 2s 3h')).toBe('high card');
  });

  it('orders the nine categories', () => {
    const weakestToStrongest = [
      'Ah Kc Qd Js 9h',
      '2h 2c 3d 4s 5h',
      '2h 2c 3d 3s 4h',
      '2h 2c 2d 3s 4h',
      'Ah 2c 3d 4s 5h',
      '2h 3h 4h 5h 7h',
      '2h 2c 2d 3s 3h',
      '2h 2c 2d 2s 3h',
      'Ah 2h 3h 4h 5h',
    ].map(score);
    expect(weakestToStrongest).toEqual([...weakestToStrongest].sort((a, b) => a - b));
    expect(new Set(weakestToStrongest).size).toBe(9);
  });

  it.each([
    ['higher pair', 'Kh Kc 2d 3s 4h', 'Qh Qc Ad Ks Jh'],
    ['third kicker on a pair', 'Kh Kc Ad 9s 4h', 'Kd Ks Ac 9h 3h'],
    ['second pair', 'Ah Ac 5d 5s 2h', 'Ad As 4c 4h Kh'],
    ['two-pair kicker', 'Ah Ac 5d 5s 3h', 'Ad As 5c 5h 2h'],
    ['trips kicker', '7h 7c 7d As 3h', '7h 7c 7d Ks Qh'],
    ['last card of a flush', 'Ah Jh 9h 5h 3h', 'Ac Jc 9c 5c 2c'],
    ['trips part of a full house', '3h 3c 3d 2s 2h', '2h 2c 2d As Ah'],
    ['pair part of a full house', '3h 3c 3d 5s 5h', '3h 3c 3d 4s 4h'],
    ['quads kicker', '9h 9c 9d 9s Ah', '9h 9c 9d 9s Kh'],
  ])('breaks ties by %s', (_, better, worse) => {
    expect(score(better)).toBeGreaterThan(score(worse));
  });

  it('ties hands that differ only by suit or by cards that do not play', () => {
    expect(score('Ah Kc Qd Js 9h')).toBe(score('Ad Ks Qc Jh 9c'));
    // Three pairs: the third pair only counts as a kicker.
    expect(score('Ah Ac Kd Ks Qh Qc 2d')).toBe(score('Ah Ac Kd Ks Qh 3c 2d'));
    // Two sets of trips make a full house.
    expect(category('Ah Ac Ad Ks Kh Kc 2d')).toBe('full house');
    // The straight and the flush use different cards, so no straight flush.
    expect(category('2h 3h 4h 5h 6c Kh 9d')).toBe('flush');
  });

  it('gives seven cards the score of their best five', () => {
    for (let seed = 1; seed <= 20_000; seed++) {
      const cards = shuffledDeck(seed).slice(0, 7);
      let best = 0;
      for (let a = 0; a < 7; a++)
        for (let b = a + 1; b < 7; b++) best = Math.max(best, evaluate(cards.filter((_, i) => i !== a && i !== b)));
      if (evaluate(cards) !== best) expect.fail(cards.map(formatCard).join(' '));
    }
  }, 60_000);
});
