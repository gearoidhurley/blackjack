import { describe, expect, it } from 'vitest';
import { seededRng } from '../../engine/deck';
import { applyAction, legalActions, nextButton, startHand } from '../../engine/hand';
import { randomAction } from '../randomBot';

const HANDS = 10_000;
/** Far more actions than any real hand needs; reaching it means the hand is stuck. */
const STUCK = 1_000;

describe('10,000 random hands', () => {
  it('never create or lose a chip, and never get stuck', () => {
    const rng = seededRng(2026);
    const seen = { showdowns: 0, sidePots: 0, splitPots: 0, headsUp: 0, sixHanded: 0, folds: 0 };
    let stacks: number[] = [];
    let button = 0;

    for (let n = 0; n < HANDS; n++) {
      // Stacks carry over. When one player has everything, a new table of 2 to 6 sits down.
      if (stacks.filter((s) => s > 0).length < 2) {
        stacks = Array(2 + Math.floor(rng() * 5)).fill(200);
        button = 0;
      }
      const total = stacks.reduce((a, b) => a + b);
      let hand = startHand({ stacks, button, smallBlind: 1, bigBlind: 2, seed: n + 1 });

      let actions = 0;
      while (hand.toAct !== null) {
        if (++actions > STUCK) expect.fail(`Hand ${n} is stuck`);
        hand = applyAction(hand, randomAction(legalActions(hand), rng));
        const inPlay = hand.players.reduce((sum, p) => sum + p.stack + (hand.result ? 0 : p.totalBet), 0);
        if (inPlay !== total) expect.fail(`Hand ${n}: ${inPlay} chips instead of ${total}`);
        if (hand.players.some((p) => p.stack < 0 || !Number.isInteger(p.stack))) expect.fail(`Hand ${n}: bad stack`);
      }

      const result = hand.result ?? expect.fail(`Hand ${n} ended without a result`);
      const cards = [...hand.board, ...hand.players.flatMap((p) => p.hole)];
      expect(new Set(cards).size).toBe(cards.length);
      const playing = stacks.filter((s) => s > 0).length;
      if (playing === 2) seen.headsUp++;
      if (playing === 6) seen.sixHanded++;
      if (result.showdown) seen.showdowns++;
      else seen.folds++;
      if (result.pots.length > 1) seen.sidePots++;
      if (result.pots.some((pot) => pot.winners.length > 1)) seen.splitPots++;

      stacks = hand.players.map((p) => p.stack);
      expect(stacks.reduce((a, b) => a + b)).toBe(total);
      button = nextButton(stacks, button);
    }

    // The run only proves something if the awkward situations really came up.
    console.log('Simulation covered:', seen);
    for (const count of Object.values(seen)) expect(count).toBeGreaterThan(50);
  }, 120_000);
});
