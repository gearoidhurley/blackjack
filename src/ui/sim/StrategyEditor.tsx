// Edit your own strategy: the chart (tap a cell to change the play), the
// count plays (switch on/off, change the index, add your own) and the bets.
import { useMemo, useState } from 'react';
import { CARD_VALUES, strategyChart, type CardValue, type ChartCell, type InsurancePlay, type Play } from '../../engine';
import type { SimRules } from '../../sim/simulate';
import {
  basicCell,
  cellKey,
  cellOptions,
  CELL_NAME,
  changedCells,
  countPlaysFor,
  effectiveChart,
  handLabel,
  HARD_ROWS,
  nextCell,
  PAIR_ROWS,
  RAMP_COUNTS,
  SOFT_ROWS,
  UP_CARDS,
  upLabel,
  type BetPlan,
  type CountPlay,
  type DeviationHand,
  type PlayerStrategy,
  type RowKind,
} from '../../sim/strategy';

interface Props {
  rules: SimRules;
  strategy: PlayerStrategy;
  onChange: (change: (s: PlayerStrategy) => PlayerStrategy) => void;
  /** Largest bet in units from Settings (the formula's cap). */
  maxUnits: number;
}

const rowName = (kind: RowKind, row: number) =>
  kind === 'hard' ? String(row) : kind === 'soft' ? `A,${row - 11}` : row === 1 ? 'A,A' : row === 10 ? '10,10' : `${row},${row}`;

const CELL_CLASS: Record<ChartCell, string> = {
  H: 'hit',
  S: 'stand',
  D: 'double',
  Ds: 'double',
  P: 'split',
  Rh: 'surrender',
  Rs: 'surrender',
  Rp: 'surrender',
};

