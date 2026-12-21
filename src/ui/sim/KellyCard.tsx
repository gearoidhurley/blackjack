// "How big should you bet?": Kelly bet sizing, with a slider from cautious to
// reckless, the growth hill, and possible sessions at that size.
import { useEffect, useMemo, useRef, useState } from 'react';
import { kellyLength, kellyName, kellyShare, timesKelly, typicalGrowth } from '../../sim/kelly';
import { sessionsInBackground, type Task } from '../../sim/runner';
import type { SessionPaths } from '../../sim/sessions';
import type { HandPool, SimResult } from '../../sim/simulate';
import { chance, chips } from './readable';
import { SessionsChart } from './SessionsChart';
import { SETUP_COLORS, type ChartSetup, type Selected } from './sessionsView';

const MAX_K = 3;

interface Props {
  run: { result: SimResult; pool: HandPool };
  unit: number;
  bankroll: number;
  handsPerHour: number;
}

export function KellyCard({ run, unit, bankroll, handsPerHour }: Props) {
  const { evPerHand: ev, sdPerHand: sd } = run.result;
  const share = kellyShare(ev, sd);
  return (
    <section className="sim-card kelly" aria-labelledby="kelly-title">
      <h2 id="kelly-title">How big should you bet?</h2>
      {share === null ? (
        <p className="sim-note">
          The Kelly formula sizes your bets to your edge. Here the casino has the edge, so its answer is simple: bet nothing. Run
          the simulation with <strong>Counting</strong> to get an edge to size.
        </p>
      ) : (
        <KellySlider run={run} unit={unit} bankroll={bankroll} handsPerHour={handsPerHour} share={share} />
      )}
    </section>
  );
}

function KellySlider({ run, unit, bankroll, handsPerHour, share }: Props & { share: number }) {
  const { evPerHand: ev, sdPerHand: sd, edge, edgeMargin95 } = run.result;
  const [k, setK] = useState(0.5);
  const [shown, setShown] = useState<{ k: number; paths: SessionPaths } | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const task = useRef<Task<unknown> | null>(null);
  const length = kellyLength(ev, sd);

  useEffect(() => {
    let stopped = false;
    const timer = window.setTimeout(async () => {
      try {
        // The same luck for every setting (same seed), so only the bet size changes the picture.
        const t = sessionsInBackground(
          [run.pool],
          { sessions: 400, drawn: 80, length, bankroll: bankroll / unit, points: 160, seed, betShare: share * k },
          () => undefined,
          'kelly',
        );
        task.current = t;
        const [paths] = await t.results;
        if (stopped) return;
        setError(null);
        setSelected(null);
        setShown({ k, paths });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (!stopped && message !== 'cancelled') setError(message);
      }
    }, 180);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      task.current?.cancel();
      task.current = null;
    };
  }, [run, k, length, bankroll, unit, seed, share]);

  const setups = useMemo<ChartSetup[] | null>(() => shown && [{ name: '', color: SETUP_COLORS[0], paths: shown.paths }], [shown]);

  const now = timesKelly(ev, sd, bankroll / unit)!;
  const lowBet = share * k * bankroll;
  const needed = unit / (share * k);
  const growth = typicalGrowth(ev, sd, k, length);
  return (
    <>
      <p className="sim-note">
        Betting more grows an edge faster, but only up to a point. Past it, the swings eat the growth, and twice past it you go
        backwards even though every bet is a good one. Slide to see. Here bets go up and down with your bankroll.
      </p>
      {edge - edgeMargin95 <= 0 && (
        <p className="sim-note">
          This edge is too small for the simulation to be sure of, so take these numbers loosely, or run more hands.
        </p>
      )}
      <label className="kelly-slider">
        <span className="kelly-value">
          <strong>{k.toFixed(1)}× Kelly</strong> {kellyName(k)}
        </span>
        <input
          type="range"
          min={0.1}
          max={MAX_K}
          step={0.1}
          value={k}
          onChange={(e) => setK(Number(e.target.value))}
          aria-valuetext={`${k.toFixed(1)} times Kelly. ${kellyName(k)}`}
        />
        <span className="kelly-ends" aria-hidden="true">
          <span>Cautious</span>
          <span>Reckless</span>
        </span>
      </label>
      <GrowthHill ev={ev} sd={sd} k={k} now={now} length={length} />
      <dl className="detail-list">
        <div className="detail-row">
          <dt>Lowest bet with {chips(bankroll)} chips</dt>
          <dd>
            <strong>{chips(lowBet)} chips</strong>
            <small>
              {lowBet < unit
                ? `Smaller than your ${chips(unit)}-chip bet: you’d need about ${chips(needed)} chips to bet ${chips(unit)} at this setting.`
                : `Your bet spread goes up from there, and it all grows as your bankroll does.`}
            </small>
          </dd>
        </div>
        <div className="detail-row">
          <dt>A typical bankroll after {chips(length)} hands</dt>
          <dd>
            <strong>{chips(bankroll * growth)} chips</strong>
            <small>
              {growth >= 1 ? 'Up' : 'Down'} from {chips(bankroll)}, over about {chips(length / handsPerHour)} hours of play.
            </small>
          </dd>
        </div>
      </dl>
      <p className={`verdict ${now > 2 ? 'bad' : now > 1.1 ? 'warn' : 'good'}`}>
        Right now, {chips(unit)}-chip bets with {chips(bankroll)} chips is{' '}
        <strong>{now < 9.95 ? now.toFixed(1) : chips(now)}× Kelly</strong>
        {now > 2
          ? ': far too big for this edge.'
          : now > 1.1
            ? ': bigger than the edge supports.'
            : now >= 0.3
              ? ': a sensible size.'
              : ': very safe, with room to bet more.'}
      </p>
      {error && <p className="sim-error">Something went wrong: {error}</p>}
      {setups && shown && (
        <>
          <p className="sessions-broke">
            At {shown.k.toFixed(1)}× Kelly, {chance(shown.paths.summary.broke)} of sessions lost nearly everything (95% or more)
          </p>
          <SessionsChart setups={setups} unit={unit} selected={selected} onSelect={setSelected} compounding animate={false} />
          <p className="sim-note">
            80 of 400 sessions, with the same luck at every setting: only the bet size changes. The bold line is the middle
            session and the shaded band the middle 90%. Big winners can run off the top.
          </p>
        </>
      )}
    </>
  );
}

