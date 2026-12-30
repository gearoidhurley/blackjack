// Decisions from played hands, used by the drills of skills 4 to 8. They are
// stored in spots.json, which scripts/build-poker-spots.mjs writes. Every one was
// checked twice: the coach is sure of the answer, and playing the hand out
// hundreds of times against that type of player agrees.
import type { StyleId } from '../bots/styles';
import data from './spots.json';

/** The part of an id before the colon. */
export type SpotKind = 'cbet' | 'value' | 'bluff' | 'read' | 'adjust';

export interface PlayedSpot {
  /** What gets saved in someone's progress, so don't change it. */
  id: string;
  /** With `button`, `bots` and `actions`, replays the hand up to your decision. */
  seed: number;
  button: number;
  bots: StyleId[];
  /** In order: f fold, k check, c call, r12 raise to 12 chips. */
  actions: string;
  /** Raise means bet: nobody has bet yet in those spots. */
  answer: 'fold' | 'call' | 'check' | 'raise';
  /** How much more the answer made than the other choice when played out, in big blinds. */
  gain: number;
}

export const PLAYED_SPOTS = data as PlayedSpot[];
export const kindOf = (spot: PlayedSpot) => spot.id.split(':')[0] as SpotKind;