export function StrategyEditor({ rules, strategy, onChange, maxUnits }: Props) {
  const basic = useMemo(() => strategyChart(rules), [rules]);
  const chart = useMemo(() => effectiveChart(rules, strategy.chart), [rules, strategy.chart]);
  const changed = useMemo(() => new Set(changedCells(rules, strategy.chart)), [rules, strategy.chart]);

  const tapCell = (kind: RowKind, row: number, up: CardValue) => {
    const key = cellKey(kind, row, up);
    const base = basicCell(basic, kind, row, up);
    const now = basicCell(chart, kind, row, up);
    const next = nextCell(cellOptions(rules, kind, row, base), now);
    onChange((s) => {
      const chartEdits = { ...s.chart };
      if (next === base) delete chartEdits[key];
      else chartEdits[key] = next;
      return { ...s, chart: chartEdits };
    });
  };

  const section = (title: string, kind: RowKind, rows: readonly number[]) => (
    <tbody>
      <tr>
        <th colSpan={11} className="chart-section" scope="colgroup">
          {title}
        </th>
      </tr>
      {rows.map((row) => (
        <tr key={row}>
          <th scope="row">{rowName(kind, row)}</th>
          {UP_CARDS.map((up) => {
            const cell = basicCell(chart, kind, row, up);
            const key = cellKey(kind, row, up);
            const isChanged = changed.has(key);
            return (
              <td key={up}>
                <button
                  className={`cell ${CELL_CLASS[cell]} ${isChanged ? 'changed' : ''}`}
                  onClick={() => tapCell(kind, row, up)}
                  aria-label={`${rowName(kind, row)} against ${upLabel(up)}: ${CELL_NAME[cell]}${isChanged ? ' (changed)' : ''}. Tap to change.`}
                >
                  {cell}
                </button>
              </td>
            );
          })}
        </tr>
      ))}
    </tbody>
  );

  return (
    <div className="strategy-editor">
      <section className="sim-card">
        <h2>Strategy chart</h2>
        <p className="sim-note">
          Your hand down the side, the dealer’s card across the top. Tap a cell to change the play; it cycles through the plays
          these rules allow. Cells you’ve changed have a white ring and a red dot.
        </p>
        <div className="chart-actions">
          <span className="sim-note">
            {changed.size === 0
              ? 'Same as basic strategy.'
              : `${changed.size} change${changed.size === 1 ? '' : 's'} from basic strategy.`}
          </span>
          <button
            className="btn small-btn"
            disabled={Object.keys(strategy.chart).length === 0}
            onClick={() => onChange((s) => ({ ...s, chart: {} }))}
          >
            Reset to basic strategy
          </button>
        </div>
        <div className="strategy-grid-wrap">
          <table className="strategy-grid">
            <thead>
              <tr>
                <th scope="col" aria-label="Your hand" />
                {UP_CARDS.map((up) => (
                  <th key={up} scope="col">
                    {upLabel(up)}
                  </th>
                ))}
              </tr>
            </thead>
            {section('Hard totals', 'hard', HARD_ROWS)}
            {section('Soft totals', 'soft', SOFT_ROWS)}
            {section('Pairs', 'pair', PAIR_ROWS)}
          </table>
        </div>
        <dl className="cell-key">
          {(['H', 'S', 'D', 'Ds', 'P', ...(rules.surrender === 'late' ? (['Rh', 'Rs', 'Rp'] as const) : [])] as ChartCell[]).map(
            (c) => (
              <div key={c}>
                <dt className={`cell ${CELL_CLASS[c]}`}>{c}</dt>
                <dd>{CELL_NAME[c]}</dd>
              </div>
            ),
          )}
        </dl>
      </section>

      <CountPlaysEditor rules={rules} strategy={strategy} onChange={onChange} />
      <BetPlanEditor plan={strategy.betting} maxUnits={maxUnits} onChange={(betting) => onChange((s) => ({ ...s, betting }))} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Count plays
// ---------------------------------------------------------------------------

const PLAY_LABEL: Record<Play | InsurancePlay | 'chart', string> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
  surrender: 'Surrender',
  insurance: 'Take insurance',
  'no-insurance': 'No insurance',
  chart: 'What my chart says',
};

const playName = (p: CountPlay) =>
  p.below === 'chart'
    ? `${PLAY_LABEL[p.atOrAbove]} at ${tcLabel(p.index)} or higher`
    : `${PLAY_LABEL[p.atOrAbove]} at ${tcLabel(p.index)}+, else ${PLAY_LABEL[p.below].toLowerCase()}`;
const tcLabel = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

function IndexStepper({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button className="btn small-btn" aria-label="Lower" disabled={value <= -10} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output>{tcLabel(value)}</output>
      <button className="btn small-btn" aria-label="Higher" disabled={value >= 10} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}

function CountPlaysEditor({ rules, strategy, onChange }: Omit<Props, 'maxUnits'>) {
  const plays = countPlaysFor(rules, strategy);
  const [adding, setAdding] = useState(false);

  const edit = (p: CountPlay, patch: Partial<Pick<CountPlay, 'enabled' | 'index'>>) =>
    onChange((s) => {
      if (p.custom)
        return {
          ...s,
          customCountPlays: s.customCountPlays.map((c) => (c.id === p.id ? { ...c, ...patch } : c)),
        };
      const now = { enabled: p.enabled, index: p.index, ...patch };
      return { ...s, countPlayEdits: { ...s.countPlayEdits, [p.id]: now } };
    });
  const edited = Object.keys(strategy.countPlayEdits).length > 0 || strategy.customCountPlays.length > 0;

  return (
    <section className="sim-card">
      <h2>Count plays</h2>
      <p className="sim-note">
        Used when you simulate with counting. At the true count shown or higher, the play changes. Switch any off, or move its
        index.
      </p>
      <ul className="count-play-list">
        {plays.map((p) => (
          <li key={p.id} className={p.enabled ? '' : 'off'}>
            <label className="switch">
              <input type="checkbox" role="switch" checked={p.enabled} onChange={(e) => edit(p, { enabled: e.target.checked })} />
              <span className="switch-track" aria-hidden="true" />
            </label>
            <span className="count-play-name">
              <strong>
                {p.hand.kind === 'insurance' ? 'Insurance' : `${handLabel(p.hand)} vs ${upLabel(p.up)}`}
                {p.custom && <span className="tag">yours</span>}
              </strong>
              <small>{playName(p)}</small>
            </span>
            <IndexStepper value={p.index} onChange={(index) => edit(p, { index })} label={`True count for ${p.name}`} />
            {p.custom && (
              <button
                className="btn small-btn danger"
                aria-label={`Remove ${p.name}`}
                onClick={() =>
                  onChange((s) => ({
                    ...s,
                    customCountPlays: s.customCountPlays.filter((c) => c.id !== p.id),
                  }))
                }
              >
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="chart-actions">
        <button className="btn small-btn" onClick={() => setAdding(true)} disabled={adding}>
          + Add your own
        </button>
        <button
          className="btn small-btn"
          disabled={!edited}
          onClick={() =>
            onChange((s) => ({
              ...s,
              countPlayEdits: {},
              customCountPlays: [],
            }))
          }
        >
          Reset count plays
        </button>
      </div>
      {adding && (
        <AddCountPlay
          rules={rules}
          onCancel={() => setAdding(false)}
          onAdd={(p) => {
            onChange((s) => ({
              ...s,
              customCountPlays: [...s.customCountPlays, p],
            }));
            setAdding(false);
          }}
        />
      )}
    </section>
  );
}

function AddCountPlay({ rules, onAdd, onCancel }: { rules: SimRules; onAdd: (p: CountPlay) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<'hard' | 'soft' | 'pair'>('hard');
  const [total, setTotal] = useState(12);
  const [up, setUp] = useState<CardValue>(2);
  const [index, setIndex] = useState(1);
  const [play, setPlay] = useState<Play>('stand');
  const [below, setBelow] = useState<Play | 'chart'>('chart');

  const totals: number[] = kind === 'hard' ? [...HARD_ROWS] : kind === 'soft' ? [...SOFT_ROWS] : [...PAIR_ROWS];
  const safeTotal = totals.includes(total) ? total : totals[0];
  const hand: DeviationHand = kind === 'pair' ? { kind: 'pair', value: safeTotal as CardValue } : { kind, total: safeTotal };
  const plays: Play[] = [
    'hit',
    'stand',
    'double',
    ...(kind === 'pair' ? (['split'] as const) : []),
    ...(rules.surrender === 'late' ? (['surrender'] as const) : []),
  ];

  return (
    <div className="add-play" role="group" aria-label="Add a count play">
      <label>
        Hand
        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="hard">Hard total</option>
          <option value="soft">Soft total</option>
          <option value="pair">Pair</option>
        </select>
      </label>
      <label>
        {kind === 'pair' ? 'Pair of' : 'Total'}
        <select value={safeTotal} onChange={(e) => setTotal(Number(e.target.value))}>
          {totals.map((t) => (
            <option key={t} value={t}>
              {kind === 'pair' ? (t === 1 ? 'Aces' : `${t}s`) : kind === 'soft' ? `Soft ${t} (A,${t - 11})` : t}
            </option>
          ))}
        </select>
      </label>
      <label>
        Dealer shows
        <select value={up} onChange={(e) => setUp(Number(e.target.value) as CardValue)}>
          {[...CARD_VALUES.slice(1), 1].map((v) => (
            <option key={v} value={v}>
              {upLabel(v as CardValue)}
            </option>
          ))}
        </select>
      </label>
      <label>
        At true count
        <IndexStepper value={index} onChange={setIndex} label="True count" />
      </label>
      <label>
        or higher, play
        <select value={play} onChange={(e) => setPlay(e.target.value as Play)}>
          {plays.map((p) => (
            <option key={p} value={p}>
              {PLAY_LABEL[p]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Below that
        <select value={below} onChange={(e) => setBelow(e.target.value as Play | 'chart')}>
          <option value="chart">{PLAY_LABEL.chart}</option>
          {plays.map((p) => (
            <option key={p} value={p}>
              {PLAY_LABEL[p]}
            </option>
          ))}
        </select>
      </label>
      <div className="chart-actions">
        <button className="btn small-btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="btn small-btn primary"
          onClick={() =>
            onAdd({
              id: `custom-${Date.now().toString(36)}`,
              name: `${handLabel(hand)} vs ${upLabel(up)}`,
              hand,
              up,
              index,
              atOrAbove: play,
              below,
              enabled: true,
              custom: true,
            })
          }
        >
          Add
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Betting
// ---------------------------------------------------------------------------

function BetPlanEditor({ plan, maxUnits, onChange }: { plan: BetPlan; maxUnits: number; onChange: (p: BetPlan) => void }) {
  const countLabel = (i: number) =>
    i === 0
      ? `${tcLabel(RAMP_COUNTS[0])} or less`
      : i === RAMP_COUNTS.length - 1
        ? `${tcLabel(RAMP_COUNTS[i])} or more`
        : tcLabel(RAMP_COUNTS[i]);
  const formulaUnits = RAMP_COUNTS.map((tc) => Math.max(1, Math.min(maxUnits, tc - 1)));
  return (
    <section className="sim-card">
      <h2>Betting</h2>
      <p className="sim-note">Used when you simulate with counting. One unit is your bet unit (Settings).</p>
      <fieldset className="option-group">
        <legend>Bet ramp</legend>
        <label className={`option ${plan.kind === 'formula' ? 'selected' : ''}`}>
          <input
            type="radio"
            name="ramp"
            checked={plan.kind === 'formula'}
            onChange={() => onChange({ ...plan, kind: 'formula' })}
          />
          Simple formula
        </label>
        <label className={`option ${plan.kind === 'table' ? 'selected' : ''}`}>
          <input type="radio" name="ramp" checked={plan.kind === 'table'} onChange={() => onChange({ ...plan, kind: 'table' })} />
          My own table
        </label>
      </fieldset>
      <table className="ramp-table">
        <thead>
          <tr>
            <th scope="col">True count</th>
            <th scope="col">Units</th>
          </tr>
        </thead>
        <tbody>
          {RAMP_COUNTS.map((_, i) => (
            <tr key={i}>
              <th scope="row">{countLabel(i)}</th>
              <td>
                {plan.kind === 'formula' ? (
                  formulaUnits[i]
                ) : (
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100}
                    value={plan.units[i]}
                    aria-label={`Units at true count ${countLabel(i)}`}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1)));
                      onChange({
                        ...plan,
                        units: plan.units.map((u, j) => (j === i ? v : u)),
                      });
                    }}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.kind === 'formula' && (
        <p className="sim-note">Formula: true count − 1 units, at least 1, up to your spread of {maxUnits} (Settings).</p>
      )}
      <div className="sit-out">
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={plan.sitOutBelow !== null}
            onChange={(e) => onChange({ ...plan, sitOutBelow: e.target.checked ? 0 : null })}
          />
          <span className="switch-track" aria-hidden="true" />
          <span className="switch-text">Sit out at low counts</span>
        </label>
        {plan.sitOutBelow !== null && (
          <span className="sit-out-at">
            Bet nothing below
            <IndexStepper
              value={plan.sitOutBelow}
              onChange={(v) => onChange({ ...plan, sitOutBelow: v })}
              label="Sit out below this true count"
            />
          </span>
        )}
      </div>
      <p className="sim-note">
        Sitting out (“wonging out”): you keep counting but bet nothing until the count comes back up. You play fewer hands, but
        more of them when the shoe is in your favour.
      </p>
    </section>
  );
}