/** Growth against bet size: up to a peak at full Kelly, back to nothing at twice, then below. */
function GrowthHill({ ev, sd, k, now, length }: { ev: number; sd: number; k: number; now: number; length: number }) {
  const W = 340;
  const H = 130;
  const left = 10;
  const right = W - 10;
  // In shares of the best possible growth: 1 at full Kelly, −3 at three times.
  const g = (x: number) => 2 * x - x * x;
  const x = (v: number) => left + (v / MAX_K) * (right - left);
  const y = (v: number) => 22 + ((1 - v) / 4) * (H - 44);
  const points = Array.from({ length: 61 }, (_, i) => (i * MAX_K) / 60);
  const line = points.map((v, i) => `${i ? 'L' : 'M'}${x(v).toFixed(1)} ${y(g(v)).toFixed(1)}`).join('');
  const change = (typicalGrowth(ev, sd, k, length) - 1) * 100;
  return (
    <svg
      className="kelly-hill"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Growth by bet size: highest at 1 times Kelly, zero at 2 times, shrinking beyond. At ${k.toFixed(1)} times, a typical bankroll changes by ${change.toFixed(0)}%.`}
    >
      <line x1={left} x2={right} y1={y(0)} y2={y(0)} className="hill-zero" />
      {[1, 2, 3].map((v) => (
        <text key={v} x={x(v)} y={H - 4} textAnchor={v === MAX_K ? 'end' : 'middle'}>
          {v}×
        </text>
      ))}
      <text x={x(1)} y={14} textAnchor="middle">
        Fastest growth
      </text>
      <text x={right} y={y(0) - 5} textAnchor="end">
        Growing ↑ · shrinking ↓
      </text>
      <path d={line} className="hill-line" />
      {now <= MAX_K && (
        <g>
          <line x1={x(now)} x2={x(now)} y1={y(1) - 4} y2={H - 18} className="hill-now" />
          <text x={x(now) + (now > 2.4 ? -4 : 4)} y={H - 20} textAnchor={now > 2.4 ? 'end' : 'start'}>
            you now
          </text>
        </g>
      )}
      <circle cx={x(k)} cy={y(g(k))} r={6} className="hill-dot" />
    </svg>
  );
}
