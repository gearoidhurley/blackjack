import type { Action, BlackjackGame } from '../../engine';
import { insuranceButtons, playButtons, type ControlButton } from '../controlButtons';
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
 * engine (game.canHit() etc.), so the screen can never allow a move the rules
 * don't. Keyboard shortcuts press these same buttons.
 */
export function Controls({ game, play, busy = false }: Props) {
  // While cards are moving we always show the normal row, disabled. That way
  // the insurance question doesn't give away the dealer's ace before it lands.
  if (game.phase === 'insurance' && !busy) {
    const cost = formatChips((game.insuranceHand?.bet ?? 0) / 2);
    // With several spots, each is asked in turn (the hand being asked is highlighted).
    const which = game.spotCount > 1 ? ` Insurance for spot ${game.insuranceSpot + 1} of ${game.spotCount}?` : ' Insurance?';
    return (
      <div className="play-panel">
        <div className="top-row">
          <p className="prompt">Dealer shows an ace.{which}</p>
        </div>
        <div className="controls">
          {insuranceButtons(game, busy, cost).map((b) => (
            <PlayButton key={b.action} button={b} play={play} />
          ))}
        </div>
      </div>
    );
  }

  // Hit and Stand never move. The others sit above them, only while the rules allow them.
  const buttons = playButtons(game, busy);
  const main = buttons.filter((b) => b.action === 'hit' || b.action === 'stand');
  const extra = buttons.filter((b) => !main.includes(b) && b.enabled);
  return (
    <div className="play-panel">
      <div className="top-row">
        {extra.map((b) => (
          <PlayButton key={b.action} button={b} play={play} className="quiet" />
        ))}
      </div>
      <div className="controls">
        {main.map((b) => (
          <PlayButton key={b.action} button={b} play={play} className={b.action === 'hit' ? 'primary' : ''} />
        ))}
      </div>
    </div>
  );
}

function PlayButton({ button, play, className = '' }: { button: ControlButton; play: (action: Action) => void; className?: string }) {
  return (
    <button
      className={`btn ${className}`}
      disabled={!button.enabled}
      onClick={() => play(button.action)}
      title={button.title ?? `${button.label} (${button.shortcut.toUpperCase()})`}
      data-shortcut={button.shortcut}
    >
      {button.label}
    </button>
  );
}
