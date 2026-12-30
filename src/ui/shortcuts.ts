// Keyboard shortcuts (for laptops).
//
// A shortcut never does anything by itself: it presses the on-screen button
// that carries that shortcut (data-shortcut="h"), and only if that button is
// showing and enabled. So a shortcut always follows exactly the same rules as
// the button: greyed out or hidden = the key does nothing.

export interface Shortcut {
  /** The key to press, as shown in the list. */
  key: string;
  /** What it does. */
  label: string;
  /** The value of the button's data-shortcut attribute. */
  id: string;
}

export const SHORTCUTS: readonly Shortcut[] = [
  { key: 'H', label: 'Hit', id: 'h' },
  { key: 'S', label: 'Stand', id: 's' },
  { key: 'D', label: 'Double', id: 'd' },
  { key: 'P', label: 'Split', id: 'p' },
  { key: 'R', label: 'Surrender', id: 'r' },
  { key: 'I', label: 'Take insurance', id: 'i' },
  { key: 'N', label: 'No insurance', id: 'n' },
  { key: 'Space', label: 'Deal (the same bet again after a hand)', id: 'space' },
];

const IDS = new Set(SHORTCUTS.map((s) => s.id));

export interface KeyPress {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
}

/** The shortcut a key press stands for, or null (other keys, Ctrl/Cmd/Alt combinations, a held-down key). */
export function shortcutFor(e: KeyPress): string | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
  const id = e.key === ' ' || e.key === 'Spacebar' ? 'space' : e.key.toLowerCase();
  return IDS.has(id) ? id : null;
}

export interface ShortcutButton {
  shortcut: string;
  disabled: boolean;
  /** On screen (not hidden). */
  visible: boolean;
}

/** The button a shortcut presses: the first one showing and enabled with that shortcut. */
export function buttonFor<T extends ShortcutButton>(buttons: readonly T[], id: string): T | undefined {
  return buttons.find((b) => b.shortcut === id && b.visible && !b.disabled);
}

/** Typing in a box, or a panel (Settings, History…) is open: shortcuts are off. */
function shortcutsOff(target: EventTarget | null): boolean {
  if (document.querySelector('dialog[open]')) return true;
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Listen for shortcut keys on the whole page. Returns a function that stops
 * listening.
 */
export function listenForShortcuts(): () => void {
  let pressedSpace = false;
  const onKeyDown = (e: KeyboardEvent) => {
    const id = shortcutFor(e);
    if (!id || shortcutsOff(e.target)) return;
    const elements = [...document.querySelectorAll<HTMLButtonElement>('button[data-shortcut]')];
    const buttons = elements.map((el) => ({
      el,
      shortcut: el.dataset.shortcut ?? '',
      disabled: el.disabled,
      visible: el.getClientRects().length > 0,
    }));
    const target = buttonFor(buttons, id);
    if (!target) return;
    // Space would also "click" whichever button has focus (a chip, say), so it's ours when it presses something.
    if (id === 'space') {
      e.preventDefault();
      pressedSpace = true;
    }
    target.el.click();
  };
  // The browser presses a focused button when Space comes back up; we've already acted on it.
  const onKeyUp = (e: KeyboardEvent) => {
    if (pressedSpace && (e.key === ' ' || e.key === 'Spacebar')) {
      e.preventDefault();
      pressedSpace = false;
    }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
