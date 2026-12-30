import { LEAKS } from '../content/leaks';
import { SKILLS } from '../content/skills';
import { leaksOf, statsOf, statsOverTime } from '../training/review';
import type { SavedHand } from '../training/table';
import { percent } from './words';
import { useSummaries } from './useSummaries';

const blinds = (cost: number) => `${cost < 10 ? cost.toFixed(1) : Math.round(cost)}bb`;

/** How you play at the table, and which mistakes cost you the most. */
export function TableReport({ hands }: { hands: SavedHand[] }) {
  const { summaries, left } = useSummaries(hands);
  const graded = hands.flatMap((h) => summaries.get(h.at) ?? []);
  if (hands.length === 0)
    return (
      <section className="point">
        <h2>At the table</h2>
        <p className="muted">
          <a href="#play">Play some hands</a> to see your most costly mistakes here.
        </p>
      </section>
    );
  const leaks = leaksOf(graded);
  const total = graded.length > 0 ? statsOf(graded) : null;
  return (
    <>
      <section className="point">
        <h2>Your most costly mistakes</h2>
        {left > 0 && <p className="muted">Grading {left} more hands…</p>}
        {graded.length > 0 && graded.length < 100 && (
          <p className="muted">From only {graded.length} hands so far, so treat this as a first impression.</p>
        )}
        {left === 0 && leaks.length === 0 && <p>None found yet.</p>}
        <ol className="leaks">
          {leaks.slice(0, 5).map(({ id, times, cost, worstHand }) => {
            const { name, skill, skillNumber } = LEAKS[id];
            return (
              <li key={id}>
                <strong>{name}</strong>
                <p className="muted">
                  {times === 1 ? 'Once' : `${times} times`}, roughly {blinds(cost)} in all
                </p>
                <div className="row">
                  {skill && (
                    <a className="button primary" href={`#drill/${skill}`}>
                      Practise this
                    </a>
                  )}
                  <a className="button" href={`#review/${worstHand}`}>
                    Worst example
                  </a>
                </div>
                {!skill && (
                  <p className="muted">
                    Its drill comes with skill {skillNumber}, {SKILLS[skillNumber - 1].title.toLowerCase()}, which isn’t built
                    yet.
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        <a href="#review">Review all hands</a>
      </section>

      {total && (
        <section className="point">
          <h2>How you play</h2>
          <table className="stats">
            <thead>
              <tr>
                <th>Hands</th>
                <th>VPIP</th>
                <th>PFR</th>
                <th>3-bet</th>
                <th>Lost per 100</th>
              </tr>
            </thead>
            <tbody>
              {[...statsOverTime(graded), ...(graded.length > 100 ? [total] : [])].map((stats, i, all) => (
                <tr key={i}>
                  <td>
                    {i === all.length - 1 && i > 0 && graded.length > 100
                      ? `All ${stats.hands}`
                      : i === 0
                        ? `Latest ${stats.hands}`
                        : `${stats.hands} before`}
                  </td>
                  <td>{percent(stats.vpip)}</td>
                  <td>{percent(stats.pfr)}</td>
                  <td>{stats.threeBet === null ? '–' : percent(stats.threeBet)}</td>
                  <td>{blinds(stats.lostPer100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            VPIP is how often you choose to put chips in before the flop, PFR how often you raise, and 3-bet how often you
            re-raise one raise. Lost per 100 is the coach’s rough estimate of what mistakes cost you per 100 hands: watch whether
            it falls. Your winnings aren’t shown because over a few hundred hands they are mostly luck.
          </p>
        </section>
      )}
    </>
  );
}
