// The Simulator page: house edge for your strategy, your own strategy
// editor, a side-by-side comparison with perfect basic strategy, how much
// each rule matters, and your bankroll (session chart and risk of ruin).
import { useMemo, useState } from 'react';
import { presetOf, RULE_PRESETS } from '../../engine';
import type { Settings } from '../../settings/settings';
import { loadBankrollSeries } from '../../stats/bankrollSeries';
import { loadSession } from '../../stats/session';
import { loadTrainerScore } from '../../stats/trainerScore';
import { habitsFrom } from '../../sim/playLikeMe';
import { ruleVariants, type RuleVariant } from '../../sim/ruleComparison';
import { loadStrategies, saveStrategies, type SavedStrategies } from '../../sim/savedStrategies';
import { bankrollForRisk, riskOfRuin } from '../../sim/risk';
import { pairedMargin95, type HandPool, type MistakeHabit, type SimConfig, type SimResult } from '../../sim/simulate';
import {
  basicStrategy,
  BASIC_STRATEGY_ID,
  effectiveChart,
  newStrategy,
  parseCellKey,
  upLabel,
  type PlayerStrategy,
} from '../../sim/strategy';
import { SiteMenu } from '../components/SiteMenu';
import { ResultsHistogram, SessionLine } from './Charts';
import { chance, chips, edgeText, headlineOf, signedChips, verdict } from './readable';
import { RiskPanel } from './RiskPanel';
import { KellyCard } from './KellyCard';
import { Sessions } from './Sessions';
import {
  DEFAULT_HANDS,
  edgeName,
  HAND_OPTIONS,
  pct,
  pctSize,
  signedMoney,
  simRulesOf,
  unitOf,
  useSimRunner,
  whole,
} from './simShared';
import { StrategyEditor } from './StrategyEditor';

const TABS = [
  { id: 'edge', name: 'House edge' },
  { id: 'strategy', name: 'My strategy' },
  { id: 'compare', name: 'Compare' },
  { id: 'rules', name: 'Rules' },
  { id: 'bankroll', name: 'Bankroll' },
] as const;
type Tab = (typeof TABS)[number]['id'];
type Mode = SimConfig['mode'];

export interface EdgeRun {
  label: string;
  mode: Mode;
  result: SimResult;
  /** How it was run, and every hand's result (for possible sessions). */
  config: SimConfig;
  pool: HandPool;
  habits: (MistakeHabit & { label: string; times: number })[] | null;
}

interface CompareRun {
  name: string;
  mode: Mode;
  basic: SimResult;
  mine: SimResult;
}

