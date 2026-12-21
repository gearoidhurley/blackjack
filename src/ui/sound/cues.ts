// Which sounds (and vibrations) go with a move, and when. Plain logic: the
// animation schedule already says when each card arrives and when the
// dealer's card flips, so the sounds follow it.
import type { Outcome } from '../../engine';
import type { Schedule } from '../animation/schedule';

export type SoundName = 'deal' | 'flip' | 'chip' | 'win' | 'blackjack';

export interface Cue {
  sound: SoundName;
  /** Milliseconds after the move. */
  at: number;
}

/** What the finished round was, for the sound and vibration: the best thing that happened. */
export type RoundFeeling = 'blackjack' | 'win' | 'bust' | 'lose' | 'push';

export function feelingOf(outcomes: readonly (Outcome | null)[]): RoundFeeling | null {
  const known = outcomes.filter((o): o is Outcome => o !== null);
  if (known.length === 0) return null;
  if (known.includes('blackjack')) return 'blackjack';
  if (known.includes('win')) return 'win';
  if (known.every((o) => o === 'push')) return 'push';
  if (known.includes('bust')) return 'bust';
  return 'lose';
}

/** Two sounds of the same kind closer than this play as one (instant animations put every card at 0 ms). */
export const MIN_GAP_MS = 45;

/**
 * Sounds for one move: a card sound as each card starts moving from the shoe,
 * the flip of the dealer's card, and at the end a win or blackjack.
 */
export function cuesFor(schedule: Schedule, feeling: RoundFeeling | null): Cue[] {
  const cues: Cue[] = [];
  const dealt = Object.entries(schedule.delays)
    .filter(([id]) => !schedule.moved.includes(id))
    .map(([, at]) => at)
    .sort((a, b) => a - b);
  let last = -Infinity;
  for (const at of dealt) {
    if (at - last < MIN_GAP_MS) continue;
    cues.push({ sound: 'deal', at });
    last = at;
  }
  if (schedule.flipDelay !== null) cues.push({ sound: 'flip', at: schedule.flipDelay });
  if (feeling === 'blackjack' || feeling === 'win') {
    cues.push({ sound: feeling, at: schedule.totalMs });
    cues.push({ sound: 'chip', at: schedule.totalMs + 220 });
    // Blackjack: a shower of chips.
    if (feeling === 'blackjack') for (const at of [420, 560, 700, 900]) cues.push({ sound: 'chip', at: schedule.totalMs + at });
  }
  return cues.sort((a, b) => a.at - b.at);
}

/** Vibration patterns (on, off, on… in ms). Short and light: a tap for a win, a buzz for a bust. */
export const VIBRATION: Partial<Record<RoundFeeling, number[]>> = {
  blackjack: [40, 60, 40, 60, 90],
  win: [35],
  bust: [140],
};
