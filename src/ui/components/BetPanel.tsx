import type { BlackjackGame } from '../../engine';
import { canAddChip, CHIP_VALUES } from '../chips';
import { formatChips } from '../format';
import { Chip, ChipStack } from './Chip';

interface Props {
  game: BlackjackGame;
  bet: number;
  onAddChip: (value: number) => void;
  onClear: () => void;
  onDeal: () => void;
  onReset: () => void;
}

/** Shown between rounds: build a bet from chips, then deal. */
export function BetPanel({ game, bet, onAddChip, onClear, onDeal, onReset }: Props) {
  const { minBet, maxBet } = game.rules;

  if (game.bankroll < minBet) {
    return (
      <div className="bet-panel">
        <p className="prompt">You're out of chips.</p>
        <button className="btn primary" onClick={onReset}>
          Start again with {formatChips(game.rules.startingBankroll)}
        </button>
      </div>
    );
  }

  const error = game.betError(bet);
  return (
    <div className="bet-panel">
      <div className="bet-current">
        {bet > 0 ? <ChipStack amount={bet} label="Bet" /> : <span className="bet-empty">Tap chips to bet</span>}
      </div>

      <div className="chip-rack" role="group" aria-label="Chips">
        {CHIP_VALUES.map((value) => (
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

      <div className="controls">
        <button className="btn" disabled={bet === 0} onClick={onClear}>
          Clear
        </button>
        <button className="btn primary" disabled={error !== null} onClick={onDeal}>
          {bet > 0 ? `Deal ${formatChips(bet)}` : 'Deal'}
        </button>
      </div>
      <div className="table-limits">
        Min {minBet} · Max {maxBet}
      </div>
    </div>
  );
}
