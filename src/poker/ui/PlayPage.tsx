import { useEffect, useRef, useState } from 'react';
import { browserStorage, readJsonObject, writeJson } from '../../storage';
import type { Grade } from '../coach/grade';
import { applyAction, type Action, type HandState } from '../engine/hand';
import { legalRaise, potShareBet, viewToAct, type PlayerView } from '../engine/view';
import { BIG_BLIND, botAction, BOTS, dealHand, finishWithoutYou, saveHand, STACK, toSaved, YOU } from '../training/table';
import { luckNote, netOf } from '../training/review';
import { askCoach } from './askCoach';
import { Assumed, CoachNote } from './CoachNote';
import { actionText, lastText, otherMoves, resultText, turnText, VERDICTS } from './handText';
import { Page } from './Page';
import { PlayTable } from './PlayTable';
import { bb } from './words';

const BOT_MS = 700;
/** Once you have folded there is less to follow. */
const BOT_MS_FOLDED = 250;
/** Time to read what the coach said about a move it didn't like. */
const READING_MS = 3000;
/** Stops a double tap on your last action from also skipping the result. */
const DOUBLE_TAP_MS = 350;
const SETTINGS_KEY = 'poker-trainer-table';

/** When the coach speaks: a hint before you act, a verdict after, or only in the review. */
const MODES = { before: 'Before', after: 'After', off: 'Off' } as const;
type Mode = keyof typeof MODES;
const MODE_HELP: Record<Mode, string> = {
  before: 'Ask for a hint before you act. Decisions with a hint don’t count in your report.',
  after: 'The coach grades each decision once you have made it.',
  off: 'No comments while you play. Every hand is still graded for review.',
};
const STYLES_IN_SEATS = BOTS.map((bot) => bot.style);
interface Note {
  view: PlayerView;
  action: Action;
  grade: Grade;
}

