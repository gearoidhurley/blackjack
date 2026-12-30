// Turns a stored decision from a played hand into a question. The hand is
// replayed, and the coach explains the answer from what you could see.
import type { StyleId } from '../bots/styles';
import type { PlayedSpot } from '../content/spots';
import type { Action, HandState, Street } from '../engine/hand';
import { viewToAct, type PlayerView } from '../engine/view';
import { gradeDecision, type Grade } from './grade';
import { choicesIn } from './choices';

export interface PlayedQuestion {
  view: PlayerView;
  opponent: { seat: number; style: StyleId };
  /** What happened, one line for each street. */
  story: { street: Street; text: string }[];
  choices: [Action, Action];
  answer: Action['type'];
  /** Works out the explanation, which takes a few milliseconds. */
  explain: () => { reason: string; grade: Grade };
}

const TYPE_NAMES: Record<StyleId, string> = {
  station: 'a calling station',
  nit: 'a nit',
  maniac: 'a maniac',
  regular: 'a solid regular',
};
export const typeName = (style: StyleId) => TYPE_NAMES[style];

export function askPlayed(spot: PlayedSpot, state: HandState): PlayedQuestion {
  const view = viewToAct(state);
  const seat = view.players.findIndex((p, i) => i !== view.seat && (p.status === 'active' || p.status === 'all-in'));
  const style = spot.bots[seat - 1];
  const choices = choicesIn(view)!;
  return {
    view,
    opponent: { seat, style },
    story: storyOf(view),
    choices,
    answer: spot.answer,
    explain: () => {
      const answer = choices.find((action) => action.type === spot.answer)!;
      const grade = gradeDecision(view, answer, [null, ...spot.bots]);
      const doing = { fold: 'folding', call: 'calling', check: 'checking', raise: 'betting' }[spot.answer];
      const gain = spot.gain >= 10 ? Math.round(spot.gain) : spot.gain;
      return {
        grade,
        reason: `${grade.reason} Played out 640 times against ${typeName(style)}, ${doing} did about ${gain}bb better.`,
      };
    },
  };
}

function storyOf(view: PlayerView) {
  const amount = (chips: number) => `${chips / view.bigBlind}bb`;
  const streets = ['preflop', 'flop', 'turn', 'river'] as const;
  return streets.flatMap((street) => {
    const log = view.log.filter((entry) => entry.street === street);
    let raises = 0;
    const parts = log.flatMap(({ seat, action }) => {
      const you = seat === view.seat;
      if (action.type === 'raise') raises++;
      if (action.type === 'fold') return [];
      const verb = action.type === 'raise' && raises === 1 && street !== 'preflop' ? 'bet' : action.type;
      const size = action.type === 'raise' ? `${verb === 'bet' ? '' : ' to'} ${amount(action.to)}` : '';
      return [`${you ? 'you' : view.players[seat].position} ${verb}${you ? '' : 's'}${size}`];
    });
    if (parts.length === 0) return [];
    const text = parts.join(', ');
    return [{ street, text: `${text[0].toUpperCase()}${text.slice(1)}.` }];
  });
}
