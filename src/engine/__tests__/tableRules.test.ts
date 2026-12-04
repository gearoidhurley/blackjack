import { describe, expect, it } from 'vitest';
import { BlackjackGame } from '../game';
import { presetOf, RULE_PRESETS, type PresetId } from '../presets';
import type { Rules, TableRules } from '../rules';
import { Shoe } from '../shoe';
import { correctPlay, strategyChart, type Decision } from '../strategy';
import { cards, rigged } from './helpers';
import type { Rank } from '../cards';

const preset = (id: PresetId): TableRules => RULE_PRESETS.find((p) => p.id === id)!.rules;
const EURO = preset('european');
const VEGAS = preset('vegas-strip');
const AC = preset('atlantic-city');

/** A game dealing exactly these cards in order (no hole card: player, dealer up, player, then draws). */
const stacked = (rules: Partial<Rules>, ...ranks: Rank[]) =>
  new BlackjackGame({ bankroll: 1000, rules, shoe: Shoe.stacked(cards(...ranks)) });

describe('rule presets', () => {
  it('each preset pays blackjack 3:2', () => {
    for (const p of RULE_PRESETS) {
      // A,K vs 9: blackjack. No hole card: player A, dealer 9, player K, then the dealer's second card (7).
      const order: Rank[] = p.rules.holeCard === 'none' ? ['A', '9', 'K', '7'] : ['A', '9', 'K', '7'];
      const game = stacked(p.rules, ...order);
      game.startRound(10);
      expect(game.phase, p.name).toBe('roundOver');
      expect(game.playerHands[0].outcome, p.name).toBe('blackjack');
      expect(game.bankroll, p.name).toBe(1015);
    }
  });

  it('a 6:5 table pays 12 on a 10 blackjack', () => {
    const game = stacked({ ...VEGAS, blackjackPayout: 1.2 }, 'A', '9', 'K', '7');
    game.startRound(10);
    expect(game.bankroll).toBe(1012);
  });

  it('a normal win pays 1:1 and a loss takes the bet, under every preset', () => {
    for (const p of RULE_PRESETS) {
      // 10,9 vs 10: stand. Dealer's other card 8 → 18. You win.
      const win = stacked(p.rules, '10', '10', '9', '8');
      win.startRound(10);
      win.stand();
      expect(win.bankroll, p.name).toBe(1010);
      // 10,7 vs 10: stand. Dealer 10,8 = 18. You lose.
      const lose = stacked(p.rules, '10', '10', '7', '8');
      lose.startRound(10);
      lose.stand();
      expect(lose.bankroll, p.name).toBe(990);
    }
  });

  it('names the preset, and any single change makes it Custom', () => {
    expect(presetOf(EURO)).toBe('european');
    expect(presetOf({ ...EURO, originalBetsOnly: true })).toBe('european'); // its own option
    expect(presetOf(VEGAS)).toBe('vegas-strip');
    expect(presetOf(AC)).toBe('atlantic-city');
    expect(presetOf({ ...VEGAS, dealerHitsSoft17: true })).toBe('custom');
    expect(presetOf({ ...AC, numDecks: 6 })).toBe('custom');
    expect(presetOf({ ...EURO, doubleOn: 'any' })).toBe('custom');
  });
});

