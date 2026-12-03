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
  /** Can this chip go on the chosen circle? */
  canAdd: (value: ChipValue) => boolean;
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
  onBuyIn: () => void;
}

/**
 * Shown between rounds. Right after a hand: the chips plus New bet / Rebet.
 * Once you start betting (any of those, or a chip), the menu closes and it's
 * just your chips, Clear and Deal.
 */
export function BetPanel(props: Props) {
  const { game, bet, moving, showRebetMenu, lastBet, canRebet } = props;
  const { minBet } = game.rules;

  if (game.bankroll < minBet && bet === 0) {
    return (
      <div className="bet-panel">
        <p className="prompt">You're out of chips.</p>
        <button className="btn primary" onClick={props.onBuyIn}>
          Buy in more
        </button>
      </div>
    );
  }

  const ready = props.ready;
  const cantCover = "You can't cover that bet right now";
  return (
    <div className="bet-panel">
      {/* Every chip; ones over the table maximum or your bankroll are greyed out. Scrolls sideways if it doesn't fit. */}
      <div className="chip-rack" role="group" aria-label="Chips">
        {CHIP_VALUES.map((value) => (
          <button
            key={value}
            className={`chip-button ${props.pickedChip === value ? 'picked' : ''}`}
            disabled={!props.canAdd(value)}
            onClick={() => props.onAddChip(value)}
            aria-label={props.pickedChip === undefined ? `Add ${formatChips(value)} chip` : `Pick ${formatChips(value)} chip`}
            aria-pressed={props.pickedChip === undefined ? undefined : props.pickedChip === value}
          >
            <Chip value={value} />
          </button>
        ))}
      </div>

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
              title={canRebet(1) ? 'Same chips as last hand' : cantCover}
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
            {/* Greyed out until the bet is within the table limits and the chips have landed. */}
            <button className="btn primary" disabled={!ready} onClick={props.onDeal}>
              {bet > 0 ? `Deal ${formatChips(bet)}` : 'Tap chips to bet'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
