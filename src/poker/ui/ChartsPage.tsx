import { useState } from 'react';
import { gradePreflop } from '../coach/preflop';
import { CHARTS, FACING_CHARTS, OPEN_CHARTS, shareOfHands } from '../content/ranges';
import { ChartGrid } from './ChartGrid';
import { ChartCredit, Page } from './Page';
import { percent, situation } from './words';

export function ChartsPage({ chartId }: { chartId: string }) {
  const chart = CHARTS.find((c) => c.id === chartId) ?? OPEN_CHARTS[0];
  const [hand, setHand] = useState<string>();
  const calls = shareOfHands(chart, 'call');
  return (
    <Page title="Charts">
      <label className="picker">
        <span>Situation</span>
        <select value={chart.id} onChange={(e) => window.location.replace(`#charts/${e.target.value}`)}>
          <optgroup label="Opening">
            {OPEN_CHARTS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.hero} opens
              </option>
            ))}
          </optgroup>
          <optgroup label="Facing a raise">
            {FACING_CHARTS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.hero} against a {c.villain} raise
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <p>
        {situation(chart)} {chart.villain ? '3-bet' : 'Raise'} {percent(shareOfHands(chart, 'raise'))} of hands
        {calls > 0 && `, call ${percent(calls)}`}, fold the rest.
      </p>
      <ChartGrid chart={chart} selected={hand} onSelect={setHand} />
      <p className="hand-reason" aria-live="polite">
        {hand ? gradePreflop(chart, hand, 'fold').reason : 'Tap a hand to see why. An “s” means suited, an “o” offsuit.'}
      </p>
      <ChartCredit />
    </Page>
  );
}
