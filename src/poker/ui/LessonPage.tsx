import { FACING_CHARTS, OPEN_CHARTS, shareOfHands } from '../content/ranges';
import { LESSONS, skillById, type SkillId } from '../content/skills';
import { TYPE_STATS } from '../content/concepts';
import { BET_SIZES } from '../content/maths';
import { drawShare } from '../coach/concepts';
import { STYLES, type StyleId } from '../bots/styles';
import { parseCards } from '../engine/cards';
import { chanceToHit, handClassCombos, requiredEquity } from '../engine/equity';
import { Page } from './Page';
import { percent } from './words';

interface Figure {
  caption: string;
  bars: { label: string; share: number; /** Shown instead of the percentage. */ text?: string }[];
  /** The chart to look at next, if this skill has charts. */
  chart?: string;
}

const SIZES = [
  ['Third of pot', BET_SIZES.third],
  ['Half pot', BET_SIZES.half],
  ['Full pot', BET_SIZES.pot],
  ['Twice pot', BET_SIZES.double],
] as const;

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
  cbet: () => ({
    caption: 'Hands with a flush draw or an eight-out straight draw',
    bars: [
      ['K♠ 7♥ 2♣', 'Ks 7h 2c'],
      ['K♥ 7♥ 2♣', 'Kh 7h 2c'],
      ['9♠ 8♥ 7♣', '9s 8h 7c'],
      ['9♥ 8♥ 7♣', '9h 8h 7c'],
    ].map(([label, flop]) => ({ label, share: drawShare(parseCards(flop)) })),
  }),
  value: () => ({
    caption: 'How often a caller must win, by the size of your bet',
    bars: SIZES.map(([label, size]) => ({ label, share: requiredEquity({ toCall: size, pot: 1 + size }) })),
  }),
  bluff: () => ({
    caption: 'How often they must fold to a pure bluff',
    bars: SIZES.map(([label, size]) => ({ label, share: size / (1 + size) })),
  }),
  ranges: () => {
    const ways = (label: string, count: number) => ({ label, share: count / 16, text: String(count) });
    const aces = handClassCombos('AA');
    return {
      caption: 'Ways to be dealt each hand',
      bars: [
        ways('AK', handClassCombos('AKs').length + handClassCombos('AKo').length),
        ways('AK suited', handClassCombos('AKs').length),
        ways('AA', aces.length),
        ways('AA, one seen', aces.filter((combo) => !combo.includes(aces[0][0])).length),
      ],
    };
  },
  types: () => ({
    caption: 'Hands each type plays, and how many of all hands they raise',
    bars: (Object.keys(TYPE_STATS) as StyleId[]).map((id) => ({
      label: STYLES[id].name,
      share: TYPE_STATS[id].vpip,
      text: `${percent(TYPE_STATS[id].vpip)}, raises ${percent(TYPE_STATS[id].pfr)}`,
    })),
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
        {bars.map(({ label, share, text }) => (
          <div key={label} className="seat-bar">
            <span>{label}</span>
            <span className="track">
              <span style={{ width: percent(share / most) }} />
            </span>
            <span>{text ?? percent(share)}</span>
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
