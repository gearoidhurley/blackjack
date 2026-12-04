import type { CSSProperties, Ref } from 'react';
import type { BlackjackGame, PlayerHand } from '../../engine';
import { formatChips } from '../format';
import { ChipStack, SpotPile } from './Chip';
import type { CardItem } from './HandView';
import { PlayingCard } from './PlayingCard';
import type { ChipValue } from '../chips';
import { seatStake } from '../tableState';

/**
 * The multi-spot table (2 to 7 spots), laid out like an online casino:
 * a seat per spot in a gentle arc along the bottom, each with its betting
 * circle and its cards fanned upward from it. Seats run right to left: the
 * first spot played sits on the right.
 */

interface BettingProps {
  mode: 'betting';
  /** Each circle's chips (bottom first) and stake. */
  piles: { onSpot: ChipValue[]; staked: number }[];
  pileRef: (spot: number) => Ref<HTMLDivElement>;
  /** Tap a circle: drop the picked chip there. */
  onBet: (spot: number) => void;
  canBet: (spot: number) => boolean;
  chip: ChipValue;
}

interface PlayingProps {
  mode: 'playing';
  game: BlackjackGame;
  busy: boolean;
  /** The hand to highlight right now (follows the animation). */
  activeHandId: number | null;
  /** The round is over and the cards have landed: results can show. */
  settled: boolean;
  /** The cards on the table right now (only cards whose moment has come). */
  items: (hand: PlayerHand) => CardItem[];
  totalText: (hand: PlayerHand, items: CardItem[]) => string;
}

type Props = { seats: number } & (BettingProps | PlayingProps);

export function SeatTable(props: Props) {
  const { seats } = props;
  return (
    <div className={`seat-table seats-${seats}`} style={{ '--seats': seats } as CSSProperties}>
      {Array.from({ length: seats }, (_, spot) => {
        // Position from the left (seats run right to left), used for the arc.
        // -1 is the far left seat and +1 the far right (two seats: ±0.5), so a
        // full table of seven curves no more steeply than three seats do.
        const fromLeft = seats - 1 - spot;
        const side = (fromLeft - (seats - 1) / 2) / Math.max(1, (seats - 1) / 2);
        const arc = { '--side': side, '--lift': side * side } as CSSProperties;
        return props.mode === 'betting' ? (
          <BettingSeat key={spot} spot={spot} style={arc} {...props} />
        ) : (
          <PlayingSeat key={spot} spot={spot} style={arc} {...props} />
        );
      })}
    </div>
  );
}

function BettingSeat({ spot, style, piles, pileRef, onBet, canBet, chip }: BettingProps & { spot: number; style: CSSProperties }) {
  const { onSpot, staked } = piles[spot];
  const open = canBet(spot);
  return (
    <div className="seat" style={style}>
      <div className="seat-hands" />
      <button
        type="button"
        className={`seat-circle betting ${staked > 0 ? 'has-bet' : ''} ${open ? '' : 'full'}`}
        onClick={() => onBet(spot)}
        aria-label={`Spot ${spot + 1}: bet ${formatChips(staked)}. Tap to add a ${formatChips(chip)} chip.`}
      >
        <SpotPile chips={onSpot} pileRef={pileRef(spot)} />
        <span className="seat-stake">{staked > 0 ? formatChips(staked) : ''}</span>
      </button>
    </div>
  );
}

const BADGE: Record<string, string> = { win: 'Win', blackjack: 'Blackjack', push: 'Push', lose: 'Lose', bust: 'Bust', surrender: 'Surrender' };

function PlayingSeat({ spot, style, game, busy, activeHandId, settled, items, totalText }: PlayingProps & { spot: number; style: CSSProperties }) {
  const hands = game.playerHands.filter((h) => h.spot === spot);
  const isActive = (hand: PlayerHand) =>
    hand.id === activeHandId ||
    (game.phase === 'insurance' && !busy && hand === game.insuranceHand);
  const seatActive = hands.some(isActive);
  const stake = seatStake(hands, settled);

  return (
    <div className={`seat ${hands.length === 0 ? 'sitting-out' : ''} ${seatActive ? 'active' : ''}`} style={style}>
      <div className={`seat-hands split-${Math.min(hands.length, 4)}`}>
        {hands.map((hand) => {
          const cards = items(hand);
          const active = isActive(hand);
          // Played and finished, while other hands are still being played.
          const finished = hand.done && game.phase === 'playerTurn' && !active;
          const outcome = settled ? hand.outcome : null;
          const profit = hand.payout - hand.bet;
          const badge = outcome && (profit > 0 ? `${BADGE[outcome]} +${formatChips(profit)}` : BADGE[outcome]);
          // On a narrow seat (a full table on a phone) the badge is just the winnings.
          const shortBadge = outcome && (profit > 0 ? `${outcome === 'blackjack' ? 'BJ ' : ''}+${formatChips(profit)}` : BADGE[outcome]);
          // "BJ" keeps the bubble small; the result badge spells out "Blackjack".
          const total = totalText(hand, cards).replace('Blackjack', 'BJ');
          return (
            // The hand's permanent ID: a split inserting a hand never re-creates the others.
            <div key={hand.id} className={`seat-hand ${active ? 'active' : ''} ${finished ? 'finished' : ''} ${outcome ? `outcome-${outcome}` : ''}`}>
              <div className="seat-cards">
                {cards.map((item, i) => (
                  // Each card sits a little higher and to the right of the one before: a fan rising from the circle.
                  <div key={item.id} className="fan" style={{ '--i': i } as CSSProperties}>
                    <PlayingCard card={item.card} faceDown={item.faceDown} moved={item.moved} />
                  </div>
                ))}
                {total && <span className="seat-total">{total}</span>}
              </div>
              {badge && (
                <span className={`seat-badge ${profit > 0 ? 'good' : profit < 0 ? 'bad' : ''}`} aria-label={badge}>
                  <span className="badge-long">{badge}</span>
                  <span className="badge-short" aria-hidden="true">
                    {shortBadge}
                  </span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className={`seat-circle ${seatActive ? 'active' : ''}`}>
        {/* Each hand's own chips, side by side: lost chips slide off, winnings slide in. */}
        <div className="seat-chips">
          {hands.map((hand) => {
            const outcome = settled ? hand.outcome : null;
            const won = outcome === 'win' || outcome === 'blackjack';
            const lost = outcome === 'lose' || outcome === 'bust' || outcome === 'surrender';
            return (
              <div key={hand.id} className="seat-chip-pair">
                <ChipStack amount={hand.bet} hideAmount stackClass={lost ? 'chips-lost' : ''} />
                {won && <ChipStack amount={hand.payout - hand.bet} hideAmount stackClass="chips-won" />}
              </div>
            );
          })}
        </div>
        {/* During the hand: what's bet. Once settled: what came back (nothing if it was lost, so a lost bet doesn't look stuck in the circle). */}
        <span className="seat-stake">{stake > 0 ? formatChips(stake) : ''}</span>
      </div>
    </div>
  );
}
