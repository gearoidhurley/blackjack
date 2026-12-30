import { expect, it } from 'vitest';
import { seededRng } from '../../engine/deck';
import { applyAction } from '../../engine/hand';
import { viewToAct } from '../../engine/view';
import { decide } from '../../bots/decide';
import { newProgress, exportText, importText } from '../progress';
import {
  decisionsOf,
  gradeHand,
  leaksOf,
  loadSummaries,
  luckNote,
  saveSummaries,
  statsOf,
  statsOverTime,
  summarise,
  type HandSummary,
} from '../review';
import { botAction, dealHand, toSaved, YOU, type SavedHand } from '../table';

function play(hands: number): SavedHand[] {
  const rng = seededRng(8);
  return Array.from({ length: hands }, (_, n) => {
    let state = dealHand(n % 6, 500 + n);
    while (state.toAct !== null)
      state = applyAction(state, state.toAct === YOU ? decide(viewToAct(state), 'station', rng) : botAction(state, rng));
    return toSaved(state, n + 1);
  });
}
const hand = (at: number, more: Partial<HandSummary>): HandSummary => ({
  at,
  decisions: [],
  vpip: false,
  pfr: false,
  couldThreeBet: false,
  threeBet: false,
  net: 0,
  ...more,
});

it('finds every decision you made, and only yours', () => {
  for (const saved of play(40)) {
    const yours = saved.actions.split(' ').length;
    const decisions = decisionsOf(saved);
    expect(decisions.length).toBeLessThanOrEqual(yours);
    for (const { view } of decisions) expect(view.seat).toBe(YOU);
    expect(gradeHand(saved)).toHaveLength(decisions.length);
  }
});

it('grades the same hand the same way every time', () => {
  for (const saved of play(15)) expect(summarise(saved)).toEqual(summarise(saved));
});

it('works out the statistics', () => {
  const costly = { verdict: 'mistake', leak: 'call-loose', cost: 4, hinted: false } as const;
  const hands = [
    hand(1, { vpip: true, pfr: true }),
    hand(2, { vpip: true, couldThreeBet: true, decisions: [costly] }),
    hand(3, { vpip: true, pfr: true, couldThreeBet: true, threeBet: true }),
    hand(4, { decisions: [{ ...costly, hinted: true }] }), // hints don't count
  ];
  expect(statsOf(hands)).toEqual({ hands: 4, vpip: 0.75, pfr: 0.5, threeBet: 0.5, lostPer100: 100 });
  expect(statsOverTime(hands, 3).map((s) => s.hands)).toEqual([3, 1]);
  expect(statsOf([hands[0]]).threeBet).toBeNull();
});

it('puts the most costly kind of mistake first and links its worst hand', () => {
  const mistake = (leak: 'call-loose' | 'open-loose', cost: number) =>
    ({ verdict: 'mistake', leak, cost, hinted: false }) as const;
  const leaks = leaksOf([
    hand(1, { decisions: [mistake('open-loose', 1), mistake('call-loose', 2)] }),
    hand(2, { decisions: [mistake('call-loose', 9)] }),
    hand(3, { decisions: [mistake('call-loose', 3)] }),
  ]);
  expect(leaks).toEqual([
    { id: 'call-loose', times: 3, cost: 14, worstHand: 2 },
    { id: 'open-loose', times: 1, cost: 1, worstHand: 1 },
  ]);
});

it('says so when a good decision loses, or a bad one wins', () => {
  expect(luckNote(-20, ['good', 'ok'])).toContain('your decisions were fine');
  expect(luckNote(20, ['good', 'mistake'])).toContain('still counts');
  expect(luckNote(20, ['good'])).toBeNull();
  expect(luckNote(-20, ['blunder'])).toBeNull();
  expect(luckNote(-20, [])).toBeNull();
});

it('keeps grades and exports hands', () => {
  const hands = play(5);
  const saved = new Map<string, string>();
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  };
  const summaries = new Map(hands.map((h) => [h.at, summarise(h)]));
  saveSummaries(summaries, hands.slice(1), storage);
  expect([...loadSummaries(storage).keys()]).toEqual([2, 3, 4, 5]);
  expect(importText(exportText(newProgress(), hands))!.hands).toEqual(hands);
});
