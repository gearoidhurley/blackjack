import { describe, expect, it } from 'vitest';
import { correctPlay, recommendedUnits, type Action, type Decision } from '../engine';
import { cards } from '../engine/__tests__/helpers';
import {
  DAILY_CHIPS,
  DAILY_HANDS,
  DAILY_KEY,
  DailyRun,
  dayKey,
  dayNumber,
  daysInARow,
  daySeed,
  loadDaily,
  saveDaily,
  shareText,
} from './daily';
import { HEAT_KEY, HeatNight, judgeHand, loadHeat, MAX_SIT_OUTS, NIGHT_HANDS, nightFrom, stageAt, type HandFacts } from './heat';
import { decisionFor, MODE_TABLE, type TableRun } from './tableRun';

function fakeStorage(start: Record<string, string> = {}) {
  const data = { ...start };
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
}

/** Play one hand: a bet, then the right play each time (by the count, or basic strategy only). */
function playHand(run: TableRun, bet: number, useCount = false) {
  const { game } = run;
  run.make({ bet: Math.min(bet, Math.floor(game.bankroll)) });
  while (game.phase === 'insurance' || game.phase === 'playerTurn') {
    const probe = decisionFor(game, game.phase === 'insurance' ? 'no-insurance' : 'hit');
    const { correct, basic } = correctPlay(game.rules, probe);
    let play: Action = useCount ? correct : basic;
    if ((play === 'double' || play === 'split') && game.shortfall > 0) play = 'hit';
    if (play === 'insurance' && !game.canTakeInsurance()) play = 'no-insurance';
    run.make({ play });
  }
}

describe('the daily challenge', () => {
  const playDay = (key: string) => {
    const run = new DailyRun(key);
    while (!run.done) playHand(run, 25);
    return run;
  };

  it('uses the date by your own clock, and numbers the days from the first challenge', () => {
    expect(dayKey(new Date(2026, 11, 21, 23, 59))).toBe('2026-12-21');
    expect(dayNumber('2026-12-21')).toBe(1);
    expect(dayNumber('2027-01-01')).toBe(12);
  });
  it('gives everyone the same shoe on the same day, and another one the next day', () => {
    expect(playDay('2026-12-21').result).toEqual(playDay('2026-12-21').result);
    expect(daySeed('2026-12-21')).not.toBe(daySeed('2026-12-22'));
  });
  it('is over after 20 hands, and the score is the chips won or lost', () => {
    const run = playDay('2026-12-21');
    expect(run.hands).toHaveLength(DAILY_HANDS);
    expect(run.hands.reduce((a, b) => a + b, 0)).toBeCloseTo(run.game.bankroll - DAILY_CHIPS);
  });
  it('ends early when you run out of chips', () => {
    let early = 0;
    for (let d = 1; d <= 28; d++) {
      const run = new DailyRun(`2027-02-${String(d).padStart(2, '0')}`);
      while (!run.done) playHand(run, 500);
      expect(run.game.bankroll >= 10 || run.done).toBe(true);
      if (run.hands.length < DAILY_HANDS) early++;
    }
    expect(early).toBeGreaterThan(0);
  });
  it('comes back to the same card after a reload, even in the middle of a hand', () => {
    const run = new DailyRun('2026-12-23');
    for (let i = 0; i < 4; i++) playHand(run, 40);
    run.make({ bet: 100 });
    const again = new DailyRun('2026-12-23').replay(JSON.parse(JSON.stringify(run.moves)));
    expect(again.game.phase).toBe(run.game.phase);
    expect(again.game.bankroll).toBe(run.game.bankroll);
    expect(again.game.dealerCards).toEqual(run.game.dealerCards);
    expect(again.game.playerHands.map((h) => h.cards)).toEqual(run.game.playerHands.map((h) => h.cards));
    expect(again.hands).toEqual(run.hands);
  });
  it('a damaged save stops at the damage instead of crashing', () => {
    const run = new DailyRun('2026-12-23').replay([{ bet: 5_000_000 }, { bet: 10 }]);
    expect(run.moves).toEqual([]);
    expect(new DailyRun('2026-12-23').replay('nonsense').moves).toEqual([]);
    expect(new DailyRun('2026-12-23').replay([null]).moves).toEqual([]);
  });
  it('makes text to paste: the score and squares, no cards', () => {
    const hands = [...Array(12).fill(10), ...Array(7).fill(-10), 0];
    expect(shareText('2026-12-22', { net: 50, hands }, 'https://x.test/#daily')).toBe(
      `Blackjack daily #2: +50 chips\n${'🟩'.repeat(10)}\n${'🟩'.repeat(2)}${'🟥'.repeat(7)}⬜\nhttps://x.test/#daily`,
    );
    expect(shareText('2026-12-22', { net: -1000, hands: [-500, -500] }, 'x')).toContain(
      '−1,000 chips (out of chips after 2 hands)',
    );
  });
  it('counts days in a row, and saves safely', () => {
    const r = { net: 0, hands: [0] };
    const results = { '2026-12-30': r, '2026-12-31': r, '2027-01-01': r };
    expect(daysInARow(results, '2027-01-01')).toBe(3);
    expect(daysInARow(results, '2027-01-02')).toBe(3); // today not played yet
    expect(daysInARow(results, '2027-01-03')).toBe(0);
    const storage = fakeStorage();
    saveDaily({ current: null, results }, storage);
    expect(loadDaily(storage).results).toEqual(results);
    expect(loadDaily(fakeStorage({ [DAILY_KEY]: '{"results":{"x":1,"2026-12-30":{"net":"a"}},"current":5}' }))).toEqual({
      current: null,
      results: {},
    });
  });
});

