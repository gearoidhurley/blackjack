// The two split-ace settings: one card only vs play normally, and re-splitting
// aces allowed or not. The game and the trainer both follow whichever is set.
import { describe, expect, it } from 'vitest';
import type { Card, Rank } from '../cards';
import { DEFAULT_RULES } from '../rules';
import { correctPlay, playValues, reviewHand, type Action, type Decision } from '../strategy';
import { rigged } from './helpers';

const ranks = (cards: readonly Card[]) => cards.map((c) => c.rank);

describe('split aces: one card only (default) or play normally', () => {
  it('by default each split ace gets one card and the round moves on', () => {
    expect(DEFAULT_RULES.hitSplitAces).toBe(false);
    const game = rigged(['A', 'A'], ['9', '7'], ['6', '5']);
    game.startRound(10);
    game.split();
    expect(game.phase).toBe('roundOver'); // A,6 and A,5: no decisions
    expect(game.playerHands.map((h) => ranks(h.cards))).toEqual([
      ['A', '6'],
      ['A', '5'],
    ]);
  });

  it('played normally, you can hit and double each split ace', () => {
    const game = rigged(['A', 'A'], ['9', '7'], ['6', '5', '3', '10'], { rules: { hitSplitAces: true } });
    game.startRound(10);
    game.split();
    expect(game.phase).toBe('playerTurn');
    expect(ranks(game.activeHand!.cards)).toEqual(['A', '6']);
    expect(game.canHit()).toBe(true);
    expect(game.canDouble()).toBe(true); // double after split is on
    game.hit(); // A,6,5 = 12
    expect(ranks(game.playerHands[0].cards)).toEqual(['A', '6', '5']);
    game.stand();
    expect(ranks(game.activeHand!.cards)).toEqual(['A', '3']);
    game.double(); // A,3 + 10 = 14
    expect(game.playerHands[1].doubled).toBe(true);
    expect(game.phase).toBe('roundOver');
  });

  it('played normally, ace + ten is still 21 (not blackjack) and moves on by itself', () => {
    // Dealer 16 then draws the 10 and busts (a set card, so the test never depends on the shuffle).
    const game = rigged(['A', 'A'], ['9', '7'], ['K', '5', '10'], { rules: { hitSplitAces: true } });
    game.startRound(10);
    game.split();
    expect(game.activeHandIndex).toBe(1); // the 21 needed no decision
    game.stand();
    expect(game.playerHands[0].outcome).toBe('win');
    expect(game.playerHands[0].payout).toBe(20); // paid 1:1
  });

  it('no doubling on split aces when double after split is off', () => {
    const game = rigged(['A', 'A'], ['9', '7'], ['6'], { rules: { hitSplitAces: true, doubleAfterSplit: false } });
    game.startRound(10);
    game.split();
    expect(game.canHit()).toBe(true);
    expect(game.canDouble()).toBe(false);
  });
});

describe('re-splitting aces: not allowed (default) or allowed', () => {
  it('not allowed: a third ace just joins the hand', () => {
    expect(DEFAULT_RULES.resplitAces).toBe(false);
    const game = rigged(['A', 'A'], ['9', '7'], ['A', '9']);
    game.startRound(10);
    game.split();
    expect(game.playerHands).toHaveLength(2);
    expect(ranks(game.playerHands[0].cards)).toEqual(['A', 'A']);
  });

  it('allowed: split again, up to 4 hands', () => {
    const game = rigged(['A', 'A'], ['9', '7'], ['A', 'A', '9', '8', '7', '6'], { rules: { resplitAces: true } });
    game.startRound(10);
    game.split();
    expect(game.canSplit()).toBe(true);
    game.split();
    expect(game.canSplit()).toBe(true);
    game.split();
    expect(game.playerHands).toHaveLength(4);
    expect(game.phase).toBe('roundOver'); // one card each, nothing more to decide
  });

  it('played normally but no re-split: A,A on a split ace is played as soft 12', () => {
    const game = rigged(['A', 'A'], ['9', '7'], ['A'], { rules: { hitSplitAces: true } });
    game.startRound(10);
    game.split();
    expect(ranks(game.activeHand!.cards)).toEqual(['A', 'A']);
    expect(game.canSplit()).toBe(false);
    expect(game.canHit()).toBe(true);
  });

  it('a change made during a hand waits until the hand is over', () => {
    const game = rigged(['A', 'A'], ['9', '7'], ['6', '5']);
    game.startRound(10);
    game.setSplitAceRules({ hitSplitAces: true, resplitAces: true });
    expect(game.rules.hitSplitAces).toBe(false);
    expect(game.pendingSplitAceRules).toEqual({ hitSplitAces: true, resplitAces: true });
    game.split(); // still one card each this hand
    expect(game.phase).toBe('roundOver');
    expect(game.rules).toMatchObject({ hitSplitAces: true, resplitAces: true });
    expect(game.pendingSplitAceRules).toBeNull();
  });
});

describe('the trainer follows the split-ace rules', () => {
  const rules = DEFAULT_RULES;
  const normal = { ...DEFAULT_RULES, hitSplitAces: true };
  const card = (rank: Rank): Card => ({ rank, suit: 'hearts' });
  const decision = (cards: Rank[], up: Rank, action: Action, canDouble: boolean, canSplit: boolean): Decision => ({
    cards: cards.map(card),
    dealerUp: card(up),
    action,
    canDouble,
    canSplit,
    trueCount: 0,
  });

  it('splitting aces is worth more when you can play them normally', () => {
    for (const up of [2, 6, 10, 1] as const) {
      expect(playValues(normal, 1, 1, up).split!).toBeGreaterThan(playValues(rules, 1, 1, up).split!);
    }
  });

  it('played normally: A,6 on a split ace vs 5 is a double (hitting it is a mistake)', () => {
    expect(correctPlay(normal, decision(['A', '6'], '5', 'hit', true, false)).correct).toBe('double');
    const review = reviewHand({
      rules: { ...normal, minBet: 10, maxBet: 500 },
      decisions: [decision(['A', 'A'], '5', 'split', false, true), decision(['A', '6'], '5', 'hit', true, false)],
      bet: 10,
      startTrueCount: null,
      ramp: { unit: 10, maxUnits: 8 },
    });
    expect(review.mistakes.map((m) => m.mistake)).toEqual(['Hit soft 17 vs 5 (should Double)']);
  });

  it('played normally without double after split: A,6 vs 5 is a hit', () => {
    const noDas = { ...normal, doubleAfterSplit: false };
    expect(correctPlay(noDas, decision(['A', '6'], '5', 'hit', false, false)).correct).toBe('hit');
  });

  it('re-split allowed: another ace should be split again; not allowed: play soft 12', () => {
    const resplit = { ...DEFAULT_RULES, resplitAces: true };
    // One card only + re-split allowed: the only choices are split or stand. Split.
    expect(correctPlay(resplit, decision(['A', 'A'], '10', 'stand', false, true)).correct).toBe('split');
    // Played normally, no re-split: A,A can't be split again, so hit soft 12.
    expect(correctPlay(normal, decision(['A', 'A'], '10', 'stand', true, false)).correct).toBe('hit');
  });
});
