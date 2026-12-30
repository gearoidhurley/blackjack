import { FACING_CHARTS, OPEN_CHARTS, shareOfHands } from '../content/ranges';
import { LESSONS, skillById, type SkillId } from '../content/skills';
import { Page } from './Page';
import { percent } from './words';

export function LessonPage({ skill }: { skill: SkillId }) {
  const lesson = LESSONS[skill];
  const opening = skill === 'open';
  // The small blind's 3-bets show the effect of the raiser's seat most simply: it never calls in these charts.
  const bars = opening
    ? OPEN_CHARTS.map((c) => ({ seat: c.hero, share: shareOfHands(c, 'raise') }))
    : FACING_CHARTS.filter((c) => c.hero === 'SB').map((c) => ({ seat: c.villain!, share: shareOfHands(c, 'raise') }));
  const most = Math.max(...bars.map((b) => b.share));

  return (
    <Page title={skillById(skill).title}>
      <p className="idea">{lesson.idea}</p>
      <figure className="seat-bars">
        <figcaption>{opening ? 'Hands to open from each seat' : 'Hands the small blind 3-bets, by who raised'}</figcaption>
        {bars.map(({ seat, share }) => (
          <div key={seat} className="seat-bar">
            <span>{seat}</span>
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
        <a className="button" href={`#charts/${opening ? 'UTG-open' : 'BB-vs-BTN'}`}>
          See the charts
        </a>
        <a className="button primary" href={`#drill/${skill}`}>
          Practise
        </a>
      </div>
    </Page>
  );
}
