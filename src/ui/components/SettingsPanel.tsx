import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { playSound } from '../sound/player';
import { NO_LIMIT, parseTableLimits, type TableLimits } from '../../settings/tableLimits';
import { parseBetUnit, SPREAD_OPTIONS } from '../../settings/trainerSettings';
import { formatChips } from '../format';
import { cutCardIndexFor, type Card, type Shoe, type TableRules } from '../../engine';
import { TableRulesSection } from './TableRulesSection';
import {
  CARD_FACES,
  DECK_OPTIONS,
  PENETRATION_MAX,
  PENETRATION_MIN,
  PENETRATION_STEP,
  SPOT_OPTIONS,
  THEMES,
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
  /** Table rules being played now, whether new ones are waiting for the next shoe, and how to start one now. */
  rulesNow: TableRules;
  rulesPending: boolean;
  onNewShoe?: () => void;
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
export function SettingsPanel({
  open,
  onClose,
  settings,
  onChange,
  shoe,
  limitsNow,
  limitsPending,
  rulesNow,
  rulesPending,
  onNewShoe,
  children,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const totalCards = settings.numDecks * 52;
  // Small shoes keep a few cards back so a round never runs out of cards.
  const cutAfter = cutCardIndexFor(settings.numDecks, settings.penetration);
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
          <h3>Table theme</h3>
          <fieldset className="theme-choices" aria-label="Table theme">
            {THEMES.map((t) => (
              <label key={t.id} className={`theme-choice ${settings.theme === t.id ? 'selected' : ''}`}>
                <input type="radio" name="theme" checked={settings.theme === t.id} onChange={() => onChange({ theme: t.id })} />
                <span
                  className="theme-swatch"
                  style={{ '--sw-felt': t.felt, '--sw-dark': t.dark, '--sw-rail': t.rail, '--sw-back': t.back } as CSSProperties}
                />
                {t.name}
              </label>
            ))}
          </fieldset>
        </section>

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

        <TableRulesSection
          settings={settings}
          onChange={onChange}
          rulesNow={rulesNow}
          rulesPending={rulesPending}
          onNewShoe={onNewShoe}
        />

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
            <div className="shoe-bar-dealt" style={{ width: percent(cutAfter / totalCards) }} />
            <div className="shoe-bar-cut" style={{ left: percent(cutAfter / totalCards) }} />
          </div>
          <p className="settings-hint">
            Cut card after {cutAfter} of {totalCards} cards. The rest ({totalCards - cutAfter}) are never dealt.
          </p>
        </section>

        <section className="settings-section">
          <h3>Spots</h3>
          <fieldset className="option-group spots">
            <legend>Hands to play each round</legend>
            {SPOT_OPTIONS.map((n) => (
              <label key={n} className={`option compact ${settings.spots === n ? 'selected' : ''}`}>
                <input type="radio" name="spots" checked={settings.spots === n} onChange={() => onChange({ spots: n })} />
                {n}
              </label>
            ))}
          </fieldset>
          <p className="settings-hint">
            Each spot has its own betting circle and bet; the table limits apply to each. Hands are played right to
            left, like a real table, and the seats shrink to fit as you add more. Applies from your next bet.
          </p>
        </section>

        <section className="settings-section">
          <h3>Split aces</h3>
          <p className="settings-note" role="note">
            Changes apply from the <strong>next hand</strong>. The trainer always uses the rules you're playing.
          </p>
          <fieldset className="option-group">
            <legend>After splitting aces</legend>
            <label className={`option ${!settings.hitSplitAces ? 'selected' : ''}`}>
              <input
                type="radio"
                name="split-aces"
                checked={!settings.hitSplitAces}
                onChange={() => onChange({ hitSplitAces: false })}
              />
              One card only (casino standard)
            </label>
            <label className={`option ${settings.hitSplitAces ? 'selected' : ''}`}>
              <input
                type="radio"
                name="split-aces"
                checked={settings.hitSplitAces}
                onChange={() => onChange({ hitSplitAces: true })}
              />
              Play normally (hit/double allowed)
            </label>
          </fieldset>
          <fieldset className="option-group">
            <legend>Re-splitting aces</legend>
            <label className={`option ${!settings.resplitAces ? 'selected' : ''}`}>
              <input
                type="radio"
                name="resplit-aces"
                checked={!settings.resplitAces}
                onChange={() => onChange({ resplitAces: false })}
              />
              Not allowed
            </label>
            <label className={`option ${settings.resplitAces ? 'selected' : ''}`}>
              <input
                type="radio"
                name="resplit-aces"
                checked={settings.resplitAces}
                onChange={() => onChange({ resplitAces: true })}
              />
              Allowed
            </label>
          </fieldset>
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

        <section className="settings-section">
          <h3>Dealer</h3>
          <label className="switch">
            <input type="checkbox" role="switch" checked={settings.dealerTalk} onChange={(e) => onChange({ dealerTalk: e.target.checked })} />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-text">Table talk</span>
          </label>
          <p className="settings-hint">The dealer calls totals and results and wishes you luck. They never judge how you play.</p>
        </section>

        <section className="settings-section">
          <h3>Sound and vibration</h3>
          <label className="switch">
            <input type="checkbox" role="switch" checked={settings.soundOn} onChange={(e) => onChange({ soundOn: e.target.checked })} />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-text">Sound effects</span>
          </label>
          <label className="volume-row">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              disabled={!settings.soundOn}
              aria-valuetext={`${Math.round(settings.volume * 100)}%`}
              onChange={(e) => onChange({ volume: Number(e.target.value) })}
              onPointerUp={() => settings.soundOn && playSound('chip', settings.volume)}
            />
            <output>{Math.round(settings.volume * 100)}%</output>
          </label>
          <p className="settings-hint">Cards, chips, wins and blackjacks. On an iPhone the silent switch mutes them.</p>
          <label className="switch">
            <input type="checkbox" role="switch" checked={settings.haptics} onChange={(e) => onChange({ haptics: e.target.checked })} />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-text">Vibration</span>
          </label>
          <p className="settings-hint">
            A buzz for blackjack, a bust or a win, on phones that allow it (Android). iPhones don’t let websites vibrate.
          </p>
        </section>

        <TrainerSection
          key={open ? 'trainer-open' : 'trainer-closed'} // reset the box each time the panel opens
          settings={settings}
          onChange={onChange}
          tableMinimum={limitsNow.minBet}
        />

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
  // With No limit ticked the box is greyed out; it keeps the last number in case you untick it.
  const [noLimit, setNoLimit] = useState(saved.maxBet === NO_LIMIT);
  const [maxText, setMaxText] = useState(saved.maxBet === NO_LIMIT ? '' : String(saved.maxBet));
  const [error, setError] = useState<{ field: 'min' | 'max'; text: string } | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const messageId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = parseTableLimits(minText, noLimit ? null : maxText);
    if (!result.ok) {
      setError({ field: result.field, text: result.error });
      setJustSaved(false);
      return;
    }
    setError(null);
    setMinText(String(result.minBet));
    if (result.maxBet !== NO_LIMIT) setMaxText(String(result.maxBet));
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
            value={noLimit ? '' : maxText}
            placeholder={noLimit ? 'No limit' : ''}
            disabled={noLimit}
            onChange={(e) => {
              setMaxText(e.target.value);
              edited();
            }}
            aria-invalid={error?.field === 'max'}
            aria-describedby={messageId}
            className={error?.field === 'max' ? 'invalid' : ''}
          />
        </label>
        <label className="no-limit">
          <input
            type="checkbox"
            checked={noLimit}
            onChange={(e) => {
              setNoLimit(e.target.checked);
              edited();
            }}
          />
          No limit
        </label>
        <button type="submit" className="btn">
          Save limits
        </button>
      </form>
      <p id={messageId} className={error ? 'limits-error' : 'settings-hint'} role={error ? 'alert' : 'status'}>
        {error
          ? error.text
          : limitsPending
            ? `New limits ${describeLimits(limitsPending)} apply after this hand. ` +
              `This hand stays at ${describeLimits(limitsNow)}.`
            : `${justSaved ? 'Saved. ' : ''}In force now: ${describeLimits(limitsNow)}. ` +
              'Changes apply from the next hand, never mid-hand.'}
      </p>
    </section>
  );
}

/** "10–500", or "10 minimum, no maximum". */
function describeLimits({ minBet, maxBet }: TableLimits): string {
  return maxBet === NO_LIMIT ? `${formatChips(minBet)} minimum, no maximum` : `${formatChips(minBet)}–${formatChips(maxBet)}`;
}

interface TrainerProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  tableMinimum: number;
}

