import { describe, expect, it } from 'vitest';
import { dealerShouldHit } from '../dealer';
import { cards, rigged } from './helpers';

const S17 = { dealerHitsSoft17: false };
const H17 = { dealerHitsSoft17: true };

describe('dealer decision rule', () => {
  it('hits on 16', () => {
    expect(dealerShouldHit(cards('10', '6'), S17)).toBe(true);
  });

  it('hits soft 16 (A+5)', () => {
    expect(dealerShouldHit(cards('A', '5'), S17)).toBe(true);
  });

  it('stands on hard 17', () => {
    expect(dealerShouldHit(cards('10', '7'), S17)).toBe(false);
  });

  it('stands on soft 17 by default', () => {
    expect(dealerShouldHit(cards('A', '6'), S17)).toBe(false);
  });

  it('hits soft 17 when the H17 rule is on', () => {
    expect(dealerShouldHit(cards('A', '6'), H17)).toBe(true);
    expect(dealerShouldHit(cards('10', '7'), H17)).toBe(false);
  });
});

describe('dealer play inside a real round', () => {
  it('dealer stands on soft 17 (6 up, ace in the hole)', () => {
    const game = rigged(['10', '9'], ['6', 'A'], ['5']);
    game.startRound(10);
    game.stand();
    expect(game.dealerCards).toHaveLength(2); // took no card
    expect(game.playerHands[0].outcome).toBe('win'); // 19 beats 17
  });

  it('dealer with H17 hits soft 17', () => {
    const game = rigged(['10', '9'], ['6', 'A'], ['2'], { rules: { dealerHitsSoft17: true } });
    game.startRound(10);
    game.stand();
    expect(game.dealerCards).toHaveLength(3); // A+6+2 = 19
    expect(game.playerHands[0].outcome).toBe('push');
  });

  it('dealer hits on 16 and can make 21', () => {
    const game = rigged(['10', '8'], ['10', '6'], ['5']);
    game.startRound(10);
    game.stand();
    expect(game.dealerCards).toHaveLength(3);
    expect(game.playerHands[0].outcome).toBe('lose');
    expect(game.bankroll).toBe(990);
  });

  it('dealer keeps hitting until 17 or more', () => {
    const game = rigged(['10', '8'], ['2', '3'], ['2', '4', '3', '5']);
    game.startRound(10);
    game.stand();
    // 2+3+2+4+3 = 14, +5 = 19
    expect(game.dealerCards).toHaveLength(6);
    expect(game.playerHands[0].outcome).toBe('lose');
  });

  it('dealer does not draw when the player has busted', () => {
    const game = rigged(['10', '6'], ['10', '6'], ['K']);
    game.startRound(10);
    game.hit();
    expect(game.playerHands[0].outcome).toBe('bust');
    expect(game.dealerCards).toHaveLength(2);
    expect(game.bankroll).toBe(990);
  });
});
