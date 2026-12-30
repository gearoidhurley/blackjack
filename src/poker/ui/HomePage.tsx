import { SKILLS, type SkillId } from '../content/skills';
import { MASTERY_ATTEMPTS, masteryOf, type Progress } from '../training/progress';
import { ChartCredit } from './Page';
import { percent } from './words';

export function HomePage({ progress }: { progress: Progress }) {
  const firstMastered = masteryOf(progress.skills.open).mastered;
  return (
    <div className="page">
      <header className="top home-top">
        <h1>Poker trainer</h1>
        <nav>
          <a href="#charts">Charts</a>
          <a href="#progress">Progress</a>
        </nav>
      </header>
      <main>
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
                    <a className={skill.id === 'open' || firstMastered ? 'button primary' : 'button'} href={`#drill/${skill.id}`}>
                      {skill.id === 'facing' && !firstMastered ? 'Skip ahead' : 'Practise'}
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
