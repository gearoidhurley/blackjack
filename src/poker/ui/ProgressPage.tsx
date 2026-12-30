import { useState, type ChangeEvent } from 'react';
import { CHARTS } from '../content/ranges';
import { TOPICS } from '../content/concepts';
import { MATHS_TOPICS } from '../content/maths';
import { SKILLS } from '../content/skills';
import { browserStorage } from '../../storage';
import { exportText, importText, type Progress } from '../training/progress';
import { loadHands, replaceHands } from '../training/table';
import { MasteryBar } from './HomePage';
import { Page } from './Page';
import { TableReport } from './TableReport';
import { percent } from './words';

const answersIn = (progress: Progress) => Object.values(progress.skills).reduce((sum, skill) => sum + skill.answered, 0);

/** Each group of spots, by the part of their ids before the colon. */
const GROUPS = [
  ...CHARTS.map((c) => ({
    id: c.id,
    name: c.villain ? `${c.hero} against a ${c.villain} raise` : `${c.hero} opens`,
    link: `#charts/${c.id}`,
  })),
  ...Object.entries(MATHS_TOPICS).map(([id, name]) => ({ id, name, link: '#lesson/maths' })),
  ...Object.entries(TOPICS).flatMap(([skill, topics]) =>
    Object.entries(topics).map(([id, name]) => ({ id, name, link: `#lesson/${skill}` })),
  ),
];

/** Groups with enough answers to judge, weakest first. */
function weakest(progress: Progress) {
  const totals = new Map<string, { seen: number; right: number }>();
  for (const skill of Object.values(progress.skills)) {
    for (const [id, record] of Object.entries(skill.spots)) {
      const group = id.split(':')[0];
      const total = totals.get(group) ?? { seen: 0, right: 0 };
      totals.set(group, { seen: total.seen + record.seen, right: total.right + record.right });
    }
  }
  return GROUPS.flatMap((group) => {
    const total = totals.get(group.id);
    return total && total.seen >= 5 ? [{ ...group, ...total, share: total.right / total.seen }] : [];
  })
    .sort((a, b) => a.share - b.share)
    .slice(0, 5);
}

export function ProgressPage({ progress, onImport }: { progress: Progress; onImport: (progress: Progress) => void }) {
  const [pending, setPending] = useState<ReturnType<typeof importText>>(null);
  const [hands, setHands] = useState(() => loadHands(browserStorage()));
  const [message, setMessage] = useState('');
  const days = Object.entries(progress.days)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, 7);
  const weak = weakest(progress);

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportText(progress, hands)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'poker-trainer-progress.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    const read = importText(await file.text());
    setPending(read);
    setMessage(read ? '' : 'That file isn’t a poker trainer export, or it is damaged. Nothing was changed.');
  };

  return (
    <Page title="Progress">
      <TableReport hands={hands} />
      {SKILLS.map(({ id, title }) => {
        const { answered, right } = progress.skills[id];
        return (
          <section key={id} className="point">
            <h2>{title}</h2>
            <MasteryBar id={id} progress={progress} />
            {answered > 0 && (
              <p className="muted">
                {percent(right / answered)} of all {answered} answers right, repeats included.
              </p>
            )}
          </section>
        );
      })}

      <section className="point">
        <h2>Weakest spots in the drills</h2>
        {weak.length === 0 ? (
          <p className="muted">Answer at least five questions of one kind to see it here.</p>
        ) : (
          <table>
            <tbody>
              {weak.map(({ id, name, link, share, seen }) => (
                <tr key={id}>
                  <td>
                    <a href={link}>{name}</a>
                  </td>
                  <td>{percent(share)}</td>
                  <td>{seen} answers</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {days.length > 0 && (
        <section className="point">
          <h2>Last days practised</h2>
          <table>
            <tbody>
              {days.map(([day, { answered, right }]) => (
                <tr key={day}>
                  <td>
                    {new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
                  </td>
                  <td>{percent(right / answered)}</td>
                  <td>{answered} answers</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="point">
        <h2>Back up or move</h2>
        <p className="muted">Progress is saved in this browser only. Export it to keep a copy or move it to another device.</p>
        <div className="row">
          <button className="button" onClick={download}>
            Export to a file
          </button>
          <label className="button">
            Import a file
            <input type="file" accept="application/json,.json" onChange={choose} />
          </label>
        </div>
        <div aria-live="polite">
          {message && <p>{message}</p>}
          {pending && (
            <div className="confirm">
              <p>
                Replace your {answersIn(progress)} answers
                {pending.hands && ` and ${hands.length} hands`} with the {answersIn(pending.progress)} answers
                {pending.hands && ` and ${pending.hands.length} hands`} in this file?
              </p>
              <div className="row">
                <button className="button" onClick={() => setPending(null)}>
                  Keep mine
                </button>
                <button
                  className="button primary"
                  onClick={() => {
                    onImport(pending.progress);
                    if (pending.hands) {
                      replaceHands(pending.hands, browserStorage());
                      setHands(loadHands(browserStorage()));
                    }
                    setPending(null);
                    setMessage('Progress imported.');
                  }}
                >
                  Replace
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </Page>
  );
}
