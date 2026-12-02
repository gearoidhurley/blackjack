import type { CountView } from '../countView';

interface Props {
  show: boolean;
  onToggle: (show: boolean) => void;
  view: CountView;
}

/** "+3", "−2" or "0" (true count with one decimal). */
function signed(value: number, decimals = 0): string {
  const rounded = Number(value.toFixed(decimals));
  if (rounded === 0) return (0).toFixed(decimals); // never show "−0.0"
  const text = Math.abs(rounded).toFixed(decimals);
  return rounded > 0 ? `+${text}` : `−${text}`;
}

const tone = (value: number) => (value > 0.05 ? 'good' : value < -0.05 ? 'bad' : '');

/** The Hi-Lo count: a switch you can flip at any time, and the panel it shows. */
export function CountPanel({ show, onToggle, view }: Props) {
  return (
    <div className="count-corner">
      <label className="switch">
        <input type="checkbox" role="switch" checked={show} onChange={(e) => onToggle(e.target.checked)} />
        <span className="switch-track" aria-hidden="true" />
        <span className="switch-text">Count</span>
      </label>

      {show && (
        <dl className="count-panel" aria-label="Hi-Lo count">
          <dt>Running</dt>
          <dd className={tone(view.running)}>{signed(view.running)}</dd>
          <dt>Decks left</dt>
          <dd>{view.decksRemaining.toFixed(1)}</dd>
          <dt title="Running count ÷ decks left">True</dt>
          <dd className={tone(view.trueCount)}>{signed(view.trueCount, 1)}</dd>
        </dl>
      )}
    </div>
  );
}
