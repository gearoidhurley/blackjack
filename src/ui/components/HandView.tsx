import type { Card, Outcome } from '../../engine';
import { formatChips, OUTCOME_LABEL } from '../format';
import { ChipStack } from './Chip';
import { PlayingCard } from './PlayingCard';

interface Props {
  cards: Card[];
  /** How many cards (from the end) to show face down — the dealer's hole card. */
  hiddenCount?: number;
  totalText: string;
  bet?: number;
  doubled?: boolean;
  active?: boolean;
  outcome?: Outcome | null;
  payout?: number;
}

/** A row of cards with the total above and, for the player, the bet and result below. */
export function HandView({ cards, hiddenCount = 0, totalText, bet, doubled, active, outcome, payout }: Props) {
  return (
    <div className={`hand ${active ? 'active' : ''} ${outcome ? `outcome-${outcome}` : ''}`}>
      <div className="hand-total">{totalText}</div>
      <div className="hand-cards">
        {cards.map((card, i) => (
          <PlayingCard key={i} card={card} faceDown={i >= cards.length - hiddenCount} />
        ))}
      </div>
      {bet !== undefined && (
        <div className="hand-meta">
          <ChipStack amount={bet} label={doubled ? 'Doubled' : undefined} />
          {outcome && (
            <span className="hand-outcome">
              {OUTCOME_LABEL[outcome]}
              {payout !== undefined && payout > bet && ` +${formatChips(payout - bet)}`}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
