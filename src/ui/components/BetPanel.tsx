import type { BlackjackGame } from '../../engine';
import { canAddChip, rackChips, type ChipValue } from '../chips';
import { formatChips } from '../format';
import { Chip } from './Chip';

interface Props {
  game: BlackjackGame;
  bet: number;
  /** Chips are still flying: Deal and Clear wait for them to land. */
  moving: boolean;
  /** Last hand's bet, for the Rebet buttons (0 = none yet). */
  lastBet: number;
  canRebet: (times: 1 | 2) => boolean;
  /** The chips in the circle came from Rebet, so Clear reads "New bet". */
  fromRebet: boolean;
  onAddChip: (value: ChipValue) => void;
  onRebet: (times: 1 | 2) => void;
  onClear: () => void;
  onDeal: () => void;
  onBuyIn: () => void;
}

/** Shown between rounds: build a bet from chips (or Rebet), then deal. */
export function BetPanel(props: Props) {
  const { game, bet, moving, lastBet, canRebet, fromRebet, onAddChip, onRebet, onClear, onDeal, onBuyIn } = props;
  const { minBet } = game.rules;

  if (game.bankroll < minBet && bet === 0) {
    return (
      <div className="bet-panel">
        <p className="prompt">You're out of chips.</p>
        <button className="btn primary" onClick={onBuyIn}>
          Buy in more
        </button>
      </div>
    );
  }

  const error = game.betError(bet);
  const cantCover = "You can't cover that bet right now";
  return (
    <div className="bet-panel">
      <div className="chip-rack" role="group" aria-label="Chips">
        {rackChips(game.rules).map((value) => (
          <button
            key={value}
            className="chip-button"
            disabled={!canAddChip(bet, value, game.bankroll, game.rules)}
            onClick={() => onAddChip(value)}
            aria-label={`Add ${value} chip`}
          >
            <Chip value={value} />
          </button>
        ))}
      </div>

      {/* Say why Deal is greyed out, e.g. after the minimum was raised. */}
      {bet > 0 && !moving && error && <p className="bet-hint">{error}</p>}
      <div className="controls">
        {bet === 0 && lastBet > 0 ? (
          // Empty circle after a hand: put last hand's chips back out.
          <>
            <button
              className="btn primary"
              disabled={!canRebet(1)}
              onClick={() => onRebet(1)}
              title={canRebet(1) ? 'Same chips as last hand' : cantCover}
            >
              Rebet {formatChips(lastBet)}
            </button>
            <button
              className="btn"
              disabled={!canRebet(2)}
              onClick={() => onRebet(2)}
              title={canRebet(2) ? 'Last hand’s chips, twice' : cantCover}
            >
              Rebet ×2
            </button>
          </>
        ) : (
          <>
            <button className="btn" disabled={bet === 0 || moving} onClick={onClear}>
              {fromRebet ? 'New bet' : 'Clear'}
            </button>
            <button className="btn primary" disabled={error !== null || moving} onClick={onDeal}>
              {bet > 0 ? `Deal ${formatChips(bet)}` : 'Tap chips to bet'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
