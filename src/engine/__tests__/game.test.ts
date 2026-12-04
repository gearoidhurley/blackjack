import { describe, expect, it } from 'vitest';
import { BlackjackGame, settleHand, type PlayerHand } from '../game';
import { Shoe } from '../shoe';
import { cards, rigged } from './helpers';

describe('betting', () => {
  it('rejects bets outside the table limits or bankroll', () => {
    const game = new BlackjackGame();
    expect(game.betError(5)).toMatch(/Minimum/);
    expect(game.betError(600)).toMatch(/Maximum/);
    expect(game.betError(10)).toBeNull();
    const poor = new BlackjackGame({ bankroll: 50 });
    expect(poor.betError(100)).toMatch(/Not enough/);
    expect(() => poor.startRound(100)).toThrow();
  });

  it('the bet leaves the bankroll as soon as cards are dealt', () => {
    const game = rigged(['10', '8'], ['10', '7']);
    game.startRound(50);
    expect(game.bankroll).toBe(950);
    expect(game.phase).toBe('playerTurn');
  });

  it('cannot start a new round while one is in progress', () => {
    const game = rigged(['10', '8'], ['10', '7']);
    game.startRound(10);
    expect(() => game.startRound(10)).toThrow();
  });
});

describe('basic outcomes and payouts', () => {
  it('win pays 1:1', () => {
    const game = rigged(['10', '9'], ['10', '7']);
    game.startRound(10);
    game.stand();
    expect(game.playerHands[0].outcome).toBe('win');
    expect(game.bankroll).toBe(1010);
    expect(game.lastRoundNet).toBe(10);
  });

  it('loss takes the bet', () => {
    const game = rigged(['10', '7'], ['10', '9']);
    game.startRound(10);
    game.stand();
    expect(game.playerHands[0].outcome).toBe('lose');
    expect(game.bankroll).toBe(990);
  });

  it('push returns the bet', () => {
    const game = rigged(['10', '8'], ['10', '8']);
    game.startRound(10);
    game.stand();
    expect(game.playerHands[0].outcome).toBe('push');
    expect(game.bankroll).toBe(1000);
    expect(game.lastRoundNet).toBe(0);
  });

  it('dealer bust pays the player', () => {
    const game = rigged(['10', '2'], ['10', '6'], ['K']);
    game.startRound(10);
    game.stand();
    expect(game.playerHands[0].outcome).toBe('win');
    expect(game.bankroll).toBe(1010);
  });

  it('hitting to exactly 21 finishes the hand automatically', () => {
    const game = rigged(['10', '5'], ['10', '7'], ['6']);
    game.startRound(10);
    game.hit();
    expect(game.phase).toBe('roundOver');
    expect(game.playerHands[0].outcome).toBe('win');
  });
});

