import type { CSSProperties } from 'react';
import { Chip } from './Chip';
import type { ChipValue } from '../chips';

const VALUES: readonly ChipValue[] = [1000, 100, 25, 500, 5];

/** Where each chip flies: a fan upwards and out, near ones and far ones mixed. */
const PIECES = Array.from({ length: 18 }, (_, i) => {
  const angle = (-168 + i * (156 / 17)) * (Math.PI / 180);
  const reach = 0.65 + ((i * 7) % 5) * 0.14;
  return {
    x: Math.cos(angle) * reach,
    y: Math.sin(angle) * reach,
    turn: ((i * 97) % 5) * 180 - 360,
    value: VALUES[i % VALUES.length],
  };
});

/** The blackjack moment: gold light, the word, and chips bursting out. Decoration only. */
export function GoldBurst() {
  return (
    <div className="gold-burst" aria-hidden="true">
      <div className="gold-light" />
      {PIECES.map((p, i) => (
        <span
          key={i}
          className="burst-chip"
          style={{ '--bx': p.x.toFixed(3), '--by': p.y.toFixed(3), '--turn': `${p.turn}deg`, '--n': i } as CSSProperties}
        >
          <Chip value={p.value} small />
        </span>
      ))}
      <strong>Blackjack!</strong>
    </div>
  );
}
