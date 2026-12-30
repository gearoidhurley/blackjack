import { describe, expect, it } from 'vitest';
import { MATHS_SPOTS, type MathsSpot } from '../../content/maths';
import { seededRng } from '../../engine/deck';
import { askMaths, CLOSE } from '../maths';

const ask = (id: string, seed = 1) => askMaths(MATHS_SPOTS.get(id) as MathsSpot, seededRng(seed));

describe('known answers', () => {
  it.each([
    ['outs:flush-flop', '9'],
    ['outs:open-ended-turn', '8'],
    ['outs:gutshot-flop', '4'],
    ['outs:flush-open-ended-flop', '15'],
    ['outs:set-flop', '7'],
    ['outs:set-turn', '10'],
    // From SPEC.md: a 9-out flush draw hits 35.0% by the river, 19.6% with one card to come.
    ['chance:9-flop', '35%'],
    ['chance:9-turn', '20%'],
    // From SPEC.md: calling a half-pot bet needs 25%.
    ['price:half', '25%'],
    ['price:pot', '33%'],
    // 9 outs once (20%) or twice (35%), against prices of 25% and 33%.
    ['call:flush-turn-half', 'Fold'],
    ['call:flush-flop-half', 'Call'],
    ['call:gutshot-turn-pot', 'Fold'],
    ['call:flush-open-ended-flop-double', 'Call'],
  ])('%s is %s', (id, answer) => expect(ask(id).fine).toEqual([answer]));

  it('accepts both when the price and the chance are about equal', () => {
    expect(ask('call:flush-flop-pot').fine).toEqual(['Fold', 'Call']); // 35.0% against 33.3%
  });
  it('offers the classic mistakes', () => {
    expect(ask('outs:flush-open-ended-flop').options).toContain('17');
    expect(ask('price:half').options).toContain('33%');
  });
  it('shows its working', () => {
    expect(ask('chance:9-flop').reason).toBe('Exactly 35.0%. The shortcut is outs × 4: 9 × 4 = 36%.');
    expect(ask('chance:15-flop').reason).toBe(
      'Exactly 54.1%. The shortcut is outs × 4: 15 × 4 = 60%, which runs 6 points high with this many outs.',
    );
    expect(ask('outs:flush-open-ended-flop').reason).toBe(
      '9 cards make a flush and 8 make a straight, but 2 of them do both. Count those once: 15 outs.',
    );
  });
});

it('every question is well formed and its answer follows from the numbers shown', () => {
  for (const [id, spot] of MATHS_SPOTS)
    for (let seed = 1; seed <= 5; seed++) {
      const q = ask(id, seed);
      expect(q.options, id).toHaveLength(spot.type === 'call' ? 2 : 4);
      expect(new Set(q.options).size, id).toBe(q.options.length);
      for (const answer of q.fine) expect(q.options, id).toContain(answer);
      expect(`${q.prompt} ${q.reason}`, id).not.toMatch(/undefined|NaN|null/);
      if (spot.type === 'call') {
        // Work the answer out again, only from what the player can read.
        const outs = Number(q.reason.match(/^(\d+) outs/)![1]);
        const miss = spot.street === 'flop' ? ((47 - outs) / 47) * ((46 - outs) / 46) : (46 - outs) / 46;
        const edge = 1 - miss - q.bet! / (q.pot! + q.bet!);
        expect(q.fine, id).toEqual(Math.abs(edge) < CLOSE ? ['Fold', 'Call'] : [edge > 0 ? 'Call' : 'Fold']);
      }
    }
});
