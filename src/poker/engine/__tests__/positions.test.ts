import { expect, it } from 'vitest';
import { positionsAt } from '../positions';

it('names the seats from the button', () => {
  expect(positionsAt(Array(6).fill(true), 0)).toEqual(['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO']);
  expect(positionsAt(Array(6).fill(true), 4)).toEqual(['BB', 'UTG', 'HJ', 'CO', 'BTN', 'SB']);
  expect(positionsAt([true, false, true, true, false, true], 2)).toEqual(['CO', null, 'BTN', 'SB', null, 'BB']);
  expect(positionsAt([true, true, true], 0)).toEqual(['BTN', 'SB', 'BB']);
  expect(positionsAt([true, true], 0)).toEqual(['SB', 'BB']); // heads-up, the button is the small blind
});
