import type { MathsQuestion } from '../coach/maths';
import { PlayingCard } from './PlayingCard';

/** The board, your cards and the chips: only the parts the question uses. */
export function BoardPicture({ question }: { question: MathsQuestion }) {
  const { hole, board, pot, bet } = question;
  if (hole.length === 0 && pot === null) return null;
  return (
    <div className="board-picture">
      {board.length > 0 && (
        <div className="cards" aria-label="Board">
          {board.map((card) => (
            <PlayingCard key={card} card={card} />
          ))}
        </div>
      )}
      {pot !== null && (
        <p className="chips-line">
          <span>Pot, with the bet: {pot}</span>
          <span className="to-call">{bet} to call</span>
        </p>
      )}
      {hole.length > 0 && (
        <div className="yours">
          <div className="cards">
            {hole.map((card) => (
              <PlayingCard key={card} card={card} />
            ))}
          </div>
          <span>Your cards</span>
        </div>
      )}
    </div>
  );
}
