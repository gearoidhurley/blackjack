// Short of chips to double or split? You can buy in on the spot (the only
// way to buy in during a hand), or double for whatever you have left.
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../rules';
import { reviewHand, type Decision } from '../strategy';
import { cards, rigged } from './helpers';

describe('buying in mid-hand to double or split', () => {
  it('buys in, then doubles; the buy-in counts toward total bought in', () => {
    // Bankroll 15, bet 10: 5 left, not enough to double.
    const game = rigged(['6', '5'], ['10', '7'], ['10'], { bankroll: 15 });
    game.startRound(10);
    expect(game.doubleAllowedByRules()).toBe(true);
    expect(game.canDouble()).toBe(false);
    expect(game.shortfall).toBe(5);
    expect(() => game.double()).toThrow('Not enough chips');

    game.double({ buyIn: 100 }); // 11 + 10 = 21 vs dealer 17
    expect(game.totalBoughtIn).toBe(115);
    expect(game.playerHands[0].bet).toBe(20);
    expect(game.playerHands[0].doubled).toBe(true);
    expect(game.playerHands[0].outcome).toBe('win');
    expect(game.bankroll).toBe(5 + 100 - 10 + 40); // 135
    expect(game.lastRoundNet).toBe(20); // the bought chips aren't counted as winnings
    expect(game.sessionResult).toBe(20);
  });

  it('a buy-in too small to cover the double changes nothing', () => {
    const game = rigged(['6', '5'], ['10', '7'], ['10'], { bankroll: 15 });
    game.startRound(10);
    expect(() => game.double({ buyIn: 4 })).toThrow('You need at least 5 more');
    expect(() => game.double({ buyIn: 0 })).toThrow();
    expect(game.bankroll).toBe(5);
    expect(game.totalBoughtIn).toBe(15);
    expect(game.playerHands[0].doubled).toBe(false);
  });

  it('the normal buy-in stays between hands only', () => {
    const game = rigged(['6', '5'], ['10', '7'], ['10'], { bankroll: 15 });
    game.startRound(10);
    expect(game.canBuyIn()).toBe(false);
    expect(() => game.buyIn(100)).toThrow('between hands');
  });

  it('buys in, then splits', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['3', '10', '10'], { bankroll: 12 });
    game.startRound(10);
    expect(game.splitAllowedByRules()).toBe(true);
    expect(game.canSplit()).toBe(false);
    game.split({ buyIn: 50 });
    expect(game.playerHands).toHaveLength(2);
    expect(game.totalBoughtIn).toBe(62);
    expect(game.bankroll).toBe(2 + 50 - 10);
  });

  it('you can still double or split normally when you have the chips', () => {
    const game = rigged(['6', '5'], ['10', '7'], ['10']);
    game.startRound(10);
    expect(game.shortfall).toBe(0);
    game.double();
    expect(game.totalBoughtIn).toBe(DEFAULT_RULES.startingBankroll);
  });
});

describe('double for less', () => {
  it('doubles with what is left and pays out on the bigger bet when it wins', () => {
    const game = rigged(['6', '5'], ['10', '7'], ['10'], { bankroll: 16 });
    game.startRound(10); // 6 left
    game.double({ forLess: true });
    const hand = game.playerHands[0];
    expect(hand.doubled).toBe(true);
    expect(hand.bet).toBe(16); // 10 + the 6 you had
    expect(hand.outcome).toBe('win');
    expect(hand.payout).toBe(32);
    expect(game.bankroll).toBe(32);
    expect(game.lastRoundNet).toBe(16);
    expect(game.totalBoughtIn).toBe(16); // nothing bought in
  });

  it('loses the whole (smaller) doubled bet when it loses', () => {
    const game = rigged(['6', '5'], ['10', '9'], ['2'], { bankroll: 16 }); // 13 vs 19
    game.startRound(10);
    game.double({ forLess: true });
    expect(game.playerHands[0].outcome).toBe('lose');
    expect(game.bankroll).toBe(0);
    expect(game.lastRoundNet).toBe(-16);
  });

  it('needs at least some chips left', () => {
    const game = rigged(['6', '5'], ['10', '7'], ['10'], { bankroll: 10 });
    game.startRound(10);
    expect(() => game.double({ forLess: true })).toThrow('No chips left');
  });
});

describe('the trainer and doubling short of chips', () => {
  const decision = (action: 'double' | 'hit'): Decision => ({
    cards: cards('6', '5'),
    dealerUp: { rank: '6', suit: 'hearts' },
    action,
    canDouble: true, // the screen records what the rules allow: you can always buy in or double for less
    canSplit: false,
    trueCount: 0,
  });
  const review = (action: 'double' | 'hit') =>
    reviewHand({
      rules: DEFAULT_RULES,
      decisions: [decision(action)],
      bet: 10,
      startTrueCount: null,
      ramp: { unit: 10, maxUnits: 8 },
    });

  it('double for less on 11 vs 6 is still the right double', () => {
    expect(review('double').mistakes).toEqual([]);
  });

  it('hitting 11 vs 6 because you were short is still a mistake', () => {
    expect(review('hit').mistakes.map((m) => m.mistake)).toEqual(['Hit 11 vs 6 (should Double)']);
  });
});