interface RulesRun {
  mode: Mode;
  base: SimResult;
  variants: { variant: RuleVariant; result: SimResult }[];
}

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function SimulatorPage({ settings }: { settings: Settings }) {
  const [tab, setTab] = useState<Tab>('edge');
  const rules = useMemo(() => simRulesOf(settings), [settings]);
  const preset = presetOf(rules);
  const rulesName = preset === 'custom' ? 'Custom' : RULE_PRESETS.find((p) => p.id === preset)!.name;
  const unit = unitOf(settings);
  const maxUnits = settings.betSpread;

  // Your strategies (at least one, so there's always something to edit).
  const [saved, setSaved] = useState<SavedStrategies>(() => {
    const loaded = loadStrategies();
    if (loaded.strategies.length > 0) return loaded;
    return {
      strategies: [newStrategy('My strategy', 'my-strategy')],
      selectedId: 'my-strategy',
    };
  });
  const update = (change: (s: SavedStrategies) => SavedStrategies) =>
    setSaved((s) => {
      const next = change(s);
      saveStrategies(next);
      return next;
    });
  const editing = saved.strategies.find((s) => s.id === saved.selectedId) ?? saved.strategies[0];
  const allStrategies = [basicStrategy(), ...saved.strategies];
  const [runWith, setRunWith] = useState<string>(BASIC_STRATEGY_ID);
  const strategyById = (id: string): PlayerStrategy => allStrategies.find((s) => s.id === id) ?? basicStrategy();

  const [mode, setMode] = useState<Mode>('flat');
  const [hands, setHands] = useState<number>(DEFAULT_HANDS);
  const [likeMe, setLikeMe] = useState(false);
  const runner = useSimRunner();
  const [edgeRun, setEdgeRun] = useState<EdgeRun | null>(null);
  const [compareRun, setCompareRun] = useState<CompareRun | null>(null);
  const [rulesRun, setRulesRun] = useState<RulesRun | null>(null);
  const trainer = useMemo(() => loadTrainerScore(), []);
  // Your bankroll at the table (or 200 bets if you haven't bought in), and a typical pace.
  const [bankroll, setBankroll] = useState(() => {
    const atTable = loadSession()?.bankroll ?? 0;
    return atTable > 0 ? Math.round(atTable) : 200 * unit;
  });
  const [handsPerHour, setHandsPerHour] = useState(100);

  const job = (patch: Partial<SimConfig>): SimConfig => ({
    rules,
    hands,
    seed: newSeed(),
    strategy: basicStrategy(),
    mode,
    maxUnits,
    ...patch,
  });

  const runEdge = async () => {
    const strategy = strategyById(runWith);
    let habits: EdgeRun['habits'] = null;
    let share: [number, number] = [0, 1];
    if (likeMe) {
      // First a short run to see how often each hand comes up, to turn your mistake counts into rates.
      const sample = await runner.run(
        [
          job({
            strategy,
            hands: Math.min(hands, 300_000),
            countSituations: true,
          }),
        ],
        [0, 0.2],
      );
      if (!sample) return;
      habits = habitsFrom(trainer, {
        situations: sample[0].situations!,
        decisions: sample[0].decisions,
        insuranceDecisions: sample[0].insuranceDecisions,
      });
      share = [0.2, 1];
    }
    const config = job({ strategy, habits: habits ?? undefined });
    const results = await runner.run([{ ...config, collectPool: true }], share);
    if (!results) return;
    const { pool, ...result } = results[0];
    setEdgeRun({
      label: `${strategy.name}${likeMe ? ', played like you' : ''}`,
      mode,
      result,
      config,
      pool: pool!,
      habits,
    });
  };

  const runCompare = async () => {
    const seed = newSeed();
    const results = await runner.run([
      job({ seed, trackShoes: true }),
      job({ seed, trackShoes: true, strategy: editing, compareChart: effectiveChart(rules, {}) }),
    ]);
    if (results)
      setCompareRun({
        name: editing.name,
        mode,
        basic: results[0],
        mine: results[1],
      });
  };

  const runRules = async () => {
    const seed = newSeed();
    const variants = ruleVariants(rules);
    const results = await runner.run([
      job({ seed, trackShoes: true }),
      ...variants.map((v) => job({ seed, rules: v.rules, trackShoes: true })),
    ]);
    if (results)
      setRulesRun({
        mode,
        base: results[0],
        variants: variants.map((variant, i) => ({
          variant,
          result: results[i + 1],
        })),
      });
  };

  const runControls = (onRun: () => void, label: string, extra?: React.ReactNode) => (
    <section className="sim-card sim-controls">
      <fieldset className="option-group">
        <legend>How you play</legend>
        <label className={`option ${mode === 'flat' ? 'selected' : ''}`}>
          <input type="radio" name="mode" checked={mode === 'flat'} onChange={() => setMode('flat')} disabled={runner.running} />
          Flat bet, no counting
        </label>
        <label className={`option ${mode === 'count' ? 'selected' : ''}`}>
          <input
            type="radio"
            name="mode"
            checked={mode === 'count'}
            onChange={() => setMode('count')}
            disabled={runner.running}
          />
          Counting: count plays + bet spread
        </label>
      </fieldset>
      {extra}
      <fieldset className="option-group">
        <legend>Hands</legend>
        {HAND_OPTIONS.map((n) => (
          <label key={n} className={`option ${hands === n ? 'selected' : ''}`}>
            <input type="radio" name="hands" checked={hands === n} onChange={() => setHands(n)} disabled={runner.running} />
            {/* 20 million takes about 20 times as long as 1 million. */}
            {n >= 1_000_000 ? `${n / 1_000_000} million` : whole(n)}
          </label>
        ))}
      </fieldset>
      <p className="sim-note">
        {hands >= 20_000_000 && 'This many hands takes a few minutes, for a range about a quarter as wide as 1 million gives. '}
        Rules: <strong>{rulesName}</strong>, {rules.numDecks} deck
        {rules.numDecks === 1 ? '' : 's'}, {Math.round(rules.penetration * 100)}% dealt
        {mode === 'count' && <>, spread 1–{maxUnits}</>} (change them in Settings at the table).
      </p>
      {runner.running ? (
        <div className="sim-progress">
          <progress max={1} value={runner.progress} aria-label="Simulation progress" />
          <span>{Math.round(runner.progress * 100)}%</span>
          <button className="btn small-btn" onClick={runner.cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <button className="btn primary drill-start" onClick={onRun}>
          {label}
        </button>
      )}
      {runner.error && <p className="sim-error">Something went wrong: {runner.error}</p>}
    </section>
  );

  return (
    <div className="page">
      <header className="topbar">
        <h1>
          <SiteMenu current="simulator" />
        </h1>
        <a className="pill-button link-button" href="#">
          ← Table
        </a>
      </header>
      <nav className="tabs" aria-label="Simulator">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`tab ${tab === t.id ? 'selected' : ''}`}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.name}
          </button>
        ))}
      </nav>
      <main className="page-body sim">
        {tab === 'edge' && (
          <>
            {runControls(
              runEdge,
              'Run the simulation',
              <>
                <label className="sim-field">
                  Strategy
                  <select value={runWith} onChange={(e) => setRunWith(e.target.value)} disabled={runner.running}>
                    {allStrategies.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id === BASIC_STRATEGY_ID ? 'Perfect basic strategy' : s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={likeMe}
                    disabled={runner.running || trainer.decisions === 0}
                    onChange={(e) => setLikeMe(e.target.checked)}
                  />
                  <span className="switch-track" aria-hidden="true" />
                  <span className="switch-text">Play like me</span>
                </label>
                <p className="sim-note">
                  {trainer.decisions === 0
                    ? '“Play like me” needs your trainer history: play some hands with the Trainer on first.'
                    : `“Play like me” makes your most common trainer mistakes, as often as you make them (from ${whole(trainer.decisions)} decisions).`}
                </p>
              </>,
            )}
            {edgeRun && (
              <>
                <EdgeResults
                  run={edgeRun}
                  unit={unit}
                  bankroll={bankroll}
                  setBankroll={setBankroll}
                  handsPerHour={handsPerHour}
                  setHandsPerHour={setHandsPerHour}
                />
                <Sessions
                  key={edgeRun.config.seed}
                  source={edgeRun}
                  unit={unit}
                  bankroll={bankroll}
                  risk={riskOfRuin(edgeRun.result.evPerHand, edgeRun.result.sdPerHand, bankroll / unit)}
                />
                <KellyCard
                  key={`kelly-${edgeRun.config.seed}`}
                  run={edgeRun}
                  unit={unit}
                  bankroll={bankroll}
                  handsPerHour={handsPerHour}
                />
              </>
            )}
          </>
        )}

        {tab === 'strategy' && (
          <>
            <StrategyPicker saved={saved} update={update} />
            <StrategyEditor
              key={editing.id}
              rules={rules}
              strategy={editing}
              maxUnits={maxUnits}
              onChange={(change) =>
                update((s) => ({
                  ...s,
                  strategies: s.strategies.map((x) => (x.id === editing.id ? change(x) : x)),
                }))
              }
            />
          </>
        )}

        {tab === 'compare' && (
          <>
            <StrategyPicker saved={saved} update={update} compact />
            {runControls(runCompare, `Compare “${editing.name}” with basic strategy`)}
            {compareRun && <CompareResults run={compareRun} unit={unit} />}
          </>
        )}

        {tab === 'rules' && (
          <>
            {runControls(runRules, 'Compare the rules')}
            <p className="sim-note">
              Each rule is changed on its own, everything else as at your table, using perfect basic strategy for those rules.
            </p>
            {rulesRun && <RulesResults run={rulesRun} />}
          </>
        )}

        {tab === 'bankroll' && <BankrollTab edgeRun={edgeRun} unit={unit} onRun={() => setTab('edge')} />}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------

function StrategyPicker({
  saved,
  update,
  compact,
}: {
  saved: SavedStrategies;
  update: (c: (s: SavedStrategies) => SavedStrategies) => void;
  compact?: boolean;
}) {
  const current = saved.strategies.find((s) => s.id === saved.selectedId) ?? saved.strategies[0];
  const select = (id: string) => update((s) => ({ ...s, selectedId: id }));
  const add = (from?: PlayerStrategy) =>
    update((s) => {
      const base = from ? { ...from, name: `${from.name} (copy)` } : newStrategy(`Strategy ${s.strategies.length + 1}`);
      const made = { ...base, id: `s${Date.now().toString(36)}` };
      return { strategies: [...s.strategies, made], selectedId: made.id };
    });
  const remove = () => {
    if (!window.confirm(`Delete “${current.name}”? This can’t be undone.`)) return;
    update((s) => {
      const left = s.strategies.filter((x) => x.id !== current.id);
      const strategies = left.length > 0 ? left : [newStrategy('My strategy', 'my-strategy')];
      return { strategies, selectedId: strategies[0].id };
    });
  };
  return (
    <section className="sim-card strategy-picker">
      <label className="sim-field">
        {compact ? 'Your strategy' : 'Editing'}
        <select value={current.id} onChange={(e) => select(e.target.value)}>
          {saved.strategies.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {!compact && (
        <>
          <label className="sim-field">
            Name
            <input
              type="text"
              maxLength={40}
              value={current.name}
              onChange={(e) => {
                const name = e.target.value.slice(0, 40);
                update((s) => ({
                  ...s,
                  strategies: s.strategies.map((x) => (x.id === current.id ? { ...x, name } : x)),
                }));
              }}
              onBlur={() => {
                if (current.name.trim() === '')
                  update((s) => ({
                    ...s,
                    strategies: s.strategies.map((x) => (x.id === current.id ? { ...x, name: 'Untitled' } : x)),
                  }));
              }}
            />
          </label>
          <div className="chart-actions">
            <button className="btn small-btn" onClick={() => add()}>
              + New
            </button>
            <button className="btn small-btn" onClick={() => add(current)}>
              Copy
            </button>
            <button className="btn small-btn danger" onClick={remove}>
              Delete
            </button>
          </div>
          <p className="sim-note">Saved in this browser as you go.</p>
        </>
      )}
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: React.ReactNode; note: React.ReactNode }) {
  return (
    <div className="sim-stat">
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        <small>{note}</small>
      </dd>
    </div>
  );
}

/** A number you can type: whole, at least `min`, and it keeps what you typed while you type. */
function NumberField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="sim-field">
      {label}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        value={value}
        onChange={(e) => onChange(Math.max(min, Math.round(Number(e.target.value) || min)))}
      />
    </label>
  );
}

