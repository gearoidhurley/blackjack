// Heat: start screen, the table with its heat meter, and the night's report.
import { useReducer, useState, type CSSProperties } from 'react';
import {
  HeatNight,
  loadHeat,
  MAX_SIT_OUTS,
  NIGHT_CHIPS,
  NIGHT_HANDS,
  nightFrom,
  saveHeat,
  stageAt,
  STAGES,
  type HeatSave,
  type NightEnd,
} from '../../modes/heat';
import { signedNet } from '../../modes/daily';
import { modeSettings } from '../../modes/tableRun';
import type { Settings } from '../../settings/settings';
import { App, type AppMode } from '../App';
import type { DealerEvent } from '../dealerTalk';
import { chips } from '../sim/readable';
import { ModePage } from './ModePage';

interface Props {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
}

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

const ENDING: Record<NightEnd, string> = {
  'backed-off': '“You’re too good for us. No more blackjack tonight.” You keep your chips.',
  walked: 'You picked up your chips and walked out.',
  closing: 'Closing time. You played the whole night without being thrown out.',
  broke: 'You’re out of chips.',
};

export function HeatPage({ settings, updateSettings }: Props) {
  const [save, setSave] = useState<HeatSave>(loadHeat);
  const [night, setNight] = useState<HeatNight | null>(null);
  const [report, setReport] = useState<HeatNight | null>(null);
  const store = (next: HeatSave) => {
    setSave(next);
    saveHeat(next);
  };
  const start = (from: HeatSave['night']) => {
    const next = from ? nightFrom(from) : new HeatNight(newSeed());
    setReport(null);
    setNight(next);
  };
  /** The night is over: add it to the record. */
  const finish = (n: HeatNight) =>
    store({
      night: null,
      nights: save.nights + 1,
      backedOff: save.backedOff + (n.end === 'backed-off' ? 1 : 0),
      best: Math.max(save.best ?? -Infinity, n.net),
    });

  if (night) {
    return (
      <HeatTable
        key={night.seed}
        night={night}
        settings={settings}
        updateSettings={updateSettings}
        onSave={() => store({ ...save, night: { seed: night.seed, moves: [...night.moves], walked: false } })}
        onOver={() => finish(night)}
        onReport={() => {
          setReport(night);
          setNight(null);
          window.scrollTo(0, 0);
        }}
      />
    );
  }
  return (
    <ModePage page="heat">
      {report ? (
        <Report night={report} onAgain={() => start(null)} />
      ) : (
        <section className="sim-card">
          <h2>Heat</h2>
          <p>
            You can count cards. Can you do it without getting caught? One casino, one night, {chips(NIGHT_CHIPS)} chips. Win what
            you can and get out before they throw you out.
          </p>
          <ul className="heat-stages">
            {STAGES.map((s) => (
              <li key={s.id} className={`stage-${s.id}`}>
                <strong>{s.name}</strong>
                <span>{s.text}</span>
              </li>
            ))}
          </ul>
          <p>
            <strong>Raises the heat:</strong> betting big only when the count is high (more so each time), dropping your bet when
            it falls, insurance only at the right moment, plays only a counter makes, winning a lot.
          </p>
          <p>
            <strong>Cools it:</strong> steady bets, small changes, the odd deliberately bad bet or play, sitting out a hand.
          </p>
          <p className="sim-note">
            The casino closes after {NIGHT_HANDS} hands, and you can walk away between any two. These chips are separate from your
            normal bankroll, and nothing here counts towards your trainer score. Leaving the page saves your place.
          </p>
          <div className="controls">
            {save.night && (
              <button className="btn primary" onClick={() => start(save.night)}>
                Carry on with tonight
              </button>
            )}
            <button className={`btn ${save.night ? '' : 'primary'}`} onClick={() => start(null)}>
              {save.night ? 'Start a new night' : 'Walk in'}
            </button>
          </div>
          {save.nights > 0 && (
            <dl className="session-stats">
              <dt>Nights played</dt>
              <dd>{save.nights}</dd>
              <dt>Thrown out</dt>
              <dd>{save.backedOff}</dd>
              <dt>Best night</dt>
              <dd>{save.best === null ? '–' : signedNet(save.best)}</dd>
            </dl>
          )}
        </section>
      )}
    </ModePage>
  );
}

