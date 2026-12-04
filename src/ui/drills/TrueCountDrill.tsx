import { useEffect, useRef, useState, type FormEvent } from 'react';
import { addRound, checkTyped, ROUND_LENGTH, trueCountQuestion, type TrueCountQuestion } from '../../drills/trueCountDrill';
import type { DrillProps } from './DrillsPage';

const now = () => performance.now();
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

interface Round {
  number: number;
  question: TrueCountQuestion;
  right: number;
  startedAt: number;
  /** After answering: was it right, and what did you say. */
  feedback: { correct: boolean; said: string } | null;
}

/** "Running +7, 3.5 decks left: true count?" — rounds of 10, multiple choice or typed. */
export function TrueCountDrill({ stats, update, shoeDecks }: DrillProps & { shoeDecks: number }) {
  const [typedMode, setTypedMode] = useState(false);
  const [round, setRound] = useState<Round | null>(null);
  const [finished, setFinished] = useState<{ right: number; timeMs: number } | null>(null);
  const [typed, setTyped] = useState('');
  const [tick, setTick] = useState(0);
  const box = useRef<HTMLInputElement>(null);

  const startRound = () => {
    setFinished(null);
    setTyped('');
    setRound({ number: 1, question: trueCountQuestion(Math.random, shoeDecks), right: 0, startedAt: now(), feedback: null });
  };

  // A live clock for the round.
  const live = round !== null;
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setTick(now()), 100);
    return () => clearInterval(id);
  }, [live]);

  useEffect(() => {
    if (round && !round.feedback && typedMode) box.current?.focus();
  }, [round, typedMode]);

  const answer = (said: string, correct: boolean) =>
    setRound((r) => (r && !r.feedback ? { ...r, right: r.right + (correct ? 1 : 0), feedback: { correct, said } } : r));

  const next = () => {
    if (!round?.feedback) return;
    if (round.number === ROUND_LENGTH) {
      const timeMs = Math.round(now() - round.startedAt);
      update((s) => ({ ...s, trueCount: addRound(s.trueCount, round.right, timeMs) }));
      setFinished({ right: round.right, timeMs });
      setRound(null);
      return;
    }
    setTyped('');
    setRound({ ...round, number: round.number + 1, question: trueCountQuestion(Math.random, shoeDecks), feedback: null });
  };

  const submitTyped = (e: FormEvent) => {
    e.preventDefault();
    if (!round || round.feedback || typed.trim() === '') return;
    answer(typed.trim(), checkTyped(typed, round.question.answer));
  };

  const { answered, correct, bestRoundMs } = stats.trueCount;

  if (round) {
    const q = round.question;
    const exact = q.runningCount / q.decksLeft;
    const elapsed = Math.max(0, (tick || now()) - round.startedAt);
    return (
      <section className="drill">
        <p className="drill-progress">
          Question {round.number} of {ROUND_LENGTH} · {round.right} right · {seconds(elapsed)}
        </p>
        <div className="tc-question">
          <div>
            <span className="tc-label">Running count</span>
            <strong>{signed(q.runningCount)}</strong>
          </div>
          <div>
            <span className="tc-label">Decks left</span>
            <strong>{q.decksLeft}</strong>
          </div>
        </div>
        <p className="tc-ask">True count?</p>

        {!round.feedback &&
          (typedMode ? (
            <form className="drill-answer" onSubmit={submitTyped}>
              <input
                ref={box}
                aria-label="True count"
                inputMode="numeric"
                autoComplete="off"
                placeholder="e.g. +2"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
              <button className="btn primary" type="submit">
                Check
              </button>
            </form>
          ) : (
            <div className="answer-grid">
              {q.choices.map((c) => (
                <button key={c} className="btn" onClick={() => answer(signed(c), c === q.answer)}>
                  {signed(c)}
                </button>
              ))}
            </div>
          ))}

        {round.feedback && (
          <>
            <div className={`drill-result ${round.feedback.correct ? 'good' : 'bad'}`} role="status">
              <strong>{round.feedback.correct ? 'Right.' : `Not quite (you said ${round.feedback.said}).`}</strong>{' '}
              {signed(q.runningCount)} ÷ {q.decksLeft} = {exact.toFixed(2)}, rounded down: <strong>{signed(q.answer)}</strong>
            </div>
            <button className="btn primary drill-start" onClick={next} data-shortcut="space">
              {round.number === ROUND_LENGTH ? 'Finish round' : 'Next'} (Space)
            </button>
          </>
        )}
      </section>
    );
  }

  return (
    <section className="drill">
      {finished && (
        <div className={`drill-result ${finished.right === ROUND_LENGTH ? 'good' : ''}`} role="status">
          <strong>
            {finished.right} of {ROUND_LENGTH}
          </strong>{' '}
          in {seconds(finished.timeMs)}.
          {finished.right === ROUND_LENGTH && bestRoundMs === finished.timeMs && <span className="new-best"> New best round!</span>}
        </div>
      )}
      <fieldset className="option-group">
        <legend>Answer by</legend>
        <label className={`option ${!typedMode ? 'selected' : ''}`}>
          <input type="radio" name="tc-mode" checked={!typedMode} onChange={() => setTypedMode(false)} />
          Multiple choice
        </label>
        <label className={`option ${typedMode ? 'selected' : ''}`}>
          <input type="radio" name="tc-mode" checked={typedMode} onChange={() => setTypedMode(true)} />
          Typing it
        </label>
      </fieldset>
      <p className="settings-hint">
        True count = running count ÷ decks left, rounded down (+2.9 → +2, −0.5 → −1), the same way the trainer uses it
        for count plays and bet sizes. Decks left go up to your shoe size ({shoeDecks}).
      </p>
      <button className="btn primary drill-start" onClick={startRound} data-shortcut="space">
        Start a round of {ROUND_LENGTH} (Space)
      </button>
      <h3 className="drill-subhead">Your record</h3>
      <p className="settings-hint">
        {answered === 0
          ? 'No rounds yet.'
          : `${correct} of ${answered} right (${Math.round((correct / answered) * 100)}%).` +
            (bestRoundMs !== null ? ` Fastest perfect round: ${seconds(bestRoundMs)}.` : '')}
      </p>
    </section>
  );
}
