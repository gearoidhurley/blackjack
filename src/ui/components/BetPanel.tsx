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
  /** After a hand, before your next bet: offer New bet / Rebet / Rebet x2. */
  showRebetMenu: boolean;
  /** Last hand's bet, for the Rebet button. */
  lastBet: number;
  canRebet: (times: 1 | 2) => boolean;
  /** One spot: add the chip. Several spots: pick it (then tap a circle). */
  onAddChip: (value: ChipValue) => void;
  /** Several spots: the chip picked to drop on a circle (undefined with one spot). */
  pickedChip?: ChipValue;
  onRebet: (times: 1 | 2) => void;
  onNewBet: () => void;
  onClear: () => void;
  onDeal: () => void;
  /** Deal was pressed while chips were still flying: it deals as soon as they land. */
  dealQueued?: boolean;
  /** Left out where you can't buy in (Daily challenge, Heat). */
  onBuyIn?: () => void;
}

/**
 * Shown between rounds. Right after a hand: the chips plus New bet / Rebet.
 * Once you start betting (any of those, or a chip), the menu closes and it's
 * just your chips, Clear and Deal.
 */
export function BetPanel(props: Props) {
  const { game, bet, moving, showRebetMenu, lastBet, canRebet } = props;
  const ready = props.ready;
  const cantCover = "You can't cover that bet right now";
  return (
    <div className="bet-panel">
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
      ) : props.chips.length === 0 ? (
        <div className="chip-rack-buy-in">
          <span className="prompt">Every circle is at the table maximum.</span>
        </div>
      ) : (
        <ChipRack
          chips={props.chips}
          pickedChip={props.pickedChip}
          onChip={props.onAddChip}
        />
      )}

      <div className="controls">
        {showRebetMenu ? (
          <>
            <button className="btn" onClick={props.onNewBet}>
              New bet
            </button>
            <button
              className="btn primary"
              disabled={!canRebet(1)}
              onClick={() => props.onRebet(1)}
              title={canRebet(1) ? 'Same chips as last hand (Space)' : cantCover}
              data-shortcut="space"
            >
              Rebet {formatChips(lastBet)}
            </button>
            <button
              className="btn"
              disabled={!canRebet(2)}
              onClick={() => props.onRebet(2)}
              title={canRebet(2) ? 'Last hand’s chips, twice' : cantCover}
            >
              Rebet ×2
            </button>
          </>
        ) : (
          <>
            <button className="btn" disabled={bet === 0 || moving} onClick={props.onClear}>
              Clear
            </button>
            {/* Greyed out until the bet is within the table limits. Pressed while chips fly, it waits and deals when they land. */}
            <button className="btn primary" disabled={!ready || props.dealQueued} onClick={props.onDeal} title="Deal (Space)" data-shortcut="space">
              {props.dealQueued ? 'Dealing…' : bet > 0 ? `Deal ${formatChips(bet)}` : 'Tap chips to bet'}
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
