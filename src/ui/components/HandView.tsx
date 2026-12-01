import type { Card, Outcome } from '../../engine';
import { formatChips, OUTCOME_LABEL } from '../format';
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
}

/** A row of cards with the total above and, for the player, the bet and result below. */
export function HandView({ cards, hiddenCount = 0, totalText, bet, doubled, active, outcome }: Props) {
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
          <span className="hand-bet">
            Bet {formatChips(bet)}
            {doubled && ' (doubled)'}
          </span>
          {outcome && <span className="hand-outcome">{OUTCOME_LABEL[outcome]}</span>}
        </div>
      )}
    </div>
  );
}
