import { expect, it } from 'vitest';
import type { HandReview } from '../engine';
import { reviewLabel } from './reviewLabel';

it('says how many mistakes, or that it was only the bet', () => {
  const mistake = {} as HandReview['mistakes'][number];
  expect(reviewLabel({ mistakes: [] })).toBe('Bet size');
  expect(reviewLabel({ mistakes: [mistake] })).toBe('1 mistake');
  expect(reviewLabel({ mistakes: [mistake, mistake] })).toBe('2 mistakes');
});