describe('European: no hole card', () => {
  it('the dealer gets one card at the deal and the second after you play', () => {
    const game = stacked(EURO, '10', '6', '7', '10');
    game.startRound(10);
    expect(game.dealerCards).toHaveLength(1);
    expect(game.phase).toBe('playerTurn');
    game.stand();
    expect(game.dealerCards.slice(0, 2).map((c) => c.rank)).toEqual(['6', '10']); // 16 — then it draws on
  });

  it('dealer blackjack takes your doubled bet too', () => {
    // 6,5 vs 10: double (draws 9: 20). Dealer's second card: ace = blackjack.
    const game = stacked(EURO, '6', '10', '5', '9', 'A');
    game.startRound(10);
    game.double();
    expect(game.dealerCards.map((c) => c.rank)).toEqual(['10', 'A']);
    expect(game.playerHands[0].outcome).toBe('lose');
    expect(game.bankroll).toBe(980); // both bets lost
  });

  it('dealer blackjack takes both split hands too', () => {
    // 8,8 vs ace: no insurance, split: 8,10 and 8,9 (stand both). Dealer's second card 10 = blackjack.
    const game = stacked(EURO, '8', 'A', '8', '10', '9', 'K');
    game.startRound(10);
    game.resolveInsurance(false);
    game.split();
    game.stand();
    game.stand();
    expect(game.playerHands.map((h) => h.outcome)).toEqual(['lose', 'lose']);
    expect(game.bankroll).toBe(980);
  });

  it('"original bets only": the doubled half comes back', () => {
    const game = stacked({ ...EURO, originalBetsOnly: true }, '6', '10', '5', '9', 'A');
    game.startRound(10);
    game.double();
    expect(game.bankroll).toBe(990); // only the original 10 lost
    expect(game.lastRoundNet).toBe(-10);
  });

  it('"original bets only": the second split hand comes back as a push', () => {
    const game = stacked({ ...EURO, originalBetsOnly: true }, '8', 'A', '8', '10', '9', 'K');
    game.startRound(10);
    game.resolveInsurance(false);
    game.split();
    game.stand();
    game.stand();
    expect(game.playerHands.map((h) => [h.outcome, h.payout])).toEqual([
      ['lose', 0],
      ['push', 10],
    ]);
    expect(game.bankroll).toBe(990);
  });

  it('insurance is settled once the dealer’s second card comes', () => {
    // 10,9 vs ace; insure 5. Stand. Dealer's second card K = blackjack: insurance pays 2:1, hand loses.
    const game = stacked(EURO, '10', 'A', '9', 'K');
    game.startRound(10);
    game.resolveInsurance(true);
    expect(game.insuranceResult).toBeNull(); // nothing known yet
    game.stand();
    expect(game.insuranceResult).toBe('won');
    expect(game.bankroll).toBe(1000); // -10 hand, -5 insurance, +15 back
  });

  it('a player blackjack is paid against a dealer 10 that doesn’t make blackjack', () => {
    const game = stacked(EURO, 'A', '10', 'K', '7');
    game.startRound(10);
    expect(game.playerHands[0].outcome).toBe('blackjack');
    expect(game.dealerCards).toHaveLength(2);
  });
});

describe('doubling limits', () => {
  it('double on 9-11 only: 9, 10, 11 yes; 8, 12 and soft hands no', () => {
    const canDouble = (a: Rank, b: Rank) => {
      const game = stacked({ ...VEGAS, doubleOn: '9-11' }, a, '6', b, '10');
      game.startRound(10);
      return game.doubleAllowedByRules();
    };
    expect([canDouble('4', '5'), canDouble('4', '6'), canDouble('5', '6')]).toEqual([true, true, true]);
    expect([canDouble('3', '5'), canDouble('10', '2'), canDouble('A', '7')]).toEqual([false, false, false]);
  });

  it('double on 10-11 only', () => {
    const game = stacked({ ...VEGAS, doubleOn: '10-11' }, '4', '6', '5', '10');
    game.startRound(10);
    expect(game.doubleAllowedByRules()).toBe(false); // 9
  });
});

