import { useEffect, useMemo, useState } from 'react';
import { browserStorage } from '../../storage';
import type { Verdict } from '../coach/grade';
import type { CoachAnswers } from '../training/coachRequests';
import { luckNote, netOf, statesOf, type HandSummary } from '../training/review';
import { loadHands, YOU, type SavedHand } from '../training/table';
import { askCoach } from './askCoach';
import { CoachNote } from './CoachNote';
import { lastText, resultText, VERDICTS } from './handText';
import { Page } from './Page';
import { PlayTable } from './PlayTable';
import { PlayingCard } from './PlayingCard';
import { useSummaries } from './useSummaries';

const ORDER: Verdict[] = ['good', 'ok', 'mistake', 'blunder'];
const worst = (summary: HandSummary): Verdict | null =>
  summary.decisions.reduce<Verdict | null>(
    (so, { verdict }) => (!so || ORDER.indexOf(verdict) > ORDER.indexOf(so) ? verdict : so),
    null,
  );
const signed = (net: number) => `${net > 0 ? '+' : ''}${net}bb`;

export function ReviewPage({ handAt }: { handAt: string }) {
  const [hands] = useState(() => loadHands(browserStorage()));
  const hand = hands.find((h) => String(h.at) === handAt);
  return hand ? <HandReview key={hand.at} hand={hand} /> : <HandList hands={hands} />;
}

function HandList({ hands }: { hands: SavedHand[] }) {
  const { summaries, left } = useSummaries(hands);
  const [onlyMistakes, setOnlyMistakes] = useState(false);
  const [showing, setShowing] = useState(50);
  const list = [...hands].reverse().filter((hand) => {
    if (!onlyMistakes) return true;
    const summary = summaries.get(hand.at);
    return summary?.decisions.some((d) => d.verdict === 'mistake' || d.verdict === 'blunder');
  });
  return (
    <Page title="Review hands">
      {hands.length === 0 ? (
        <p>
          You haven’t played any hands yet. <a href="#play">Play a few</a>, then come back.
        </p>
      ) : (
        <>
          <div className="row">
            <button className="button" aria-pressed={!onlyMistakes} onClick={() => setOnlyMistakes(false)}>
              All hands
            </button>
            <button className="button" aria-pressed={onlyMistakes} onClick={() => setOnlyMistakes(true)}>
              With mistakes
            </button>
          </div>
          {left > 0 && <p className="muted">Grading {left} more hands…</p>}
          {left === 0 && list.length === 0 && <p>No mistakes found in your saved hands.</p>}
          <ul className="hand-list">
            {list.slice(0, showing).map((hand) => (
              <HandRow key={hand.at} hand={hand} summary={summaries.get(hand.at)} />
            ))}
          </ul>
          {list.length > showing && (
            <button className="button" onClick={() => setShowing(showing + 50)}>
              Show more
            </button>
          )}
        </>
      )}
    </Page>
  );
}

function HandRow({ hand, summary }: { hand: SavedHand; summary?: HandSummary }) {
  const hole = useMemo(() => statesOf(hand)[0].players[YOU].hole, [hand]);
  const verdict = summary && worst(summary);
  return (
    <li>
      <a href={`#review/${hand.at}`}>
        <span className="hole">
          {hole.map((card) => (
            <PlayingCard key={card} card={card} />
          ))}
        </span>
        <span>
          {summary && <strong>{signed(summary.net)}</strong>}
          <span className="when">
            {new Date(hand.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
          </span>
        </span>
        <span className={`verdict ${verdict ? `verdict-${verdict}` : ''}`}>
          {verdict ? VERDICTS[verdict] : summary ? 'No decision' : '…'}
        </span>
      </a>
    </li>
  );
}

function HandReview({ hand }: { hand: SavedHand }) {
  const states = useMemo(() => statesOf(hand), [hand]);
  const [graded, setGraded] = useState<CoachAnswers['review'] | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(() =>
    Math.max(
      0,
      states.findIndex((s) => s.toAct === YOU),
    ),
  );
  const last = states.length - 1;

  useEffect(() => {
    let current = true;
    askCoach({ type: 'review', hand }).then(
      (answer) => current && setGraded(answer),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [hand]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowLeft') setStep((s) => Math.max(0, s - 1));
      if (event.key === 'ArrowRight') setStep((s) => Math.min(last, s + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);

  const state = states[step];
  const decision = graded?.find((d) => d.index === step);
  const luck =
    graded && step === last
      ? luckNote(
          netOf(state),
          graded.map((d) => d.grade.verdict),
        )
      : null;
  return (
    <Page title="Review a hand" back="#review">
      <div className="drill play review">
        {graded && graded.length > 0 && (
          <div className="jumps" role="group" aria-label="Your decisions">
            {graded.map((d) => (
              <button
                key={d.index}
                className={`button verdict-${d.grade.verdict}`}
                aria-pressed={d.index === step}
                onClick={() => setStep(d.index)}
              >
                {d.view.street[0].toUpperCase() + d.view.street.slice(1)}
                <strong>{VERDICTS[d.grade.verdict]}</strong>
              </button>
            ))}
          </div>
        )}
        <PlayTable hand={state} showStyles />
        <div className="answer-area">
          <p className="message play-message" aria-live="polite">
            {state.result ? resultText(state) : lastText(state)}
            {luck && <span>{luck}</span>}
          </p>
          {failed && <p>The coach couldn’t grade this hand.</p>}
          {decision && (
            <CoachNote view={decision.view} action={decision.action} grade={decision.grade}>
              {decision.hinted && <p className="muted">You asked for a hint here, so it doesn’t count in your report.</p>}
            </CoachNote>
          )}
          <div className="actions">
            <button className="button" disabled={step === 0} onClick={() => setStep(step - 1)}>
              Back <kbd>←</kbd>
            </button>
            <button className="button" disabled={step === last} onClick={() => setStep(step + 1)}>
              Next <kbd>→</kbd>
            </button>
          </div>
        </div>
      </div>
    </Page>
  );
}
