import { describe, expect, it } from 'vitest';
import { CONCEPT_SPOTS, TYPE_STATS } from '../../content/concepts';
import { decide } from '../../bots/decide';
import { parseCards } from '../../engine/cards';
import { seededRng } from '../../engine/deck';
import { applyAction } from '../../engine/hand';
import { viewToAct } from '../../engine/view';
import { BOTS, dealHand } from '../../training/table';
import { askConcept, drawShare, flopKind } from '../concepts';

const ask = (id: string, seed = 1) => askConcept(CONCEPT_SPOTS.get(id)!, seededRng(seed));
const SEEDS = [1, 2, 3, 4, 5, 6];

describe('known answers', () => {
  it.each([
    // A bluff of B into P must work B / (P + B) of the time.
    ['folds:half', '33%'],
    ['folds:pot', '50%'],
    ['folds:double', '67%'],
    ['thin:12-6', 'Bet'],
    ['thin:7-11', 'Check'],
    ['combos:pair-0', '6'],
    ['combos:pair-1', '3'],
    ['combos:pair-2', '1'],
    ['combos:any-0', '16'],
    ['combos:any-1', '12'],
    ['combos:suited-0', '4'],
    ['combos:suited-1', '3'],
    ['stats:nit-1', 'Nit'],
    ['stats:station-1', 'Calling station'],
    // 9 outs with one card is 20%. Half-pot all-in, called: 0.196 × 2 − 0.5 = −0.11 of the pot.
    ['semi:flush-half-10', 'Check, Bet'], // 0.1 − 0.9 × 0.11 = 0.00
    ['semi:flush-half-40', 'Bet'],
    // 4 outs, pot-sized: called is 0.087 × 3 − 1 = −0.74. 0.25 − 0.75 × 0.74 is below 0.
    ['semi:gutshot-pot-25', 'Check'],
  ])('%s is %s', (id, answer) => {
    for (const seed of SEEDS) expect(ask(id, seed).fine.join(', '), `seed ${seed}`).toBe(answer);
  });
  it('two seen cards of one rank leave 8 ways, and one of each leave 9', () => {
    const answers = new Set(Array.from({ length: 60 }, (_, seed) => ask('combos:any-2', seed).fine[0]));
    expect([...answers].sort()).toEqual(['8', '9']);
  });
  it('even callers are a coin toss', () => expect(ask('thin:8-8').fine).toEqual(['Check', 'Bet']));
  it('a size is worth its price times how often it is called', () => {
    for (const seed of SEEDS) {
      const small = ask('size:90-20', seed);
      expect(small.fine).toEqual([small.options[0]]); // 0.30 against 0.20
      const big = ask('size:60-40', seed);
      expect(big.fine).toEqual([big.options[1]]); // 0.20 against 0.40
    }
  });
});

describe('flops', () => {
  it.each([
    ['Ks 7h 2c', 'dry'],
    ['Kh 7h 2c', 'two-suits'],
    ['9s 8h 7c', 'connected'],
    ['9h 8h 7c', 'connected-two-suits'],
    ['Kh 7h 2h', 'one-suit'],
    ['Ks Kh 4c', 'paired'],
    ['As 7h 2c', null],
  ])('%s is %s', (flop, kind) => expect(flopKind(parseCards(flop))).toBe(kind));
  it('counts flush draws', () => {
    // On a dry flop with two hearts, a flush draw is two of the 11 other hearts: 55 of 1,176 hands.
    expect(drawShare(parseCards('Kh 7h 2c'))).toBeCloseTo(55 / 1176, 5);
    // On three hearts it is exactly one heart (10 × 39), or none of them for a made flush.
    expect(drawShare(parseCards('Kh 7h 2h'))).toBeCloseTo((10 * 39) / 1176, 5);
  });
});

it('every question is well formed and its answer follows from the numbers shown', () => {
  for (const [id, spot] of CONCEPT_SPOTS)
    for (const seed of SEEDS) {
      const q = ask(id, seed);
      expect(new Set(q.options).size, id).toBe(q.options.length);
      expect(q.options.length, id).toBeGreaterThanOrEqual(2);
      expect(q.fine.length, id).toBeGreaterThan(0);
      for (const answer of q.fine) expect(q.options, id).toContain(answer);
      expect(`${q.prompt} ${q.reason}`, id).not.toMatch(/undefined|NaN|null/);
      const cards = [...q.hole, ...q.board];
      expect(new Set(cards).size, id).toBe(cards.length);
      if (spot.type === 'count') {
        // Work it out again, only from what the player can read.
        const [, win, all] = q.reason.match(/That wins (\d+) out of (\d+)/)!.map(Number);
        const edge = win / all - q.bet! / (q.pot! + q.bet!);
        expect(q.fine, id).toEqual([edge > 0 ? 'Call' : 'Fold']);
      }
      if (spot.type === 'semi') {
        const [, pot, bet] = q.prompt.match(/pot is (\d+).*all-in for (\d+)/)!.map(Number);
        const outs = Number(q.reason.match(/hit (\d+) outs/)![1]);
        const folds = spot.folds / 100;
        const value = folds * pot + (1 - folds) * ((outs / 46) * (pot + 2 * bet) - bet);
        expect(q.fine, id).toEqual(Math.abs(value) < 0.04 * pot ? ['Check', 'Bet'] : [value > 0 ? 'Bet' : 'Check']);
      }
    }
});

it('the player types really play the way the stats say', () => {
  const counts = BOTS.map(() => ({ plays: 0, raises: 0 }));
  const hands = 4_000;
  for (let h = 0; h < hands; h++) {
    const rng = seededRng(h + 9);
    let state = dealHand(h % 6, 9_000_000 + h);
    const [plays, raises] = [new Set<number>(), new Set<number>()];
    while (state.toAct !== null && state.street === 'preflop') {
      const seat = state.toAct;
      const action = decide(viewToAct(state), seat === 0 ? 'regular' : BOTS[seat - 1].style, rng);
      if (action.type === 'raise') raises.add(seat);
      if (action.type === 'raise' || action.type === 'call') plays.add(seat);
      state = applyAction(state, action);
    }
    counts.forEach((count, i) => {
      if (plays.has(i + 1)) count.plays++;
      if (raises.has(i + 1)) count.raises++;
    });
  }
  counts.forEach(({ plays, raises }, i) => {
    const { vpip, pfr } = TYPE_STATS[BOTS[i].style];
    expect(Math.abs(plays / hands - vpip), BOTS[i].style).toBeLessThan(0.03);
    expect(Math.abs(raises / hands - pfr), BOTS[i].style).toBeLessThan(0.03);
  });
});
