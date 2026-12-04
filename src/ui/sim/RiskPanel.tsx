// Risk of ruin for a bankroll, and the bankroll needed for 1%, 5% and 13.5%
// risk, from a simulation's average result and swing per hand.
import { useState } from 'react';
import { bankrollForRisk, handsToOvercomeLuck, riskOfRuin, RISK_LEVELS } from '../../sim/risk';
import { money, whole } from './simShared';

interface Props {
  /** Average result and standard deviation per hand, in units. */
  ev: number;
  sd: number;
  /** One unit in chips. */
  unit: number;
  /** Leave out the heading (when the section already has one). */
  bare?: boolean;
}

const pctText = (r: number) => (r < 0.001 ? 'under 0.1%' : r > 0.999 ? '100%' : `${(r * 100).toFixed(r < 0.1 ? 1 : 0)}%`);

export function RiskPanel({ ev, sd, unit, bare }: Props) {
  const [bankroll, setBankroll] = useState(() => 200 * unit);
  const units = bankroll / unit;
  const risk = riskOfRuin(ev, sd, units);
  const n0 = handsToOvercomeLuck(ev, sd);
  return (
    <div className="risk-panel">
      {!bare && <h3 className="drill-subhead">Risk of ruin</h3>}
      <label className="sim-field">
        Your bankroll (chips)
        <input
          type="number"
          inputMode="numeric"
          min={1}
          value={bankroll}
          onChange={(e) => setBankroll(Math.max(1, Math.round(Number(e.target.value) || 1)))}
        />
      </label>
      <p className="risk-answer">
        Chance of losing it all: <strong>{pctText(risk)}</strong>
        <small>
          {' '}
          ({whole(units)} units of {money(unit)})
        </small>
      </p>
      {ev <= 0 ? (
        <p className="sim-note">
          With the house ahead, every bankroll runs out if you play long enough, so the risk is 100%. A bigger bankroll only makes
          it take longer. Count with a bet spread to get an edge, then see how much bankroll it needs.
        </p>
      ) : (
        <>
          <table className="drill-table">
            <thead>
              <tr>
                <th scope="col">Risk of ruin</th>
                <th scope="col">Bankroll needed</th>
              </tr>
            </thead>
            <tbody>
              {RISK_LEVELS.map((r) => {
                const b = bankrollForRisk(ev, sd, r)!;
                return (
                  <tr key={r}>
                    <th scope="row">{r === 0.135 ? '13.5%' : `${r * 100}%`}</th>
                    <td>
                      {money(b * unit)} chips <small>({whole(b)} units)</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="sim-note">
            Risk of ruin is the chance your bankroll hits zero before luck evens out. It uses the simulation’s average win per
            hand and its swing (risk = e<sup>−2 × win × bankroll ÷ swing²</sup>). 13.5% is the classic figure for betting in
            proportion to your edge; most players aim for 5% or less.
          </p>
          {n0 && (
            <p className="sim-note">
              Skill beats luck after about <strong>{whole(n0)} hands</strong>: that’s when your expected win equals one standard
              deviation of luck.
            </p>
          )}
        </>
      )}
    </div>
  );
}
