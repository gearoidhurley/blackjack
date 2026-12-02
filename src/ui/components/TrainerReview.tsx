import type { HandReview } from '../../engine';

interface Props {
  review: HandReview;
  onClose: () => void;
}

/**
 * The trainer's review of the hand that just finished. A small panel to the
 * side of the table: it never covers the betting buttons, and it closes by
 * itself as soon as you start your next bet (or with its ✕).
 */
export function TrainerReview({ review, onClose }: Props) {
  const allCountPlaysRight = review.countPlays.every((line) => line.ok);
  return (
    <aside className="trainer-review" aria-label="Hand review" aria-live="polite">
      <header className="trainer-review-header">
        <h2>Hand review</h2>
        <button className="icon-button small" onClick={onClose} aria-label="Close the hand review">
          ✕
        </button>
      </header>

      <section>
        <h3>Strategy</h3>
        {review.decisions === 0 ? (
          <p className="review-note">No decisions to check this hand.</p>
        ) : review.perfect && allCountPlaysRight ? (
          <p className="review-perfect">Perfect hand ✓</p>
        ) : review.mistakes.length === 0 ? (
          <p className="review-perfect">Basic strategy ✓</p>
        ) : (
          <ul className="review-list">
            {review.mistakes.map((line, i) => (
              <li key={i} className="review-mistake">
                {line.text}
              </li>
            ))}
          </ul>
        )}
      </section>

      {review.countChecked && review.countPlays.length > 0 && (
        <section>
          <h3>Count play</h3>
          <ul className="review-list">
            {review.countPlays.map((line, i) => (
              <li key={i} className={line.ok ? 'review-good' : 'review-mistake'}>
                {line.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>Bet size</h3>
        <p className={review.bet.judged && review.bet.check?.verdict !== 'right' ? 'review-mistake' : 'review-note'}>
          {review.bet.text}
        </p>
      </section>
    </aside>
  );
}