describe('blackjack', () => {
  it('blackjack pays 3:2 and ends the round immediately', () => {
    const game = rigged(['A', 'K'], ['9', '7']);
    game.startRound(10);
    expect(game.phase).toBe('roundOver');
    expect(game.playerHands[0].outcome).toBe('blackjack');
    expect(game.bankroll).toBe(1015);
    expect(game.dealerCards).toHaveLength(2); // dealer did not draw
  });

  it('blackjack beats a three-card 21', () => {
    const hand: PlayerHand = {
      id: 1, spot: 0, cards: cards('A', 'K'), bet: 10, doubled: false, fromSplit: false,
      splitAces: false, surrendered: false, done: true, outcome: null, payout: 0,
    };
    settleHand(hand, cards('7', '7', '7'), false, 1.5);
    expect(hand.outcome).toBe('blackjack');
    expect(hand.payout).toBe(25);
  });

  it('a three-card 21 does not get the blackjack bonus', () => {
    const game = rigged(['7', '7'], ['10', '7'], ['7']);
    game.startRound(10);
    game.hit(); // 7+7+7 = 21
    expect(game.playerHands[0].outcome).toBe('win'); // auto-stood on 21
    expect(game.bankroll).toBe(1010); // 1:1, not 3:2
  });

  it('player blackjack vs dealer blackjack is a push (ten up, no insurance asked)', () => {
    const game = rigged(['A', 'K'], ['K', 'A']);
    game.startRound(10);
    expect(game.phase).toBe('roundOver');
    expect(game.playerHands[0].outcome).toBe('push');
    expect(game.bankroll).toBe(1000);
  });

  it('player blackjack vs dealer blackjack is a push (ace up, insurance declined)', () => {
    const game = rigged(['A', 'K'], ['A', 'Q']);
    game.startRound(10);
    expect(game.phase).toBe('insurance');
    game.resolveInsurance(false);
    expect(game.playerHands[0].outcome).toBe('push');
    expect(game.bankroll).toBe(1000);
  });

  it('dealer blackjack (peeked with a ten up) beats a 20 without the player acting', () => {
    const game = rigged(['10', 'K'], ['Q', 'A']);
    game.startRound(10);
    expect(game.phase).toBe('roundOver');
    expect(game.holeCardRevealed).toBe(true);
    expect(game.playerHands[0].outcome).toBe('lose');
    expect(game.bankroll).toBe(990);
  });

  it('6:5 payout rule pays 12 on a 10 bet', () => {
    const game = rigged(['A', 'K'], ['9', '7'], [], { rules: { blackjackPayout: 1.2 } });
    game.startRound(10);
    expect(game.bankroll).toBe(1012);
  });
});

describe('doubling down', () => {
  it('doubles the bet and deals exactly one card', () => {
    const game = rigged(['6', '5'], ['10', '7'], ['9', '2', '2']);
    game.startRound(10);
    expect(game.canDouble()).toBe(true);
    game.double();
    const hand = game.playerHands[0];
    expect(hand.bet).toBe(20);
    expect(hand.doubled).toBe(true);
    expect(hand.cards).toHaveLength(3);
    expect(game.shoe.cardsDealt).toBe(5); // 4 initial + exactly 1
    expect(game.phase).toBe('roundOver');
    expect(hand.outcome).toBe('win'); // 20 vs 17
    expect(game.bankroll).toBe(1020);
  });

  it('losing a double loses twice the bet', () => {
    const game = rigged(['6', '5'], ['10', '7'], ['2']);
    game.startRound(10);
    game.double();
    expect(game.bankroll).toBe(980);
  });

  it('allowed on any first two cards, not after hitting', () => {
    const game = rigged(['10', '6'], ['10', '7'], ['2']);
    game.startRound(10);
    expect(game.canDouble()).toBe(true); // hard 16, still allowed
    game.hit();
    expect(game.canDouble()).toBe(false);
  });

  it('not allowed without enough chips', () => {
    const game = rigged(['6', '5'], ['10', '7'], [], { bankroll: 15 });
    game.startRound(10);
    expect(game.canDouble()).toBe(false);
  });
});

