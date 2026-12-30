// Looks back over the hands you have played: your decisions, their grades, your
// statistics and your most costly kinds of mistake.
import type { StyleId } from '../bots/styles';
import { COACH_VERSION, gradeDecision, type Grade, type Verdict } from '../coach/grade';
import type { Types } from '../coach/playerTypes';
import type { LeakId } from '../content/leaks';
import { applyAction, type Action, type HandState } from '../engine/hand';
import { viewToAct, type PlayerView } from '../engine/view';
import { readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../../storage';
import { BIG_BLIND, dealHand, savedActions, STACK, YOU, type SavedHand } from './table';

export const typesOf = (bots: readonly StyleId[]): Types => [null, ...bots];

/** The hand before each action, and once more at the end. */
export function statesOf(saved: SavedHand): HandState[] {
  const states = [dealHand(saved.button, saved.seed)];
  for (const action of savedActions(saved)) states.push(applyAction(states.at(-1)!, action));
  return states;
}

export interface Decision {
  /** Its place among all the actions of the hand. */
  index: number;
  view: PlayerView;
  action: Action;
  /** You asked for a hint first, so it says nothing about your own play. */
  hinted: boolean;
}

export function decisionsOf(saved: SavedHand): Decision[] {
  const actions = savedActions(saved);
  return statesOf(saved).flatMap((state, index) =>
    state.toAct === YOU
      ? [{ index, view: viewToAct(state), action: actions[index], hinted: saved.hinted?.includes(index) ?? false }]
      : [],
  );
}

export const gradeHand = (saved: SavedHand): (Decision & { grade: Grade })[] =>
  decisionsOf(saved).map((d) => ({ ...d, grade: gradeDecision(d.view, d.action, typesOf(saved.bots)) }));

/** What you won or lost, in big blinds. */
export const netOf = (final: HandState) => (final.players[YOU].stack - STACK) / BIG_BLIND;

/** A reminder that the result and the decision are different things, when they disagree. */
export function luckNote(net: number, verdicts: Verdict[]): string | null {
  if (verdicts.length === 0) return null;
  const mistakes = verdicts.some((v) => v === 'mistake' || v === 'blunder');
  if (net < -1 && !mistakes) return 'You lost this one, but your decisions were fine. Good decisions still lose sometimes.';
  if (net > 0 && mistakes) return 'You won, but the mistake still counts: the same play loses money in the long run.';
  return null;
}

// ---- Grades worked out so far, kept so that each hand is only graded once ----

/** Everything the statistics need from one hand. */
export interface HandSummary {
  at: number;
  decisions: { verdict: Verdict; leak: LeakId | null; cost: number; hinted: boolean }[];
  vpip: boolean;
  pfr: boolean;
  /** Whether you could have 3-bet, and whether you did. */
  couldThreeBet: boolean;
  threeBet: boolean;
  net: number;
}

export function summarise(saved: SavedHand): HandSummary {
  const graded = gradeHand(saved);
  const before = graded.filter((d) => d.view.street === 'preflop');
  const facingOne = before.filter(
    (d) =>
      d.view.log.filter((e) => e.action.type === 'raise').length === 1 &&
      !d.view.log.some((e) => e.seat === YOU && e.action.type === 'raise'),
  );
  return {
    at: saved.at,
    decisions: graded.map(({ grade: { verdict, leak, cost }, hinted }) => ({
      verdict,
      leak,
      cost: Math.round(cost * 100) / 100,
      hinted,
    })),
    vpip: before.some((d) => d.action.type === 'call' || d.action.type === 'raise'),
    pfr: before.some((d) => d.action.type === 'raise'),
    couldThreeBet: facingOne.some((d) => d.view.legal.raise !== null),
    threeBet: facingOne.some((d) => d.action.type === 'raise'),
    net: netOf(statesOf(saved).at(-1)!),
  };
}

const KEY = 'poker-trainer-grades';

export function loadSummaries(storage: ReadStorage | undefined): Map<number, HandSummary> {
  const saved = readJsonObject(KEY, storage);
  const usable = saved?.version === COACH_VERSION && Array.isArray(saved.hands) ? (saved.hands as HandSummary[]) : [];
  return new Map(usable.filter((h) => typeof h?.at === 'number' && Array.isArray(h.decisions)).map((h) => [h.at, h]));
}

/** Only keeps hands that are still saved, so it can't grow for ever. */
export function saveSummaries(summaries: Map<number, HandSummary>, hands: SavedHand[], storage: WriteStorage | undefined): void {
  writeJson(KEY, { version: COACH_VERSION, hands: hands.flatMap((h) => summaries.get(h.at) ?? []) }, storage);
}

// ---- Statistics ----

export interface TableStats {
  hands: number;
  vpip: number;
  pfr: number;
  /** Null until you have had a chance to 3-bet. */
  threeBet: number | null;
  /** Estimated big blinds lost to mistakes per 100 hands. */
  lostPer100: number;
}

export function statsOf(hands: HandSummary[]): TableStats {
  const share = (test: (h: HandSummary) => boolean, of = hands) => of.filter(test).length / of.length;
  const chances = hands.filter((h) => h.couldThreeBet);
  const lost = hands.flatMap((h) => h.decisions).reduce((sum, d) => sum + (d.hinted ? 0 : d.cost), 0);
  return {
    hands: hands.length,
    vpip: share((h) => h.vpip),
    pfr: share((h) => h.pfr),
    threeBet: chances.length ? share((h) => h.threeBet, chances) : null,
    lostPer100: (100 * lost) / hands.length,
  };
}

/** Statistics for each run of 100 hands, latest first. The oldest run may be shorter. */
export function statsOverTime(hands: HandSummary[], size = 100): TableStats[] {
  const latestFirst = [...hands].reverse();
  return Array.from({ length: Math.ceil(hands.length / size) }, (_, i) => statsOf(latestFirst.slice(i * size, (i + 1) * size)));
}

export interface Leak {
  id: LeakId;
  times: number;
  cost: number;
  /** The hand where it cost the most. */
  worstHand: number;
}

/** Your kinds of mistake, the most costly first. OK decisions count too, as small leaks add up. */
export function leaksOf(hands: HandSummary[]): Leak[] {
  const leaks = new Map<LeakId, Leak & { worst: number }>();
  for (const { at, decisions } of hands) {
    for (const { leak, cost, hinted } of decisions) {
      if (!leak || hinted) continue;
      const old = leaks.get(leak) ?? { id: leak, times: 0, cost: 0, worstHand: at, worst: 0 };
      const worse = cost > old.worst;
      leaks.set(leak, {
        id: leak,
        times: old.times + 1,
        cost: old.cost + cost,
        worstHand: worse ? at : old.worstHand,
        worst: Math.max(cost, old.worst),
      });
    }
  }
  return [...leaks.values()]
    .sort((a, b) => b.cost - a.cost)
    .map(({ id, times, cost, worstHand }) => ({ id, times, cost, worstHand }));
}
