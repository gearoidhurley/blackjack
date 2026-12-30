import { FACING_CHARTS, OPEN_CHARTS, shareOfHands } from '../content/ranges';
import { LESSONS, skillById, type SkillId } from '../content/skills';
import { chanceToHit } from '../engine/equity';
import { Page } from './Page';
import { percent } from './words';

interface Figure {
  caption: string;
  bars: { label: string; share: number }[];
  /** The chart to look at next, if this skill has charts. */
  chart?: string;
}

const FIGURES: Record<SkillId, () => Figure> = {
  open: () => ({
    caption: 'Hands to open from each seat',
    bars: OPEN_CHARTS.map((c) => ({ label: c.hero, share: shareOfHands(c, 'raise') })),
    chart: 'UTG-open',
  }),
  // The small blind's 3-bets show the effect of the raiser's seat most simply: it never calls in these charts.
  facing: () => ({
    caption: 'Hands the small blind 3-bets, by who raised',
    bars: FACING_CHARTS.filter((c) => c.hero === 'SB').map((c) => ({ label: c.villain!, share: shareOfHands(c, 'raise') })),
    chart: 'BB-vs-BTN',
  }),
  maths: () => ({
    caption: 'How often you hit from the flop, seeing both cards',
    bars: [4, 6, 8, 9, 15].map((outs) => ({ label: `${outs} outs`, share: chanceToHit(outs, 47, 2) })),
  }),
};

export function LessonPage({ skill }: { skill: SkillId }) {
  const lesson = LESSONS[skill];
  const { caption, bars, chart } = FIGURES[skill]();
  const most = Math.max(...bars.map((b) => b.share));

  return (
    <Page title={skillById(skill).title}>
      <p className="idea">{lesson.idea}</p>
      <figure className="seat-bars">
        <figcaption>{caption}</figcaption>
        {bars.map(({ label, share }) => (
          <div key={label} className="seat-bar">
            <span>{label}</span>
            <span className="track">
              <span style={{ width: percent(share / most) }} />
            </span>
            <span>{percent(share)}</span>
          </div>
        ))}
      </figure>
      {lesson.points.map((point) => (
        <section key={point.heading} className="point">
          <h2>{point.heading}</h2>
          <p>{point.text}</p>
        </section>
      ))}
      <div className="row">
        {chart && (
          <a className="button" href={`#charts/${chart}`}>
            See the charts
          </a>
        )}
        <a className="button primary" href={`#drill/${skill}`}>
          Practise
        </a>
      </div>
    </Page>
  );
}
