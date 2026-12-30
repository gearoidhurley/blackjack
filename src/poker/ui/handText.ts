// What happened in a hand, in words.
import { categoryOf, evaluate } from '../engine/evaluator';
import type { Action, HandState } from '../engine/hand';
import type { Move, Verdict } from '../coach/grade';
import type { PlayerView } from '../engine/view';
import { botAt, YOU } from '../training/table';
import { bb } from './words';

export const nameOf = (seat: number) => (seat === YOU ? 'You' : botAt(seat).name);

export function turnText(view: PlayerView): string {
  return `${view.legal.check ? 'You can check' : `${bb(view.legal.call)} to call`}. The pot is ${bb(view.pot)}.`;
}

/** The latest action. */
export function lastText(hand: HandState): string {
  const last = hand.log.at(-1);
  if (!last) return 'New hand. The blinds are in.';
  const you = last.seat === YOU;
  const { action } = last;
  // The first raise after the flop is a bet.
  const first = !hand.log.slice(0, -1).some((entry) => entry.street === last.street && entry.action.type === 'raise');
  const verb = action.type === 'raise' && first && last.street !== 'preflop' ? 'bet' : action.type;
  const amount = action.type === 'raise' ? `${verb === 'bet' ? '' : ' to'} ${bb(action.to)}` : '';
  return `${nameOf(last.seat)} ${verb}${you ? '' : 's'}${amount}.`;
}

export function resultText(hand: HandState): string {
  const { pots, payouts, showdown } = hand.result!;
  const winners = [...new Set(pots.flatMap((pot) => pot.winners))];
  const parts = winners.map((seat) => {
    const { hole } = hand.players[seat];
    const made = showdown ? ` with ${withArticle(categoryOf(evaluate([...hole, ...hand.board])))}` : '';
    return `${nameOf(seat)} ${seat === YOU ? 'win' : 'wins'} ${bb(payouts[seat])}${made}.`;
  });
  return `${parts.join(' ')}${showdown ? '' : ' Everyone else folded.'}`;
}

const withArticle = (category: string) =>
  ['two pair', 'three of a kind', 'four of a kind', 'one pair'].includes(category) ? category : `a ${category}`;

export const VERDICTS: Record<Verdict, string> = { good: 'Good', ok: 'OK', mistake: 'Mistake', blunder: 'Blunder' };

const moveName = (view: PlayerView, move: Move) => (move === 'raise' ? (view.currentBet > 0 ? 'raise' : 'bet') : move);

/** Such as "Raise to 6bb", "Bet 4bb" or "Fold". */
export function actionText(view: PlayerView, action: Action): string {
  const name = moveName(view, action.type);
  const text = name[0].toUpperCase() + name.slice(1);
  if (action.type === 'raise') return `${text}${name === 'raise' ? ' to' : ''} ${bb(action.to)}`;
  return action.type === 'call' ? `${text} ${bb(view.legal.call)}` : text;
}

/** What to do instead, or what else was fine. Null if there is nothing to add. */
export function otherMoves(view: PlayerView, fine: Move[], chosen: Move): string | null {
  const others = fine.filter((move) => move !== chosen).map((move) => moveName(view, move));
  if (others.length === 0) return null;
  if (fine.includes(chosen)) return `Close: ${others.join(' or ')} ${others.length > 1 ? 'are' : 'is'} fine too.`;
  return `Better: ${others.join(' or ')}.`;
}
