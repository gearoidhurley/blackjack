import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { parseBuyIn } from '../../stats/buyIn';
import { formatChips } from '../format';

interface Props {
  /** Which play you tried to make without enough chips, or null when closed. */
  action: 'double' | 'split' | null;
  /** Chips still needed to cover it. */
  shortBy: number;
  bankroll: number;
  /** Daily challenge and Heat: no buying in, so only doubling for less is offered. */
  noBuyIn?: boolean;
  /** Buy in this many chips and make the play. Returns an error to show, or null on success. */
  onBuyIn: (amount: number) => string | null;
  /** Double with whatever is left (doubles only). */
  onDoubleForLess: () => void;
  onCancel: () => void;
}

/**
 * Shown when you press Double or Split but your bankroll can't cover it.
 * This popup is the only way to buy in during a hand.
 */
export function ShortOfChipsDialog({ action, shortBy, bankroll, noBuyIn, onBuyIn, onDoubleForLess, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const minimum = Math.ceil(shortBy);
  const verb = action === 'split' ? 'split' : 'double';

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (action && !el.open) {
      setText('');
      setError(null);
      el.showModal();
    }
    if (!action && el.open) el.close();
  }, [action]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (noBuyIn) return;
    const parsed = parseBuyIn(text, minimum);
    if (!parsed.ok) return setError(parsed.error);
    const problem = onBuyIn(parsed.amount);
    if (problem) setError(problem);
  };

  return (
    <dialog ref={dialog} className="buy-in" aria-labelledby="short-title" onClose={onCancel}>
      <form className="buy-in-inner" onSubmit={submit} noValidate>
        <h2 id="short-title">Not enough chips to {verb}</h2>
        <p className="buy-in-text">
          You need {formatChips(shortBy)} more to {verb} (you have {formatChips(bankroll)}).
        </p>

        {!noBuyIn && (
          <>
        <label className="buy-in-label" htmlFor="short-amount">
          Buy in more
        </label>
        <input
          id="short-amount"
          className={`buy-in-input ${error ? 'invalid' : ''}`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={`at least ${formatChips(minimum)}`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={errorId}
          autoFocus
        />
        <p id={errorId} className={error ? 'buy-in-error' : 'buy-in-hint'} role={error ? 'alert' : undefined}>
          {error ?? `Any whole number from ${formatChips(minimum)} up, no limit. Added to your total bought in.`}
        </p>
          </>
        )}

        <div className="controls">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          {action === 'double' && (
            <button type="button" className="btn" disabled={bankroll <= 0} onClick={onDoubleForLess}>
              Double for less ({formatChips(bankroll)})
            </button>
          )}
          {!noBuyIn && (
            <button type="submit" className="btn primary">
              Buy in &amp; {verb}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
