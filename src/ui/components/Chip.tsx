import { chipBreakdown } from '../chips';
import { formatChips } from '../format';

/** A single casino chip, drawn with CSS. Colour comes from its value. */
export function Chip({ value, small }: { value: number; small?: boolean }) {
  return (
    <span className={`chip chip-${value} ${small ? 'small' : ''}`}>
      <span className="chip-face">{value}</span>
    </span>
  );
}

/** A stack of chips making up an amount, with the amount written beside it. */
export function ChipStack({ amount, label }: { amount: number; label?: string }) {
  const { chips } = chipBreakdown(amount);
  // Show the biggest chips at the bottom; cap the height so huge bets stay tidy.
  const shown = chips.slice(0, 8);
  return (
    <div className="chip-stack-wrap">
      <div className="chip-stack" style={{ height: 30 + (shown.length - 1) * 4 }}>
        {shown.map((value, i) => (
          <span key={i} className="chip-in-stack" style={{ bottom: i * 4 }}>
            <Chip value={value} small />
          </span>
        ))}
      </div>
      <span className="chip-stack-label">
        {label ? `${label} ` : ''}
        {formatChips(amount)}
      </span>
    </div>
  );
}
