import type { Action, BlackjackGame } from '../../engine';
import { formatChips } from '../format';

interface Props {
  game: BlackjackGame;
  /** Make a play (the game notes it for the trainer, then does it). */
  play: (action: Action) => void;
  /** True while cards are still moving: every button waits. */
  busy?: boolean;
}

/**
 * The in-round buttons (betting has its own panel). Which buttons appear
 * depends on the phase, and whether each is enabled comes straight from the
 * engine (game.canHit() etc.), so the screen can never allow a move the rules don't.
 */
export function Controls({ game, play, busy = false }: Props) {
  // While cards are moving we always show the normal row, disabled. That way
  // the insurance question doesn't give away the dealer's ace before it lands.
  if (game.phase === 'insurance' && !busy) {
    const cost = (game.insuranceHand?.bet ?? 0) / 2;
    // With several spots, each is asked in turn (the hand being asked is highlighted).
    const which = game.spotCount > 1 ? ` Insurance for spot ${game.insuranceSpot + 1} of ${game.spotCount}?` : ' Insurance?';
    return (
      <div className="controls">
        <p className="prompt">Dealer shows an ace.{which}</p>
        <button className="btn" disabled={busy || !game.canTakeInsurance()} onClick={() => play('insurance')}>
          Take insurance ({formatChips(cost)})
        </button>
        <button className="btn" disabled={busy} onClick={() => play('no-insurance')}>
          No thanks
        </button>
      </div>
    );
  }

  return (
    <div className="controls">
      <button className="btn" disabled={busy || !game.canHit()} onClick={() => play('hit')}>
        Hit
      </button>
      <button className="btn" disabled={busy || !game.canStand()} onClick={() => play('stand')}>
        Stand
      </button>
      {/* Double and Split stay available when you're short of chips: pressing
          them asks whether to buy in more (or double for less). */}
      <button
        className="btn"
        disabled={busy || !game.doubleAllowedByRules()}
        onClick={() => play('double')}
        title={game.doubleAllowedByRules() && !game.canDouble() ? 'Not enough chips: buy in more or double for less' : undefined}
      >
        Double
      </button>
      <button
        className="btn"
        disabled={busy || !game.splitAllowedByRules()}
        onClick={() => play('split')}
        title={game.splitAllowedByRules() && !game.canSplit() ? 'Not enough chips: buy in more to split' : undefined}
      >
        Split
      </button>
    </div>
  );
}
