import { describe, expect, it } from 'vitest';
import { BlackjackGame, Shoe } from '../engine';
import { cards } from '../engine/__tests__/helpers';
import { insuranceButtons, playButtons } from './controlButtons';
import { buttonFor, SHORTCUTS, shortcutFor } from './shortcuts';

describe('keyboard shortcuts', () => {
  it('maps each key to its shortcut (either case), Space included', () => {
    expect(['h', 'S', 'd', 'P', 'r', 'i', 'N'].map((key) => shortcutFor({ key }))).toEqual(['h', 's', 'd', 'p', 'r', 'i', 'n']);
    expect(shortcutFor({ key: ' ' })).toBe('space');
  });

  it('ignores other keys, Ctrl/Cmd/Alt combinations (Cmd+S, Ctrl+R…) and a held-down key', () => {
    expect(shortcutFor({ key: 'x' })).toBeNull();
    expect(shortcutFor({ key: 'Enter' })).toBeNull();
    expect(shortcutFor({ key: 's', metaKey: true })).toBeNull();
    expect(shortcutFor({ key: 'r', ctrlKey: true })).toBeNull();
    expect(shortcutFor({ key: 'h', altKey: true })).toBeNull();
    expect(shortcutFor({ key: 'h', repeat: true })).toBeNull();
  });

  it('presses only a button that is showing and enabled', () => {
    const buttons = [
      { name: 'hidden deal', shortcut: 'space', disabled: false, visible: false },
      { name: 'greyed rebet', shortcut: 'space', disabled: true, visible: true },
      { name: 'deal', shortcut: 'space', disabled: false, visible: true },
    ];
    expect(buttonFor(buttons, 'space')?.name).toBe('deal');
    expect(buttonFor(buttons.slice(0, 2), 'space')).toBeUndefined(); // disabled or hidden: nothing happens
  });

  it('H, S, D, P press Hit, Stand, Double, Split, enabled exactly when the rules allow', () => {
    // 8,8 vs 6: everything allowed.
    const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards('8', '6', '8', '10', '3', '4')) });
    game.startRound(10);
    const press = (key: string, busy = false) => buttonFor(
      playButtons(game, busy).map((b) => ({ ...b, disabled: !b.enabled, visible: true })),
      shortcutFor({ key })!,
    );
    expect(['h', 's', 'd', 'p'].map((k) => press(k)?.action)).toEqual(['hit', 'stand', 'double', 'split']);
    // While cards are moving, every key does nothing (like the greyed buttons).
    expect(['h', 's', 'd', 'p'].map((k) => press(k, true))).toEqual([undefined, undefined, undefined, undefined]);
    // After a hit there are three cards: no double, no split.
    game.hit();
    expect(press('d')).toBeUndefined();
    expect(press('p')).toBeUndefined();
    expect(press('h')?.action).toBe('hit');
  });

  it('I and N answer insurance', () => {
    // 10,9 vs dealer ace (hole 7).
    const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards('10', 'A', '9', '7')) });
    game.startRound(10);
    expect(game.phase).toBe('insurance');
    const buttons = insuranceButtons(game, false, '5').map((b) => ({ ...b, disabled: !b.enabled, visible: true }));
    expect(buttonFor(buttons, 'i')?.action).toBe('insurance');
    expect(buttonFor(buttons, 'n')?.action).toBe('no-insurance');
  });

  it('every shortcut in the "?" list has its own key', () => {
    const ids = SHORTCUTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
