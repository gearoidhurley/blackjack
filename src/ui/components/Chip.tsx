import type { CSSProperties, Ref } from 'react';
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

interface BetChipProps {
  amount: number;
  className?: string;
  /** Winnings: written as "+25". */
  plus?: boolean;
  onTap?: () => void;
}

/** A bet as one big chip with the whole amount written on it, on top of a few more if the bet needs them. */
export function BetChip({ amount, className = '', plus, onTap }: BetChipProps) {
  const { chips } = chipBreakdown(amount);
  const text = `${plus ? '+' : ''}${formatChips(amount)}`;
  const style = { '--under': Math.min(chips.length - 1, 4) } as CSSProperties;
  const chip = (
    <span className={`chip chip-${chips[0] ?? 1}`}>
      <span className="chip-face">
        <span className={`chip-value ${text.length >= 5 ? 'longer' : text.length >= 4 ? 'long' : ''}`}>{text}</span>
      </span>
    </span>
  );
  return onTap ? (
    <button type="button" className={`bet-chip ${className}`} style={style} onClick={onTap} aria-label={`Bet ${text}. Tap to change it`}>
      {chip}
    </button>
  ) : (
    <span className={`bet-chip ${className}`} style={style}>
      {chip}
    </span>
  );
}
