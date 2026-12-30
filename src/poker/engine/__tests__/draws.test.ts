import { describe, expect, it } from 'vitest';
import { formatCard, parseCards } from '../cards';
import { seededRng } from '../deck';
import { DRAW_KINDS, dealDraw, readDraw } from '../draws';
import { categoryOf, evaluate } from '../evaluator';

const read = (hole: string, board: string) => {
  const draw = readDraw(parseCards(hole), parseCards(board));
  return draw && [draw.kind, draw.outs.length];
};

describe('reading draws', () => {
  it.each([
    ['flush draw', 'Ah 7h', 'Kh 9h 2c', 'flush', 9],
    ['open-ended', '9c 8d', '7h 6s 2c', 'open-ended', 8],
    ['made straight', '9c 7d', 'Jh Ts 8c 5d', null, null],
    ['double gutshot', '9c 8d', 'Jh 7s 5c', 'open-ended', 8], // a 10 makes jack-high, a 6 makes nine-high
    ['gutshot', '9c 8d', '6h 5s Kc', 'gutshot', 4],
    ['wheel gutshot', 'Ac 4d', '3h 2s 9c', 'gutshot', 4],
    ['flush and gutshot', '9h 8h', '6h 5h Kc', 'flush-gutshot', 12],
    ['flush and open-ended', '9h 8h', '7h 6h 2c', 'flush-open-ended', 15],
    ['two overcards', 'Ac Kd', '9h 5s 2c', 'overcards', 6],
    ['pair on the flop', 'Ac 9d', '9h 5s 2c', 'pair', 5],
    ['set on the flop', '9c 9d', '9h 5s 2c', 'set', 7],
    ['set on the turn', '9c 9d', '9h 5s 2c Kd', 'set', 10],
  ])('%s', (_, hole, board, kind, outs) => {
    expect(read(hole, board)).toEqual(kind && [kind, outs]);
  });
  it('leaves out hands with a debatable count', () => {
    expect(read('Ah 7h', 'Kh 9h 9c')).toBeNull(); // paired board
    expect(read('Ac 2d', 'Kh Qs Jc')).toBeNull(); // one-card straight draw
    expect(read('Jc 7d', '9h 8s 5c')).toBeNull(); // a 6 makes a straight without the jack
    expect(read('Ah 7c', 'Kh 9h 2h')).toBeNull(); // one-card flush draw
  });
});

it.each(DRAW_KINDS)('deals %s hands whose outs match a check of every card', (kind) => {
  const goals = {
    flush: ['flush', 'straight flush'],
    'open-ended': ['straight'],
    gutshot: ['straight'],
    'flush-gutshot': ['straight', 'flush', 'straight flush'],
    'flush-open-ended': ['straight', 'flush', 'straight flush'],
    overcards: ['one pair'],
    pair: ['two pair', 'three of a kind'],
    set: ['full house', 'four of a kind'],
  }[kind];
  const rng = seededRng(9);
  for (const size of [3, 4] as const)
    for (let i = 0; i < 25; i++) {
      const { hole, board, outs } = dealDraw(kind, size, rng);
      const known = [...hole, ...board];
      const expected = Array.from({ length: 52 }, (_, card) => card).filter((card) => {
        if (known.includes(card) || !goals.includes(categoryOf(evaluate([...known, card])))) return false;
        // Pairing the board isn't your out: your opponent gets it too.
        return !['overcards', 'pair'].includes(kind) || hole.some((h) => h >> 2 === card >> 2);
      });
      expect(
        [...outs].sort((a, b) => a - b),
        known.map(formatCard).join(' '),
      ).toEqual(expected);
    }
});
