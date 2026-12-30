import type { HandReview } from '../../engine';

interface Props {
  review: HandReview;
  /** Tapped open. Wide screens have room beside the table, so there it always shows. */
  open: boolean;
  onClose: () => void;
}

/**
 * The trainer's review of the hand that just finished. It only appears when
 * something went wrong, and lists just the mistakes: wrong plays (including
 * count plays) and an under- or over-bet. A small panel to the side of the
 * table: it never covers the betting buttons, and it closes by itself as soon
 * as you start your next bet (or with its ✕).
 */
export function TrainerReview({ review, open, onClose }: Props) {
  const badBet = review.bet.judged && review.bet.check?.verdict !== 'right';
  return (
    <aside className={`trainer-review ${open ? 'open' : ''}`} aria-label="Hand review" aria-live="polite">
      <header className="trainer-review-header">
        <h2>Hand review</h2>
        <button className="icon-button small" onClick={onClose} aria-label="Close the hand review">
          ✕
        </button>
      </header>

      {review.mistakes.length > 0 && (
        <section>
          <h3>{review.mistakes.length === 1 ? 'Mistake' : `${review.mistakes.length} mistakes`}</h3>
          <ul className="review-list">
            {review.mistakes.map((line, i) => (
              <li key={i} className="review-mistake">
                {line.countBased && <span className="review-tag">Count</span>}
                {line.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      {badBet && (
        <section>
          <h3>Bet size</h3>
          <p className="review-mistake">{review.bet.text}</p>
        </section>
      )}
    </aside>
  );
}
