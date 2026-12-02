import { describe, expect, it } from 'vitest';
import { BlackjackGame } from '../game';
import { seededRng } from '../random';
import { Shoe } from '../shoe';

describe('shoe', () => {
  it('a 6-deck shoe has 312 cards with each card exactly 6 times', () => {
    const shoe = new Shoe(6, 0.75, seededRng(1));
    const counts = new Map<string, number>();
    for (let i = 0; i < 312; i++) {
      const c = shoe.draw();
      counts.set(c.rank + c.suit, (counts.get(c.rank + c.suit) ?? 0) + 1);
    }
    expect(counts.size).toBe(52);
    expect([...counts.values()].every((n) => n === 6)).toBe(true);
  });

  it('the same seed gives the same shuffle', () => {
    const a = new Shoe(6, 0.75, seededRng(42));
    const b = new Shoe(6, 0.75, seededRng(42));
    for (let i = 0; i < 50; i++) expect(a.draw()).toEqual(b.draw());
  });

  it('the cut card sits at 75% of the shoe (card 234 of 312)', () => {
    const shoe = new Shoe(6, 0.75, seededRng(7));
    for (let i = 0; i < 233; i++) shoe.draw();
    expect(shoe.cutCardReached).toBe(false);
    shoe.draw();
    expect(shoe.cutCardReached).toBe(true);
  });

  it('shuffling refills the shoe', () => {
    const shoe = new Shoe(6, 0.75, seededRng(7));
    for (let i = 0; i < 240; i++) shoe.draw();
    shoe.shuffle();
    expect(shoe.cardsRemaining).toBe(312);
    expect(shoe.cutCardReached).toBe(false);
  });
});

describe('changing decks or penetration', () => {
  it('takes effect at the next shuffle, not mid-shoe', () => {
    const shoe = new Shoe(6, 0.75, seededRng(3));
    for (let i = 0; i < 20; i++) shoe.draw();
    shoe.setNextShuffle({ numDecks: 2, penetration: 0.5 });

    // The shoe in play is untouched.
    expect(shoe.totalCards).toBe(312);
    expect(shoe.cutCardPosition).toBe(234);
    expect(shoe.cardsDealt).toBe(20);
    expect(shoe.numDecks).toBe(6);
    expect(shoe.nextShuffleConfig).toEqual({ numDecks: 2, penetration: 0.5 });

    shoe.shuffle();
    expect(shoe.totalCards).toBe(104);
    expect(shoe.cutCardPosition).toBe(52);
    expect(shoe.numDecks).toBe(2);
    expect(shoe.penetration).toBe(0.5);
  });

  it('in a game, the change arrives with the reshuffle after the cut card', () => {
    const game = new BlackjackGame({ rng: seededRng(9), bankroll: 1_000_000 });
    game.startRound(10);
    game.shoe.setNextShuffle({ numDecks: 1, penetration: 0.9 });
    const play = () => {
      if (game.phase === 'betting' || game.phase === 'roundOver') game.startRound(10);
      if (game.phase === 'insurance') game.resolveInsurance(false);
      while (game.phase === 'playerTurn') game.stand();
    };
    play(); // finish the first round
    // Every round until the cut card still uses the 6-deck shoe.
    while (!game.shoe.cutCardReached) {
      play();
      expect(game.shoe.totalCards).toBe(312);
    }
    game.startRound(10); // reshuffles now
    expect(game.reshuffledThisRound).toBe(true);
    expect(game.shoe.totalCards).toBe(52);
    expect(game.shoe.cutCardPosition).toBe(37); // 90% of 52 would be 46, but 15 cards are kept back
  });

  it('rejects impossible setups', () => {
    const shoe = new Shoe(6, 0.75);
    expect(() => shoe.setNextShuffle({ numDecks: 0, penetration: 0.75 })).toThrow();
    expect(() => shoe.setNextShuffle({ numDecks: 2, penetration: 1.2 })).toThrow();
  });
});

describe('game reshuffles at the cut card', () => {
  it('finishes the current round, then reshuffles before the next one', () => {
    const game = new BlackjackGame({ rng: seededRng(123), bankroll: 1_000_000 });
    const playOneRound = () => {
      game.startRound(10);
      if (game.phase === 'insurance') game.resolveInsurance(false);
      while (game.phase === 'playerTurn') game.stand();
    };

    // Play until the cut card comes out. It must never reshuffle mid-round.
    let rounds = 0;
    while (!game.shoe.cutCardReached) {
      playOneRound();
      expect(game.shoe.shuffleCount).toBe(1);
      expect(game.reshuffledThisRound).toBe(false);
      rounds++;
    }
    expect(rounds).toBeGreaterThan(20);
    expect(game.shoe.cardsDealt).toBeGreaterThanOrEqual(234);

    // The very next round starts with a fresh shoe.
    playOneRound();
    expect(game.reshuffledThisRound).toBe(true);
    expect(game.shoe.shuffleCount).toBe(2);
    expect(game.shoe.cardsDealt).toBeLessThan(20);
  });
});
