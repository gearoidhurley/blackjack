import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from '../engine';
import { feltText } from './format';

describe('rules printed on the felt', () => {
  it('describe each preset', () => {
    const text = Object.fromEntries(RULE_PRESETS.map((p) => [p.id, feltText(p.rules)]));
    expect(text['vegas-strip']).toBe('Blackjack pays 3 to 2 · Dealer stands on soft 17 · Insurance pays 2 to 1');
    expect(text['european']).toBe('Blackjack pays 3 to 2 · Dealer stands on soft 17 · No hole card · Insurance pays 2 to 1');
    expect(text['atlantic-city']).toBe('Blackjack pays 3 to 2 · Dealer stands on soft 17 · Late surrender · Insurance pays 2 to 1');
  });

  it('6:5 and H17 tables say so', () => {
    expect(feltText({ blackjackPayout: 1.2, dealerHitsSoft17: true })).toBe('Blackjack pays 6 to 5 · Dealer hits soft 17 · Insurance pays 2 to 1');
  });
});
