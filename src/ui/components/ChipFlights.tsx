import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { Flight } from '../animation/chipMotion';
import { Chip, PILE_MAX } from './Chip';

/** Size of a small chip (see .chip.small in styles.css) and the gap between chips in a pile. */
const CHIP = 26;
const PILE_STEP = 4;

export interface Point {
  x: number;
  y: number;
}

/** The middle of an element on screen. */
function centre(el: Element | null): Point | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Where chip number `index` (0 = bottom) sits in the circle's pile. */
function pileSpot(pile: Element | null, index: number): Point | null {
  if (!pile) return null;
  const r = pile.getBoundingClientRect();
  // On small seats the pile is drawn smaller: measure how much.
  const scale = r.width > 0 ? r.width / CHIP : 1;
  const level = Math.min(index, PILE_MAX - 1); // a full pile stops growing
  return { x: r.left + r.width / 2, y: r.bottom - ((CHIP / 2 + level * PILE_STEP) * scale) };
}

interface Props {
  flights: Flight[];
  duration: number;
  /** Your chip stack, and the pile in each betting circle (by spot). */
  stack: RefObject<HTMLElement | null>;
  piles: RefObject<(HTMLElement | null)[]>;
}

/**
 * Chips in the air. Each one is drawn on top of everything, measured from
 * where it starts to where it ends, and moved with the browser's animation
 * engine. When it lands it disappears from here and appears in the pile.
 */
export function ChipFlights({ flights, duration, stack, piles }: Props) {
  return (
    <div className="chip-flights" aria-hidden="true">
      {flights.map(({ move, direction, pileIndex }) => {
        const home = () => centre(stack.current);
        const spot = () => pileSpot(piles.current[move.spot] ?? null, pileIndex);
        return (
          <FlyingChip
            key={move.id}
            value={move.value}
            from={direction === 'out' ? home : spot}
            to={direction === 'out' ? spot : home}
            startAt={move.leaveAt}
            duration={duration}
          />
        );
      })}
    </div>
  );
}

interface FlyingProps {
  value: number;
  from: () => Point | null;
  to: () => Point | null;
  /** performance.now() time it set off. */
  startAt: number;
  duration: number;
}

function FlyingChip({ value, from, to, startAt, duration }: FlyingProps) {
  const el = useRef<HTMLSpanElement>(null);

  // Measure once, when the chip takes off (positions can't be known before the page is drawn).
  useLayoutEffect(() => {
    const node = el.current;
    const a = from();
    const b = to();
    if (!node || !a || !b) return;
    node.style.left = `${a.x - CHIP / 2}px`;
    node.style.top = `${a.y - CHIP / 2}px`;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    // A little arc: the chip lifts slightly on its way, like it's being tossed.
    const animation = node.animate(
      [
        { transform: 'translate(0, 0) scale(1)' },
        { transform: `translate(${dx / 2}px, ${dy / 2 - 24}px) scale(1.12)`, offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px) scale(1)` },
      ],
      // If the screen updated a moment late, start that much of the way through.
      { duration, delay: Math.min(0, startAt - performance.now()), easing: 'ease-in-out', fill: 'both' },
    );
    return () => animation.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured once at take-off on purpose
  }, []);

  return (
    <span ref={el} className="flying-chip">
      <Chip value={value} small />
    </span>
  );
}
