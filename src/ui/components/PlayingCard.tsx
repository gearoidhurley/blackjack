import type { Card } from '../../engine';
import { isRed, SUIT_SYMBOL } from '../format';

interface Props {
  card: Card;
  faceDown?: boolean;
  /** Slid across from a split, rather than dealt from the shoe. */
  moved?: boolean;
  /** No deal-in animation (used for the settings preview). */
  still?: boolean;
}

/**
 * One card, drawn with CSS. It has a front and a back glued together; turning
 * it face down rotates it 180°, so un-hiding the hole card plays a 3D flip.
 * When the card first appears it plays a "deal in" (or "split in") animation.
 */
export function PlayingCard({ card, faceDown, moved, still }: Props) {
  const suit = SUIT_SYMBOL[card.suit];
  return (
    <div className={`card-slot ${still ? '' : moved ? 'split-in' : 'deal-in'}`}>
      <div className={`card-inner ${faceDown ? 'face-down' : ''}`}>
        <div
          className={`card-face card-front ${isRed(card) ? 'red' : 'black'} suit-${card.suit}`}
          aria-label={faceDown ? 'Face-down card' : `${card.rank} of ${card.suit}`}
        >
          {/* The face isn't even in the page while it's face down: no peeking. */}
          {!faceDown && (
            <>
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
            </>
          )}
        </div>
        <div className="card-face card-back" />
      </div>
    </div>
  );
}
