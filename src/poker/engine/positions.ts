// Names for the seats, by where they are from the button.
export type Position = 'UTG' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB';
/** In the order they act before the flop. */
export const POSITIONS: readonly Position[] = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

/** The position of each seat, or null for a seat that wasn't dealt in. With fewer than six players the early ones go first. */
export function positionsAt(dealtIn: boolean[], button: number): (Position | null)[] {
  const n = dealtIn.length;
  // Clockwise, starting left of the button, so the small blind is first and the button last.
  const order = Array.from({ length: n }, (_, i) => (button + 1 + i) % n).filter((seat) => dealtIn[seat]);
  const names: Position[] =
    order.length === 2 ? ['BB', 'SB'] : ['SB', 'BB', ...(['UTG', 'HJ', 'CO'] as const).slice(6 - order.length), 'BTN'];
  return dealtIn.map((_, seat) => names[order.indexOf(seat)] ?? null);
}
