import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  bestKey,
  countingRun,
  DRILL_DECK_OPTIONS,
  isNewBest,
  SPEED_MAX_MS,
  SPEED_MIN_MS,
  withResult,
  type CountingMode,
  type CountingResult,
  type CountingRun,
} from '../../drills/countingDrill';
import { PlayingCard } from '../components/PlayingCard';
import type { DrillProps } from './DrillsPage';

const now = () => performance.now();
const wallClock = () => Date.now();
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

type Stage = { kind: 'setup' } | { kind: 'running'; run: CountingRun; index: number; startedAt: number } | { kind: 'answer'; run: CountingRun; timeMs: number } | { kind: 'result'; run: CountingRun; result: CountingResult; typed: number; newBest: boolean };

/**
 * Counting speed: cards flash one at a time (at a set speed, or as fast as
 * you tap), then you enter the running count.
 */
export function CountingDrill({ stats, update }: DrillProps) {
  const [decks, setDecks] = useState<number>(1);
  const [mode, setMode] = useState<CountingMode>('auto');
  const [speedMs, setSpeedMs] = useState(700);
  const [stage, setStage] = useState<Stage>({ kind: 'setup' });
  const [typed, setTyped] = useState('');
  const answerBox = useRef<HTMLInputElement>(null);

  const start = () => {
    setTyped('');
    setStage({ kind: 'running', run: countingRun(decks, Math.random), index: 0, startedAt: now() });
  };

  const advance = () =>
    setStage((s) => {
      if (s.kind !== 'running') return s;
      if (s.index + 1 < s.run.cards.length) return { ...s, index: s.index + 1 };
      return { kind: 'answer', run: s.run, timeMs: now() - s.startedAt };
    });

  // Auto mode: the next card after each interval.
  const running = stage.kind === 'running';
  useEffect(() => {
    if (!running || mode !== 'auto') return;
    const id = setInterval(advance, speedMs);
    return () => clearInterval(id);
  }, [running, mode, speedMs]);

  useEffect(() => {
    if (stage.kind === 'answer') answerBox.current?.focus();
  }, [stage.kind]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (stage.kind !== 'answer') return;
    const value = Number(typed.trim().replace('−', '-').replace(/^\+/, ''));
    if (typed.trim() === '' || !Number.isInteger(value)) return;
    const result: CountingResult = {
      decks,
      mode,
      correct: value === stage.run.answer,
      timeMs: Math.round(stage.timeMs),
      msPerCard: Math.round(stage.timeMs / stage.run.cards.length),
      at: wallClock(),
    };
    const newBest = isNewBest(stats.countingBests, result);
    update((s) => ({ ...s, countingBests: withResult(s.countingBests, result) }));
    setStage({ kind: 'result', run: stage.run, result, typed: value, newBest });
  };

  if (stage.kind === 'running') {
    const card = stage.run.cards[stage.index];
    return (
      <section className="drill">
        <p className="drill-progress">
          Card {stage.index + 1} of {stage.run.cards.length}
        </p>
        <button className="flash-card" onClick={mode === 'tap' ? advance : undefined} aria-label="Next card" tabIndex={mode === 'tap' ? 0 : -1}>
          {/* A new key each card, so every card is drawn fresh. */}
          <PlayingCard key={stage.index} card={card} still />
        </button>
        <div className="drill-actions">
          {mode === 'tap' && (
            <button className="btn primary" onClick={advance} data-shortcut="space">
              Next card (Space)
            </button>
          )}
          <button className="btn" onClick={() => setStage({ kind: 'setup' })}>
            Stop
          </button>
        </div>
      </section>
    );
  }

  if (stage.kind === 'answer') {
    return (
      <section className="drill">
        <form className="drill-answer" onSubmit={submit}>
          <label htmlFor="count-answer">What’s the running count?</label>
          <input
            id="count-answer"
            ref={answerBox}
            inputMode="numeric"
            autoComplete="off"
            placeholder="e.g. +3 or −2"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button className="btn primary" type="submit">
            Check
          </button>
        </form>
        <p className="settings-hint">Tip: on a phone, type a minus with the − key or leave out the + for plus counts.</p>
      </section>
    );
  }

  const bestFor = stats.countingBests[bestKey(mode, decks)];

  return (
    <section className="drill">
      {stage.kind === 'result' && (
        <div className={`drill-result ${stage.result.correct ? 'good' : 'bad'}`} role="status">
          <strong>{stage.result.correct ? 'Correct!' : 'Not quite.'}</strong> The count was {signed(stage.run.answer)}
          {!stage.result.correct && <> (you said {signed(stage.typed)})</>}. {stage.run.cards.length} cards in{' '}
          {seconds(stage.result.timeMs)} ({stage.result.msPerCard} ms a card).
          {stage.newBest && <span className="new-best"> New personal best!</span>}
        </div>
      )}

      <fieldset className="option-group">
        <legend>Decks</legend>
        {DRILL_DECK_OPTIONS.map((n) => (
          <label key={n} className={`option compact ${decks === n ? 'selected' : ''}`}>
            <input type="radio" name="drill-decks" checked={decks === n} onChange={() => setDecks(n)} />
            {n}
          </label>
        ))}
      </fieldset>
      <fieldset className="option-group">
        <legend>Pace</legend>
        <label className={`option ${mode === 'auto' ? 'selected' : ''}`}>
          <input type="radio" name="drill-mode" checked={mode === 'auto'} onChange={() => setMode('auto')} />
          Set speed
        </label>
        <label className={`option ${mode === 'tap' ? 'selected' : ''}`}>
          <input type="radio" name="drill-mode" checked={mode === 'tap'} onChange={() => setMode('tap')} />
          Tap for each card
        </label>
      </fieldset>
      {mode === 'auto' && (
        <>
          <label className="slider-label" htmlFor="drill-speed">
            Speed <strong>{(1000 / speedMs).toFixed(1)} cards a second</strong>
          </label>
          <input
            id="drill-speed"
            type="range"
            min={SPEED_MIN_MS}
            max={SPEED_MAX_MS}
            step={50}
            // Right = faster.
            value={SPEED_MAX_MS + SPEED_MIN_MS - speedMs}
            onChange={(e) => setSpeedMs(SPEED_MAX_MS + SPEED_MIN_MS - Number(e.target.value))}
          />
        </>
      )}
      <p className="settings-hint">
        Keep a Hi-Lo running count (2–6 = +1, 7–9 = 0, tens and aces = −1). A few cards are held back at random, so the
        answer isn’t always 0.
      </p>
      <button className="btn primary drill-start" onClick={start} data-shortcut="space">
        {stage.kind === 'result' ? 'Go again' : 'Start'} (Space)
      </button>

      <h3 className="drill-subhead">Personal bests</h3>
      <p className="settings-hint">
        {bestFor
          ? `${mode === 'auto' ? 'Set speed' : 'Tapping'}, ${decks} ${decks === 1 ? 'deck' : 'decks'}: ${bestFor.msPerCard} ms a card (${seconds(bestFor.timeMs)}).`
          : `No right answer yet at ${decks} ${decks === 1 ? 'deck' : 'decks'} (${mode === 'auto' ? 'set speed' : 'tapping'}).`}
      </p>
      <BestsTable stats={stats} />
    </section>
  );
}

function BestsTable({ stats }: Pick<DrillProps, 'stats'>) {
  const rows = Object.values(stats.countingBests).sort((a, b) => a.mode.localeCompare(b.mode) || a.decks - b.decks);
  if (rows.length === 0) return null;
  return (
    <table className="drill-table">
      <thead>
        <tr>
          <th>Pace</th>
          <th>Decks</th>
          <th>Per card</th>
          <th>Time</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={bestKey(r.mode, r.decks)}>
            <td>{r.mode === 'auto' ? 'Set speed' : 'Tapping'}</td>
            <td>{r.decks}</td>
            <td>{r.msPerCard} ms</td>
            <td>{seconds(r.timeMs)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