describe('heat: what the casino notices', () => {
  const facts = (f: Partial<HandFacts>): HandFacts => ({
    hand: 5,
    bet: 10,
    lastBet: 10,
    lowestBet: 10,
    trueCount: 0,
    decisions: [],
    net: 0,
    profitBefore: 0,
    profitAfter: 0,
    pastRaises: 0,
    insuresOften: false,
    ...f,
  });
  const heatOf = (f: Partial<HandFacts>) => judgeHand(MODE_TABLE, facts(f)).notes.reduce((h, n) => h + n.heat, 0);
  const decision = (player: Decision['cards'], up: Decision['dealerUp'], action: Action, trueCount: number): Decision => ({
    cards: player,
    dealerUp: up,
    action,
    canDouble: true,
    canSplit: player[0].rank === player[1].rank,
    runningCount: 0,
    decksRemaining: 3,
    trueCount,
  });

  it('steady bets cool things down', () => {
    expect(heatOf({})).toBeLessThan(0);
    expect(heatOf({ trueCount: 5 })).toBeLessThan(0);
  });
  it('a jump in your bet at a good count heats up, more for a bigger jump', () => {
    const small = heatOf({ bet: 20, trueCount: 2 });
    const big = heatOf({ bet: 80, trueCount: 4 });
    expect(small).toBeGreaterThan(5);
    expect(big).toBeGreaterThan(small * 2);
    // A pattern is worse than a one-off.
    expect(heatOf({ bet: 20, trueCount: 2, pastRaises: 3 })).toBeGreaterThan(small);
  });
  it('the same jump at a poor count is cover, and costs you', () => {
    const { notes, cost } = judgeHand(MODE_TABLE, facts({ bet: 80, trueCount: -2 }));
    expect(notes[0].heat).toBeLessThan(0);
    expect(notes[0].cover).toBe(true);
    expect(cost).toBeCloseTo(70 * 0.015);
  });
  it('dropping your bet when the count goes gives you away too', () => {
    expect(heatOf({ lastBet: 80, bet: 10, trueCount: 0, pastRaises: 1 })).toBeGreaterThan(5);
    // Just betting less, without ever having raised with the count, means nothing.
    expect(heatOf({ lastBet: 25, bet: 10, trueCount: 0 })).toBeLessThan(0);
  });
  it('insurance only at the right count is a sign; taken often, it isn’t', () => {
    const [ten, six, ace] = cards('K', '6', 'A');
    const take = (trueCount: number) => [decision([ten, six], ace, 'insurance', trueCount)];
    expect(heatOf({ decisions: take(4) })).toBeGreaterThan(4);
    expect(heatOf({ decisions: take(4), insuresOften: true })).toBeLessThan(3);
    const early = judgeHand(MODE_TABLE, facts({ decisions: take(0) }));
    expect(early.notes[0].cover).toBe(true);
    expect(early.cost).toBeGreaterThan(0);
  });
  it('splitting tens stands out; a wrong play is cover and costs its value', () => {
    const [k, k2, six, five] = cards('K', 'K', '6', '5');
    expect(heatOf({ decisions: [decision([k, k2], six, 'split', 6)] })).toBeGreaterThanOrEqual(15);
    const wrong = judgeHand(MODE_TABLE, facts({ bet: 100, decisions: [decision([k, k2], five, 'hit', 0)] }));
    expect(wrong.notes[0].cover).toBe(true);
    expect(wrong.cost).toBeGreaterThan(50); // hitting 20 loses more than half the bet
  });
  it('winning a lot gets noticed', () => {
    expect(heatOf({ net: 500, profitBefore: 300, profitAfter: 800 })).toBeGreaterThan(8);
  });
  it('has the stages in order', () => {
    expect([0, 24, 25, 50, 75, 99, 100].map((h) => stageAt(h).id)).toEqual([
      'cool',
      'cool',
      'warm',
      'hot',
      'boiling',
      'boiling',
      'out',
    ]);
  });
});

