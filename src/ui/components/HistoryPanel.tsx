import { useEffect, useRef } from 'react';
import { handValue, type Action, type Card } from '../../engine';
import type { HistoryEntry } from '../../stats/history';
import { formatChips, isRed, OUTCOME_LABEL, SUIT_SYMBOL } from '../format';

interface Props {
  open: boolean;
  onClose: () => void;
  history: readonly HistoryEntry[];
}

/** "should …" for a mistake. */
const SHOULD: Record<Action, string> = {
  hit: 'hit',
  stand: 'stand',
  double: 'double',
  split: 'split',
  surrender: 'surrender',
  insurance: 'take insurance',
  'no-insurance': 'decline insurance',
};

const ACTION_NAME: Record<Action, string> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
  surrender: 'Surrender',
  insurance: 'Insurance',
  'no-insurance': 'No insurance',
};

/**
 * Your last 50 hands, newest first: your cards, the dealer's up-card, the
 * true count, every decision and the trainer's verdict on it. A side panel
 * like Settings (the browser's <dialog>: Escape or the dimmed area closes it).
 */
export function HistoryPanel({ open, onClose, history }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const decisions = history.flatMap((e) => e.decisions);
  const right = decisions.filter((d) => d.verdict === 'correct').length;

  return (
    <dialog
      ref={dialog}
      className="settings history"
      aria-labelledby="history-title"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <div className="settings-inner">
        <header className="settings-header">
          <h2 id="history-title">History</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close history" autoFocus>
            ✕
          </button>
        </header>

        {history.length === 0 ? (
          <p className="settings-hint">Your last 50 hands will appear here as you play.</p>
        ) : (
          <>
            <p className="history-summary">
              Last {history.length} {history.length === 1 ? 'hand' : 'hands'}
              {decisions.length > 0 && ` · ${right} of ${decisions.length} decisions correct`}
            </p>
            <ol className="history-list">
              {history.map((entry) => (
                <HistoryItem key={`${entry.at}-${entry.round}`} entry={entry} />
              ))}
            </ol>
          </>
        )}
      </div>
    </dialog>
  );
}

function HistoryItem({ entry }: { entry: HistoryEntry }) {
  const { hands, decisions, net } = entry;
  const spots = new Set(hands.map((h) => h.spot)).size;
  /** "Spot 2", "Hand 1 of 2", "Spot 1 · hand 2 of 3", or nothing for one plain hand. */
  const handName = (index: number) => {
    const hand = hands[index];
    const onSpot = hands.filter((h) => h.spot === hand.spot);
    const parts = [];
    if (spots > 1 || hand.spot > 0) parts.push(`Spot ${hand.spot + 1}`);
    if (onSpot.length > 1) parts.push(`hand ${onSpot.indexOf(hand) + 1} of ${onSpot.length}`);
    const name = parts.join(' · ');
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const dealer = handValue(entry.dealerCards).total;
  const time = new Date(entry.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  return (
    <li className="history-item">
      <header className="history-item-header">
        <span className="history-round">
          Hand {entry.round} <span className="history-time">· {time}</span>
        </span>
        <span className={`history-net ${net > 0 ? 'good' : net < 0 ? 'bad' : ''}`}>
          {net > 0 ? `Won ${formatChips(net)}` : net < 0 ? `Lost ${formatChips(-net)}` : 'Even'}
        </span>
      </header>

      <dl className="history-facts">
        <dt>Dealer</dt>
        <dd>
          <CardText card={entry.dealerUp} /> up{' '}
          <span className="history-muted">
            (ended <Cards cards={entry.dealerCards} /> = {dealer > 21 ? `bust ${dealer}` : dealer})
          </span>
        </dd>
        <dt>True count</dt>
        <dd>{signed(entry.trueCount)}</dd>
      </dl>

      <ul className="history-hands">
        {hands.map((hand, i) => (
          <li key={i}>
            {handName(i) && <span className="history-hand-name">{handName(i)}: </span>}
            <Cards cards={hand.cards} /> <span className="history-muted">= {handValue(hand.cards).total}</span>
            {' · '}bet {formatChips(hand.bet)}
            {hand.doubled && ' (doubled)'}
            {' · '}
            <span className={`history-outcome outcome-${hand.outcome}`}>{OUTCOME_LABEL[hand.outcome].replace('!', '')}</span>
          </li>
        ))}
      </ul>

      {decisions.length === 0 ? (
        <p className="history-muted history-no-decisions">No decisions to make this hand.</p>
      ) : (
        <ul className="history-decisions" aria-label="Decisions">
          {decisions.map((d, i) => (
            <li key={i} className={`history-decision ${d.verdict}`}>
              <span className="history-verdict" aria-label={d.verdict === 'correct' ? 'Correct' : 'Mistake'}>
                {d.verdict === 'correct' ? '✓' : '✗'}
              </span>
              <span>
                {hands.length > 1 && <span className="history-muted">{handName(d.hand)}: </span>}
                <Cards cards={d.cards} /> vs <CardText card={entry.dealerUp} />: <strong>{ACTION_NAME[d.action]}</strong>
                {d.verdict === 'mistake' && <> — should {SHOULD[d.correct]}</>}{' '}
                <span className="history-muted">(TC {signed(d.trueCount)})</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function CardText({ card }: { card: Card }) {
  return (
    <span className={`history-card ${isRed(card) ? 'red' : ''}`}>
      {card.rank}
      {SUIT_SYMBOL[card.suit]}
    </span>
  );
}

function Cards({ cards }: { cards: readonly Card[] }) {
  return (
    <span className="history-cards">
      {cards.map((c, i) => (
        <CardText key={i} card={c} />
      ))}
    </span>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
