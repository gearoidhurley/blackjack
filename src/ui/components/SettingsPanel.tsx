import { useEffect, useRef, type ReactNode } from 'react';
import type { Card, Shoe } from '../../engine';
import {
  CARD_BACKS,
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
  /** Extra sections (e.g. session controls) supplied by the page. */
  children?: ReactNode;
}

const PREVIEW_CARDS: Card[] = [
  { rank: 'A', suit: 'spades' },
  { rank: 'K', suit: 'hearts' },
  { rank: '10', suit: 'diamonds' },
  { rank: '7', suit: 'clubs' },
];

const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

/**
 * The settings screen. It uses the browser's built-in <dialog>, which gives us
 * Escape-to-close and keeps keyboard focus inside the panel for free.
 * Opening it mid-hand is fine: nothing here changes the round in progress.
 */
export function SettingsPanel({ open, onClose, settings, onChange, shoe, children }: Props) {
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
      className={`settings face-${settings.cardFace} back-${settings.cardBack}`}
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
          <div className="card-preview" aria-label="Preview">
            {PREVIEW_CARDS.map((card) => (
              <PlayingCard key={card.rank + card.suit} card={card} still />
            ))}
            <PlayingCard card={PREVIEW_CARDS[0]} faceDown still />
          </div>

          <fieldset className="option-group">
            <legend>Card face</legend>
            {CARD_FACES.map((f) => (
              <label key={f.id} className={`option ${settings.cardFace === f.id ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="card-face"
                  checked={settings.cardFace === f.id}
                  onChange={() => onChange({ cardFace: f.id })}
                />
                {f.name}
              </label>
            ))}
          </fieldset>

          <fieldset className="option-group">
            <legend>Card back</legend>
            {CARD_BACKS.map((b) => (
              <label key={b.id} className={`option ${settings.cardBack === b.id ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="card-back"
                  checked={settings.cardBack === b.id}
                  onChange={() => onChange({ cardBack: b.id })}
                />
                <span className={`back-swatch back-${b.id}`} aria-hidden="true" />
                {b.name}
              </label>
            ))}
          </fieldset>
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

        {children}
      </div>
    </dialog>
  );
}
