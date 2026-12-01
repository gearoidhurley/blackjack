import type { BlackjackGame } from '../../engine';
import { formatChips } from '../format';

interface Props {
  game: BlackjackGame;
  act: (action: (game: BlackjackGame) => void) => void;
  bet: number;
  onReset: () => void;
}

/**
 * The action buttons. Which buttons appear depends on the phase, and whether
 * each is enabled comes straight from the engine (game.canHit() etc.), so the
 * screen can never allow a move the rules don't.
 */
export function Controls({ game, act, bet, onReset }: Props) {
  if (game.phase === 'betting' || game.phase === 'roundOver') {
    const error = game.betError(bet);
    if (error === 'Not enough chips') {
      return (
        <div className="controls">
          <button className="btn primary" onClick={onReset}>
            Out of chips: start again
          </button>
        </div>
      );
    }
    return (
      <div className="controls">
        <button className="btn primary" onClick={() => act((g) => g.startRound(bet))}>
          Deal ({formatChips(bet)})
        </button>
      </div>
    );
  }

  if (game.phase === 'insurance') {
    const cost = game.playerHands[0].bet / 2;
    return (
      <div className="controls">
        <p className="prompt">Dealer shows an ace. Insurance?</p>
        <button className="btn" disabled={!game.canTakeInsurance()} onClick={() => act((g) => g.resolveInsurance(true))}>
          Take insurance ({formatChips(cost)})
        </button>
        <button className="btn" onClick={() => act((g) => g.resolveInsurance(false))}>
          No thanks
        </button>
      </div>
    );
  }

  return (
    <div className="controls">
      <button className="btn" disabled={!game.canHit()} onClick={() => act((g) => g.hit())}>
        Hit
      </button>
      <button className="btn" disabled={!game.canStand()} onClick={() => act((g) => g.stand())}>
        Stand
      </button>
      <button className="btn" disabled={!game.canDouble()} onClick={() => act((g) => g.double())}>
        Double
      </button>
      <button className="btn" disabled={!game.canSplit()} onClick={() => act((g) => g.split())}>
        Split
      </button>
    </div>
  );
}