const loadSettings = () => readJsonObject(SETTINGS_KEY, browserStorage()) ?? {};
const clock = () => performance.now();
const timestamp = () => Date.now();
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function PlayPage() {
  const [hand, setHand] = useState(() => dealHand(Math.floor(Math.random() * 6), newSeed()));
  const [chosen, setChosen] = useState<number | null>(null);
  const [showStyles, setShowStyles] = useState(() => loadSettings().showStyles !== false);
  const [mode, setMode] = useState<Mode>(() => {
    const { coach } = loadSettings();
    return typeof coach === 'string' && coach in MODES ? (coach as Mode) : 'after';
  });
  /** The coach's grades in this hand, in order. */
  const [notes, setNotes] = useState<Note[]>([]);
  const [hint, setHint] = useState<(Grade & { action: Action }) | null>(null);
  const [lastSaved, setLastSaved] = useState<number | null>(null);
  /** How many actions the hand on screen has had. */
  const acted = useRef(0);
  const hinted = useRef<number[]>([]);
  const seed = useRef(hand.config.seed);
  const endedAt = useRef(0);
  const savedSeed = useRef<number | null>(null);

  const yourTurn = hand.toAct === YOU;
  const out = hand.players[YOU].status === 'folded';
  const view = yourTurn ? viewToAct(hand) : null;
  const raise = view?.legal.raise ?? null;
  const sizes = view && raise ? raiseSizes(view) : [];
  const to = raise ? Math.max(raise.min, Math.min(raise.max, chosen ?? sizes[1].to)) : 0;
  const step = hand.street === 'preflop' ? BIG_BLIND / 2 : BIG_BLIND;

  const finish = (ended: HandState) => {
    endedAt.current = clock();
    // Skipping at the very moment a hand ends must not save it twice.
    if (savedSeed.current === ended.config.seed) return;
    savedSeed.current = ended.config.seed;
    const at = timestamp();
    saveHand(toSaved(ended, at, hinted.current), browserStorage());
    setLastSaved(at);
  };
  const act = (action: Action) => {
    if (view) {
      setHint(null);
      if (mode === 'after') {
        const { seed: asked } = hand.config;
        askCoach({ type: 'grade', view, action, bots: STYLES_IN_SEATS }).then(
          // Too late if the next hand has already been dealt.
          (grade) => seed.current === asked && setNotes((old) => [...old, { view, action, grade }]),
          () => {}, // it can still be graded in the review
        );
      }
    }
    const next = applyAction(hand, action);
    if (next.result) finish(next);
    setHand(next);
    setChosen(null);
  };
  const nextHand = () => {
    if (hand.result && clock() - endedAt.current < DOUBLE_TAP_MS) return;
    if (!hand.result) {
      if (!out) return;
      finish(finishWithoutYou(hand, Math.random));
    }
    const next = dealHand((hand.config.button + 1) % hand.players.length, newSeed());
    seed.current = next.config.seed;
    hinted.current = [];
    setHand(next);
    setChosen(null);
    setNotes([]);
    setHint(null);
  };
  const askHint = () => {
    if (!view || hint) return;
    const { seed: asked } = hand.config;
    const index = hand.log.length;
    askCoach({ type: 'advise', view, bots: STYLES_IN_SEATS }).then(
      (advice) => {
        // Too late if you have already acted.
        if (seed.current !== asked || acted.current !== index) return;
        hinted.current.push(index);
        setHint(advice);
      },
      () => {},
    );
  };

  useEffect(() => {
    acted.current = hand.log.length;
  }, [hand]);

  const note = notes.at(-1);
  /** Nothing has happened since the coach commented, and it wasn't happy. */
  const reading = note !== undefined && note.grade.verdict !== 'good' && hand.log.length === note.view.log.length + 1;

  // Bots act one at a time, with a pause so that you can follow.
  useEffect(() => {
    if (hand.toAct === null || hand.toAct === YOU) return;
    const timer = setTimeout(() => act(botAction(hand, Math.random)), reading ? READING_MS : out ? BOT_MS_FOLDED : BOT_MS);
    return () => clearTimeout(timer);
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const onControl = (event.target as Element).closest('button, a, input');
      if ((event.key === ' ' || event.key === 'Enter') && !onControl) {
        event.preventDefault();
        nextHand();
      }
      if (!view) return;
      const key = event.key.toLowerCase();
      if (key === 'h' && mode === 'before') askHint();
      if (key === 'f' && view.legal.fold) act({ type: 'fold' });
      else if (key === 'c') act({ type: view.legal.check ? 'check' : 'call' });
      else if (key === 'r' && raise) act({ type: 'raise', to });
      else if (raise && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        setChosen(to + (event.key === 'ArrowUp' ? step : -step));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const save = (settings: { showStyles?: boolean; coach?: Mode }) =>
    writeJson(SETTINGS_KEY, { showStyles, coach: mode, ...settings }, browserStorage());
  const toggleStyles = () => {
    setShowStyles(!showStyles);
    save({ showStyles: !showStyles });
  };
  const chooseMode = (next: Mode) => {
    setMode(next);
    setHint(null);
    if (next !== 'after') setNotes([]);
    save({ coach: next });
  };

  const coachNote = note && (
    <div aria-live="polite">
      <CoachNote key={notes.length} view={note.view} action={note.action} grade={note.grade} />
    </div>
  );
  const luck =
    hand.result && notes.length > 0
      ? luckNote(
          netOf(hand),
          notes.map((n) => n.grade.verdict),
        )
      : null;
  const legal = view?.legal;
  return (
    <Page title="Play hands">
      <div className="drill play">
        <PlayTable hand={hand} showStyles={showStyles} />
        <div className="answer-area">
          <p className="message play-message" aria-live="polite">
            {hand.result ? resultText(hand) : view ? turnText(view) : lastText(hand)}
            {luck && <span>{luck}</span>}
            {note && view && (
              <span className={`verdict verdict-${note.grade.verdict}`}>
                Your last move: {VERDICTS[note.grade.verdict].toLowerCase()}.{' '}
                {note.grade.verdict !== 'good' && otherMoves(note.view, note.grade.fine, note.action.type)}
              </span>
            )}
          </p>
          {hand.result || out ? (
            <div className="actions">
              <button className="button primary" onClick={nextHand}>
                {hand.result ? 'Next hand' : 'Skip to next hand'} <kbd>Space</kbd>
              </button>
            </div>
          ) : !view && note ? (
            // The buttons can't be used while the others act, so the coach takes their place.
            coachNote
          ) : (
            <div className="controls">
              <div className="sizes" role="group" aria-label="Raise size">
                <button
                  className="button"
                  aria-label="Smaller"
                  disabled={!raise || to <= raise.min}
                  onClick={() => setChosen(to - step)}
                >
                  −
                </button>
                {(sizes.length ? sizes : NO_SIZES).map((size) => (
                  <button
                    key={size.label}
                    className="button"
                    aria-pressed={raise !== null && size.to === to}
                    disabled={!raise}
                    onClick={() => setChosen(size.to)}
                  >
                    {size.label}
                  </button>
                ))}
                <button
                  className="button"
                  aria-label="Bigger"
                  disabled={!raise || to >= raise.max}
                  onClick={() => setChosen(to + step)}
                >
                  +
                </button>
              </div>
              <div className="actions">
                <button className="button fold" disabled={!legal?.fold} onClick={() => act({ type: 'fold' })}>
                  Fold <kbd>F</kbd>
                </button>
                <button className="button call" disabled={!legal} onClick={() => act({ type: legal!.check ? 'check' : 'call' })}>
                  {legal?.call ? `Call ${bb(legal.call)}` : 'Check'} <kbd>C</kbd>
                </button>
                <button className="button raise" disabled={!raise} onClick={() => act({ type: 'raise', to })}>
                  {!raise
                    ? 'Raise'
                    : to === raise.max
                      ? `All-in ${bb(to)}`
                      : view!.currentBet
                        ? `Raise to ${bb(to)}`
                        : `Bet ${bb(to)}`}{' '}
                  <kbd>R</kbd>
                </button>
              </div>
            </div>
          )}
          {mode === 'before' && view && !hint && (
            <button className="button" onClick={askHint}>
              Hint <kbd>H</kbd>
            </button>
          )}
          {hint && view && (
            <div className="feedback" aria-live="polite">
              <h2>Hint: {actionText(view, hint.action).toLowerCase()}</h2>
              <p>{hint.reason}</p>
              <Assumed view={view} grade={hint} />
            </div>
          )}
          {(view || hand.result || out) && coachNote}
          {hand.result && lastSaved !== null && (
            <a className="review-link" href={`#review/${lastSaved}`}>
              Review this hand
            </a>
          )}
        </div>
        <div className="coach-modes">
          <span id="coach-label">Coach</span>
          <div className="row" role="group" aria-labelledby="coach-label">
            {(Object.keys(MODES) as Mode[]).map((id) => (
              <button key={id} className="button" aria-pressed={mode === id} onClick={() => chooseMode(id)}>
                {MODES[id]}
              </button>
            ))}
          </div>
          <p className="muted">{MODE_HELP[mode]}</p>
        </div>
        <button className="link" onClick={toggleStyles}>
          {showStyles ? 'Hide playing styles' : 'Show playing styles'}
        </button>
        <p className="credit">
          Everyone starts each hand with {bb(STACK)}. Your last 500 hands are saved. The coach is a guide: before the flop it uses
          the charts where they cover the spot, and everything else is an estimate from the hands each type of player is likely to
          hold.
        </p>
      </div>
    </Page>
  );
}

/** Quick raise sizes. The second one is chosen to begin with. */
function raiseSizes(view: PlayerView): { label: string; to: number }[] {
  const max = view.legal.raise!.max;
  const pot = (share: number) => potShareBet(view, share);
  const quick =
    view.street !== 'preflop'
      ? [
          { label: '⅓', to: pot(1 / 3) },
          { label: '⅔', to: pot(2 / 3) },
          { label: 'Pot', to: pot(1) },
        ]
      : view.currentBet === view.bigBlind
        ? [2, 2.5, 3].map((n) => ({ label: `${n}bb`, to: n * view.bigBlind }))
        : [2.5, 3, 4].map((n) => ({ label: `${n}×`, to: n * view.currentBet }));
  const sizes = quick.map(({ label, to }) => ({ label, to: (legalRaise(view.legal, to) as { to: number }).to }));
  return [...sizes, { label: 'All-in', to: max }];
}
const NO_SIZES = ['⅓', '⅔', 'Pot', 'All-in'].map((label) => ({ label, to: -1 }));
