import { expect, it } from 'vitest';
import { decide } from '../../bots/decide';
import { seededRng } from '../../engine/deck';
import { applyAction, type Action, type HandState } from '../../engine/hand';
import { viewToAct } from '../../engine/view';
import { advise, gradeDecision } from '../grade';
import { playHands, SEATS, TYPES } from './play';

/**
 * The test that matters most: is the advice right? Each decision the coach calls
 * a mistake after the flop is played out both ways many times, with new cards to
 * come, and the coach's choice must win clearly more.
 */
it('its advice wins more chips than the mistakes it points out', () => {
  const gains: number[] = [];
  const playOut = (state: HandState, action: Action, seed: number) => {
    const rng = seededRng(seed);
    const deck = state.deck.map((card) => [rng(), card]).sort((a, b) => a[0] - b[0]);
    let next = applyAction({ ...state, deck: deck.map(([, card]) => card) }, action);
    while (next.toAct !== null) next = applyAction(next, decide(viewToAct(next), SEATS[next.toAct], rng));
    return next.players[0].stack;
  };
  for (const hero of ['station', 'maniac'] as const) {
    playHands(700, hero, 1_000_000, (state, action) => {
      if (state.street === 'preflop') return;
      const view = viewToAct(state);
      const { verdict } = gradeDecision(view, action, TYPES);
      if (verdict !== 'mistake' && verdict !== 'blunder') return;
      const better = advise(view, TYPES).action;
      let gain = 0;
      for (let n = 0; n < 10; n++) gain += (playOut(state, better, n) - playOut(state, action, n)) / 2 / 10;
      gains.push(gain);
    });
  }
  const mean = gains.reduce((sum, gain) => sum + gain, 0) / gains.length;
  const error = Math.sqrt(gains.reduce((sum, gain) => sum + (gain - mean) ** 2, 0) / gains.length ** 2);
  expect(gains.length).toBeGreaterThan(150);
  expect(mean).toBeGreaterThan(3); // big blinds each
  expect(mean).toBeGreaterThan(3 * error); // far too much to be luck
}, 180_000);
