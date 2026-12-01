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

interface StackProps {
  amount: number;
  label?: string;
  /** Extra class for the chips only (not the label), used for win/lose animations. */
  stackClass?: string;
}

/** A stack of chips making up an amount, with the amount written beside it. */
export function ChipStack({ amount, label, stackClass = '' }: StackProps) {
  const { chips } = chipBreakdown(amount);
  // Cap the height so huge bets stay tidy.
  const shown = chips.slice(0, 8);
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
      <span className="chip-stack-label">
        {label ? `${label}${label === '+' ? '' : ' '}` : ''}
        {formatChips(amount)}
      </span>
    </div>
  );
}
