// The shoe is only reshuffled between hands, and the trainer judges every
// decision against the count saved at the moment you made it, so a reshuffle
// after the cut card can't turn a right play into a "mistake".
import { describe, expect, it } from 'vitest';
import type { Card, Rank } from '../cards';
import { BlackjackGame, type CountSnapshot } from '../game';
import { handValue } from '../hand';
import { seededRng } from '../random';
import { Shoe, SHOE_RESERVE } from '../shoe';
import { reviewHand, type Action, type Decision } from '../strategy';

const c = (rank: Rank): Card => ({ rank, suit: 'clubs' });

describe('the shoe is only reshuffled between hands', () => {
  it('never in the middle of a hand, even with 1 deck dealt 90% deep and lots of splitting', () => {
    for (const numDecks of [1, 2]) {
      const game = new BlackjackGame({
        rng: seededRng(numDecks * 11),
        bankroll: 1e9,
        rules: { numDecks, penetration: 0.9, maxHands: 4 },
      });
      let shuffles = 0;
      for (let round = 0; round < 5000; round++) {
        if (game.shuffleIfDue()) shuffles++;
        game.startRound(10);
        const atDeal = game.shoe.shuffleCount;
        if (game.phase === 'insurance') game.resolveInsurance(false);
        while (game.phase === 'playerTurn') {
          // Split every pair and hit everything up to 17: as many cards per round as possible.
          if (game.canSplit()) game.split();
          else if (game.canHit() && handValue(game.activeHand!.cards).total < 17) game.hit();
          else game.stand();
        }
        expect(game.shoe.shuffleCount).toBe(atDeal); // same shoe from deal to settle
      }
      expect(shuffles).toBeGreaterThan(100);
    }
  });

  it(`the cut card always leaves ${SHOE_RESERVE} cards to finish the round`, () => {
    expect(new Shoe(1, 0.9).cutCardPosition).toBe(52 - SHOE_RESERVE);
    expect(new Shoe(6, 0.9).cutCardPosition).toBe(280); // big shoes: just the chosen 90%
  });

  it('shuffles as soon as the round ends (so you see it before you bet), not mid-hand', () => {
    const game = new BlackjackGame({ rng: seededRng(5), bankroll: 1e9 });
    while (!game.shoe.cutCardReached) {
      game.startRound(10);
      if (game.phase === 'insurance') game.resolveInsurance(false);
      expect(game.shuffleIfDue()).toBe(false); // mid-hand (or cut card not out): never
      while (game.phase === 'playerTurn') game.stand();
    }
    expect(game.phase).toBe('roundOver');
    expect(game.shuffleIfDue()).toBe(true);
    expect(game.runningCount).toBe(0);
    expect(game.trueCount).toBe(0);
    expect(game.shuffleIfDue()).toBe(false); // only once
    game.startRound(10);
    expect(game.reshuffledThisRound).toBe(true);
    expect(game.shoe.shuffleCount).toBe(2);
  });
});

describe('the trainer uses the count saved at each decision', () => {
  // A 1-deck shoe whose cut card sits right after the stacked cards: 6 low cards
  // and 16 neutral ones from "earlier hands", then this hand: you 10 + 5, dealer 10 (hole 7).
  const earlier: Rank[] = ['2', '3', '4', '5', '6', '2', ...Array<Rank>(16).fill('8')];
  const thisHand: Rank[] = ['10', '10', '5', '7'];
  const setUp = () => {
    const shoe = Shoe.stacked([...earlier, ...thisHand].map(c), 1, seededRng(3), 0.01);
    const game = new BlackjackGame({ shoe, bankroll: 1e9, rules: { numDecks: 1, penetration: 0.01 } });
    for (let i = 0; i < earlier.length; i++) game.shoe.draw(); // the earlier hands
    return game;
  };
  const record = (game: BlackjackGame, action: Action, count: CountSnapshot): Decision => ({
    cards: [...game.activeHand!.cards],
    dealerUp: game.dealerUpCard!,
    action,
    canDouble: game.canDouble(),
    canSplit: game.canSplit(),
    ...count,
  });

  it('a hand at a high true count right before the cut card is judged at that high count', () => {
    const game = setUp();
    const atBet = game.countSnapshot(); // running +6 over 56 cards (1.08 decks): true count +5.6
    expect(atBet.trueCount).toBeCloseTo(5.57, 2);
    game.startRound(50);
    expect(game.shoe.cutCardReached).toBe(true); // the cut card came out with this deal

    const atDecision = game.countSnapshot(); // 10, 10, 5 seen: running +5 over 1 deck
    expect(atDecision.trueCount).toBe(5);
    const stand = record(game, 'stand', atDecision); // 15 vs 10: stand at +4 or higher
    game.stand();
    expect(game.phase).toBe('roundOver');

    // The shoe is reshuffled before the next hand; the count goes back to 0...
    expect(game.shuffleIfDue()).toBe(true);
    expect(game.trueCount).toBe(0);

    // ...but the review still uses the counts saved during the hand.
    const review = reviewHand({
      rules: game.rules,
      decisions: [stand],
      bet: 50,
      startTrueCount: atBet.trueCount,
      ramp: { unit: 10, maxUnits: 8 },
    });
    expect(review.mistakes).toEqual([]); // standing on 15 vs 10 at +5 is right
    expect(review.bet.check?.recommended).toBe(40); // +5 → 4 units of 10
    expect(review.bet.check?.verdict).toBe('right'); // 50 is within 25% of 40
    expect(review.hasMistakes).toBe(false);
  });

  it('the count play is still flagged if you miss it, with the saved count in the explanation', () => {
    const game = setUp();
    game.startRound(10);
    const hit = record(game, 'hit', game.countSnapshot());
    game.hit();
    while (game.phase === 'playerTurn') game.stand();
    game.shuffleIfDue();
    const review = reviewHand({ rules: game.rules, decisions: [hit], bet: 10, startTrueCount: null, ramp: { unit: 10, maxUnits: 8 } });
    expect(review.mistakes[0].text).toBe(
      'You hit 15 vs dealer 10. True count +5 (running count +5, 1.0 decks left): correct play is Stand on 15 vs 10 (basic strategy says Hit).',
    );
  });
});
