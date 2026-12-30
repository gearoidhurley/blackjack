// What the screens can ask the coach.
import type { StyleId } from '../bots/styles';
import { advise, gradeDecision, type Grade } from '../coach/grade';
import type { Action } from '../engine/hand';
import type { PlayerView } from '../engine/view';
import { gradeHand, summarise, typesOf, type Decision, type HandSummary } from './review';
import type { SavedHand } from './table';

export type CoachRequest =
  | { type: 'grade'; view: PlayerView; action: Action; bots: StyleId[] }
  | { type: 'advise'; view: PlayerView; bots: StyleId[] }
  | { type: 'review'; hand: SavedHand }
  | { type: 'summarise'; hand: SavedHand };

export interface CoachAnswers {
  grade: Grade;
  advise: Grade & { action: Action };
  review: (Decision & { grade: Grade })[];
  summarise: HandSummary;
}

export function answer(request: CoachRequest): CoachAnswers[CoachRequest['type']] {
  switch (request.type) {
    case 'grade':
      return gradeDecision(request.view, request.action, typesOf(request.bots));
    case 'advise':
      return advise(request.view, typesOf(request.bots));
    case 'review':
      return gradeHand(request.hand);
    case 'summarise':
      return summarise(request.hand);
  }
}
