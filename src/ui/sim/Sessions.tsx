// "Possible sessions": the Monte Carlo chart under the simulation results,
// with its options (session length, lines drawn, a setup to compare with)
// and a summary of how the sessions went.
import { useEffect, useMemo, useRef, useState } from 'react';
import { runInBackground, sessionsInBackground, type Task } from '../../sim/runner';
import type { SessionPaths } from '../../sim/sessions';
import type { HandPool, SimConfig } from '../../sim/simulate';
import { steeperRamp } from '../../sim/strategy';
import { chance, chips, riskVersusSessions } from './readable';
import { SessionsChart } from './SessionsChart';
import { BROKE_COLOR, SETUP_COLORS, type ChartSetup, type Selected } from './sessionsView';

const SESSION_LENGTHS = [1_000, 10_000, 100_000] as const;
const LINES_DRAWN = [50, 100, 250] as const;
/** Sessions behind the band, the middle line and the summary (only some are drawn). */
const SESSIONS_FOR_STATS = 1000;
/** A setup to compare with is simulated for at most this many hands (it only feeds the chart). */
const COMPARE_HANDS = 1_000_000;

type CompareId = 'none' | 'flat' | 'count' | 'steeper';

export interface SessionsSource {
  /** The simulation the sessions are built from. */
  config: SimConfig;
  pool: HandPool;
}

function compareOptions(config: SimConfig): { id: CompareId; label: string }[] {
  const steeper = steeperRamp(config.strategy, config.maxUnits);
  const steeperText =
    config.strategy.betting.kind === 'formula' ? `bets 1–${steeper.maxUnits}` : 'twice your bets above the lowest';
  return [
    { id: 'none', label: 'Nothing (just this setup)' },
    config.mode === 'count'
      ? { id: 'flat', label: 'Flat bet, no counting' }
      : { id: 'count', label: `Counting with your bet spread (1–${config.maxUnits})` },
    { id: 'steeper', label: `Counting with a steeper ramp (${steeperText})` },
  ];
}

const nameOf = (id: CompareId | 'mine', config: SimConfig) =>
  id === 'flat'
    ? 'Flat bet'
    : id === 'count'
      ? 'Counting'
      : id === 'steeper'
        ? 'Steeper ramp'
        : config.mode === 'count'
          ? 'Your ramp'
          : 'Flat bet';

function compareConfig(id: CompareId, config: SimConfig): SimConfig {
  const base = { ...config, hands: Math.min(config.hands, COMPARE_HANDS), seed: config.seed ^ 0x2545f491, collectPool: true };
  if (id === 'flat') return { ...base, mode: 'flat' };
  if (id === 'count') return { ...base, mode: 'count' };
  return { ...base, mode: 'count', ...steeperRamp(config.strategy, config.maxUnits) };
}

