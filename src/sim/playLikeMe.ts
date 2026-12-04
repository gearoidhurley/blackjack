// "Play like me": turn your trainer mistakes into habits the simulator copies.
//
// The trainer saves each mistake by label, e.g. "Hit 12 vs 4 (should Stand)",
// and how many decisions you've made in total. How often you make that
// mistake *when the hand comes up* is:
//
//   times you made it ÷ times that hand came up for you
//
// We don't know the second number exactly, so we estimate it: total decisions
// × how often that hand comes up per decision (measured by the simulator).
import type { InsurancePlay, Play, TrainerScore } from '../engine';
import type { MistakeHabit } from './simulate';

const ACTIONS: Record<string, Play | InsurancePlay> = {
  Hit: 'hit',
  Stand: 'stand',
  Double: 'double',
  Split: 'split',
  Surrender: 'surrender',
  'Take insurance': 'insurance',
  'No insurance': 'no-insurance',
};

export interface ParsedMistake {
  situation: string;
  did: Play | InsurancePlay;
  should: Play | InsurancePlay;
  times: number;
  label: string;
}

const UP: Record<string, number> = {
  A: 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
};

/** Read a trainer mistake label, e.g. "Hit 12 vs 4 (should Stand)" or "Split 10,10 vs 6 (should Stand) · count". */
export function parseMistake(label: string, times: number): ParsedMistake | null {
  const names = Object.keys(ACTIONS).join('|');
  const m = new RegExp(`^(${names}) (.+) vs (A|10|[2-9]) \\(should (${names})\\)( · count)?$`).exec(label);
  if (!m) return null;
  const did = ACTIONS[m[1]];
  const should = ACTIONS[m[4]];
  const up = UP[m[3]];
  if (did === 'insurance' || did === 'no-insurance' || should === 'insurance' || should === 'no-insurance') {
    return { situation: 'insurance', did, should, times, label };
  }
  const hand = m[2];
  let situation: string | null = null;
  const pair = /^(A|10|[2-9]),\1$/.exec(hand);
  const soft = /^soft (\d+)$/.exec(hand);
  if (pair) situation = `pair ${UP[pair[1]]} v ${up}`;
  else if (soft) situation = `soft ${soft[1]} v ${up}`;
  else if (/^\d+$/.test(hand)) situation = `hard ${hand} v ${up}`;
  if (!situation) return null;
  return { situation, did, should, times, label };
}

/** Your mistakes from the trainer, ready to read. */
export function mistakesFrom(score: TrainerScore): ParsedMistake[] {
  return Object.entries(score.mistakes)
    .map(([label, n]) => parseMistake(label, n))
    .filter((m): m is ParsedMistake => m !== null);
}

/**
 * Imaginary right answers added for each hand, so one early slip doesn't
 * become "always": with little history the rate leans towards playing it
 * right, and real data takes over as it grows (1 of 1 → 20%, 20 of 100 → 19%).
 */
export const PRIOR_RIGHT_PLAYS = 4;

export const mistakeRate = (times: number, timesSeen: number) => Math.min(1, times / (timesSeen + PRIOR_RIGHT_PLAYS));

/**
 * Habits with rates. `situations` counts how often each situation + right
 * play came up in a simulation with `decisions` decisions (and
 * `insuranceDecisions` insurance questions).
 */
export function habitsFrom(
  score: TrainerScore,
  sample: {
    situations: Record<string, number>;
    decisions: number;
    insuranceDecisions: number;
  },
): (MistakeHabit & { label: string; times: number })[] {
  if (score.decisions === 0 || sample.decisions === 0) return [];
  const habits: (MistakeHabit & { label: string; times: number })[] = [];
  for (const m of mistakesFrom(score)) {
    let share: number;
    if (m.situation === 'insurance') share = sample.insuranceDecisions / sample.decisions;
    else share = (sample.situations[`${m.situation}|${m.should}`] ?? 0) / sample.decisions;
    // The hand never came up in the sample: it's too rare to matter, leave it out.
    if (share === 0) continue;
    // You can't have made a mistake more often than the hand came up.
    const timesSeen = Math.max(score.decisions * share, m.times);
    habits.push({
      situation: m.situation,
      did: m.did,
      should: m.should,
      rate: mistakeRate(m.times, timesSeen),
      label: m.label,
      times: m.times,
    });
  }
  // The same hand can be listed twice (e.g. with and without "· count"): add them up, capped at always.
  const merged = new Map<string, (typeof habits)[number]>();
  for (const h of habits) {
    const key = `${h.situation}|${h.should}|${h.did}`;
    const known = merged.get(key);
    if (known)
      merged.set(key, {
        ...known,
        rate: Math.min(1, known.rate + h.rate),
        times: known.times + h.times,
      });
    else merged.set(key, h);
  }
  return [...merged.values()].sort((a, b) => b.times - a.times);
}