describe('heat: a whole night', () => {
  const nights = 60;
  const play = (seed: number, betFor: (night: HeatNight) => number, count = true) => {
    const night = new HeatNight(seed);
    while (!night.end) playHand(night, betFor(night), count);
    return night;
  };
  const caught = (list: HeatNight[]) => list.filter((n) => n.end === 'backed-off').length;

  it('flat betting never gets you thrown out', () => {
    const list = Array.from({ length: nights }, (_, i) => play(i + 1, () => 15, false));
    expect(caught(list)).toBe(0);
  });
  it('textbook counting with no cover often does (about half of nights); moving your bets gently rarely does', () => {
    const textbook = Array.from({ length: nights }, (_, i) => play(i + 1, (n) => 10 * recommendedUnits(n.game.trueCount, 8)));
    const gentle = Array.from({ length: nights }, (_, i) =>
      play(i + 1, (n) => {
        const last = n.lastBet || 25;
        const wanted = n.game.trueCount >= 2 ? 60 : 25;
        return wanted > last ? Math.min(wanted, Math.floor(last * 1.4)) : Math.max(wanted, Math.ceil(last * 0.7));
      }),
    );
    expect(caught(textbook)).toBeGreaterThan(nights * 0.35);
    expect(caught(gentle)).toBeLessThan(nights * 0.1);
  });
  it('shuffles early while you’re hot', () => {
    const night = new HeatNight(1);
    playHand(night, 10);
    expect(night.game.shoe.cutCardPosition).toBe(234); // three quarters of six decks
    night.view = { heat: 60, hands: 1 };
    playHand(night, 10);
    expect(night.game.shoe.cutCardPosition).toBe(156); // half
  });
  it('sitting out cools you, shows you cards and keeps your chips, three times in a row at most', () => {
    const night = new HeatNight(9);
    playHand(night, 10);
    const [chips, dealt] = [night.game.bankroll, night.game.shoe.cardsDealt];
    for (let i = 0; i < 6; i++) night.sitOut();
    expect(night.satOutTotal).toBe(MAX_SIT_OUTS);
    expect(night.game.bankroll).toBe(chips);
    expect(night.game.shoe.cardsDealt).toBe(dealt + 6 * MAX_SIT_OUTS);
  });
  it('comes back exactly as it was after a reload', () => {
    const night = new HeatNight(12);
    for (let i = 0; i < 30 && !night.end; i++) {
      playHand(night, 10 * recommendedUnits(night.game.trueCount, 8), true);
      if (i % 5 === 0) night.sitOut();
    }
    const again = nightFrom(JSON.parse(JSON.stringify({ seed: 12, moves: night.moves, walked: false })));
    expect(again.view).toEqual(night.view);
    expect(again.notes).toEqual(night.notes);
    expect(again.coverCost).toBeCloseTo(night.coverCost);
    expect(again.game.bankroll).toBe(night.game.bankroll);
    expect(again.game.trueCount).toBe(night.game.trueCount);
  });
  it('closes after a full night, and loads damaged saves safely', () => {
    const night = play(1, () => 10, false);
    expect(night.end).toBe('closing');
    expect(night.view.hands).toBe(NIGHT_HANDS);
    expect(loadHeat(fakeStorage({ [HEAT_KEY]: '{"night":{"seed":"x"},"nights":-2,"best":"lots"}' }))).toEqual({
      night: null,
      nights: 0,
      backedOff: 0,
      best: null,
    });
  });
});
