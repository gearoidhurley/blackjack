import { useMemo, useState } from 'react';
import type { Action, StrategyRules } from '../../engine';
import { basicCards, basicQuestion, deviationCards, deviationQuestion, type Flashcard, type Question } from '../../drills/flashcards';
import { accuracy, afterAnswer, pickNext, TOP_BOX } from '../../drills/spacedRepetition';
import { PlayingCard } from '../components/PlayingCard';
import type { DrillProps } from './DrillsPage';

const LABEL: Record<Action, string> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
  surrender: 'Surrender',
  insurance: 'Take insurance',
  'no-insurance': 'No insurance',
};
const KEY: Record<Action, string> = { hit: 'h', stand: 's', double: 'd', split: 'p', surrender: 'r', insurance: 'i', 'no-insurance': 'n' };
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

interface DeckProps<C extends Flashcard> extends DrillProps {
  rulesName: string;
  intro: string;
  cards: C[];
  ask: (card: C) => Question;
  /** A line explaining the answer. */
  explain: (q: Question) => string;
}

/**
 * Flashcards with spaced repetition: the hand, the dealer's card (and the
 * true count, for count plays); pick the play. Cards you get wrong come back
 * sooner. Keys work too: H, S, D, P, R, I, N, and Space for the next card.
 */
function Deck<C extends Flashcard>({ stats, update, rulesName, intro, cards, ask, explain }: DeckProps<C>) {
  const ids = useMemo(() => cards.map((c) => c.id), [cards]);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const first = () => ask(byId.get(pickNext(ids, stats.cards, Math.random))!);
  const [question, setQuestion] = useState<Question>(first);
  const [picked, setPicked] = useState<Action | null>(null);
  const [showRecord, setShowRecord] = useState(false);

  // (A change of rules gives a fresh deck: the parent re-creates this component.)
  const current = question;

  const choose = (play: Action) => {
    if (picked) return;
    setPicked(play);
    const id = current.card.id;
    update((s) => ({ ...s, cards: { ...s.cards, [id]: afterAnswer(s.cards[id], play === current.answer) } }));
  };
  const next = () => {
    setPicked(null);
    setQuestion(ask(byId.get(pickNext(ids, stats.cards, Math.random, current.card.id))!));
  };

  const seen = cards.filter((c) => stats.cards[c.id]?.seen);
  const right = seen.reduce((n, c) => n + stats.cards[c.id].correct, 0);
  const tries = seen.reduce((n, c) => n + stats.cards[c.id].seen, 0);
  const weakest = [...seen].sort((a, b) => (accuracy(stats.cards[a.id]) ?? 1) - (accuracy(stats.cards[b.id]) ?? 1));
  const known = cards.filter((c) => (stats.cards[c.id]?.box ?? 0) >= TOP_BOX - 1).length;

  return (
    <section className="drill">
      <p className="settings-hint">
        {intro} Rules: <strong>{rulesName}</strong> (change them in Settings at the table).
      </p>
      <div className="flash-question">
        <div className="flash-hand">
          <span className="tc-label">Dealer</span>
          <div className="flash-cards">
            <PlayingCard key={`d-${current.card.id}-${current.dealerUp.rank}${current.dealerUp.suit}`} card={current.dealerUp} still />
          </div>
        </div>
        <div className="flash-hand">
          <span className="tc-label">You</span>
          <div className="flash-cards">
            {current.player.map((c, i) => (
              <PlayingCard key={`p-${current.card.id}-${i}-${c.rank}${c.suit}`} card={c} still />
            ))}
          </div>
        </div>
        {current.trueCount !== undefined && (
          <div className="flash-count">
            <span className="tc-label">True count</span>
            <strong>{signed(current.trueCount)}</strong>
          </div>
        )}
      </div>

      <div className="answer-grid">
        {current.options.map((play) => (
          <button
            key={play}
            className={`btn ${picked && play === current.answer ? 'right-answer' : ''} ${picked === play && play !== current.answer ? 'wrong-answer' : ''}`}
            disabled={picked !== null}
            onClick={() => choose(play)}
            data-shortcut={KEY[play]}
            title={`${LABEL[play]} (${KEY[play].toUpperCase()})`}
          >
            {LABEL[play]}
          </button>
        ))}
      </div>

      {picked && (
        <>
          <div className={`drill-result ${picked === current.answer ? 'good' : 'bad'}`} role="status">
            <strong>{picked === current.answer ? 'Right.' : `No: ${LABEL[current.answer].toLowerCase()}.`}</strong> {explain(current)}
          </div>
          <button className="btn primary drill-start" onClick={next} data-shortcut="space">
            Next card (Space)
          </button>
        </>
      )}

      <h3 className="drill-subhead">Your record</h3>
      <p className="settings-hint">
        {tries === 0
          ? `${cards.length} cards. None answered yet.`
          : `${right} of ${tries} right (${Math.round((right / tries) * 100)}%). ${seen.length} of ${cards.length} cards seen, ${known} known well.`}
      </p>
      {seen.length > 0 && (
        <button className="btn small-btn" onClick={() => setShowRecord((v) => !v)} aria-expanded={showRecord}>
          {showRecord ? 'Hide' : 'Show'} each card (weakest first)
        </button>
      )}
      {showRecord && (
        <table className="drill-table">
          <thead>
            <tr>
              <th>Card</th>
              <th>Right</th>
              <th>Accuracy</th>
            </tr>
          </thead>
          <tbody>
            {weakest.map((c) => {
              const s = stats.cards[c.id];
              return (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>
                    {s.correct}/{s.seen}
                  </td>
                  <td>{Math.round((accuracy(s) ?? 0) * 100)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

interface RulesProps extends DrillProps {
  rules: StrategyRules;
  rulesName: string;
}

export function DeviationFlashcards({ rules, ...rest }: RulesProps) {
  const rulesKey = JSON.stringify(rules);
  const cards = useMemo(() => deviationCards(JSON.parse(rulesKey)), [rulesKey]);
  return (
    <Deck
      key={rulesKey}
      {...rest}
      intro={
        rules.surrender === 'late'
          ? 'The Illustrious 18 and the Fab 4 surrenders: the hand, the dealer’s card and the true count. Pick the play.'
          : 'The Illustrious 18: the hand, the dealer’s card and the true count. Pick the play.'
      }
      cards={cards}
      ask={(card) => deviationQuestion(rules, card, Math.random)}
      explain={(q) => {
        const d = cards.find((c) => c.id === q.card.id)!.deviation;
        return `${d.name}: ${LABEL[d.atOrAbove as Action].toLowerCase()} at true count ${signed(d.index)} or higher, otherwise ${LABEL[d.below as Action].toLowerCase()}.`;
      }}
    />
  );
}

export function BasicFlashcards({ rules, ...rest }: RulesProps) {
  const rulesKey = JSON.stringify(rules);
  const cards = useMemo(() => basicCards(), []);
  return (
    <Deck
      key={rulesKey}
      {...rest}
      intro="The whole basic-strategy chart (hard, soft and pairs) as your first two cards."
      cards={cards}
      ask={(card) => basicQuestion(rules, card, Math.random)}
      explain={(q) => `${q.card.name}: ${LABEL[q.answer].toLowerCase()}${q.answer === 'surrender' ? ' (if you can’t surrender, play it on)' : ''}.`}
    />
  );
}