/** Shown for one simulation; a new simulation gets a fresh one (the parent changes its key). */
export function Sessions({
  source,
  unit,
  bankroll,
  risk,
}: {
  source: SessionsSource;
  unit: number;
  bankroll: number;
  /** Chance of ever going broke (the headline card's number). */
  risk: number;
}) {
  const [length, setLength] = useState<number>(10_000);
  const [drawn, setDrawn] = useState<number>(100);
  const [compare, setCompare] = useState<CompareId>('none');
  const [paths, setPaths] = useState<SessionPaths[] | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const comparePools = useRef(new Map<string, HandPool>());
  const task = useRef<Task<unknown> | null>(null);
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const options = compareOptions(source.config);

  useEffect(() => {
    let stopped = false;
    const timer = window.setTimeout(async () => {
      task.current?.cancel();
      setError(null);
      setProgress(0);
      try {
        const pools = [source.pool];
        // When the setup to compare with has to be simulated first, that fills the first 80% of the bar.
        let offset = 0;
        if (compare !== 'none') {
          let other = comparePools.current.get(compare);
          if (!other) {
            const run = runInBackground([compareConfig(compare, source.config)], (d) => setProgress(d * 0.8), 'sessions');
            task.current = run;
            const [result] = await run.results;
            other = result.pool!;
            comparePools.current.set(compare, other);
            offset = 0.8;
          }
          pools.push(other);
        }
        if (stopped) return;
        const run = sessionsInBackground(
          pools,
          { sessions: SESSIONS_FOR_STATS, drawn, length, bankroll: bankroll / unit, points: 200, seed },
          (d) => setProgress(offset + d * (1 - offset)),
        );
        task.current = run;
        const result = await run.results;
        if (stopped) return;
        setPaths(result);
        setSelected(null);
        setProgress(null);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (message !== 'cancelled' && !stopped) setError(message);
        if (!stopped) setProgress(null);
      }
    }, 250); // wait for typing in the bankroll to pause
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      task.current?.cancel();
      task.current = null;
    };
  }, [source, compare, length, drawn, bankroll, unit, seed]);

  // Kept the same while the paths are the same, so the chart doesn't start its animation again.
  const setups = useMemo<ChartSetup[] | null>(
    () =>
      paths &&
      paths.map((p, i) => ({
        name: paths.length > 1 ? nameOf(i === 0 ? 'mine' : compare, source.config) : '',
        color: SETUP_COLORS[i],
        paths: p,
      })),
    [paths, compare, source],
  );

  return (
    <section className="sim-card sessions" aria-labelledby="sessions-title">
      <h2 id="sessions-title">Possible sessions</h2>
      <p className="sim-note">
        What could happen to your {chips(bankroll)} chips, played the same way, over and over. Each line is one session built from
        real shoes of the simulation, picked at random.
      </p>
      <div className="sessions-options">
        <fieldset className="option-group">
          <legend>Session length</legend>
          {SESSION_LENGTHS.map((n) => (
            <label key={n} className={`option ${length === n ? 'selected' : ''}`}>
              <input type="radio" name="session-length" checked={length === n} onChange={() => setLength(n)} />
              {chips(n)} hands
            </label>
          ))}
        </fieldset>
        <fieldset className="option-group">
          <legend>Lines drawn</legend>
          {LINES_DRAWN.map((n) => (
            <label key={n} className={`option ${drawn === n ? 'selected' : ''}`}>
              <input type="radio" name="lines-drawn" checked={drawn === n} onChange={() => setDrawn(n)} />
              {n}
            </label>
          ))}
        </fieldset>
        <label className="sim-field">
          Compare with
          <select value={compare} onChange={(e) => setCompare(e.target.value as CompareId)}>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {progress !== null && (
        <div className="sim-progress">
          <progress max={1} value={Math.min(1, progress)} aria-label="Working out the sessions" />
          <span>{Math.round(Math.min(1, progress) * 100)}%</span>
        </div>
      )}
      {error && <p className="sim-error">Something went wrong: {error}</p>}

      {setups && (
        <>
          <ul className="sessions-broke">
            {setups.map((s, i) => {
              const n = s.paths.details.filter((d) => d.brokeAt !== null).length;
              return (
                <li key={i}>
                  {setups.length > 1 && <span className="key-swatch line" style={{ background: s.color }} />}
                  {setups.length > 1 && <strong>{s.name}: </strong>}
                  <span className="key-cross" style={{ color: BROKE_COLOR }} aria-hidden="true">
                    ×
                  </span>{' '}
                  {n} of {s.paths.drawn.length} sessions went broke
                </li>
              );
            })}
          </ul>
          <SessionsChart setups={setups} unit={unit} selected={selected} onSelect={setSelected} />
          <ul className="chart-key" aria-label="Key">
            {setups.length > 1 &&
              setups.map((s) => (
                <li key={s.name}>
                  <span className="key-swatch line" style={{ background: s.color }} /> {s.name}
                </li>
              ))}
            <li>
              <span className="key-swatch line thick" style={{ background: setups.length > 1 ? '#f4efe2' : SETUP_COLORS[0] }} />
              Middle session (median)
            </li>
            <li>
              <span className="key-swatch band" style={{ background: setups.length > 1 ? '#f4efe2' : SETUP_COLORS[0] }} />
              Middle 90% of sessions
            </li>
            <li>
              <span className="key-swatch dashed" /> Expected (the average)
            </li>
            <li>
              <span className="key-swatch dotted" /> Your starting bankroll
            </li>
            <li>
              <span className="key-cross" style={{ color: BROKE_COLOR }} aria-hidden="true">
                ×
              </span>{' '}
              Went broke
            </li>
          </ul>
          <SessionsSummary setups={setups} unit={unit} />
          <p className="sim-note risk-note">{riskVersusSessions(risk, setups[0].paths.summary.broke, setups[0].paths.length)}</p>
        </>
      )}
    </section>
  );
}

function SessionsSummary({ setups, unit }: { setups: ChartSetup[]; unit: number }) {
  const rows: [string, (p: SessionPaths) => string][] = [
    ['Finished up', (p) => chance(p.summary.up)],
    ['Finished down', (p) => chance(p.summary.down)],
    ['Went broke', (p) => chance(p.summary.broke)],
    ['Average drawdown', (p) => `${chips(p.summary.averageDrawdown * unit)} chips`],
    ['Worst drawdown', (p) => `${chips(p.summary.worstDrawdown * unit)} chips`],
  ];
  return (
    <>
      <div className="table-scroll">
        <table className="drill-table compare-table sessions-summary">
          {setups.length > 1 && (
            <thead>
              <tr>
                <th scope="col" />
                {setups.map((s) => (
                  <th scope="col" key={s.name}>
                    <span className="key-swatch line" style={{ background: s.color }} /> {s.name}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map(([label, f]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {setups.map((s) => (
                  <td key={s.name}>{f(s.paths)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sim-note">
        From {chips(SESSIONS_FOR_STATS)} sessions (the lines are the first {setups[0].paths.drawn.length}). A drawdown is the
        biggest fall from a high point to a later low: how far you’d have to sit through being down.
      </p>
    </>
  );
}