describe('late surrender', () => {
  it('gives back half the bet', () => {
    const game = rigged(['10', '6'], ['10', '7'], [], { rules: AC, bankroll: 1000 });
    game.startRound(20);
    expect(game.canSurrender()).toBe(true);
    game.surrender();
    expect(game.phase).toBe('roundOver');
    expect(game.playerHands[0]).toMatchObject({ outcome: 'surrender', payout: 10 });
    expect(game.bankroll).toBe(990);
  });

  it('only on your first two cards: not after a hit, not after a split, not at tables without it', () => {
    const afterHit = rigged(['10', '2'], ['10', '7'], ['2'], { rules: AC });
    afterHit.startRound(10);
    afterHit.hit();
    expect(afterHit.canSurrender()).toBe(false);

    const afterSplit = rigged(['8', '8'], ['10', '7'], ['5', '6'], { rules: AC });
    afterSplit.startRound(10);
    afterSplit.split();
    expect(afterSplit.canSurrender()).toBe(false);

    const noRule = rigged(['10', '6'], ['10', '7'], [], { rules: VEGAS });
    noRule.startRound(10);
    expect(noRule.canSurrender()).toBe(false);
    expect(() => noRule.surrender()).toThrow();
  });

  it('is late: when the dealer peeks and has blackjack, the round is over before you can surrender', () => {
    const game = rigged(['10', '6'], ['10', 'A'], [], { rules: AC });
    game.startRound(10);
    expect(game.phase).toBe('roundOver');
    expect(game.bankroll).toBe(990);
  });

  it('the dealer doesn’t draw when every hand is surrendered', () => {
    const game = rigged(['10', '6'], ['10', '5'], ['9'], { rules: AC });
    game.startRound(10);
    game.surrender();
    expect(game.dealerCards).toHaveLength(2);
  });
});

describe('rules change only with a new shoe', () => {
  it('waits for the next shuffle once cards have been dealt from this shoe', () => {
    const game = new BlackjackGame({ bankroll: 1000, rules: VEGAS });
    game.startRound(10);
    while (game.phase !== 'roundOver') {
      if (game.phase === 'insurance') game.resolveInsurance(false);
      else game.stand();
    }
    game.setShoeRules(AC);
    expect(game.rules.surrender).toBe('none');
    expect(game.pendingShoeRules).toEqual(AC);
    game.newShoe();
    expect(game.rules).toMatchObject(AC);
    expect(game.shoe.numDecks).toBe(8);
    expect(game.pendingShoeRules).toBeNull();
  });

  it('a fresh shoe (nothing dealt yet) takes the new rules straight away', () => {
    const game = new BlackjackGame({ bankroll: 1000, rules: VEGAS });
    game.setShoeRules(EURO);
    expect(game.rules).toMatchObject(EURO);
    expect(game.pendingShoeRules).toBeNull();
  });

  it('the same rules again change nothing', () => {
    const game = new BlackjackGame({ bankroll: 1000, rules: VEGAS });
    const shuffles = game.shoe.shuffleCount;
    game.setShoeRules(VEGAS);
    expect(game.shoe.shuffleCount).toBe(shuffles);
  });
});

/** Chart rows as strings, 2..10 then ace. */
const row = (cells: string[]) => cells.join(' ');

describe('basic strategy follows the active rules', () => {
  it('Las Vegas Strip (6 decks S17 DAS): the standard chart', () => {
    const c = strategyChart(VEGAS);
    expect(row(c.hard[11])).toBe('D D D D D D D D D H');
    expect(row(c.hard[10])).toBe('D D D D D D D D H H');
    expect(row(c.hard[12])).toBe('H H S S S H H H H H');
    expect(row(c.hard[16])).toBe('S S S S S H H H H H');
    expect(row(c.soft[18])).toBe('S Ds Ds Ds Ds S S H H H');
    expect(row(c.pairs[8])).toBe('P P P P P P P P P P');
    expect(row(c.pairs[9])).toBe('P P P P P S P P S S');
    expect(row(c.pairs[1])).toBe('P P P P P P P P P P');
  });

  it('Atlantic City (8 decks, late surrender): surrender 15 vs 10 and 16 vs 9, 10, ace', () => {
    const c = strategyChart(AC);
    expect(row(c.hard[15])).toBe('S S S S S H H H Rh H');
    expect(row(c.hard[16])).toBe('S S S S S H H Rh Rh Rh');
    expect(row(c.hard[14])).toBe('S S S S S H H H H H');
    expect(row(c.pairs[8])).toBe('P P P P P P P P P P'); // S17: still split 8s
  });

  it('European (no hole card): don’t double 11 vs 10 or ace, don’t split 8s or aces vs ace', () => {
    const c = strategyChart(EURO);
    expect(row(c.hard[11])).toBe('D D D D D D D D H H');
    expect(row(c.hard[10])).toBe('D D D D D D D D H H');
    expect(row(c.pairs[8])).toBe('P P P P P P P P H H');
    expect(row(c.pairs[1])).toBe('P P P P P P P P P H');
    // Doubling only on 9-11: no soft doubles.
    expect(row(c.soft[17])).toBe('H H H H H H H H H H');
    expect(row(c.soft[18])).toBe('S S S S S S S H H H');
    // Hit or stand is the same as with a peek (one bet at risk either way).
    expect(row(c.hard[16])).toBe(row(strategyChart(VEGAS).hard[16]));
  });

  it('European with "original bets only" plays like a dealer-peek game', () => {
    const c = strategyChart({ ...EURO, originalBetsOnly: true });
    expect(row(c.hard[11])).toBe('D D D D D D D D D H');
    expect(row(c.pairs[8])).toBe('P P P P P P P P P P');
  });

  it('dealer hits soft 17: 11 vs ace becomes a double', () => {
    expect(row(strategyChart({ ...VEGAS, dealerHitsSoft17: true }).hard[11])).toBe('D D D D D D D D D D');
  });
});

