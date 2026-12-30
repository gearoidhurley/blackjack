import type { CountView } from '../countView';

/** "+3", "−2" or "0" (true count with one decimal). */
function signed(value: number, decimals = 0): string {
  const rounded = Number(value.toFixed(decimals));
  if (rounded === 0) return (0).toFixed(decimals); // never show "−0.0"
  const text = Math.abs(rounded).toFixed(decimals);
  return rounded > 0 ? `+${text}` : `−${text}`;
}

const tone = (value: number) => (value > 0.05 ? 'good' : value < -0.05 ? 'bad' : '');

/** The Hi-Lo count: one quiet line under your chips (switched on in the ••• menu). */
export function CountLine({ view }: { view: CountView }) {
  return (
    <dl className="count-line" aria-label="Hi-Lo count">
      <dt>Count</dt>
      <dd className={tone(view.running)}>{signed(view.running)}</dd>
      <dt title="Running count ÷ decks left">True</dt>
      <dd className={tone(view.trueCount)}>{signed(view.trueCount, 1)}</dd>
      <dt>Decks</dt>
      <dd>{view.decksRemaining.toFixed(1)}</dd>
    </dl>
  );
}
