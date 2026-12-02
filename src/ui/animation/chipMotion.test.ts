import { describe, expect, it } from 'vitest';
import type { ChipValue } from '../chips';
import { chipPicture, queueChips, rebetChips, rebetPlan, returnChips, sumChips } from './chipMotion';

const T = { chipFly: 300, chipGap: 100 };
const rules = { maxBet: 500 };

describe('chip moves', () => {
  it('several chips leave one at a time, staggered', () => {
    const moves = queueChips([25, 25, 5, 5], 1000, [], T, 1);
    expect(moves.map((m) => m.leaveAt)).toEqual([1000, 1100, 1200, 1300]);
    expect(moves.map((m) => m.landAt)).toEqual([1300, 1400, 1500, 1600]);
    expect(moves.map((m) => m.id)).toEqual([1, 2, 3, 4]);
  });

  it('a quick extra click queues behind chips still waiting to go', () => {
    const first = queueChips([25, 25], 1000, [], T, 1); // leave at 1000 and 1100
    const extra = queueChips([5], 1050, first, T, 3);
    expect(extra[0].leaveAt).toBe(1200);
  });

  it('a later click goes straight away', () => {
    const first = queueChips([25], 1000, [], T, 1);
    expect(queueChips([5], 5000, first, T, 2)[0].leaveAt).toBe(5000);
  });

  it('with no motion everything moves instantly', () => {
    const moves = queueChips([25, 5], 1000, [], { chipFly: 0, chipGap: 0 }, 1);
    expect(moves.every((m) => m.leaveAt === 1000 && m.landAt === 1000)).toBe(true);
    expect(chipPicture(moves, [], 1000)).toMatchObject({ onSpot: [25, 5], flying: [], moving: false });
  });
});

describe('the bankroll shown while chips move', () => {
  const placed = queueChips([25, 25, 5, 5], 0, [], T, 1); // leave at 0,100,200,300

  it('goes down as each chip leaves the stack', () => {
    expect(chipPicture(placed, [], -1).awayFromStack).toBe(0);
    expect(chipPicture(placed, [], 0).awayFromStack).toBe(25);
    expect(chipPicture(placed, [], 150).awayFromStack).toBe(50);
    expect(chipPicture(placed, [], 250).awayFromStack).toBe(55);
    expect(chipPicture(placed, [], 10_000).awayFromStack).toBe(60);
  });

  it('chips appear in the circle only once they land, in the order placed', () => {
    expect(chipPicture(placed, [], 350).onSpot).toEqual([25]);
    const mid = chipPicture(placed, [], 350);
    expect(mid.flying.map((f) => [f.move.value, f.pileIndex])).toEqual([
      [25, 1],
      [5, 2],
      [5, 3],
    ]);
    expect(mid.moving).toBe(true);
    const done = chipPicture(placed, [], 10_000);
    expect(done).toMatchObject({ onSpot: [25, 25, 5, 5], flying: [], moving: false });
  });

  it('Clear sends chips home top first, and the bankroll goes back up as each arrives', () => {
    const back = returnChips(placed, 10_000, T, 10); // leave at 10000..10300, land 10300..10600
    expect(back.map((m) => m.value)).toEqual([5, 5, 25, 25]);

    const start = chipPicture([], back, 10_000);
    expect(start.onSpot).toEqual([25, 25, 5]); // top 5 has lifted off
    expect(start.flying[0]).toMatchObject({ direction: 'back', pileIndex: 3 });
    expect(start.awayFromStack).toBe(60);

    expect(chipPicture([], back, 10_300).awayFromStack).toBe(55); // first 5 is home
    expect(chipPicture([], back, 10_600).awayFromStack).toBe(0);
    expect(chipPicture([], back, 10_600).moving).toBe(false);
  });

  it("chips that hadn't left yet when you press Clear just stay in your stack", () => {
    const back = returnChips(placed, 150, T, 10); // only the first two had set off
    expect(sumChips(back.map((m) => m.value))).toBe(50);
  });
});

describe('the stake shown on the betting spot', () => {
  const placed = queueChips([25, 5, 5], 0, [], T, 1); // leave at 0, 100, 200

  it('goes up as each chip sets off, matching the bankroll going down', () => {
    for (const [now, stake] of [[-1, 0], [0, 25], [150, 30], [10_000, 35]] as const) {
      const p = chipPicture(placed, [], now);
      expect(p.staked).toBe(stake);
      expect(p.staked).toBe(p.awayFromStack); // nothing is lost in between
    }
  });

  it('goes down as each chip lifts off on its way home', () => {
    const back = returnChips(placed, 10_000, T, 10); // leave at 10000, 10100, 10200
    expect(chipPicture([], back, 9_999).staked).toBe(35);
    expect(chipPicture([], back, 10_000).staked).toBe(30); // top 5 lifted off
    expect(chipPicture([], back, 10_200).staked).toBe(0);
  });
});

describe('Rebet', () => {
  const last: ChipValue[] = [25, 25, 5, 5];

  it('rebuilds exactly the chips placed last hand, in the same order', () => {
    expect(rebetChips(last, 1, 1000, rules)).toEqual([25, 25, 5, 5]);
  });

  it('Rebet x2 places the same chips twice', () => {
    expect(rebetChips(last, 2, 1000, rules)).toEqual([25, 25, 5, 5, 25, 25, 5, 5]);
  });

  it("isn't offered when you can't cover it", () => {
    expect(rebetChips(last, 2, 100, rules)).toBeNull(); // 120 > 100 bankroll
    expect(rebetChips([500], 2, 5000, rules)).toBeNull(); // 1,000 > table max 500
    expect(rebetChips([], 1, 1000, rules)).toBeNull(); // no last bet
  });
});

describe('Rebet with several spots', () => {
  it('each spot gets its own chips from last hand; Rebet x2 doubles each', () => {
    expect(rebetPlan([[25], [5, 5], [100]], 1, 3, 1000, rules)).toEqual([[25], [5, 5], [100]]);
    expect(rebetPlan([[25], [5, 5]], 2, 2, 1000, rules)).toEqual([[25, 25], [5, 5, 5, 5]]);
  });

  it('a circle that sat out (or is new) stays empty', () => {
    expect(rebetPlan([[25], [], [5]], 1, 3, 1000, rules)).toEqual([[25], [], [5]]);
    expect(rebetPlan([[25, 5]], 1, 3, 1000, rules)).toEqual([[25, 5], [], []]);
    expect(rebetPlan([[], [], [25]], 1, 1, 1000, rules)).toBeNull(); // nothing left to rebet on one spot
  });

  it('must fit the bankroll in total and the table maximum on each spot', () => {
    expect(rebetPlan([[100], [100], [100]], 1, 3, 299, rules)).toBeNull();
    expect(rebetPlan([[100], [100], [100]], 1, 3, 300, rules)).not.toBeNull();
    expect(rebetPlan([[500]], 2, 1, 5000, rules)).toBeNull(); // 1,000 on one spot
    expect(rebetPlan([], 1, 2, 1000, rules)).toBeNull();
  });

  it('chips going home after Clear go back from their own circle', () => {
    const placed = [...queueChips([25], 0, [], T, 1, 0), ...queueChips([5], 0, [], T, 2, 2)];
    expect(returnChips(placed, 10_000, T, 10).map((m) => [m.value, m.spot])).toEqual([
      [5, 2],
      [25, 0],
    ]);
  });
});