/** Trainer on/off, and the betting ramp it checks your bets against. */
function TrainerSection({ settings, onChange, tableMinimum }: TrainerProps) {
  const [unitText, setUnitText] = useState(settings.betUnit === null ? '' : String(settings.betUnit));
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const messageId = useId();
  const unit = settings.betUnit ?? tableMinimum;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = parseBetUnit(unitText);
    if (!result.ok) {
      setError(result.error);
      setJustSaved(false);
      return;
    }
    setError(null);
    setUnitText(result.unit === null ? '' : String(result.unit));
    onChange({ betUnit: result.unit });
    setJustSaved(true);
  };

  return (
    <section className="settings-section">
      <h3>Trainer</h3>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={settings.trainer}
          onChange={(e) => onChange({ trainer: e.target.checked })}
        />
        <span className="switch-track" aria-hidden="true" />
        <span className="switch-text">Review each hand</span>
      </label>
      <p className="settings-hint">
        After each hand you made a mistake in: your decisions checked against basic strategy for this table&rsquo;s
        rules plus count plays at the true count of each decision, and (with the count on) your bet checked against
        the betting ramp below. Perfect hands show nothing.
      </p>

      <form className="limits-form trainer-form" onSubmit={submit} noValidate>
        <label className="limit-field">
          <span>Bet unit</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder={`Table min (${formatChips(tableMinimum)})`}
            value={unitText}
            onChange={(e) => {
              setUnitText(e.target.value);
              setError(null);
              setJustSaved(false);
            }}
            aria-invalid={error !== null}
            aria-describedby={messageId}
            className={error ? 'invalid' : ''}
          />
        </label>
        <label className="limit-field">
          <span>Max spread</span>
          <select value={settings.betSpread} onChange={(e) => onChange({ betSpread: Number(e.target.value) })}>
            {SPREAD_OPTIONS.map((n) => (
              <option key={n} value={n}>
                1–{n} units
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn">
          Save unit
        </button>
      </form>
      <p id={messageId} className={error ? 'limits-error' : 'settings-hint'} role={error ? 'alert' : 'status'}>
        {error ??
          `${justSaved ? 'Saved. ' : ''}1 unit = ${formatChips(unit)}${settings.betUnit === null ? ' (the table minimum)' : ''}. ` +
            `Bet 1 unit up to true count +1, then (true count − 1) units, up to ${settings.betSpread} units ` +
            `(${formatChips(unit * settings.betSpread)}). Leave the unit blank to use the table minimum.`}
      </p>
    </section>
  );
}
