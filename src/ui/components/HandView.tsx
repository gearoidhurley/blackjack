import type { CSSProperties } from 'react';
import type { Card, Outcome } from '../../engine';
import { OUTCOME_LABEL } from '../format';
import { BetChip } from './Chip';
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
  active?: boolean;
  /** Only passed once the animations have finished, so results never appear early. */
  outcome?: Outcome | null;
  payout?: number;
  /** Between hands: tapping your chip changes the bet. */
  onBetTap?: () => void;
}

/** A fan of cards with its total and, for the player, the bet as a chip. */
export function HandView({ cards, totalText, bet, active, outcome, payout = 0, onBetTap }: Props) {
  const won = outcome === 'win' || outcome === 'blackjack';
  const lost = outcome === 'lose' || outcome === 'bust' || outcome === 'surrender';
  return (
    <div className={`hand ${active ? 'active' : ''} ${outcome ? `outcome-${outcome}` : ''}`}>
      <div className="hand-head">
        <div className="hand-total">{totalText}</div>
        {bet !== undefined && (
          // Lost chips slide off to the dealer; winnings slide in from the dealer.
          <div className="hand-chips">
            {won && <BetChip amount={payout - bet} className="chips-won" plus />}
            <BetChip amount={bet} className={lost ? 'chips-lost' : ''} onTap={onBetTap} />
          </div>
        )}
      </div>
      <div className="hand-cards" style={{ '--n': cards.length } as CSSProperties}>
        {cards.map((item, i) => (
          // Each card's own permanent ID: a new card gets a fresh element and its
          // deal-in animation plays exactly once; cards already here just slide along.
          <div key={item.id} className="card-spot" style={{ '--i': i } as CSSProperties}>
            <PlayingCard card={item.card} faceDown={item.faceDown} moved={item.moved} />
          </div>
        ))}
        {outcome && <span className="hand-outcome">{OUTCOME_LABEL[outcome]}</span>}
      </div>
    </div>
  );
}
