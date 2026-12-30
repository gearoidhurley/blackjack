import { SKILLS, type SkillId } from '../content/skills';
import { MASTERY_ATTEMPTS, masteryOf, type Progress } from '../training/progress';
import { ChartCredit } from './Page';
import { percent } from './words';

export function HomePage({ progress }: { progress: Progress }) {
  /** You can always practise, but a skill is only suggested once the one before it is mastered. */
  const ready = (number: number) => {
    const before = SKILLS.find((skill) => skill.number === number - 1)?.id;
    return !before || masteryOf(progress.skills[before]).mastered;
  };
  return (
    <div className="page">
      <header className="top home-top">
        <h1>Poker trainer</h1>
        <nav>
          <a href="#charts">Charts</a>
          <a href="#review">Review</a>
          <a href="#progress">Progress</a>
        </nav>
      </header>
      <main>
        <a className="play-card" href="#play">
          <strong>Play hands</strong>
          <span>Full hands against five opponents, with a coach</span>
        </a>
        <ol className="skills">
          {SKILLS.map((skill) =>
            skill.id ? (
              <li key={skill.number} className="skill">
                <span className="skill-number">{skill.number}</span>
                <div className="skill-body">
                  <h2>{skill.title}</h2>
                  <MasteryBar id={skill.id} progress={progress} />
                  <div className="row">
                    <a className="button" href={`#lesson/${skill.id}`}>
                      Lesson
                    </a>
                    <a className={ready(skill.number) ? 'button primary' : 'button'} href={`#drill/${skill.id}`}>
                      {ready(skill.number) ? 'Practise' : 'Skip ahead'}
                    </a>
                  </div>
                </div>
              </li>
            ) : (
              <li key={skill.number} className="skill later">
                <span className="skill-number">{skill.number}</span>
                <h2>{skill.title}</h2>
                <span className="muted">Not built yet</span>
              </li>
            ),
          )}
        </ol>
        <ChartCredit />
      </main>
    </div>
  );
}

export function MasteryBar({ id, progress }: { id: SkillId; progress: Progress }) {
  const { attempts, share, mastered } = masteryOf(progress.skills[id]);
  const text = mastered
    ? `Mastered: ${percent(share!)} of your last ${MASTERY_ATTEMPTS}`
    : share === null
      ? `Get 85% of ${MASTERY_ATTEMPTS} right to master it`
      : attempts < MASTERY_ATTEMPTS
        ? `${percent(share)} right so far, ${attempts} of ${MASTERY_ATTEMPTS} answers`
        : `${percent(share)} of your last ${MASTERY_ATTEMPTS}, 85% to master`;
  return (
    <div className={mastered ? 'mastery done' : 'mastery'}>
      <div className="bar" aria-hidden="true">
        <span style={{ width: percent(attempts / MASTERY_ATTEMPTS) }} />
      </div>
      <p>{text}</p>
    </div>
  );
}
