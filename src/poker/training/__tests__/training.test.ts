import { describe, expect, it } from 'vitest';
import { seededRng } from '../../engine/deck';
import { nextSpot, SPOTS } from '../drill';
import {
  exportText,
  importText,
  loadProgress,
  masteryOf,
  newProgress,
  recordAnswer,
  saveProgress,
  type Progress,
} from '../progress';

const answer = (progress: Progress, spot: string, right: boolean, counts = true) =>
  recordAnswer(progress, 'open', { spot, right, counts, day: '2026-12-30' });

describe('spaced repetition', () => {
  it('brings a missed spot back after three others, and a known one much later', () => {
    let progress = answer(newProgress(), 'UTG-open:K7s', false);
    progress = answer(progress, 'UTG-open:AA', true);
    const came: string[] = [];
    let previous = 'UTG-open:AA';
    for (let i = 0; i < 60; i++) {
      const spot = nextSpot('open', progress, seededRng(i), previous);
      came.push(spot.id);
      previous = spot.id;
      progress = answer(progress, spot.id, true);
    }
    expect(came.indexOf('UTG-open:K7s')).toBe(2);
    expect(came.indexOf('UTG-open:AA')).toBeGreaterThan(35);
    expect(came.filter((id) => id === 'UTG-open:AA')).toHaveLength(1);
  });
  it('spaces a spot further apart each time it is right, and resets on a miss', () => {
    let progress = answer(newProgress(), 'UTG-open:K7s', false);
    const gaps: number[] = [];
    for (const right of [true, true, true, false]) {
      progress = answer(progress, 'UTG-open:K7s', right);
      gaps.push(progress.skills.open.spots['UTG-open:K7s'].due - progress.skills.open.answered);
    }
    expect(gaps).toEqual([12, 40, 120, 3]);
  });
  it('never repeats the spot just answered', () => {
    let progress = newProgress();
    let previous: string | undefined;
    const rng = seededRng(5);
    for (let i = 0; i < 2_000; i++) {
      const spot = nextSpot('open', progress, rng, previous);
      expect(spot.id).not.toBe(previous);
      progress = answer(progress, spot.id, rng() < 0.6);
      previous = spot.id;
    }
  });
  it('keeps going once every spot has been seen', () => {
    let progress = newProgress();
    for (const spot of SPOTS.open) progress = answer(progress, spot.id, true);
    expect(nextSpot('open', progress, seededRng(1), SPOTS.open[0].id).id).toBe(SPOTS.open[1].id);
  });
});

describe('mastery', () => {
  const after = (rights: number, wrongs: number) => {
    let progress = newProgress();
    for (let i = 0; i < rights + wrongs; i++) progress = answer(progress, SPOTS.open[i].id, i >= wrongs);
    return masteryOf(progress.skills.open);
  };
  it('needs 85% of the last 40', () => {
    expect(after(34, 6)).toEqual({ attempts: 40, share: 0.85, mastered: true });
    expect(after(33, 7).mastered).toBe(false);
    expect(after(39, 0).mastered).toBe(false);
  });
  it('only looks at the last 40', () => expect(after(40, 30)).toEqual({ attempts: 40, share: 1, mastered: true }));
  it('ignores repeats', () => {
    const progress = answer(answer(newProgress(), 'UTG-open:AA', true), 'UTG-open:AA', false, false);
    expect(masteryOf(progress.skills.open)).toEqual({ attempts: 1, share: 1, mastered: false });
    expect(progress.skills.open.answered).toBe(2);
  });
});

describe('saved progress', () => {
  const some = answer(answer(newProgress(), 'UTG-open:AA', true), 'UTG-open:K7s', false);
  it('comes back the same from the browser and from a file', () => {
    const saved = new Map<string, string>();
    saveProgress(some, { setItem: (k, v) => void saved.set(k, v), removeItem: (k) => void saved.delete(k) });
    expect(loadProgress({ getItem: (k) => saved.get(k) ?? null })).toEqual(some);
    expect(importText(exportText(some, []))).toEqual({ progress: some, hands: [] });
  });
  it('starts fresh when the save is damaged', () => {
    expect(loadProgress({ getItem: () => '{oops' })).toEqual(newProgress());
    expect(loadProgress(undefined)).toEqual(newProgress());
  });
  it('keeps progress saved before the later skills existed', () => {
    const old = JSON.parse(exportText(some, []));
    for (const skill of ['maths', 'cbet', 'value', 'bluff', 'ranges', 'types']) delete old.skills[skill];
    delete old.hands; // hands weren't exported then either
    expect(importText(JSON.stringify(old))).toEqual({ progress: some, hands: null });
  });
  it('refuses files that are not an export', () => {
    for (const bad of ['', 'hello', '[]', '{}', '{"version":1}', exportText(some, []).replace('"box": 0', '"box": 99')]) {
      expect(importText(bad)).toBeNull();
    }
  });
});
