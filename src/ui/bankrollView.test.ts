import { describe, expect, it } from 'vitest';
import { BlackjackGame, Shoe } from '../engine';
import { cards, rigged } from '../engine/__tests__/helpers';
import { shownBankroll, upOrDown, type BankrollState } from './bankrollView';

/**
 * Follows a game the way the screen does: after each action the cards are
 * moving for a moment (busy), then they've landed. Records the bankroll and
 * Up/Down shown at every moment.
 */
function watch(game: BlackjackGame) {
  const seen: { bankroll: number; upDown: number; boughtIn: number }[] = [];
  const look = (state: BankrollState) =>
    seen.push({ bankroll: shownBankroll(state), upDown: upOrDown(state, game.totalBoughtIn), boughtIn: game.totalBoughtIn });
  const settled = (awayFromStack = 0) => ({ bankroll: game.bankroll, bankrollBefore: game.bankroll, busy: false, awayFromStack });
  look(settled());
  return {
    seen,
    /** Chips for the next bet leave your stack. */
    betting: (amount: number) => look(settled(amount)),
    act: (action: (g: BlackjackGame) => void) => {
      const before = game.bankroll;
      action(game);
      look({ bankroll: game.bankroll, bankrollBefore: before, busy: true, awayFromStack: 0 });
      look(settled());
    },
    /** Buying in between hands, as the screen does it: no cards move, the new bankroll shows at once. */
    buyIn: (amount: number) => {
      game.buyIn(amount);
      look(settled());
    },
  };
}

/** Up/Down always equals the bankroll shown minus everything bought in, and moves exactly with it. */
function expectInStep(seen: { bankroll: number; upDown: number; boughtIn: number }[]) {
  for (const s of seen) expect(s.upDown).toBe(s.bankroll - s.boughtIn);
  for (let i = 1; i < seen.length; i++) {
    const [a, b] = [seen[i - 1], seen[i]];
    expect(b.upDown - a.upDown).toBe(b.bankroll - a.bankroll - (b.boughtIn - a.boughtIn));
  }
}

describe('bankroll and Up/Down', () => {
  it('a lost double: Up/Down moves exactly with the bankroll at every step (never 40 at once for 20)', () => {
    // Player 5,6 doubles into a 2 (13); dealer 10,7 = 17 wins.
    const game = rigged(['5', '6'], ['10', '7'], ['2'], { bankroll: 1000 });
    const w = watch(game);
    w.betting(20); // chips leave your stack
    w.act((g) => g.startRound(20));
    w.act((g) => g.double());
    expectInStep(w.seen);
    expect(w.seen.map((s) => s.upDown)).toEqual([0, -20, -20, -20, -40, -40]);
    expect(w.seen.at(-1)).toEqual({ bankroll: 960, upDown: -40, boughtIn: 1000 });
  });

  it('a win: the winnings show in both once the cards land', () => {
    const game = rigged(['10', '10'], ['10', '7'], [], { bankroll: 1000 });
    const w = watch(game);
    w.betting(20);
    w.act((g) => g.startRound(20));
    w.act((g) => g.stand());
    expectInStep(w.seen);
    expect(w.seen.at(-2)!.upDown).toBe(-20); // cards still landing
    expect(w.seen.at(-1)).toEqual({ bankroll: 1020, upDown: 20, boughtIn: 1000 });
  });

  it('buying in between hands changes the bankroll but not Up/Down', () => {
    const game = new BlackjackGame({ bankroll: 900, totalBoughtIn: 1000 });
    const w = watch(game);
    w.buyIn(500);
    expectInStep(w.seen);
    expect(w.seen.map((s) => [s.bankroll, s.upDown])).toEqual([
      [900, -100],
      [1400, -100],
    ]);
  });

  it('buying in mid-hand to double: the chips bought go straight onto the table', () => {
    // Bankroll 20, bet 20, then buy in 20 to double 5,6 into a 10 (21); dealer 10,7.
    const game = new BlackjackGame({ bankroll: 20, shoe: Shoe.stacked(cards('5', '10', '6', '7', '10')) });
    const w = watch(game);
    w.betting(20);
    w.act((g) => g.startRound(20));
    w.act((g) => g.double({ buyIn: 20 }));
    expectInStep(w.seen);
    expect(w.seen.at(-1)).toEqual({ bankroll: 80, upDown: 40, boughtIn: 40 });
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
    expectInStep(w.seen);
    expect(w.seen.at(-1)).toEqual({ bankroll: 1030, upDown: 30, boughtIn: 1000 }); // 18 wins, 17 pushes, 19 wins
  });
});
