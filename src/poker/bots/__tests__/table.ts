import { seededRng } from '../../engine/deck';
import { applyAction, startHand, type HandState } from '../../engine/hand';
import { viewToAct } from '../../engine/view';
import { decide } from '../decide';
import type { StyleId } from '../styles';

/** Plays one hand to the end with a bot in every seat. */
export function playBotHand(styles: StyleId[], button: number, seed: number, check?: (state: HandState) => void): HandState {
  const rng = seededRng(seed * 7919);
  let state = startHand({ stacks: styles.map(() => 200), button, smallBlind: 1, bigBlind: 2, seed });
  for (let actions = 0; state.toAct !== null; actions++) {
    if (actions > 500) throw new Error(`Hand ${seed} is stuck`);
    state = applyAction(state, decide(viewToAct(state), styles[state.toAct], rng));
    check?.(state);
  }
  return state;
}

/** How a seat played, as poker players measure it. */
export interface Stats {
  hands: number;
  /** Put chips in by choice before the flop. */
  vpip: number;
  /** Raised before the flop. */
  pfr: number;
  /** After the flop: bets and raises, and calls. */
  raises: number;
  calls: number;
  /** After the flop: times facing a bet, and folds to one. */
  faced: number;
  folds: number;
  won: number;
}

export function measure(styles: StyleId[], hands: number, firstSeed: number): Record<string, Stats> {
  const stats: Record<string, Stats> = {};
  for (let n = 0; n < hands; n++) {
    const state = playBotHand(styles, n % styles.length, firstSeed + n);
    styles.forEach((style, seat) => {
      const s = (stats[style] ??= { hands: 0, vpip: 0, pfr: 0, raises: 0, calls: 0, faced: 0, folds: 0, won: 0 });
      const own = state.log.filter((entry) => entry.seat === seat);
      const before = own.filter((entry) => entry.street === 'preflop').map((entry) => entry.action.type);
      const after = own.filter((entry) => entry.street !== 'preflop').map((entry) => entry.action.type);
      s.hands++;
      if (before.includes('raise') || before.includes('call')) s.vpip++;
      if (before.includes('raise')) s.pfr++;
      s.raises += after.filter((a) => a === 'raise').length;
      s.calls += after.filter((a) => a === 'call').length;
      s.folds += after.filter((a) => a === 'fold').length;
      own.forEach((entry) => {
        if (entry.street === 'preflop') return;
        const earlier = state.log.slice(0, state.log.indexOf(entry));
        if (earlier.some((e) => e.street === entry.street && e.action.type === 'raise')) s.faced++;
      });
      s.won += state.players[seat].stack - 200;
    });
  }
  return stats;
}
