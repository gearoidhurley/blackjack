import { describe, expect, it } from 'vitest';
import { askPlayed } from '../../coach/playedSpots';
import { gradeDecision } from '../../coach/grade';
import { kindOf, PLAYED_SPOTS } from '../../content/spots';
import { LEAKS } from '../../content/leaks';
import { SKILLS } from '../../content/skills';
import { playAgain } from '../buildSpots';
import { SPOTS } from '../drill';
import { replaySpot, YOU } from '../table';

describe('spots from played hands', () => {
  it('replay to your decision, and the coach still prefers the stored answer', () => {
    for (const spot of PLAYED_SPOTS) {
      const state = replaySpot(spot);
      expect(state.toAct, spot.id).toBe(YOU);
      const { view, choices, story, explain } = askPlayed(spot, state);
      expect(view.board.length, spot.id).toBeGreaterThanOrEqual(3);
      expect(
        state.players.filter((p) => p.status === 'active'),
        spot.id,
      ).toHaveLength(2);
      const types = choices.map((action) => action.type);
      expect(types, spot.id).toContain(spot.answer);
      // If this fails after a change to the coach, build the spots again.
      const { fine } = gradeDecision(view, choices[0], [null, ...spot.bots]);
      expect(
        fine.find((move) => types.includes(move as never)),
        spot.id,
      ).toBe(spot.answer);
      expect(`${story.map((s) => s.text).join()} ${explain().reason}`, spot.id).not.toMatch(/undefined|NaN|null/);
    }
  });
  it('have both answers about equally often, so guessing one never works', () => {
    for (const kind of ['cbet', 'value', 'bluff', 'read', 'adjust'] as const) {
      const spots = PLAYED_SPOTS.filter((spot) => kindOf(spot) === kind);
      const passive = spots.filter((spot) => spot.answer === 'check' || spot.answer === 'fold').length;
      expect(spots.length, kind).toBeGreaterThanOrEqual(50);
      expect(passive / spots.length, kind).toBeCloseTo(0.5, 1);
    }
  });
  it('win again with new cards', () => {
    const gains = PLAYED_SPOTS.filter((_, i) => i % 4 === 1).map((spot, i) => playAgain(spot, 100, 555 + i));
    expect(gains.length).toBeGreaterThan(70);
    expect(gains.filter((gain) => gain > 0).length / gains.length).toBeGreaterThan(0.9);
  }, 120_000);
});

it('every skill has a drill with its own ids, and every leak leads to one', () => {
  const ids = SKILLS.flatMap(({ id }) => SPOTS[id].map((spot) => spot.id));
  expect(new Set(ids).size).toBe(ids.length);
  for (const { id } of SKILLS) expect(SPOTS[id].length, id).toBeGreaterThanOrEqual(40);
  for (const { skill } of Object.values(LEAKS)) expect(SPOTS[skill]).toBeDefined();
});
