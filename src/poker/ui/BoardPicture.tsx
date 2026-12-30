import type { ReactNode } from 'react';
import type { ConceptQuestion } from '../coach/concepts';
import type { PlayedQuestion } from '../coach/playedSpots';
import { STYLES } from '../bots/styles';
import type { Card } from '../engine/cards';
import { PlayingCard } from './PlayingCard';

/** The board, your cards and the chips: only the parts the question uses. */
export function BoardPicture({ question }: { question: ConceptQuestion }) {
  const { hole, board, pot, bet, flops } = question;
  if (flops)
    return (
      <div className="board-picture two-flops">
        {flops.map((flop, i) => (
          <div key={i} className="yours">
            <Cards cards={flop} label={`Flop ${'AB'[i]}`} />
            <span>Flop {'AB'[i]}</span>
          </div>
        ))}
      </div>
    );
  if (hole.length === 0 && pot === null) return null;
  return (
    <Felt
      hole={hole}
      board={board}
      chips={
        pot !== null && (
          <>
            <span>Pot, with the bet: {pot}</span>
            <span className="to-call">{bet} to call</span>
          </>
        )
      }
    />
  );
}

/** A decision from a played hand: who you are up against, the cards, the chips and what happened. */
export function PlayedPicture({ question }: { question: PlayedQuestion }) {
  const { view, opponent, story } = question;
  const amount = (chips: number) => `${chips / view.bigBlind}bb`;
  return (
    <div className="played">
      <Felt
        hole={view.hole}
        board={view.board}
        who={
          <p className="opponent">
            <strong>{STYLES[opponent.style].name}</strong> · {view.players[opponent.seat].position} ·{' '}
            {amount(view.players[opponent.seat].stack)} left
          </p>
        }
        chips={
          <>
            <span>Pot {amount(view.pot)}</span>
            {view.legal.call > 0 && <span className="to-call">{amount(view.legal.call)} to call</span>}
          </>
        }
        you={`You · ${view.players[view.seat].position}`}
      />
      <dl className="story">
        {story.map(({ street, text }) => (
          <div key={street}>
            <dt>{street}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Felt({
  hole,
  board,
  chips,
  who,
  you = 'Your cards',
}: {
  hole: Card[];
  board: Card[];
  chips: ReactNode;
  who?: ReactNode;
  you?: string;
}) {
  return (
    <div className="board-picture">
      {who}
      {board.length > 0 && <Cards cards={board} label="Board" />}
      {chips && <p className="chips-line">{chips}</p>}
      {hole.length > 0 && (
        <div className="yours">
          <Cards cards={hole} label="Your cards" />
          <span>{you}</span>
        </div>
      )}
    </div>
  );
}

function Cards({ cards, label }: { cards: Card[]; label: string }) {
  return (
    <div className="cards" role="group" aria-label={label}>
      {cards.map((card) => (
        <PlayingCard key={card} card={card} />
      ))}
    </div>
  );
}