/** One of the four big numbers, with a "?" that explains it in a sentence. */
function HeadlineCard({ label, value, sub, help }: { label: string; value: string; sub?: string; help: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="headline-card">
      <dt>
        {label}
        <button
          type="button"
          className="explain-btn"
          aria-expanded={open}
          aria-label={`What does “${label}” mean?`}
          onClick={() => setOpen((o) => !o)}
        >
          ?
        </button>
      </dt>
      <dd>
        <strong>{value}</strong>
        {sub && <small>{sub}</small>}
        {open && <span className="explain-text">{help}</span>}
      </dd>
    </div>
  );
}

/** A row in "More detail": the number and a one-line explanation. */
function Detail({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <div className="detail-row">
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        <small>{children}</small>
      </dd>
    </div>
  );
}

function EdgeResults({
  run,
  unit,
  bankroll,
  setBankroll,
  handsPerHour,
  setHandsPerHour,
}: {
  run: EdgeRun;
  unit: number;
  bankroll: number;
  setBankroll: (n: number) => void;
  handsPerHour: number;
  setHandsPerHour: (n: number) => void;
}) {
  const r = run.result;
  const h = headlineOf(r, unit, bankroll, handsPerHour);
  const say = verdict(h, run.mode, bankroll);
  const bankrollFor = (risk: number) => {
    const b = bankrollForRisk(r.evPerHand, r.sdPerHand, risk);
    return b === null ? 'No amount' : `${chips(b * unit)} chips`;
  };
  return (
    <section className="sim-card results" aria-live="polite">
      <h2>
        {run.label} · {run.mode === 'flat' ? 'flat bet' : 'counting'}
      </h2>
      <p className={`verdict ${say.tone}`}>{say.text}</p>
      <dl className="headline-cards">
        <HeadlineCard
          label={edgeName(r.edge)}
          value={edgeText(Math.abs(r.edge)).replace('+', '')}
          sub={r.edge < 0 ? 'for the casino' : 'for you'}
          help={
            r.edge < 0
              ? `Of every chip you bet, the casino keeps about ${pctSize(r.edge)} in the long run.`
              : `Of every chip you bet, you win back about ${pctSize(r.edge)} extra in the long run.`
          }
        />
        <HeadlineCard
          label="Average per hour"
          value={`${signedChips(h.perHour)} chips`}
          sub={`at ${chips(handsPerHour)} hands an hour`}
          help="Your average win (+) or loss (−) over an hour of play; any single hour swings far more than this."
        />
        <HeadlineCard
          label="Risk of losing your bankroll"
          value={chance(h.risk)}
          sub={`with ${chips(bankroll)} chips`}
          help={
            r.evPerHand <= 0
              ? 'With the house ahead, every bankroll runs out if you keep playing long enough.'
              : 'The chance your bankroll hits zero if you keep playing this way, before your edge pays off.'
          }
        />
        <HeadlineCard
          label="Bankroll for 5% risk"
          value={h.bankrollFor5 === null ? 'No amount' : `${chips(h.bankrollFor5)} chips`}
          sub={h.bankrollFor5 === null ? 'without an edge' : `${chips(h.bankrollFor5 / unit)} bets of ${chips(unit)}`}
          help={
            h.bankrollFor5 === null
              ? 'Without an edge no bankroll is big enough: it only makes the money last longer.'
              : 'How many chips you’d need so that there’s only a 1-in-20 chance of ever going broke.'
          }
        />
      </dl>
      <div className="results-inputs">
        <NumberField label="Your bankroll (chips)" value={bankroll} min={1} onChange={setBankroll} />
        <NumberField label="Hands an hour" value={handsPerHour} min={1} onChange={setHandsPerHour} />
      </div>

      <details className="more-detail">
        <summary>More detail</summary>
        <dl className="detail-list">
          <Detail label="95% range of the edge" value={`${edgeText(r.edge - r.edgeMargin95)} to ${edgeText(r.edge + r.edgeMargin95)}`}>
            Even {chips(r.hands)} hands include some luck: the true edge is almost certainly in this range.
          </Detail>
          <Detail label="Swing per hand (standard deviation)" value={`${chips(r.sdPerHand * unit)} chips`}>
            How much one hand typically moves your chips; over 100 hands that adds up to about ±{chips(r.sdPerHand * 10 * unit)}.
          </Detail>
          <Detail label="Average bet" value={`${chips(r.averageBet * unit)} chips`}>
            Your average first bet per hand
            {r.roundsSatOut > 0 ? `, not counting ${chips(r.roundsSatOut)} rounds you sat out` : ''} ({chips(r.hands)} hands played).
          </Detail>
          <Detail label="100-hand stretches that end down" value={chance(r.blocksDown)}>
            How often 100 hands in a row leave you behind, even when the edge is yours.
          </Detail>
          <Detail
            label="Hands until skill beats luck"
            value={h.handsToBeatLuck === null ? 'Never' : `${chips(h.handsToBeatLuck)} hands`}
          >
            {h.handsToBeatLuck === null
              ? 'Without an edge, luck is all there is: the longer you play, the surer the loss.'
              : `After this many hands your expected win is bigger than a typical run of luck: about ${chips(h.handsToBeatLuck / handsPerHour)} hours at your pace.`}
          </Detail>
          <Detail label="Bankroll for 1% risk" value={bankrollFor(0.01)}>
            For only a 1-in-100 chance of going broke.
          </Detail>
          <Detail label="Bankroll for 13.5% risk" value={bankrollFor(0.135)}>
            The classic figure when you bet in proportion to your edge.
          </Detail>
        </dl>
        <h3 className="drill-subhead">Results of every 100 hands</h3>
        <ResultsHistogram
          histogram={{ ...r.histogram, start: r.histogram.start * unit, width: r.histogram.width * unit }}
          unitName="chips"
        />
        {run.habits && (
          <>
            <h3 className="drill-subhead">Your habits used</h3>
            <p className="sim-note">
              How often you make each mistake when that hand comes up, from your trainer history. With only a few hands played the
              rates lean towards playing it right, until there’s enough history to trust.
            </p>
            {run.habits.length === 0 ? (
              <p className="sim-note">No trainer mistakes matched these hands, so this is the same as perfect play.</p>
            ) : (
              <ul className="habit-list">
                {run.habits.slice(0, 10).map((hb) => (
                  <li key={hb.label}>
                    <span>{hb.label.replace(' · count', '')}</span>
                    <small>
                      {Math.round(hb.rate * 100)}% of the time ({hb.times}×)
                    </small>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </details>
    </section>
  );
}

function cellTitle(key: string): string {
  const c = parseCellKey(key);
  if (!c) return key;
  const hand =
    c.kind === 'hard' ? String(c.row) : c.kind === 'soft' ? `soft ${c.row}` : c.row === 1 ? 'A,A' : `${c.row},${c.row}`;
  return `${hand} vs ${upLabel(c.up)}`;
}

function CompareResults({ run, unit }: { run: CompareRun; unit: number }) {
  const { basic, mine } = run;
  const [bankroll, setBankroll] = useState(200 * unit);
  const rows: [string, (r: SimResult) => string][] = [
    ['Edge', (r) => `${pct(r.edge)}`],
    ['95% range', (r) => `±${pctSize(r.edgeMargin95)}`],
    ['Per 100 hands', (r) => `${signedChips(r.evPerHand * 100 * unit)} chips`],
    ['Swing per hand', (r) => `${chips(r.sdPerHand * unit)} chips`],
    ['Average bet', (r) => `${chips(r.averageBet * unit)} chips`],
    [`Risk of ruin, ${chips(bankroll)} chips`, (r) => ror(r, bankroll / unit)],
  ];
  const costs = Object.entries(mine.cellCosts ?? {})
    .map(([key, c]) => ({ key, times: c.times, edge: -c.cost / mine.totalBet }))
    .sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge));
  const chartTotal = costs.reduce((a, c) => a + c.edge, 0);
  const rest = mine.edge - basic.edge - chartTotal;
  return (
    <section className="sim-card" aria-live="polite">
      <h2>
        {run.name} vs basic strategy · {run.mode === 'flat' ? 'flat bet' : 'counting'}
      </h2>
      <label className="sim-field">
        Bankroll for risk of ruin (chips)
        <input
          type="number"
          inputMode="numeric"
          min={1}
          value={bankroll}
          onChange={(e) => setBankroll(Math.max(1, Number(e.target.value) || 1))}
        />
      </label>
      <div className="table-scroll">
        <table className="drill-table compare-table">
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">Basic</th>
              <th scope="col">{run.name}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, f]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{f(basic)}</td>
                <td>{f(mine)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sim-note">
        Both were dealt the same shoes, so most of the luck cancels: the difference is{' '}
        <strong>{pct(mine.edge - basic.edge)}</strong>
        {(() => {
          const m = pairedMargin95(mine, basic);
          return m === null ? null : <> (±{pctSize(m)}, 95% range)</>;
        })()}
        .
      </p>
      <h3 className="drill-subhead">What each chart change costs (or gains)</h3>
      {costs.length === 0 ? (
        <p className="sim-note">
          None of your chart changes made a difference here. Either your chart is the same as basic strategy, or (when counting) a
          count play decides those hands instead: change that count play too.
        </p>
      ) : (
        <ul className="habit-list">
          {costs.map((c) => (
            <li key={c.key}>
              <span>{cellTitle(c.key)}</span>
              <small>
                {pct(c.edge, 3)} of edge · came up {whole(c.times)}×
              </small>
            </li>
          ))}
        </ul>
      )}
      {costs.length > 0 && (
        <p className="sim-note">
          Worked out exactly for each time the hand came up (the value of your play vs basic strategy’s), so even small changes
          show clearly.
        </p>
      )}
      {run.mode === 'count' && (
        <p className="sim-note">
          Count plays and betting together: <strong>{pct(rest)}</strong> (from the simulation, so it includes some luck).
        </p>
      )}
    </section>
  );
}

function ror(r: SimResult, bankrollUnits: number): string {
  if (r.evPerHand <= 0) return '100%';
  const v = Math.exp((-2 * r.evPerHand * bankrollUnits) / (r.sdPerHand * r.sdPerHand));
  return v < 0.001 ? '<0.1%' : `${(v * 100).toFixed(1)}%`;
}

function RulesResults({ run }: { run: RulesRun }) {
  return (
    <section className="sim-card" aria-live="polite">
      <h2>How much each rule matters</h2>
      <p className="sim-note">
        Your table: {edgeName(run.base.edge).toLowerCase()} {pctSize(run.base.edge)} (
        {run.mode === 'flat' ? 'flat bet' : 'counting'}). Positive = better for you.
      </p>
      <div className="table-scroll">
        <table className="drill-table compare-table">
          <thead>
            <tr>
              <th scope="col">Change</th>
              <th scope="col">Simulated</th>
              <th scope="col">±</th>
              <th scope="col">Published</th>
            </tr>
          </thead>
          <tbody>
            {run.variants.map(({ variant, result }) => (
              <tr key={variant.label}>
                <th scope="row">{variant.label}</th>
                {variant.countingOnly && run.mode === 'flat' ? (
                  <td colSpan={2}>only when counting</td>
                ) : (
                  <>
                    <td>{pct(result.edge - run.base.edge)}</td>
                    <td>{pctSize(pairedMargin95(result, run.base) ?? Math.hypot(result.edgeMargin95, run.base.edgeMargin95))}</td>
                  </>
                )}
                <td>{variant.published === null ? '—' : pct(variant.published / 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sim-note">
        Each change was dealt from the same shuffles as your table, shoe by shoe, so most of the luck cancels out. The ± column is
        the 95% range for each difference, worked out from the shoe-by-shoe results; more hands make it smaller. Rows that change
        the number of decks can’t share shuffles, so they carry the most luck. Published figures are long-run values for typical
        6-deck games. Penetration only matters when you count: switch to Counting to see it.
      </p>
    </section>
  );
}

function BankrollTab({ edgeRun, unit, onRun }: { edgeRun: EdgeRun | null; unit: number; onRun: () => void }) {
  const [series] = useState(() => loadBankrollSeries());
  const results = series.results;
  const last = results.at(-1) ?? 0;
  return (
    <>
      <section className="sim-card">
        <h2>This session</h2>
        {results.length === 0 ? (
          <p className="sim-note">Play some hands at the table and your up/down after every hand shows here.</p>
        ) : (
          <>
            <dl className="sim-stats">
              <Stat label="Hands" value={whole(series.offset + results.length)} note="Since your last new session." />
              <Stat label="Now" value={signedMoney(last)} note="Up (+) or down (−), not counting chips you bought." />
              <Stat
                label="Best / worst"
                value={`${signedMoney(Math.max(0, ...results))} / ${signedMoney(Math.min(0, ...results))}`}
                note="Highest and lowest points so far."
              />
            </dl>
            <SessionLine offset={series.offset} results={results} />
          </>
        )}
      </section>
      <section className="sim-card">
        <h2>Risk of ruin</h2>
        {edgeRun ? (
          <>
            <p className="sim-note">
              From your last simulation: {edgeRun.label}, {edgeRun.mode === 'flat' ? 'flat bet' : 'counting'}.
            </p>
            <RiskPanel ev={edgeRun.result.evPerHand} sd={edgeRun.result.sdPerHand} unit={unit} bare />
          </>
        ) : (
          <>
            <p className="sim-note">
              Risk of ruin comes from a simulation of how you play. Run one first (counting, to see a real edge).
            </p>
            <button className="btn small-btn" onClick={onRun}>
              Go to House edge
            </button>
          </>
        )}
      </section>
    </>
  );
}
