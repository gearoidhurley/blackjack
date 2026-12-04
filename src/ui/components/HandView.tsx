import type { Card, Outcome } from '../../engine';
import { OUTCOME_LABEL } from '../format';
import { ChipStack } from './Chip';
import { PlayingCard } from './PlayingCard';

export interface CardItem {
  id: string;
  card: Card;
  faceDown?: boolean;
  moved?: boolean;
}

interface Props {
  cards: CardItem[];
  totalText: string;
  bet?: number;
  doubled?: boolean;
  active?: boolean;
  /** Only passed once the animations have finished, so results never appear early. */
  outcome?: Outcome | null;
  payout?: number;
}

/** A row of cards with the total above and, for the player, the chips and result below. */
export function HandView({ cards, totalText, bet, doubled, active, outcome, payout = 0 }: Props) {
  const won = outcome === 'win' || outcome === 'blackjack';
  const lost = outcome === 'lose' || outcome === 'bust' || outcome === 'surrender';
  return (
    <div className={`hand ${active ? 'active' : ''} ${outcome ? `outcome-${outcome}` : ''}`}>
      <div className="hand-total">{totalText}</div>
      <div className="hand-cards">
        {cards.map((item) => (
          // Each card's own permanent ID: a new card gets a fresh element and its
          // deal-in animation plays exactly once; cards already here are left alone.
          <PlayingCard key={item.id} card={item.card} faceDown={item.faceDown} moved={item.moved} />
        ))}
      </div>
      {bet !== undefined && (
        <div className="hand-meta">
          {/* Lost chips slide off to the dealer; winnings slide in from the dealer. */}
          <div className="hand-chips">
            <ChipStack amount={bet} label={doubled ? 'Doubled' : undefined} stackClass={lost ? 'chips-lost' : ''} />
            {won && <ChipStack amount={payout - bet} stackClass="chips-won" label="+" />}
          </div>
          {outcome && <span className="hand-outcome">{OUTCOME_LABEL[outcome]}</span>}
        </div>
      )}
    </div>
  );
}
