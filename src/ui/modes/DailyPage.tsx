// The daily challenge: start screen, the table, and the score to share.
import { useReducer, useState } from 'react';
import {
  DAILY_CHIPS,
  DAILY_HANDS,
  dayKey,
  dayNumber,
  daysInARow,
  DailyRun,
  loadDaily,
  saveDaily,
  shareText,
  signedNet,
  squares,
  type DailyResult,
  type DailySave,
} from '../../modes/daily';
import { modeSettings } from '../../modes/tableRun';
import type { Settings } from '../../settings/settings';
import { App, type AppMode } from '../App';
import { chips } from '../sim/readable';
import { ModePage } from './ModePage';

interface Props {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
}

export function DailyPage({ settings, updateSettings }: Props) {
  const [key] = useState(() => dayKey(new Date()));
  const [save, setSave] = useState<DailySave>(loadDaily);
  const started = save.current?.key === key ? save.current.moves.length : 0;
  const [view, setView] = useState<'start' | 'play' | 'result'>(save.results[key] ? 'result' : 'start');

  const store = (next: DailySave) => {
    setSave(next);
    saveDaily(next);
  };

  if (view === 'play') {
    return (
      <DailyTable
        dayId={key}
        settings={settings}
        updateSettings={updateSettings}
        save={save}
        store={store}
        onResult={() => setView('result')}
      />
    );
  }
  return (
    <ModePage page="daily">
      {view === 'result' && save.results[key] ? (
        <Result dayId={key} result={save.results[key]} save={save} />
      ) : (
        <section className="sim-card">
          <h2>Daily challenge #{dayNumber(key)}</h2>
          <p>
            Everyone gets the same shoe today. You have {chips(DAILY_CHIPS)} chips and {DAILY_HANDS} hands: finish with as many
            chips as you can.
          </p>
          <ul className="mode-rules">
            <li>One try a day. Leaving or reloading brings you back to the same card.</li>
            <li>Six decks, dealer stands on soft 17, bets from 10 to 500.</li>
            <li>No count shown and no buying in. Your normal chips and stats aren’t touched.</li>
          </ul>
          <button className="btn primary" onClick={() => setView('play')}>
            {started > 0 ? 'Carry on' : 'Play today’s shoe'}
          </button>
        </section>
      )}
    </ModePage>
  );
}

function DailyTable({
  dayId,
  settings,
  updateSettings,
  save,
  store,
  onResult,
}: Props & { dayId: string; save: DailySave; store: (s: DailySave) => void; onResult: () => void }) {
  const [run] = useState(() => new DailyRun(dayId).replay(save.current?.key === dayId ? save.current.moves : []));
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  const mode: AppMode = {
    id: 'daily',
    makeGame: () => run.game,
    lastBet: run.lastBet,
    onMove: (move) => {
      run.note(move);
      store({ ...save, current: { key: dayId, moves: [...run.moves] } });
    },
    onRound: () => {
      run.finishHand();
      if (run.done) store({ current: null, results: { ...save.results, [dayId]: run.result } });
      redraw();
    },
    noCount: true,
    strip: ({ settling, betweenHands }) => {
      const shown = settling ? run.hands.slice(0, -1) : run.hands;
      const now = Math.min(
        DAILY_HANDS,
        shown.length + (betweenHands && run.hands.length > 0 && !run.done ? 1 : run.done ? 0 : 1),
      );
      return (
        <div className="mode-strip">
          <strong>
            Hand {now} of {DAILY_HANDS}
          </strong>
          <span className="daily-dots" aria-label={`${shown.length} hands played`}>
            {Array.from({ length: DAILY_HANDS }, (_, i) => (
              <i key={i} className={i >= shown.length ? '' : shown[i] > 0 ? 'won' : shown[i] < 0 ? 'lost' : 'even'} />
            ))}
          </span>
        </div>
      );
    },
    over: run.done ? (
      <div className="mode-over">
        <p>
          That’s today’s shoe: <strong>{signedNet(run.result.net)} chips</strong>.
        </p>
        <button className="btn primary" onClick={onResult}>
          See your score
        </button>
      </div>
    ) : null,
  };
  return <App settings={modeSettings(settings)} updateSettings={updateSettings} mode={mode} />;
}

function Result({ dayId, result, save }: { dayId: string; result: DailyResult; save: DailySave }) {
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const text = shareText(dayId, result, `${window.location.origin}${window.location.pathname}#daily`);
  const all = Object.values(save.results);
  const best = Math.max(...all.map((r) => r.net));
  const streak = daysInARow(save.results, dayId);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };
  return (
    <section className="sim-card daily-result">
      <h2>Daily challenge #{dayNumber(dayId)}</h2>
      <p className={`mode-score ${result.net > 0 ? 'good' : result.net < 0 ? 'bad' : ''}`}>{signedNet(result.net)} chips</p>
      <p className="daily-squares" aria-label={`${result.hands.filter((h) => h > 0).length} of ${result.hands.length} hands won`}>
        {squares(result.hands)}
      </p>
      <button className="btn primary" onClick={copy}>
        {copied === 'yes' ? 'Copied: paste it to your friends' : 'Copy result to share'}
      </button>
      {copied === 'failed' && (
        <label className="sim-field">
          Your browser wouldn’t copy it: select this and copy it yourself.
          <textarea readOnly rows={4} value={text} onFocus={(e) => e.target.select()} />
        </label>
      )}
      <dl className="session-stats">
        <dt>Days played</dt>
        <dd>{all.length}</dd>
        <dt>Days in a row</dt>
        <dd>{streak}</dd>
        <dt>Best day</dt>
        <dd>{signedNet(best)}</dd>
      </dl>
      <p className="sim-note">A new shoe is ready at midnight.</p>
    </section>
  );
}
