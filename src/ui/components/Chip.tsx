import type { Ref } from 'react';
import { chipBreakdown, chipLabel, type ChipValue } from '../chips';
import { formatChips } from '../format';

/**
 * A single casino chip, drawn with CSS: coloured rim with white edge inserts,
 * a dashed inner ring, and the value on a light centre inlay. Each
 * denomination has its own colour (see styles.css).
 */
export function Chip({ value, small }: { value: number; small?: boolean }) {
  const label = chipLabel(value);
  return (
    <span className={`chip chip-${value} ${small ? 'small' : ''}`}>
      <span className="chip-face">
        <span className={`chip-value ${label.length >= 4 ? 'long' : ''}`}>{label}</span>
      </span>
    </span>
  );
}

interface StackProps {
  amount: number;
  label?: string;
  /** Extra class for the chips only (not the label), used for win/lose animations. */
  stackClass?: string;
  /** Just the chips, no amount written beside them. */
  hideAmount?: boolean;
}

/** A stack of chips making up an amount, with the amount written beside it. */
export function ChipStack({ amount, label, stackClass = '', hideAmount }: StackProps) {
  // Cap the height so huge bets stay tidy.
  const shown = chipBreakdown(amount).chips.slice(0, 8);
  return (
    <div className="chip-stack-wrap">
      <div className={`chip-stack ${stackClass}`} style={{ height: 30 + Math.max(0, shown.length - 1) * 4 }}>
        {shown.map((value, i) => (
          // Each chip drops onto the stack when it first appears.
          <span key={i} className="chip-in-stack" style={{ bottom: i * 4 }}>
            <Chip value={value} small />
          </span>
        ))}
      </div>
      {!hideAmount && (
        <span className="chip-stack-label">
          {label ? `${label}${label === '+' ? '' : ' '}` : ''}
          {formatChips(amount)}
        </span>
      )}
    </div>
  );
}

/** Taller than this and the pile just stops growing (the stake is written underneath). */
export const PILE_MAX = 10;

/**
 * The chips in the betting circle, exactly as placed (bottom first). The pile
 * is always there, even empty, so flying chips have somewhere to aim for.
 */
export function SpotPile({ chips, pileRef }: { chips: ChipValue[]; pileRef: Ref<HTMLDivElement> }) {
  const shown = chips.slice(0, PILE_MAX);
  return (
    <div ref={pileRef} className="chip-stack spot-pile" style={{ height: 26 + Math.max(0, shown.length - 1) * 4 }}>
      {shown.map((value, i) => (
        // No drop-in here: these chips arrive by flying in.
        <span key={i} className="chip-in-stack landed" style={{ bottom: i * 4 }}>
          <Chip value={value} small />
        </span>
      ))}
    </div>
  );
}

/**
 * Your own chips, in the table's corner: your bankroll as a few columns of
 * chips, biggest value first. Bet chips fly out of here and back into it.
 */
export function ChipTray({ amount, trayRef }: { amount: number; trayRef: Ref<HTMLDivElement> }) {
  const counts = new Map<ChipValue, number>();
  for (const value of chipBreakdown(Math.max(0, Math.floor(amount))).chips) counts.set(value, (counts.get(value) ?? 0) + 1);
  const columns = [...counts.entries()].slice(0, 4);
  return (
    <div className="chip-tray" title={`Your chips: ${formatChips(amount)}`}>
      <div ref={trayRef} className="chip-tray-columns">
        {columns.length === 0 && <span className="chip-tray-empty" />}
        {columns.map(([value, count]) => (
          <div key={value} className="chip-stack" style={{ height: 26 + (Math.min(count, 5) - 1) * 4 }}>
            {Array.from({ length: Math.min(count, 5) }, (_, i) => (
              <span key={i} className="chip-in-stack landed" style={{ bottom: i * 4 }}>
                <Chip value={value} small />
              </span>
            ))}
          </div>
        ))}
      </div>
      <span className="chip-tray-label">Your chips</span>
    </div>
  );
}
