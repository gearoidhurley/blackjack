// The big moments at the table: when to turn the hole card slowly, and how
// win streaks warm the lights. Plain logic, so it has its own tests.
import type { Card, Outcome } from '../engine';

/** The slow turn of the dealer's hole card. */
export const SLOW_FLIP_MS = 1000;
/** Blackjack celebration on screen. */
export const CELEBRATE_MS = 2600;

/** A bet this many times the table minimum counts as big. */
export const BIG_BET = 10;

/**
 * Turn the hole card slowly? Only for a big bet (everything riding on the
 * round, doubles and splits included), and only if at least one of your hands
 * still depends on what's under there. Never with fast or reduced animations.
 */
export function slowReveal(s: {
  normalSpeed: boolean;
  up: Card | undefined;
  bet: number;
  minBet: number;
  outcomes: readonly (Outcome | null)[];
}): boolean {
  if (!s.normalSpeed || !s.up) return false;
  const live = s.outcomes.some((o) => o === 'win' || o === 'lose' || o === 'push');
  return live && s.bet >= s.minBet * BIG_BET;
}

/** The streak after a round: wins count up from 1, losses count down from −1, a break-even round changes nothing. */
export function nextStreak(streak: number, net: number): number {
  if (net === 0) return streak;
  if (net > 0) return streak > 0 ? streak + 1 : 1;
  return streak < 0 ? streak - 1 : -1;
}

/** How warm the lights are, 0 to 1: they start to glow at two wins in a row and are full at six. */
export const warmth = (streak: number): number => Math.max(0, Math.min(1, (streak - 1) / 5));
