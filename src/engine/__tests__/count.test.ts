import { describe, expect, it } from 'vitest';
import { RANKS } from '../cards';
import { hiLoCount, hiLoValue, trueCount } from '../count';
import { BlackjackGame } from '../game';
import { seededRng } from '../random';
import { Shoe } from '../shoe';
import { cards } from './helpers';

describe('Hi-Lo values', () => {
  it('2-6 are +1, 7-9 are 0, tens and aces are -1', () => {
    const values = Object.fromEntries(RANKS.map((rank) => [rank, hiLoValue({ rank, suit: 'spades' })]));
    expect(values).toEqual({
      A: -1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 0, 8: 0, 9: 0, 10: -1, J: -1, Q: -1, K: -1,
    });
  });

  it('a full deck counts to zero (that is what makes Hi-Lo "balanced")', () => {
    const deck = RANKS.flatMap((rank) => cards(rank, rank, rank, rank));
    expect(hiLoCount(deck)).toBe(0);
  });
});

describe('true count', () => {
  it('is the running count divided by decks remaining', () => {
    expect(trueCount(6, 104)).toBe(3); // +6 with 2 decks left
    expect(trueCount(-4, 26)).toBe(-8); // -4 with half a deck left
    expect(trueCount(3, 312)).toBe(0.5); // +3 with 6 decks left
    expect(trueCount(5, 0)).toBe(0); // empty shoe: no division by zero
  });
});

describe('running count during play', () => {
  // Three rounds from a stacked shoe. Deal order each round: player, dealer
  // up-card, player, dealer hole card, then any further draws.
  const order = cards(
    // Round 1: player 5,3; dealer K up, 6 in the hole. Player hits a 2, stands; dealer hits a 9 and busts.
    '5', 'K', '3', '6', '2', '9',
    // Round 2: player A,10 (blackjack); dealer 4 up, 7 in the hole. Round ends at once.
    'A', '4', '10', '7',
    // Round 3: player 2,2; dealer 10 up, Q in the hole (20). Player hits a 3, stands.
    '2', '10', '2', 'Q', '3',
  );

  it('is correct across several hands', () => {
    const game = new BlackjackGame({ shoe: Shoe.stacked(order) });

    // Round 1
    game.startRound(10);
    expect(game.runningCount).toBe(1); // 5(+1) K(-1) 3(+1); the hole 6 isn't seen yet
    game.hit();
    expect(game.runningCount).toBe(2); // + 2(+1)
    game.stand();
    expect(game.runningCount).toBe(3); // + hole 6(+1) + dealer's 9(0)

    // Round 2: blackjack ends the round, so the hole card is shown straight away.
    game.startRound(10);
    expect(game.phase).toBe('roundOver');
    expect(game.runningCount).toBe(2); // A(-1) 4(+1) 10(-1) 7(0)

    // Round 3
    game.startRound(10);
    expect(game.runningCount).toBe(3); // 2(+1) 10(-1) 2(+1); hole Q hidden
    game.hit();
    expect(game.runningCount).toBe(4); // + 3(+1)
    game.stand();
    expect(game.runningCount).toBe(3); // + hole Q(-1); dealer stands on 20
  });

  it('true count uses the cards still in the shoe', () => {
    const game = new BlackjackGame({ shoe: Shoe.stacked(order) });
    game.startRound(10);
    game.hit();
    game.stand();
    // 15 stacked cards + a 312-card shoe underneath = 327; 6 dealt, 321 left.
    expect(game.shoe.cardsRemaining).toBe(321);
    expect(game.decksRemaining).toBeCloseTo(321 / 52);
    expect(game.trueCount).toBeCloseTo(3 / (321 / 52)); // about +0.49
  });
});

describe('the hole card', () => {
  it("isn't counted until it is revealed", () => {
    // Dealer shows a 9 with a 5 in the hole (+1).
    const game = new BlackjackGame({ shoe: Shoe.stacked(cards('10', '9', '8', '5', '10')) });
    game.startRound(10);
    expect(game.holeCardRevealed).toBe(false);
    expect(game.runningCount).toBe(-1); // 10(-1) 9(0) 8(0) only
    game.stand(); // dealer reveals the 5 (14), then draws a 10 and busts
    expect(game.holeCardRevealed).toBe(true);
    expect(game.runningCount).toBe(-1); // + hole 5(+1) + 10(-1)
  });

  it('counts at once when the dealer peeks and has blackjack', () => {
    const game = new BlackjackGame({ shoe: Shoe.stacked(cards('8', 'K', '8', 'A')) });
    game.startRound(10);
    expect(game.phase).toBe('roundOver');
    expect(game.runningCount).toBe(-2); // 8(0) K(-1) 8(0) A(-1)
  });
});

describe('reshuffle', () => {
  it('resets the count to zero at the shuffle', () => {
    const game = new BlackjackGame({ rng: seededRng(77), bankroll: 1_000_000 });
    const finish = () => {
      if (game.phase === 'insurance') game.resolveInsurance(false);
      while (game.phase === 'playerTurn') game.stand();
    };
    while (!game.shoe.cutCardReached) {
      game.startRound(10);
      finish();
    }
    // Before the shuffle the count reflects the whole shoe so far.
    const seenSoFar = hiLoCount(game.shoe.dealtSinceShuffle());
    expect(game.runningCount).toBe(seenSoFar);

    game.startRound(10); // cut card was out: reshuffles first
    expect(game.reshuffledThisRound).toBe(true);
    const visible = [...game.playerHands[0].cards, game.dealerCards[0]];
    if (game.holeCardRevealed) visible.push(game.dealerCards[1]);
    // Only this round's visible cards count; everything before the shuffle is forgotten.
    expect(game.runningCount).toBe(hiLoCount(visible));
    expect(game.shoe.cardsRemaining).toBe(312 - 4);
  });
});