/** A decision on a two-card hand, as the trainer records it. */
const decision = (hand: [Rank, Rank], up: Rank, action: Decision['action'], trueCount: number, open: Partial<Decision> = {}): Decision => ({
  cards: cards(...hand),
  dealerUp: cards(up)[0],
  action,
  canDouble: true,
  canSplit: hand[0] === hand[1],
  trueCount,
  ...open,
});

describe('count plays follow the active rules', () => {
  it('Fab 4: with surrender, 14 vs 10 surrenders at +3 and above, hits below', () => {
    const at = (tc: number) => correctPlay(AC, decision(['10', '4'], '10', 'hit', tc, { canSurrender: true })).correct;
    expect(at(3)).toBe('surrender');
    expect(at(2)).toBe('hit');
  });

  it('Fab 4: 15 vs 10 surrenders from 0, 15 vs 9 from +2, 15 vs ace from +1 (S17)', () => {
    const play = (up: Rank, tc: number) => correctPlay(AC, decision(['10', '5'], up, 'hit', tc, { canSurrender: true })).correct;
    expect([play('10', 0), play('10', -1)]).toEqual(['surrender', 'hit']);
    expect([play('9', 2), play('9', 1)]).toEqual(['surrender', 'hit']);
    expect([play('A', 1), play('A', 0)]).toEqual(['surrender', 'hit']);
  });

  it('no surrender at the table: no Fab 4 (16 vs 10 is the usual stand at 0)', () => {
    expect(correctPlay(VEGAS, decision(['10', '4'], '10', 'hit', 5)).correct).toBe('hit');
    expect(correctPlay(VEGAS, decision(['10', '6'], '10', 'hit', 0)).correct).toBe('stand');
  });

  it('no hole card: 10 vs 10 is not doubled at a high count, but 16 vs 10 still stands at 0', () => {
    expect(correctPlay(VEGAS, decision(['6', '4'], '10', 'hit', 5)).correct).toBe('double');
    expect(correctPlay(EURO, decision(['6', '4'], '10', 'hit', 5)).correct).toBe('hit');
    expect(correctPlay(EURO, decision(['10', '6'], '10', 'hit', 0)).correct).toBe('stand');
    // Against a weak dealer card the count plays are unchanged.
    expect(correctPlay(EURO, decision(['10', '2'], '3', 'hit', 2)).correct).toBe('stand');
  });

  it('surrender is judged: surrendering 16 vs 10 at an Atlantic City table is right', () => {
    const d = decision(['10', '6'], '10', 'surrender', 0, { canSurrender: true });
    expect(correctPlay(AC, d).correct).toBe('surrender');
  });
});
