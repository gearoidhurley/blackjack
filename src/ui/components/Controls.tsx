import type { BlackjackGame } from '../../engine';
import { formatChips } from '../format';

interface Props {
  game: BlackjackGame;
  act: (action: (game: BlackjackGame) => void) => void;
  /** True while cards are still moving: every button waits. */
  busy?: boolean;
}

/**
 * The in-round buttons (betting has its own panel). Which buttons appear
 * depends on the phase, and whether each is enabled comes straight from the
 * engine (game.canHit() etc.), so the screen can never allow a move the rules don't.
 */
export function Controls({ game, act, busy = false }: Props) {
  // While cards are moving we always show the normal row, disabled. That way
  // the insurance question doesn't give away the dealer's ace before it lands.
  if (game.phase === 'insurance' && !busy) {
    const cost = game.playerHands[0].bet / 2;
    return (
      <div className="controls">
        <p className="prompt">Dealer shows an ace. Insurance?</p>
        <button className="btn" disabled={busy || !game.canTakeInsurance()} onClick={() => act((g) => g.resolveInsurance(true))}>
          Take insurance ({formatChips(cost)})
        </button>
        <button className="btn" disabled={busy} onClick={() => act((g) => g.resolveInsurance(false))}>
          No thanks
        </button>
      </div>
    );
  }

  return (
    <div className="controls">
      <button className="btn" disabled={busy || !game.canHit()} onClick={() => act((g) => g.hit())}>
        Hit
      </button>
      <button className="btn" disabled={busy || !game.canStand()} onClick={() => act((g) => g.stand())}>
        Stand
      </button>
      <button className="btn" disabled={busy || !game.canDouble()} onClick={() => act((g) => g.double())}>
        Double
      </button>
      <button className="btn" disabled={busy || !game.canSplit()} onClick={() => act((g) => g.split())}>
        Split
      </button>
    </div>
  );
}