describe('splitting', () => {
  it('split aces receive exactly one card each and the round ends', () => {
    const game = rigged(['A', 'A'], ['9', '7'], ['K', '5', '2']);
    game.startRound(10);
    expect(game.canSplit()).toBe(true);
    game.split();
    expect(game.phase).toBe('roundOver');
    const [h1, h2] = game.playerHands;
    expect(h1.cards.map((c) => c.rank)).toEqual(['A', 'K']);
    expect(h2.cards.map((c) => c.rank)).toEqual(['A', '5']);
    // A+K after a split is 21 but NOT blackjack: pays 1:1.
    expect(h1.outcome).toBe('win');
    expect(h1.payout).toBe(20);
    expect(h2.outcome).toBe('lose'); // soft 16 vs dealer 18
    expect(game.bankroll).toBe(1000); // -10 -10 +20
  });

  it('aces cannot be re-split', () => {
    const game = rigged(['A', 'A'], ['9', '7'], ['A', '9', '10']);
    game.startRound(10);
    game.split();
    expect(game.playerHands).toHaveLength(2);
    expect(game.playerHands[0].cards.map((c) => c.rank)).toEqual(['A', 'A']);
    expect(game.phase).toBe('roundOver');
  });

  it('cannot hit or double split aces', () => {
    // Re-split allowed here so the first hand stays open and we can check the buttons.
    const game = rigged(['A', 'A'], ['9', '7'], ['A'], { rules: { resplitAces: true } });
    game.startRound(10);
    game.split();
    expect(game.phase).toBe('playerTurn');
    expect(game.canHit()).toBe(false);
    expect(game.canDouble()).toBe(false);
    expect(game.canSplit()).toBe(true);
  });

  it('can split up to 3 times (4 hands) and no more', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['8', '8', '8', '10', '10', '10']);
    game.startRound(10);
    game.split();
    game.split();
    game.split();
    expect(game.playerHands).toHaveLength(4);
    expect(game.canSplit()).toBe(false); // still holding 8+8, but at the limit
    game.stand(); // hand 1: 8+8 = 16
    game.stand(); // hand 2: 8+10 = 18
    game.stand(); // hand 3: 8+10 = 18
    game.stand(); // hand 4: 8+10 = 18
    expect(game.phase).toBe('roundOver');
    expect(game.playerHands.map((h) => h.outcome)).toEqual(['lose', 'win', 'win', 'win']);
    expect(game.bankroll).toBe(1020); // -40 staked, +60 back
  });

  it('two different ten-value cards can be split', () => {
    const game = rigged(['K', 'Q'], ['10', '7']);
    game.startRound(10);
    expect(game.canSplit()).toBe(true);
  });

  it('a non-pair cannot be split', () => {
    const game = rigged(['9', '8'], ['10', '7']);
    game.startRound(10);
    expect(game.canSplit()).toBe(false);
  });

  it('double after split is allowed and settles each hand separately', () => {
    // 8,8 split -> hand 1 gets 3 (11) and doubles onto 10 (21); hand 2 gets 10 (18).
    const game = rigged(['8', '8'], ['10', '7'], ['3', '10', '10']);
    game.startRound(10);
    game.split();
    expect(game.canDouble()).toBe(true);
    game.double();
    game.stand();
    const [h1, h2] = game.playerHands;
    expect(h1.bet).toBe(20);
    expect(h1.outcome).toBe('win');
    expect(h2.outcome).toBe('win');
    expect(game.bankroll).toBe(1030); // -30 staked, +60 back
  });

  it('double after split can be switched off', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['3'], { rules: { doubleAfterSplit: false } });
    game.startRound(10);
    game.split();
    expect(game.canDouble()).toBe(false);
  });

  it('a split hand that busts loses while the other can still win', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['5', 'K', '10']);
    game.startRound(10);
    game.split(); // hand 1: 8+5 = 13
    game.hit(); // 8+5+K = 23, bust -> moves to hand 2 which gets a 10
    game.stand(); // hand 2: 18
    expect(game.playerHands.map((h) => h.outcome)).toEqual(['bust', 'win']);
    expect(game.bankroll).toBe(1000);
  });
});

