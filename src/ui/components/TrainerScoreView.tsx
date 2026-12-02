import { percentCorrect, topMistakes, type TrainerScore } from '../../engine';

/** The trainer's score for the session, shown in Settings → Session. */
export function TrainerScoreView({ score, onReset }: { score: TrainerScore; onReset: () => void }) {
  const decisions = percentCorrect(score.correctDecisions, score.decisions);
  const bets = percentCorrect(score.correctBets, score.bets);
  const common = topMistakes(score);
  const empty = score.decisions === 0 && score.bets === 0;
  return (
    <div className="trainer-score">
      <h4>Trainer score</h4>
      {empty ? (
        <p className="settings-hint">Switch on Trainer and play a few hands to see your score here.</p>
      ) : (
        <>
          <dl className="session-stats">
            <dt>Decisions right</dt>
            <dd>{decisions === null ? '–' : `${decisions}% (${score.correctDecisions} of ${score.decisions})`}</dd>
            <dt>Bets right</dt>
            <dd>{bets === null ? 'Not judged yet (needs the count on)' : `${bets}% (${score.correctBets} of ${score.bets})`}</dd>
          </dl>
          {common.length > 0 && (
            <>
              <p className="trainer-score-label">Most common mistakes</p>
              <ol className="trainer-mistakes">
                {common.map((m) => (
                  <li key={m.label}>
                    {m.label} <span className="mistake-count">×{m.count}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
      <button className="link-button" disabled={empty} onClick={onReset}>
        Reset trainer score
      </button>
    </div>
  );
}
