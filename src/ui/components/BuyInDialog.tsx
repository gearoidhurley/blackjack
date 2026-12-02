import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { BUY_IN_MAX, parseBuyIn } from '../../stats/buyIn';
import { formatChips } from '../format';

interface Props {
  open: boolean;
  /** 'first' = start of a session (can't be dismissed); 'more' = topping up. */
  mode: 'first' | 'more';
  /** Called with a valid amount; returns an error to show, or null on success. */
  onBuyIn: (amount: number) => string | null;
  onClose: () => void;
  bankroll: number;
  /** Smallest buy-in allowed: the table minimum (any less and you couldn't bet). */
  minimum: number;
}

/**
 * Asks how many chips to buy in for. Uses the browser's <dialog> like the
 * settings panel. The input accepts text (not a number field), so we can give
 * our own clear error messages instead of the browser's.
 */
export function BuyInDialog({ open, mode, onBuyIn, onClose, bankroll, minimum }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setText('');
      setError(null);
      el.showModal();
    }
    if (!open && el.open) el.close();
  }, [open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseBuyIn(text, minimum);
    if (!parsed.ok) return setError(parsed.error);
    const problem = onBuyIn(parsed.amount);
    if (problem) return setError(problem);
    onClose();
  };

  return (
    <dialog
      ref={dialog}
      className="buy-in"
      aria-labelledby="buy-in-title"
      onClose={onClose}
      // The first buy-in can't be skipped: Escape does nothing.
      onCancel={(e) => mode === 'first' && e.preventDefault()}
    >
      <form className="buy-in-inner" onSubmit={submit} noValidate>
        <h2 id="buy-in-title">{mode === 'first' ? 'Welcome to the table' : 'Buy in more chips'}</h2>
        <p className="buy-in-text">
          {mode === 'first'
            ? 'How many chips would you like to buy in for?'
            : `You have ${formatChips(bankroll)}. How many chips would you like to add?`}
        </p>

        <label className="buy-in-label" htmlFor="buy-in-amount">
          Amount
        </label>
        <input
          id="buy-in-amount"
          className={`buy-in-input ${error ? 'invalid' : ''}`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 1,000"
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
          {error ?? `Whole numbers from ${formatChips(minimum)} to ${formatChips(BUY_IN_MAX)}.`}
        </p>

        <div className="controls">
          {mode === 'more' && (
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="submit" className="btn primary">
            {mode === 'first' ? 'Buy in' : 'Add chips'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
