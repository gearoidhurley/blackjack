// Which spots each skill can ask about, and which one to ask next.
import type { Rng } from '../engine/deck';
import {
  actionsIn,
  chartActions,
  FACING_CHARTS,
  fineActions,
  HAND_CLASSES,
  neighbours,
  OPEN_CHARTS,
  type Chart,
} from '../content/ranges';
import { MATHS_SPOTS, type MathsSpot } from '../content/maths';
import { CONCEPT_SPOTS, TOPICS, type ConceptSpot, type LaterSkill } from '../content/concepts';
import { PLAYED_SPOTS, type PlayedSpot } from '../content/spots';
import type { SkillId } from '../content/skills';
import type { Progress } from './progress';

export interface Spot {
  /** For example "UTG-open:AKs". This is what gets saved, so don't change it. */
  id: string;
  /** What to ask: a hand in a preflop chart, a decision from a played hand, or a question with an exact answer. */
  ask: { chart: Chart; hand: string } | { played: PlayedSpot } | MathsSpot | ConceptSpot;
  /** How likely a new spot is to come up, compared with the others. */
  weight: number;
  /** False if every answer is fine, so answering proves nothing. */
  canBeWrong: boolean;
}

function preflopSpots(charts: Chart[]): Spot[] {
  return charts.flatMap((chart) =>
    HAND_CLASSES.map((hand) => {
      const canBeWrong = fineActions(chart, hand).length < actionsIn(chart).length;
      return {
        id: `${chart.id}:${hand}`,
        ask: { chart, hand },
        canBeWrong,
        weight: !canBeWrong ? 0.3 : isBorderline(chart, hand) ? 6 : 1,
      };
    }),
  );
}

/** Whether a neighbour in the grid is played differently. Those hands teach the most. */
function isBorderline(chart: Chart, hand: string): boolean {
  const plan = chartActions(chart, hand).join();
  return neighbours(hand).some((next) => chartActions(chart, next).join() !== plan);
}

/** There are many more calls than anything else, so they weigh less: each type of question comes up about equally often. */
function mathsSpots(): Spot[] {
  const all = [...MATHS_SPOTS];
  return all.map(([id, ask]) => ({
    id,
    ask,
    canBeWrong: true,
    weight: 1 / all.filter(([, other]) => other.type === ask.type).length,
  }));
}

/** Half the questions are decisions from played hands, and the other kinds share the rest. */
function laterSpots(skill: LaterSkill): Spot[] {
  const topics = Object.keys(TOPICS[skill]);
  const all = [
    ...PLAYED_SPOTS.map((played) => ({ id: played.id, ask: { played } })),
    ...[...CONCEPT_SPOTS].map(([id, ask]) => ({ id, ask })),
  ];
  return topics.flatMap((topic, i) => {
    const spots = all.filter(({ id }) => id.startsWith(`${topic}:`));
    const share = i === 0 ? 0.5 : 0.5 / (topics.length - 1);
    return spots.map(({ id, ask }) => ({ id, ask, canBeWrong: id !== 'thin:8-8', weight: share / spots.length }));
  });
}

export const SPOTS: Record<SkillId, Spot[]> = {
  open: preflopSpots(OPEN_CHARTS),
  facing: preflopSpots(FACING_CHARTS),
  maths: mathsSpots(),
  cbet: laterSpots('cbet'),
  value: laterSpots('value'),
  bluff: laterSpots('bluff'),
  ranges: laterSpots('ranges'),
  types: laterSpots('types'),
};
const BY_ID = new Map(Object.values(SPOTS).flatMap((spots) => spots.map((spot) => [spot.id, spot])));

/**
 * The next spot: the review that is most overdue, or else a new one. The spot
 * just answered never comes straight back.
 */
export function nextSpot(skill: SkillId, progress: Progress, rng: Rng, previous?: string): Spot {
  const { spots, answered } = progress.skills[skill];
  const reviews = Object.entries(spots)
    .filter(([id]) => id !== previous && BY_ID.has(id))
    .sort(([, a], [, b]) => a.due - b.due);
  if (reviews.length > 0 && reviews[0][1].due <= answered) return BY_ID.get(reviews[0][0])!;

  const unseen = SPOTS[skill].filter((spot) => !(spot.id in spots));
  if (unseen.length === 0) return BY_ID.get(reviews[0][0])!;
  let r = rng() * unseen.reduce((sum, spot) => sum + spot.weight, 0);
  return unseen.find((spot) => (r -= spot.weight) < 0) ?? unseen[unseen.length - 1];
}