describe('insurance', () => {
  it('is offered only when the dealer shows an ace', () => {
    const ace = rigged(['10', '9'], ['A', '7']);
    ace.startRound(10);
    expect(ace.phase).toBe('insurance');
    const ten = rigged(['10', '9'], ['K', '7']);
    ten.startRound(10);
    expect(ten.phase).toBe('playerTurn');
  });

  it('pays 2:1 when the dealer has blackjack (main bet still loses)', () => {
    const game = rigged(['10', '9'], ['A', 'K']);
    game.startRound(10);
    game.resolveInsurance(true);
    expect(game.insuranceBet).toBe(5);
    expect(game.insuranceResult).toBe('won');
    expect(game.playerHands[0].outcome).toBe('lose');
    expect(game.bankroll).toBe(1000); // -10 bet, -5 insurance, +15 insurance return
    expect(game.phase).toBe('roundOver');
  });

  it('is lost when the dealer does not have blackjack, and play continues', () => {
    const game = rigged(['10', '9'], ['A', '7']);
    game.startRound(10);
    game.resolveInsurance(true);
    expect(game.insuranceResult).toBe('lost');
    expect(game.phase).toBe('playerTurn');
    game.stand(); // 19 vs soft 18
    expect(game.playerHands[0].outcome).toBe('win');
    expect(game.bankroll).toBe(1005); // -10 -5 +20
  });

  it('insurance with a player blackjack works out as "even money"', () => {
    const game = rigged(['A', 'K'], ['A', 'Q']);
    game.startRound(10);
    game.resolveInsurance(true);
    expect(game.playerHands[0].outcome).toBe('push');
    expect(game.bankroll).toBe(1010); // -10 -5 +15 +10
  });

  it('declining insurance when the dealer has blackjack just loses the bet', () => {
    const game = rigged(['10', '9'], ['A', 'K']);
    game.startRound(10);
    game.resolveInsurance(false);
    expect(game.insuranceResult).toBeNull();
    expect(game.bankroll).toBe(990);
  });

  it('cannot be taken without enough chips', () => {
    const game = rigged(['10', '9'], ['A', '7'], [], { bankroll: 10 });
    game.startRound(10);
    expect(game.canTakeInsurance()).toBe(false);
    expect(() => game.resolveInsurance(true)).toThrow();
  });
});

describe('table limits', () => {
  it('rejects bets below the minimum or above the maximum after a change', () => {
    const game = new BlackjackGame({ bankroll: 5000 });
    game.setTableLimits({ minBet: 25, maxBet: 1000 });
    expect(game.rules.minBet).toBe(25);
    expect(game.rules.maxBet).toBe(1000);
    expect(game.betError(10)).toBe('Minimum bet is 25');
    expect(game.betError(1005)).toBe('Maximum bet is 1000');
    expect(() => game.startRound(10)).toThrow(/Minimum/);
    expect(() => game.startRound(2000)).toThrow(/Maximum/);
    expect(game.bankroll).toBe(5000); // rejected bets take nothing
    expect(game.betError(25)).toBeNull();
    expect(game.betError(1000)).toBeNull();
  });

  it('a bet that was fine before can be rejected after the limits change', () => {
    const game = new BlackjackGame();
    expect(game.betError(500)).toBeNull();
    game.setTableLimits({ minBet: 5, maxBet: 100 });
    expect(game.betError(500)).toBe('Maximum bet is 100');
  });

  it('never changes mid-hand: applies once the hand is settled', () => {
    const game = rigged(['10', '6'], ['10', '7'], ['5']);
    game.startRound(10);
    game.setTableLimits({ minBet: 50, maxBet: 200 });
    expect(game.rules.minBet).toBe(10); // still the old limits during the hand
    expect(game.pendingTableLimits).toEqual({ minBet: 50, maxBet: 200 });
    game.hit(); // 21, hand finishes
    expect(game.phase).toBe('roundOver');
    expect(game.rules.minBet).toBe(50);
    expect(game.rules.maxBet).toBe(200);
    expect(game.pendingTableLimits).toBeNull();
    expect(game.betError(10)).toBe('Minimum bet is 50');
  });

  it('the maximum can be No limit (Infinity): any bet your bankroll covers', () => {
    const game = new BlackjackGame({ bankroll: 10_000_000 });
    game.setTableLimits({ minBet: 10, maxBet: Infinity });
    expect(game.rules.maxBet).toBe(Infinity);
    expect(game.betError(5_000_000)).toBeNull();
    expect(game.betsError([1_000_000, 2_000_000, 3_000_000])).toBeNull();
    expect(game.betError(20_000_000)).toBe('Not enough chips');
  });

  it('refuses impossible limits', () => {
    const game = new BlackjackGame();
    expect(() => game.setTableLimits({ minBet: 100, maxBet: 100 })).toThrow();
    expect(() => game.setTableLimits({ minBet: 100, maxBet: NaN })).toThrow();
    expect(() => game.setTableLimits({ minBet: 0, maxBet: 100 })).toThrow();
    expect(() => game.setTableLimits({ minBet: 2.5, maxBet: 100 })).toThrow();
    expect(game.rules.minBet).toBe(10);
  });
});

