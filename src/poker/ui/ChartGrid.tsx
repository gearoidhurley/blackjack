import { actionsIn, chartActions, HAND_GRID, type Chart } from '../content/ranges';
import { actionName } from './words';

const COLOURS = { fold: 'var(--fold)', call: 'var(--call)', raise: 'var(--raise)' };

/** The 13 by 13 chart. A split square means the charts mix two actions, or disagree. */
export function ChartGrid({ chart, selected, onSelect }: { chart: Chart; selected?: string; onSelect?: (hand: string) => void }) {
  return (
    <div className="chart">
      <div className="grid">
        {HAND_GRID.flat().map((hand) => {
          const plays = chartActions(chart, hand);
          const step = 100 / plays.length;
          const stops = plays.map((a, i) => `${COLOURS[a]} ${i * step}% ${(i + 1) * step}%`);
          const props = {
            className: `cell${hand === selected ? ' selected' : ''}${plays.join() === 'fold' ? ' folds' : ''}`,
            style: { background: `linear-gradient(135deg, ${stops.join(', ')})` },
          };
          return onSelect ? (
            <button
              key={hand}
              {...props}
              aria-pressed={hand === selected}
              aria-label={`${hand}: ${plays.map((a) => actionName(chart, a)).join(' or ')}`}
              onClick={() => onSelect(hand)}
            >
              {hand}
            </button>
          ) : (
            <span key={hand} {...props}>
              {hand}
            </span>
          );
        })}
      </div>
      <p className="legend">
        {actionsIn(chart).map((action) => (
          <span key={action}>
            <i style={{ background: COLOURS[action] }} /> {actionName(chart, action)}
          </span>
        ))}
        <span>Split square: either is fine</span>
        {chart.canCall && <span>The drill also accepts a call next to a 3-bet hand, and the reverse</span>}
      </p>
    </div>
  );
}