/** Small talk that gets more pointed as they watch you. Undefined = the usual line. */
function heatLine(night: HeatNight, event: DealerEvent): string | undefined {
  if (event.kind !== 'deal') return undefined;
  const last = [...night.moves].reverse().filter((m) => 'bet' in m)[1];
  const jumped = last !== undefined && event.bet >= last.bet * 2;
  const stage = stageAt(night.view.heat).id;
  if (stage === 'boiling') return jumped ? 'Hold on. Boss, big bet here.' : 'They’re watching this table.';
  if (stage === 'hot' && jumped) return 'Bet change! Boss?';
  if (stage === 'warm' && jumped) return 'That’s a big jump.';
  return undefined;
}

function HeatTable({
  night,
  settings,
  updateSettings,
  onSave,
  onOver,
  onReport,
}: Props & { night: HeatNight; onSave: () => void; onOver: () => void; onReport: () => void }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const end = night.end;

  const mode: AppMode = {
    id: 'heat',
    makeGame: () => night.game,
    lastBet: night.lastBet,
    onMove: (move) => {
      night.note(move);
      onSave();
    },
    onRound: () => {
      night.finishHand();
      if (night.end) onOver();
      redraw();
    },
    dealerLine: (event) => heatLine(night, event),
    strip: ({ betweenHands, settling, redraw: redrawTable }) => {
      const view = settling ? night.before : night.view;
      const stage = stageAt(view.heat);
      return (
        <div className={`mode-strip heat-strip stage-${stage.id}`}>
          <div className="heat-now">
            <strong>{stage.name}</strong>
            <span
              className="heat-meter"
              role="meter"
              aria-label="Heat"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={view.heat}
              style={{ '--heat': view.heat / 100 } as CSSProperties}
            />
            <span className="heat-hands">
              Hand {Math.min(NIGHT_HANDS, view.hands + (settling || end ? 0 : 1))} of {NIGHT_HANDS}
            </span>
          </div>
          <span className="heat-text" role="status">
            {stage.text}
          </span>
          <div className="heat-buttons">
            <button
              className="btn small-btn"
              disabled={!betweenHands || !night.canSitOut}
              title={
                night.satOut >= MAX_SIT_OUTS ? 'Any longer and you’d lose your seat' : 'Watch a hand: cards go by, interest fades'
              }
              onClick={() => {
                night.sitOut();
                onSave();
                redraw();
                redrawTable();
              }}
            >
              Sit out a hand
            </button>
            <button
              className="btn small-btn"
              disabled={!betweenHands || end !== null || night.view.hands === 0}
              onClick={() => {
                night.walked = true;
                onOver();
                onReport();
              }}
            >
              Walk away
            </button>
          </div>
        </div>
      );
    },
    over: end ? (
      <div className="mode-over">
        <p>{ENDING[end]}</p>
        <button className="btn primary" onClick={onReport}>
          See how the night went
        </button>
      </div>
    ) : null,
  };
  return <App settings={modeSettings(settings)} updateSettings={updateSettings} mode={mode} />;
}

function Report({ night, onAgain }: { night: HeatNight; onAgain: () => void }) {
  const giveaways = night.giveaways.slice(0, 6);
  return (
    <section className="sim-card">
      <h2>The night’s report</h2>
      <p>{ENDING[night.end ?? 'walked']}</p>
      <p className={`mode-score ${night.net > 0 ? 'good' : night.net < 0 ? 'bad' : ''}`}>{signedNet(night.net)} chips</p>
      <dl className="session-stats">
        <dt>Hands played</dt>
        <dd>
          {night.view.hands} of {NIGHT_HANDS}
        </dd>
        <dt>Hottest it got</dt>
        <dd>
          {stageAt(night.highest).name} ({night.highest} of 100)
        </dd>
        <dt>Hands sat out</dt>
        <dd>{night.satOutTotal}</dd>
        <dt>What your cover cost</dt>
        <dd>about {chips(night.coverCost)} chips</dd>
      </dl>
      <p className="sim-note">
        Cover cost is what bets and plays that don’t fit the count lose on average
        {night.coverMoves > 0 ? ` (you made ${night.coverMoves} that put them at ease)` : ''}. Your actual chips also depend on
        luck.
      </p>
      <h3 className="drill-subhead">What gave you away</h3>
      {giveaways.length === 0 ? (
        <p>Nothing. They never suspected a thing.</p>
      ) : (
        <ul className="giveaways">
          {giveaways.map((n, i) => (
            <li key={i}>
              <span>
                <small>Hand {n.hand}</small> {n.text}
              </span>
              <strong>+{n.heat}</strong>
            </li>
          ))}
        </ul>
      )}
      <button className="btn primary" onClick={onAgain}>
        Another night
      </button>
    </section>
  );
}
