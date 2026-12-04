// The in-hand buttons: what each does, its keyboard shortcut, and whether the
// rules allow it right now (straight from the engine). The screen draws these
// and the keyboard shortcuts press them, so both follow the same rules.
import type { Action, BlackjackGame } from '../engine';

export interface ControlButton {
  label: string;
  action: Action;
  /** Keyboard shortcut (see shortcuts.ts). */
  shortcut: string;
  enabled: boolean;
  /** Tooltip, when there's something to explain. */
  title?: string;
}

/** The row of buttons during your turn. Everything waits while cards are moving (busy). */
export function playButtons(game: BlackjackGame, busy: boolean): ControlButton[] {
  const doubleOk = game.doubleAllowedByRules();
  const splitOk = game.splitAllowedByRules();
  const buttons: ControlButton[] = [
    { label: 'Hit', action: 'hit', shortcut: 'h', enabled: !busy && game.canHit() },
    { label: 'Stand', action: 'stand', shortcut: 's', enabled: !busy && game.canStand() },
    // Double and Split stay available when you're short of chips: pressing
    // them asks whether to buy in more (or double for less).
    {
      label: 'Double',
      action: 'double',
      shortcut: 'd',
      enabled: !busy && doubleOk,
      title: doubleOk && !game.canDouble() ? 'Not enough chips: buy in more or double for less' : undefined,
    },
    {
      label: 'Split',
      action: 'split',
      shortcut: 'p',
      enabled: !busy && splitOk,
      title: splitOk && !game.canSplit() ? 'Not enough chips: buy in more to split' : undefined,
    },
  ];
  // Only at tables with surrender, and only shown while it's on offer (your first two cards).
  if (game.rules.surrender === 'late' && game.canSurrender()) {
    buttons.push({
      label: 'Surrender',
      action: 'surrender',
      shortcut: 'r',
      enabled: !busy,
      title: 'Give up this hand and get half your bet back (R)',
    });
  }
  return buttons;
}

/** The insurance question's two buttons. */
export function insuranceButtons(game: BlackjackGame, busy: boolean, cost: string): ControlButton[] {
  return [
    { label: `Take insurance (${cost})`, action: 'insurance', shortcut: 'i', enabled: !busy && game.canTakeInsurance() },
    { label: 'No thanks', action: 'no-insurance', shortcut: 'n', enabled: !busy },
  ];
}
