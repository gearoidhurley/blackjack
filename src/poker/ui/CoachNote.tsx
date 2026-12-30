import type { ReactNode } from 'react';
import type { Grade } from '../coach/grade';
import { aheadOf, byStartingHand, type AssumedRange } from '../coach/range';
import { HAND_GRID } from '../content/ranges';
import type { Action } from '../engine/hand';
import type { PlayerView } from '../engine/view';
import { actionText, nameOf, otherMoves, VERDICTS } from './handText';
import { percent } from './words';

const cost = (grade: Grade) =>
  grade.cost < 0.05 ? null : `cost ~${grade.cost < 10 ? grade.cost.toFixed(1) : Math.round(grade.cost)}bb`;

/** The coach's verdict on one decision, with the reason and the hands it assumed. */
export function CoachNote({
  view,
  action,
  grade,
  children,
}: {
  view: PlayerView;
  action: Action;
  grade: Grade;
  children?: ReactNode;
}) {
  const others = otherMoves(view, grade.fine, action.type);
  // An odd size can be the only thing wrong with the right move.
  const sizeOnly = grade.verdict !== 'good' && grade.fine[0] === action.type;
  return (
    <div className={`feedback verdict-${grade.verdict}`}>
      <h2>
        {VERDICTS[grade.verdict]}: {lower(actionText(view, action))}
        {cost(grade) && <span className="cost">{cost(grade)}</span>}
      </h2>
      <p>
        {others && !sizeOnly && <strong>{others} </strong>}
        {grade.reason}
      </p>
      <Assumed view={view} grade={grade} />
      {children}
    </div>
  );
}

const lower = (text: string) => text[0].toLowerCase() + text.slice(1);

/** The ranges behind a grade, folded away until you want them. */
export function Assumed({
  view,
  grade,
  name = nameOf,
  open,
}: {
  view: PlayerView;
  grade: Grade;
  name?: (seat: number) => string;
  open?: boolean;
}) {
  if (grade.ranges.length === 0) return null;
  return (
    <details className="assumed" open={open}>
      <summary>The hands it assumed</summary>
      {grade.ranges.map((range) => (
        <Range key={range.seat} view={view} range={range} name={name(range.seat)} />
      ))}
      <p className="muted">
        Brighter squares are more likely. This is an estimate from each player’s type and what they did, never from their cards.
      </p>
    </details>
  );
}

function Range({ view, range, name }: { view: PlayerView; range: AssumedRange; name: string }) {
  const shares = byStartingHand(range);
  return (
    <figure className="range">
      <figcaption>
        <strong>{name}</strong>: about {percent(range.preflopShare)} of hands before the flop.
        {view.board.length > 0 && ` ${percent(aheadOf(view, range))} of what is left beats you right now.`}
      </figcaption>
      <div className="grid small" aria-hidden="true">
        {HAND_GRID.flat().map((hand) => (
          <span key={hand} className="cell" style={{ background: `rgb(240 182 72 / ${0.06 + 0.8 * (shares.get(hand) ?? 0)})` }}>
            {hand}
          </span>
        ))}
      </div>
    </figure>
  );
}
