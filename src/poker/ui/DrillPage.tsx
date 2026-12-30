import { useEffect, useRef, useState } from 'react';
import { skillById, type SkillId } from '../content/skills';
import { nextSpot } from '../training/drill';
import type { Progress } from '../training/progress';
import { MasteryBar } from './HomePage';
import { Page } from './Page';
import { makeQuestion, type Question } from './questions';

/** Stops a double tap on an answer from also skipping the feedback. */
const DOUBLE_TAP_MS = 350;

interface Props {
  skill: SkillId;
  progress: Progress;
  onAnswer: (skill: SkillId, spot: string, right: boolean, canBeWrong: boolean) => void;
}

type Result = ReturnType<Question['grade']> & { chosen: string };

const ask = (skill: SkillId, progress: Progress, previous?: string) =>
  makeQuestion(nextSpot(skill, progress, Math.random, previous));

export function DrillPage({ skill, progress, onAnswer }: Props) {
  const [question, setQuestion] = useState(() => ask(skill, progress));
  const [result, setResult] = useState<Result | null>(null);
  const [chartOpen, setChartOpen] = useState(false);
  const answeredAt = useRef(0);
  const message = useRef<HTMLDivElement>(null);
  /** Long names don't fit next to each other on a phone. */
  const names = question.options.length > 2 && question.options.some((o) => o.label.length > 8);
  const { spot, options } = question;

  const answer = (chosen: string) => {
    if (result) return;
    const grade = question.grade(chosen);
    answeredAt.current = performance.now();
    setResult({ ...grade, chosen });
    onAnswer(skill, spot.id, grade.right, spot.canBeWrong);
  };
  const next = () => {
    if (!result || performance.now() - answeredAt.current < DOUBLE_TAP_MS) return;
    setQuestion(ask(skill, progress, spot.id));
    setResult(null);
    setChartOpen(false);
  };

  // On a small phone the explanation can start below the screen.
  useEffect(() => {
    if (result) message.current?.scrollIntoView({ block: 'nearest' });
    else window.scrollTo(0, 0);
  }, [result]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const option = options.find((o) => o.shortcut === event.key.toUpperCase());
      if (option) answer(option.id);
      // Space and Enter keep their normal job on a button or link you have tabbed to.
      else if ((event.key === ' ' || event.key === 'Enter') && !(event.target as Element).closest('button, a')) {
        event.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <Page title={skillById(skill).title}>
      <div className="drill">
        <MasteryBar id={skill} progress={progress} />
        {question.picture}
        <div className="answer-area">
          <div className="message" aria-live="polite" ref={message}>
            {result ? <Feedback question={question} result={result} /> : <p className="question">{question.prompt}</p>}
          </div>
          {result ? (
            <div className="actions">
              {question.chart && (
                <button className="button" aria-expanded={chartOpen} onClick={() => setChartOpen(!chartOpen)}>
                  {chartOpen ? 'Hide' : 'Show'} {question.chart.name}
                </button>
              )}
              <button className="button primary" onClick={next}>
                Next <kbd>Space</kbd>
              </button>
            </div>
          ) : (
            <div className={names ? 'actions names' : 'actions'}>
              {options.map(({ id, label, shortcut, look }) => (
                <button key={id} className={`button ${look ?? ''}`} onClick={() => answer(id)}>
                  {label} <kbd>{shortcut}</kbd>
                </button>
              ))}
            </div>
          )}
        </div>
        {result && chartOpen && question.chart?.show()}
      </div>
    </Page>
  );
}

function Feedback({ question, result }: { question: Question; result: Result }) {
  const name = (id: string) => question.options.find((o) => o.id === id)!.name;
  const others = result.fine.filter((id) => id !== result.chosen).map(name);
  const title = result.right
    ? others.length
      ? `Right. ${capital(others.join(' and '))} would be fine too.`
      : `Right: ${name(result.chosen)}.`
    : `Not ${name(result.chosen)}. The answer is ${result.fine.map(name).join(' or ')}.`;
  return (
    <div className={result.right ? 'feedback right' : 'feedback wrong'}>
      <h2>{title}</h2>
      <p>{result.reason}</p>
    </div>
  );
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
