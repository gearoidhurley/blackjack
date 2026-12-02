import type { BlackjackGame } from '../../engine';
import { canAddChip, rackChips } from '../chips';
import { formatChips } from '../format';
import { Chip } from './Chip';

interface Props {
  game: BlackjackGame;
  bet: number;
  onAddChip: (value: number) => void;
  onClear: () => void;
  onDeal: () => void;
  onBuyIn: () => void;
}

/** Shown between rounds: build a bet from chips, then deal. */
export function BetPanel({ game, bet, onAddChip, onClear, onDeal, onBuyIn }: Props) {
  const { minBet } = game.rules;

  if (game.bankroll < minBet) {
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
      {bet > 0 && error && <p className="bet-hint">{error}</p>}
      <div className="controls">
        <button className="btn" disabled={bet === 0} onClick={onClear}>
          Clear
        </button>
        <button className="btn primary" disabled={error !== null} onClick={onDeal}>
          {bet > 0 ? `Deal ${formatChips(bet)}` : 'Tap chips to bet'}
        </button>
      </div>
    </div>
  );
}
