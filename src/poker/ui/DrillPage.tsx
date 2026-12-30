import { useEffect, useRef, useState } from 'react';
import { gradePreflop, type PreflopGrade } from '../coach/preflop';
import { actionsIn, type PreflopAction } from '../content/ranges';
import { skillById, type SkillId } from '../content/skills';
import { handClassCombos } from '../engine/equity';
import { nextSpot, type Spot } from '../training/drill';
import type { Progress } from '../training/progress';
import { ChartGrid } from './ChartGrid';
import { MasteryBar } from './HomePage';
import { Page } from './Page';
import { Table } from './Table';
import { actionLabel, actionName, situation } from './words';

const KEYS: Record<string, PreflopAction> = { f: 'fold', c: 'call', r: 'raise' };
/** Stops a double tap on an answer from also skipping the feedback. */
const DOUBLE_TAP_MS = 350;

interface Props {
  skill: SkillId;
  progress: Progress;
  onAnswer: (skill: SkillId, spot: string, right: boolean, canBeWrong: boolean) => void;
}

function deal(skill: SkillId, progress: Progress, previous?: string) {
  const spot = nextSpot(skill, progress, Math.random, previous);
  const combos = handClassCombos(spot.hand);
  return { spot, cards: combos[Math.floor(Math.random() * combos.length)] };
}

export function DrillPage({ skill, progress, onAnswer }: Props) {
  const [{ spot, cards }, setQuestion] = useState(() => deal(skill, progress));
  const [result, setResult] = useState<{ action: PreflopAction; grade: PreflopGrade } | null>(null);
  const [chartOpen, setChartOpen] = useState(false);
  const answeredAt = useRef(0);
  const { chart, hand } = spot;
  const actions = actionsIn(chart);

  const answer = (action: PreflopAction) => {
    if (result || !actions.includes(action)) return;
    const grade = gradePreflop(chart, hand, action);
    answeredAt.current = performance.now();
    setResult({ action, grade });
    onAnswer(skill, spot.id, grade.right, spot.canBeWrong);
  };
  const next = () => {
    if (!result || performance.now() - answeredAt.current < DOUBLE_TAP_MS) return;
    setQuestion(deal(skill, progress, spot.id));
    setResult(null);
    setChartOpen(false);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const action = KEYS[event.key.toLowerCase()];
      if (action) answer(action);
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
        <Table chart={chart} cards={cards} />
        <div className="answer-area">
          <div className="message" aria-live="polite">
            {result ? <Feedback spot={spot} {...result} /> : <p className="question">{situation(chart)}</p>}
          </div>
          {result ? (
            <div className="actions">
              <button className="button" aria-expanded={chartOpen} onClick={() => setChartOpen(!chartOpen)}>
                {chartOpen ? 'Hide chart' : 'Show chart'}
              </button>
              <button className="button primary" onClick={next}>
                Next <kbd>Space</kbd>
              </button>
            </div>
          ) : (
            <div className="actions">
              {actions.map((action) => (
                <button key={action} className={`button ${action}`} onClick={() => answer(action)}>
                  {actionLabel(chart, action)} <kbd>{action[0].toUpperCase()}</kbd>
                </button>
              ))}
            </div>
          )}
        </div>
        {result && chartOpen && <ChartGrid chart={chart} selected={hand} />}
      </div>
    </Page>
  );
}

function Feedback({ spot, action, grade }: { spot: Spot; action: PreflopAction; grade: PreflopGrade }) {
  const name = (a: PreflopAction) => actionName(spot.chart, a);
  const others = grade.fine.filter((a) => a !== action).map(name);
  const title = grade.right
    ? others.length
      ? `Right. ${capital(others.join(' and '))} would be fine too.`
      : `Right: ${name(action)}.`
    : `Not ${name(action)}. The answer is ${grade.fine.map(name).join(' or ')}.`;
  return (
    <div className={grade.right ? 'feedback right' : 'feedback wrong'}>
      <h2>{title}</h2>
      <p>{grade.reason}</p>
    </div>
  );
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
