// What you have practised: saved in the browser, and exported to a file.
import { SKILLS, type SkillId } from '../content/skills';
import { readHands, type SavedHand } from './table';
import { readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../../storage';

/** Spaced repetition: a right answer moves a spot up a box, a wrong one back to box 0. */
export interface SpotRecord {
  box: number;
  /** Comes back once this many questions have been answered in the skill. */
  due: number;
  seen: number;
  right: number;
}

export interface SkillProgress {
  answered: number;
  right: number;
  spots: Record<string, SpotRecord>;
  /** The latest answers that count towards mastery, oldest first. */
  recent: boolean[];
}

export interface Progress {
  version: 1;
  skills: Record<SkillId, SkillProgress>;
  /** Questions answered and right on each day, by date (2026-12-30). */
  days: Record<string, { answered: number; right: number }>;
}

/** Other questions to answer before a spot comes back, for each box. */
export const GAPS = [3, 12, 40, 120, 400, 1200];
/** A spot you get right first time was probably easy for you, so it skips ahead. */
const FIRST_TIME_RIGHT_BOX = 2;

export const MASTERY_ATTEMPTS = 40;
export const MASTERY_SHARE = 0.85;

const newSkill = (): SkillProgress => ({ answered: 0, right: 0, spots: {}, recent: [] });
export const newProgress = (): Progress => ({
  version: 1,
  skills: Object.fromEntries(SKILLS.map(({ id }) => [id, newSkill()])) as Record<SkillId, SkillProgress>,
  days: {},
});

/**
 * Records an answer and returns the new progress.
 *
 * `counts` says whether it goes towards mastery. Missed spots are repeated on
 * purpose, so only the first try at a spot in each session should count.
 */
export function recordAnswer(
  progress: Progress,
  skill: SkillId,
  answer: { spot: string; right: boolean; counts: boolean; day: string },
): Progress {
  const { spot, right, counts, day } = answer;
  const before = progress.skills[skill];
  const old = before.spots[spot];
  const box = !right ? 0 : old ? Math.min(old.box + 1, GAPS.length - 1) : FIRST_TIME_RIGHT_BOX;
  const answered = before.answered + 1;
  const today = progress.days[day] ?? { answered: 0, right: 0 };
  const one = right ? 1 : 0;
  return {
    ...progress,
    skills: {
      ...progress.skills,
      [skill]: {
        answered,
        right: before.right + one,
        spots: {
          ...before.spots,
          [spot]: { box, due: answered + GAPS[box], seen: (old?.seen ?? 0) + 1, right: (old?.right ?? 0) + one },
        },
        recent: counts ? [...before.recent, right].slice(-MASTERY_ATTEMPTS) : before.recent,
      },
    },
    days: { ...progress.days, [day]: { answered: today.answered + 1, right: today.right + one } },
  };
}

export interface Mastery {
  attempts: number;
  /** Share right, from 0 to 1, or null before the first counted answer. */
  share: number | null;
  mastered: boolean;
}

export function masteryOf({ recent }: SkillProgress): Mastery {
  const share = recent.length ? recent.filter(Boolean).length / recent.length : null;
  return { attempts: recent.length, share, mastered: recent.length === MASTERY_ATTEMPTS && share! >= MASTERY_SHARE };
}

// ---- Saving, exporting and importing ----

const KEY = 'poker-trainer-progress';

export const loadProgress = (storage: ReadStorage | undefined): Progress =>
  parseProgress(readJsonObject(KEY, storage)) ?? newProgress();
export const saveProgress = (progress: Progress, storage: WriteStorage | undefined) => writeJson(KEY, progress, storage);

export const exportText = (progress: Progress, hands: SavedHand[]) =>
  JSON.stringify({ app: 'poker-trainer', ...progress, hands }, null, 1);

/**
 * Reads an exported file. Null if it isn't one, or is damaged. Files from before
 * played hands were included have `hands: null`.
 */
export function importText(text: string): { progress: Progress; hands: SavedHand[] | null } | null {
  try {
    const data = JSON.parse(text);
    const progress = parseProgress(data);
    return progress && { progress, hands: Array.isArray(data.hands) ? readHands(data.hands) : null };
  } catch {
    return null;
  }
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;

/** Checks every field, so a damaged save can never break the drills. */
function parseProgress(data: unknown): Progress | null {
  if (!isObject(data) || data.version !== 1 || !isObject(data.skills) || !isObject(data.days)) return null;
  const progress = newProgress();
  for (const id of Object.keys(progress.skills) as SkillId[]) {
    const skill = data.skills[id];
    if (skill === undefined) continue; // saved before this skill was added
    if (!isObject(skill) || !isCount(skill.answered) || !isCount(skill.right) || !isObject(skill.spots)) return null;
    if (!Array.isArray(skill.recent) || skill.recent.some((r) => typeof r !== 'boolean')) return null;
    const spots: Record<string, SpotRecord> = {};
    for (const [spot, record] of Object.entries(skill.spots)) {
      if (!isObject(record)) return null;
      const { box, due, seen, right } = record;
      if (!isCount(box) || box >= GAPS.length || !isCount(due) || !isCount(seen) || !isCount(right)) return null;
      spots[spot] = { box, due, seen, right };
    }
    progress.skills[id] = { answered: skill.answered, right: skill.right, spots, recent: skill.recent.slice(-MASTERY_ATTEMPTS) };
  }
  for (const [day, tally] of Object.entries(data.days)) {
    if (!isObject(tally) || !isCount(tally.answered) || !isCount(tally.right)) return null;
    progress.days[day] = { answered: tally.answered, right: tally.right };
  }
  return progress;
}
