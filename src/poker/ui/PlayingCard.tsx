import { rankOf, RANKS, suitOf, type Card } from '../engine/cards';

const SUIT_NAMES = ['clubs', 'diamonds', 'hearts', 'spades'];
const SYMBOLS = ['♣', '♦', '♥', '♠'];

/** A card in the four-colour deck: each suit has its own colour. */
export function PlayingCard({ card }: { card: Card }) {
  const rank = RANKS[rankOf(card)].replace('T', '10');
  const suit = suitOf(card);
  return (
    <span className={`card ${SUIT_NAMES[suit]}`} role="img" aria-label={`${rank} of ${SUIT_NAMES[suit]}`}>
      <span>{rank}</span>
      <span>{SYMBOLS[suit]}&#xFE0E;</span>
    </span>
  );
}
