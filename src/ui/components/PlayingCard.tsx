import { useState } from 'react';
import type { Card } from '../../engine';
import type { CardFace } from '../../settings/settings';
import { traditionalImage, useCardFace } from '../cardFace';
import { isRed, SUIT_SYMBOL } from '../format';

interface Props {
  card: Card;
  faceDown?: boolean;
  /** Slid across from a split, rather than dealt from the shoe. */
  moved?: boolean;
  /** No deal-in animation (used for the settings preview). */
  still?: boolean;
  /** Force a face style (the settings preview shows both); otherwise the page's choice. */
  face?: CardFace;
}

/**
 * One card. It has a front and a back glued together; turning it face down
 * rotates it 180°, so un-hiding the hole card plays a 3D flip. When the card
 * first appears it plays a "deal in" (or "split in") animation, once.
 *
 * The front is either drawn with CSS ("Classic") or a picture from the
 * public-domain English-pattern deck ("Traditional").
 */
export function PlayingCard({ card, faceDown, moved, still, face }: Props) {
  const pageFace = useCardFace();
  const style = face ?? pageFace;
  const suit = SUIT_SYMBOL[card.suit];
  // How the card arrives is decided once, when it first appears, and never
  // changes. (If the class changed later, e.g. from "split-in" to "deal-in"
  // on the next action, the browser would play the animation again.)
  const [entrance] = useState(still ? '' : moved ? 'split-in' : 'deal-in');
  return (
    <div className={`card-slot ${entrance}`}>
      <div className={`card-inner ${faceDown ? 'face-down' : ''}`}>
        <div
          className={`card-face card-front ${style} ${isRed(card) ? 'red' : 'black'}`}
          aria-label={faceDown ? 'Face-down card' : `${card.rank} of ${card.suit}`}
        >
          {/* The face isn't even in the page while it's face down: no peeking. */}
          {!faceDown &&
            (style === 'traditional' ? (
              <img className="card-image" src={traditionalImage(card)} alt="" draggable={false} />
            ) : (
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
            ))}
        </div>
        <div className="card-face card-back" />
      </div>
    </div>
  );
}