describe('buy-in', () => {
  it('adds chips and tracks the total bought in', () => {
    const game = new BlackjackGame({ bankroll: 0, totalBoughtIn: 0 });
    game.buyIn(500);
    expect(game.bankroll).toBe(500);
    expect(game.totalBoughtIn).toBe(500);
    game.buyIn(250);
    expect(game.bankroll).toBe(750);
    expect(game.totalBoughtIn).toBe(750);
    expect(game.sessionResult).toBe(0);
  });

  it('session result shows whether you are up or down', () => {
    const game = rigged(['10', '9'], ['10', '7'], [], { bankroll: 300 });
    expect(game.totalBoughtIn).toBe(300);
    game.startRound(100);
    expect(game.bankrollBeforeRound).toBe(300); // what the screen shows mid-hand
    game.stand(); // win 100
    expect(game.sessionResult).toBe(100);
    game.buyIn(200);
    expect(game.sessionResult).toBe(100); // buying in doesn't count as winning
  });

  it('is blocked during a hand, and allowed again once it is over', () => {
    const game = rigged(['10', '9'], ['A', '7']);
    game.startRound(10);
    expect(game.phase).toBe('insurance');
    expect(game.canBuyIn()).toBe(false);
    expect(() => game.buyIn(100)).toThrow(/between hands/);
    game.resolveInsurance(false);
    expect(game.phase).toBe('playerTurn');
    expect(() => game.buyIn(100)).toThrow(/between hands/);
    expect(game.bankroll).toBe(990); // unchanged by the blocked attempts
    expect(game.totalBoughtIn).toBe(1000);
    game.stand();
    expect(game.canBuyIn()).toBe(true);
    game.buyIn(100);
    expect(game.totalBoughtIn).toBe(1100);
  });

  it('rejects zero, negative or non-numeric amounts', () => {
    const game = new BlackjackGame();
    expect(() => game.buyIn(0)).toThrow();
    expect(() => game.buyIn(-5)).toThrow();
    expect(() => game.buyIn(Number.NaN)).toThrow();
    expect(game.bankroll).toBe(1000);
  });
});

describe('bankroll across several rounds', () => {
  it('stays correct through a win, loss, push, blackjack, double, split and insurance', () => {
    const deal = (p: string[], d: string[], extra: string[] = []) => [p[0], d[0], p[1], d[1], ...extra];
    const order = [
      ...deal(['10', '9'], ['10', '7']), // 1. stand, win          +10
      ...deal(['10', '6'], ['10', '7'], ['K']), // 2. hit, bust    -10
      ...deal(['10', '8'], ['9', '9']), // 3. stand, push            0
      ...deal(['A', 'K'], ['9', '7']), // 4. blackjack              +15
      ...deal(['5', '6'], ['10', '7'], ['10']), // 5. double, win  +20
      ...deal(['8', '8'], ['10', '8'], ['2', '10']), // 6. split: 10 vs 18 loses, 18 pushes   -10
      ...deal(['10', '9'], ['A', 'K']), // 7. insurance taken, dealer BJ           0
    ] as Parameters<typeof cards>;
    const game = new BlackjackGame({ shoe: Shoe.stacked(cards(...order)) });

    const results: number[] = [];
    game.startRound(10); game.stand(); results.push(game.lastRoundNet);
    game.startRound(10); game.hit(); results.push(game.lastRoundNet);
    game.startRound(10); game.stand(); results.push(game.lastRoundNet);
    game.startRound(10); results.push(game.lastRoundNet);
    game.startRound(10); game.double(); results.push(game.lastRoundNet);
    game.startRound(10); game.split(); game.stand(); game.stand(); results.push(game.lastRoundNet);
    game.startRound(10); game.resolveInsurance(true); results.push(game.lastRoundNet);

    expect(results).toEqual([10, -10, 0, 15, 20, -10, 0]);
    expect(game.roundNumber).toBe(7);
    expect(game.bankroll).toBe(1000 + 10 - 10 + 0 + 15 + 20 - 10 + 0);
  });
});
