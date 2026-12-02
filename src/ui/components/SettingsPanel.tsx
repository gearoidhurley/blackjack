import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { parseTableLimits, type TableLimits } from '../../settings/tableLimits';
import { formatChips } from '../format';
import type { Card, Shoe } from '../../engine';
import {
  CARD_FACES,
  DECK_OPTIONS,
  PENETRATION_MAX,
  PENETRATION_MIN,
  PENETRATION_STEP,
  type Settings,
} from '../../settings/settings';
import { PlayingCard } from './PlayingCard';

interface Props {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  /** The shoe in play, so we can say what's in use now vs after the next shuffle. */
  shoe: Shoe;
  /** Limits in force right now, and any waiting for the current hand to end. */
  limitsNow: TableLimits;
  limitsPending: TableLimits | null;
  /** Extra sections (e.g. session controls) supplied by the page. */
  children?: ReactNode;
}

const PREVIEW_CARDS: Card[] = [
  { rank: 'K', suit: 'hearts' },
  { rank: 'Q', suit: 'spades' },
  { rank: 'J', suit: 'diamonds' },
  { rank: 'A', suit: 'clubs' },
];

const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

/**
 * The settings screen. It uses the browser's built-in <dialog>, which gives us
 * Escape-to-close and keeps keyboard focus inside the panel for free.
 * Opening it mid-hand is fine: nothing here changes the round in progress.
 */
