import type { Card } from '../../engine';
import { isRed, SUIT_SYMBOL } from '../format';

interface Props {
  card?: Card;
  faceDown?: boolean;
}

/** One card, drawn entirely with CSS. Face-down cards show the back pattern. */
export function PlayingCard({ card, faceDown }: Props) {
  if (faceDown || !card) {
    return <div className="card card-back" aria-label="Face-down card" />;
  }
  const suit = SUIT_SYMBOL[card.suit];
  return (
    <div className={`card ${isRed(card) ? 'red' : 'black'}`} aria-label={`${card.rank} of ${card.suit}`}>
      <span className="corner top">
        {card.rank}
        <br />
        {suit}
      </span>
      <span className="pip">{suit}</span>
      <span className="corner bottom">
        {card.rank}
        <br />
        {suit}
      </span>
    </div>
  );
}
