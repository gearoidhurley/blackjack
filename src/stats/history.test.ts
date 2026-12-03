import { describe, expect, it } from 'vitest';
import { BlackjackGame, Shoe, type Action, type Decision } from '../engine';
import { cards } from '../engine/__tests__/helpers';
import { addToHistory, HISTORY_KEY, HISTORY_LIMIT, historyEntry, loadHistory, saveHistory, type HistoryEntry } from './history';

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

/** Play a round the way the screen does, noting each decision (at true count 0) and the hand it was made on. */
function playRound(game: BlackjackGame, bets: number | number[], actions: Action[]) {
  const decisions: Decision[] = [];
  const hands: number[] = [];
  game.startRound(bets);
  for (const action of actions) {
    const hand = game.activeHand!;
    decisions.push({
      cards: [...hand.cards],
      dealerUp: game.dealerUpCard!,
      action,
      canDouble: game.doubleAllowedByRules(),
      canSplit: game.splitAllowedByRules(),
      trueCount: 0,
    });
    hands.push(hand.id);
    if (action === 'hit') game.hit();
    else if (action === 'stand') game.stand();
    else if (action === 'double') game.double();
    else game.split();
  }
  return historyEntry(game, decisions, hands, 0, 1_700_000_000_000);
}

describe('hand history', () => {
  it('records the cards, dealer up-card, count, each decision and its verdict', () => {
    // 8,8 vs dealer 6 (hole 10). Split; hand 1: 8,3 hit (should double) to 13, stand;
    // hand 2: 8,10 stand. Dealer 6,10 draws 9 and busts.
    const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards('8', '6', '8', '10', '3', '2', '10', '9')) });
    const entry = playRound(game, 10, ['split', 'hit', 'stand', 'stand']);

    expect(entry.round).toBe(1);
    expect(entry.dealerUp.rank).toBe('6');
    expect(entry.dealerCards.map((c) => c.rank)).toEqual(['6', '10', '9']);
    expect(entry.trueCount).toBe(0);
    expect(entry.hands.map((h) => [h.spot, h.cards.map((c) => c.rank).join(','), h.bet, h.outcome])).toEqual([
      [0, '8,3,2', 10, 'win'],
      [0, '8,10', 10, 'win'],
    ]);
    expect(entry.decisions.map((d) => [d.hand, d.cards.map((c) => c.rank).join(','), d.action, d.verdict, d.correct])).toEqual([
      [0, '8,8', 'split', 'correct', 'split'],
      [0, '8,3', 'hit', 'mistake', 'double'],
      [0, '8,3,2', 'stand', 'correct', 'stand'],
      [1, '8,10', 'stand', 'correct', 'stand'],
    ]);
    expect(entry.net).toBe(20);
  });

  it('several spots: each decision points at the right spot’s hand', () => {
    // Spot 1: 10,6; spot 2: 9,2. Dealer 10,7. Spot 1 hits (draws 5: 21); spot 2 doubles (draws 10: 21).
    const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards('10', '9', '10', '6', '2', '7', '5', '10')) });
    const entry = playRound(game, [10, 20], ['hit', 'double']);
    expect(entry.hands.map((h) => [h.spot, h.bet, h.doubled])).toEqual([
      [0, 10, false],
      [1, 40, true],
    ]);
    expect(entry.decisions.map((d) => d.hand)).toEqual([0, 1]);
    // 16 vs 10 at true count 0: the count play is to stand (from 0 up), so the hit is a mistake.
    expect(entry.decisions[0]).toMatchObject({ action: 'hit', verdict: 'mistake', correct: 'stand' });
    // 11 vs 10: double.
    expect(entry.decisions[1]).toMatchObject({ action: 'double', verdict: 'correct', correct: 'double' });
  });

  it('keeps the last 50 rounds, newest first', () => {
    let history: HistoryEntry[] = [];
    const sample = (round: number) => ({ ...base, round });
    for (let round = 1; round <= 60; round++) history = addToHistory(history, sample(round));
    expect(history).toHaveLength(HISTORY_LIMIT);
    expect(history[0].round).toBe(60);
    expect(history.at(-1)!.round).toBe(11);
  });

  it('numbers hands on from the newest saved one, even after a reload restarts the game’s own count', () => {
    const saved = [{ ...base, round: 41 }];
    expect(addToHistory(saved, { ...base, round: 1 })[0].round).toBe(42);
  });

  it('survives a refresh, and leaves out anything damaged', () => {
    const storage = fakeStorage();
    saveHistory([base], storage);
    expect(loadHistory(storage)).toEqual([base]);

    const bad = fakeStorage({ [HISTORY_KEY]: JSON.stringify([base, { ...base, hands: [] }, { round: 'x' }, null]) });
    expect(loadHistory(bad)).toEqual([base]);
    expect(loadHistory(fakeStorage({ [HISTORY_KEY]: 'not json' }))).toEqual([]);
    expect(loadHistory(fakeStorage({ [HISTORY_KEY]: '{"a":1}' }))).toEqual([]);
    expect(loadHistory(fakeStorage())).toEqual([]);
  });
});

const base: HistoryEntry = {
  round: 1,
  at: 1_700_000_000_000,
  dealerUp: { rank: '6', suit: 'hearts' },
  dealerCards: [
    { rank: '6', suit: 'hearts' },
    { rank: '10', suit: 'clubs' },
  ],
  trueCount: 1.5,
  hands: [{ spot: 0, cards: [{ rank: '10', suit: 'spades' }, { rank: '9', suit: 'hearts' }], bet: 10, doubled: false, outcome: 'win', payout: 20 }],
  decisions: [
    { hand: 0, cards: [{ rank: '10', suit: 'spades' }, { rank: '9', suit: 'hearts' }], action: 'stand', correct: 'stand', verdict: 'correct', trueCount: 1.5 },
  ],
  net: 10,
};
