import { useEffect, useState } from 'react';
import type { BlackjackGame } from '../../engine';
import { CHIP_VALUES, type ChipValue } from '../chips';
import { formatChips } from '../format';
import { Chip } from './Chip';

interface Props {
  game: BlackjackGame;
  /** Total bet across all spots. */
  bet: number;
  /** Every spot has a bet within the limits and the chips have landed. */
  ready: boolean;
  /** The chips you can put down right now (the others are hidden). */
  chips: readonly ChipValue[];
  /** Not even the smallest chip or the table minimum: the tray shows Buy in instead. */
  needsBuyIn: boolean;
  /** Chips are still flying: Deal and Clear wait for them to land. */
  moving: boolean;
  /** After a hand, before your next bet: offer Deal again or Change bet. */
  afterHand: boolean;
  /** The trainer found something in the last hand (small screens: a button that opens it). */
  review?: { label: string; open: () => void };
  /** Last hand's bet, for the Deal button. */
  lastBet: number;
  canDealAgain: boolean;
  onDealAgain: () => void;
  onChangeBet: () => void;
  canDoubleBet: boolean;
  onDoubleBet: () => void;
  /** One spot: add the chip. Several spots: pick it (then tap a circle). */
  onAddChip: (value: ChipValue) => void;
  /** Several spots: the chip picked to drop on a circle (undefined with one spot). */
  pickedChip?: ChipValue;
  onClear: () => void;
  onDeal: () => void;
  /** Deal was pressed while chips were still flying: it deals as soon as they land. */
  dealQueued?: boolean;
  /** Left out where you can't buy in (Daily challenge, Heat). */
  onBuyIn?: () => void;
}

/**
 * Shown between hands. Right after a hand it's one big Deal button (same bet)
 * and a small Change bet. While you change it: your chips, Clear, Double it and
 * Deal. Two rows, like the buttons during a hand, so nothing jumps.
 */
export function BetPanel(props: Props) {
  const { game, bet, moving, lastBet } = props;
  const dealAgain = (
    <button className="btn primary" onClick={props.onDealAgain} title="Same bet again (Space)" data-shortcut="space">
      Deal {formatChips(lastBet)}
    </button>
  );
  return (
    <div className="bet-panel">
      <div className="top-row">
        {props.needsBuyIn ? (
          // Too few chips to bet: buy in right here instead of an empty tray.
          <TrayBuyIn
            text={
              game.bankroll < game.rules.minBet
                ? `Not enough chips for the ${formatChips(game.rules.minBet)} minimum.`
                : 'No chips left in your stack.'
            }
            onBuyIn={props.onBuyIn}
          />
        ) : props.afterHand ? (
          <>
            {props.review && (
              <button className="btn quiet review-button" onClick={props.review.open}>
                {props.review.label}
              </button>
            )}
            <button className="btn quiet" onClick={props.onChangeBet}>
              Change bet
            </button>
          </>
        ) : props.chips.length === 0 ? (
          <p className="prompt">Every circle is at the table maximum.</p>
        ) : (
          <ChipRack chips={props.chips} pickedChip={props.pickedChip} onChip={props.onAddChip} />
        )}
      </div>

      <div className="controls">
        {props.afterHand ? (
          props.canDealAgain ? (
            dealAgain
          ) : (
            <button className="btn primary" disabled={props.needsBuyIn} onClick={props.onChangeBet} data-shortcut="space">
              Choose a bet
            </button>
          )
        ) : bet === 0 && !moving ? (
          props.canDealAgain ? (
            dealAgain
          ) : (
            <button className="btn primary" disabled>
              Tap chips to bet
            </button>
          )
        ) : (
          <>
            <button className="btn" disabled={bet === 0 || moving} onClick={props.onClear}>
              Clear
            </button>
            <button className="btn" disabled={!props.canDoubleBet} onClick={props.onDoubleBet} aria-label="Double the bet">
              ×2
            </button>
            {/* Greyed out until the bet is within the table limits. Pressed while chips fly, it waits and deals when they land. */}
            <button className="btn primary wide" disabled={!props.ready || props.dealQueued} onClick={props.onDeal} title="Deal (Space)" data-shortcut="space">
              {props.dealQueued ? 'Dealing…' : `Deal ${formatChips(bet)}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * What the tray showed last time it was on screen. During a hand the tray is
 * replaced by the play buttons; when it comes back it starts from this, so
 * chips that changed in the meantime slide in or out instead of just appearing.
 */
let trayLastShown: readonly ChipValue[] | null = null;

interface RackProps {
  chips: readonly ChipValue[];
  pickedChip?: ChipValue;
  onChip: (value: ChipValue) => void;
}

/**
 * The tray of chips you can use. Every chip has a slot; a chip you can't use
 * has its slot folded shut (the chip shrinks and fades as the slot narrows),
 * so the others slide together smoothly instead of jumping. It opens again
 * when the chip is usable. Scrolls sideways if it doesn't fit.
 */
function ChipRack({ chips, pickedChip, onChip }: RackProps) {
  // Start as the tray looked last time it was on screen, then move to now a
  // moment later, so changes since then (bigger chips after a win) animate.
  const [shown, setShown] = useState<readonly ChipValue[]>(() => trayLastShown ?? chips);
  // The list as text: the effect re-runs only when the set of chips changes.
  const key = chips.join(',');
  useEffect(() => {
    const now = key === '' ? [] : (key.split(',').map(Number) as ChipValue[]);
    trayLastShown = now;
    // A short timer rather than requestAnimationFrame, which browsers pause in background tabs.
    const timer = setTimeout(() => setShown(now), 30);
    return () => clearTimeout(timer);
  }, [key]);

  return (
    <div className="chip-rack" role="group" aria-label="Chips">
      {CHIP_VALUES.map((value) => {
        const usable = shown.includes(value) && chips.includes(value);
        return (
          <span key={value} className={`chip-slot ${usable ? '' : 'gone'}`} inert={!usable} aria-hidden={!usable}>
            <button
              className={`chip-button ${pickedChip === value ? 'picked' : ''}`}
              disabled={!usable}
              tabIndex={usable ? undefined : -1}
              onClick={() => onChip(value)}
              aria-label={pickedChip === undefined ? `Add ${formatChips(value)} chip` : `Pick ${formatChips(value)} chip`}
              aria-pressed={pickedChip === undefined ? undefined : pickedChip === value}
            >
              <Chip value={value} />
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** The tray when you can't bet: a Buy in button. Once you've bought in, the chips slide in from empty. */
function TrayBuyIn({ text, onBuyIn }: { text: string; onBuyIn?: () => void }) {
  useEffect(() => {
    trayLastShown = [];
  }, []);
  return (
    <div className="chip-rack-buy-in">
      <span className="prompt">{text}</span>
      {onBuyIn && (
        <button className="btn primary" onClick={onBuyIn}>
          Buy in
        </button>
      )}
    </div>
  );
}
