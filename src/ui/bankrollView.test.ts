import { describe, expect, it } from 'vitest';
import { BlackjackGame, Shoe } from '../engine';
import { cards, rigged } from '../engine/__tests__/helpers';
import { inPlay, shownBankroll, upOrDown, type BankrollState } from './bankrollView';

type Seen = { bankroll: number; inPlay: number; upDown: number; boughtIn: number; when: 'betting' | 'moving' | 'landed' };

/**
 * Follows a game the way the screen does: after each action the cards are
 * moving for a moment (busy), then they've landed. Records what the top of
 * the screen shows at every moment.
 */
function watch(game: BlackjackGame) {
  const seen: Seen[] = [];
  const between = () => game.phase === 'betting' || game.phase === 'roundOver';
  const look = (state: BankrollState, when: Seen['when']) =>
    seen.push({
      bankroll: shownBankroll(state),
      inPlay: inPlay(state),
      upDown: upOrDown(state, game.totalBoughtIn),
      boughtIn: game.totalBoughtIn,
      when,
    });
  const state = (busy: boolean, bankrollBefore: number, awayFromStack = 0): BankrollState => ({
    bankroll: game.bankroll,
    bankrollBefore,
    busy,
    awayFromStack,
    betweenHands: between(),
    bankrollBeforeRound: game.bankrollBeforeRound,
  });
  look(state(false, game.bankroll), 'landed');
  return {
    seen,
    /** Chips for the next bet leave your stack. */
    betting: (amount: number) => look(state(false, game.bankroll, amount), 'betting'),
    act: (action: (g: BlackjackGame) => void) => {
      const before = game.bankroll;
      action(game);
      look(state(true, before), 'moving');
      look(state(false, game.bankroll), 'landed');
    },
    /** Buying in between hands, as the screen does it: no cards move, the new bankroll shows at once. */
    buyIn: (amount: number) => {
      game.buyIn(amount);
      look(state(false, game.bankroll), 'landed');
    },
  };
}

/**
 * Up/Down = bankroll shown + in play - bought in, at every moment (before,
 * during and after a hand), and it never changes while a hand is under way.
 */
function expectConsistent(game: BlackjackGame, seen: Seen[]) {
  for (const s of seen) {
    expect(s.upDown).toBe(s.bankroll + s.inPlay - s.boughtIn);
    expect(s.inPlay).toBeGreaterThanOrEqual(0);
  }
  // Once everything has settled, Up/Down is simply the bankroll minus everything bought in.
  const last = seen.at(-1)!;
  expect(last.inPlay).toBe(0);
  expect(last.upDown).toBe(game.bankroll - game.totalBoughtIn);
}

/** The Up/Down figures shown, with repeats removed: how it moved over the hand. */
const steps = (seen: Seen[]) => seen.map((s) => s.upDown).filter((v, i, a) => i === 0 || v !== a[i - 1]);

describe('bankroll, in play and Up/Down', () => {
  it('a lost double: the bet is "in play" during the hand, and Up/Down drops once, by the 40 lost', () => {
    // Player 5,6 doubles into a 2 (13); dealer 10,7 = 17 wins.
    const game = rigged(['5', '6'], ['10', '7'], ['2'], { bankroll: 1000 });
    const w = watch(game);
    w.betting(20); // chips leave your stack
    w.act((g) => g.startRound(20));
    w.act((g) => g.double());
    expectConsistent(game, w.seen);
    expect(w.seen.map((s) => [s.bankroll, s.inPlay, s.upDown])).toEqual([
      [1000, 0, 0],
      [980, 20, 0], // betting: 20 in play, not lost
      [980, 20, 0], // dealing
      [980, 20, 0],
      [960, 40, 0], // doubled, cards landing
      [960, 0, -40], // settled: lost 40
    ]);
    expect(steps(w.seen)).toEqual([0, -40]);
  });

  it('a win: Up/Down moves once, when the cards land', () => {
    const game = rigged(['10', '10'], ['10', '7'], [], { bankroll: 1000 });
    const w = watch(game);
    w.betting(20);
    w.act((g) => g.startRound(20));
    w.act((g) => g.stand());
    expectConsistent(game, w.seen);
    expect(w.seen.at(-2)).toMatchObject({ bankroll: 980, inPlay: 20, upDown: 0 }); // cards still landing
    expect(w.seen.at(-1)).toMatchObject({ bankroll: 1020, inPlay: 0, upDown: 20 });
    expect(steps(w.seen)).toEqual([0, 20]);
  });

  it('a lost 100K bet on spot 2 of 2: Up/Down drops by exactly 100K, once', () => {
    // Spot 1 sits out; spot 2: 10,6. Dealer 9,10. Spot 2 stands on 16 and loses.
    const game = new BlackjackGame({ bankroll: 1_000_000, shoe: Shoe.stacked(cards('10', '9', '6', '10')) });
    game.setTableLimits({ minBet: 1, maxBet: Infinity });
    const w = watch(game);
    w.betting(100_000);
    w.act((g) => g.startRound([0, 100_000]));
    w.act((g) => g.stand());
    expectConsistent(game, w.seen);
    expect(w.seen.at(-2)).toMatchObject({ bankroll: 900_000, inPlay: 100_000, upDown: 0 });
    expect(w.seen.at(-1)).toMatchObject({ bankroll: 900_000, inPlay: 0, upDown: -100_000 });
    expect(steps(w.seen)).toEqual([0, -100_000]);
  });

  it('buying in between hands changes the bankroll but not Up/Down', () => {
    const game = new BlackjackGame({ bankroll: 900, totalBoughtIn: 1000 });
    const w = watch(game);
    w.buyIn(500);
    expectConsistent(game, w.seen);
    expect(w.seen.map((s) => [s.bankroll, s.upDown])).toEqual([
      [900, -100],
      [1400, -100],
    ]);
  });

  it('buying in mid-hand to double: Up/Down stays put until the hand settles', () => {
    // Bankroll 20, bet 20, then buy in 20 to double 5,6 into a 10 (21); dealer 10,7.
    const game = new BlackjackGame({ bankroll: 20, shoe: Shoe.stacked(cards('5', '10', '6', '7', '10')) });
    const w = watch(game);
    w.betting(20);
    w.act((g) => g.startRound(20));
    w.act((g) => g.double({ buyIn: 20 }));
    expectConsistent(game, w.seen);
    expect(steps(w.seen)).toEqual([0, 40]);
    expect(w.seen.at(-1)).toMatchObject({ bankroll: 80, upDown: 40, boughtIn: 40 });
  });

  it('several spots and a split', () => {
    // Spot 1: 8,8 split (8,10 and 8,9); spot 2: 10,9. Dealer 10,7.
    const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards('8', '10', '10', '8', '9', '7', '10', '9')) });
    const w = watch(game);
    w.betting(30);
    w.act((g) => g.startRound([10, 20]));
    w.act((g) => g.split());
    w.act((g) => g.stand());
    w.act((g) => g.stand());
    w.act((g) => g.stand());
    expectConsistent(game, w.seen);
    expect(steps(w.seen)).toEqual([0, 30]); // 18 wins, 17 pushes, 19 wins
    expect(w.seen.at(-1)).toMatchObject({ bankroll: 1030, upDown: 30 });
  });
});