export function SettingsPanel({ open, onClose, settings, onChange, shoe, limitsNow, limitsPending, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const totalCards = settings.numDecks * 52;
  const cutAfter = Math.floor(totalCards * settings.penetration);
  const pendingChange = shoe.numDecks !== settings.numDecks || shoe.penetration !== settings.penetration;

  return (
    <dialog
      ref={dialog}
      className="settings"
      aria-labelledby="settings-title"
      onClose={onClose}
      // Clicking the dimmed area outside the panel closes it.
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <div className="settings-inner">
        <header className="settings-header">
          <h2 id="settings-title">Settings</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close settings" autoFocus>
            ✕
          </button>
        </header>

        <section className="settings-section">
          <h3>Card design</h3>
          {/* Live preview of both styles; tap one to choose it. */}
          <fieldset className="face-choices">
            <legend>Card face</legend>
            {CARD_FACES.map((f) => (
              <label key={f.id} className={`face-choice ${settings.cardFace === f.id ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="card-face"
                  checked={settings.cardFace === f.id}
                  onChange={() => onChange({ cardFace: f.id })}
                />
                <span className="card-preview">
                  {PREVIEW_CARDS.map((card) => (
                    <PlayingCard key={card.rank + card.suit} card={card} face={f.id} still />
                  ))}
                </span>
                <span className="face-choice-name">{f.name}</span>
              </label>
            ))}
          </fieldset>
          <p className="settings-hint">
            Traditional faces: the public-domain (CC0) English-pattern deck by Dmitry Fomin, from Wikimedia Commons.
          </p>
        </section>

        <section className="settings-section">
          <h3>Shoe</h3>
          <p className="settings-note" role="note">
            Changes to decks and penetration apply from the <strong>next shuffle</strong>, never mid-shoe.
            {pendingChange && (
              <>
                {' '}
                Now playing: {shoe.numDecks} {shoe.numDecks === 1 ? 'deck' : 'decks'} · {percent(shoe.penetration)}.
              </>
            )}
          </p>

          <fieldset className="option-group">
            <legend>Number of decks</legend>
            {DECK_OPTIONS.map((n) => (
              <label key={n} className={`option compact ${settings.numDecks === n ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="decks"
                  checked={settings.numDecks === n}
                  onChange={() => onChange({ numDecks: n })}
                />
                {n}
              </label>
            ))}
          </fieldset>

          <label className="slider-label" htmlFor="penetration">
            Deck penetration <strong>{percent(settings.penetration)}</strong>
          </label>
          <input
            id="penetration"
            type="range"
            min={PENETRATION_MIN * 100}
            max={PENETRATION_MAX * 100}
            step={PENETRATION_STEP * 100}
            value={Math.round(settings.penetration * 100)}
            onChange={(e) => onChange({ penetration: Number(e.target.value) / 100 })}
          />

          {/* A picture of the shoe: the gold line is the cut card. */}
          <div className="shoe-bar" aria-hidden="true">
            <div className="shoe-bar-dealt" style={{ width: percent(settings.penetration) }} />
            <div className="shoe-bar-cut" style={{ left: percent(settings.penetration) }} />
          </div>
          <p className="settings-hint">
            Cut card after {cutAfter} of {totalCards} cards. The rest ({totalCards - cutAfter}) are never dealt.
          </p>
        </section>

        <section className="settings-section">
          <h3>Animations</h3>
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              checked={settings.fastAnimations}
              onChange={(e) => onChange({ fastAnimations: e.target.checked })}
            />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-text">Fast animations</span>
          </label>
          <p className="settings-hint">
            Cards, chips and results move in half the time. If your device is set to reduce motion, everything is
            instant either way.
          </p>
        </section>

        <TableLimitsSection
          key={open ? 'open' : 'closed'} // reset the boxes each time the panel opens
          saved={settings}
          limitsNow={limitsNow}
          limitsPending={limitsPending}
          onSave={(limits) => onChange(limits)}
        />

        {children}
      </div>
    </dialog>
  );
}

interface LimitsProps {
  saved: TableLimits;
  limitsNow: TableLimits;
  limitsPending: TableLimits | null;
  onSave: (limits: TableLimits) => void;
}

/** Editable table minimum and maximum. Checked on Save; applies from the next hand. */
function TableLimitsSection({ saved, limitsNow, limitsPending, onSave }: LimitsProps) {
  const [minText, setMinText] = useState(String(saved.minBet));
  const [maxText, setMaxText] = useState(String(saved.maxBet));
  const [error, setError] = useState<{ field: 'min' | 'max'; text: string } | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const messageId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = parseTableLimits(minText, maxText);
    if (!result.ok) {
      setError({ field: result.field, text: result.error });
      setJustSaved(false);
      return;
    }
    setError(null);
    setMinText(String(result.minBet));
    setMaxText(String(result.maxBet));
    onSave({ minBet: result.minBet, maxBet: result.maxBet });
    setJustSaved(true);
  };

  const edited = () => {
    setError(null);
    setJustSaved(false);
  };

  return (
    <section className="settings-section">
      <h3>Table limits</h3>
      <form className="limits-form" onSubmit={submit} noValidate>
        <label className="limit-field">
          <span>Minimum bet</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={minText}
            onChange={(e) => {
              setMinText(e.target.value);
              edited();
            }}
            aria-invalid={error?.field === 'min'}
            aria-describedby={messageId}
            className={error?.field === 'min' ? 'invalid' : ''}
          />
        </label>
        <label className="limit-field">
          <span>Maximum bet</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={maxText}
            onChange={(e) => {
              setMaxText(e.target.value);
              edited();
            }}
            aria-invalid={error?.field === 'max'}
            aria-describedby={messageId}
            className={error?.field === 'max' ? 'invalid' : ''}
          />
        </label>
        <button type="submit" className="btn">
          Save limits
        </button>
      </form>
      <p id={messageId} className={error ? 'limits-error' : 'settings-hint'} role={error ? 'alert' : 'status'}>
        {error
          ? error.text
          : limitsPending
            ? `New limits ${formatChips(limitsPending.minBet)}–${formatChips(limitsPending.maxBet)} apply after this hand. ` +
              `This hand stays at ${formatChips(limitsNow.minBet)}–${formatChips(limitsNow.maxBet)}.`
            : `${justSaved ? 'Saved. ' : ''}In force now: ${formatChips(limitsNow.minBet)}–${formatChips(limitsNow.maxBet)}. ` +
              'Changes apply from the next hand, never mid-hand.'}
      </p>
    </section>
  );
}
