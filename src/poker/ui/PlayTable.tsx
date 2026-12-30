import { STYLES } from '../bots/styles';
import type { Card } from '../engine/cards';
import type { HandState } from '../engine/hand';
import { positionsAt } from '../engine/positions';
import { potOf } from '../engine/view';
import { botAt, YOU } from '../training/table';
import { PlayingCard } from './PlayingCard';
import { bb } from './words';

const Cards = ({ cards }: { cards: Card[] }) => (
  <div className="hole">
    {cards.map((card) => (
      <PlayingCard key={card} card={card} />
    ))}
  </div>
);

/** The full table. Other players' cards appear only if the hand reaches a showdown they are still in. */
export function PlayTable({ hand, showStyles }: { hand: HandState; showStyles: boolean }) {
  const { players, board, result, config, street, log } = hand;
  const positions = positionsAt(
    players.map((p) => p.status !== 'out'),
    config.button,
  );
  const winners = new Set(result?.pots.flatMap((pot) => pot.winners));

  return (
    <div className="table play-table">
      <div className="felt" />
      <div className="middle">
        <div className="cards" aria-label="Board">
          {[0, 1, 2, 3, 4].map((i) =>
            board[i] === undefined ? <span key={i} className="card-space" /> : <PlayingCard key={i} card={board[i]} />,
          )}
        </div>
        <span className="pot">Pot {bb(potOf(hand) - (result?.refund?.amount ?? 0))}</span>
      </div>
      {players.map((player, seat) => {
        const you = seat === YOU;
        const last = log.findLast((entry) => entry.seat === seat && entry.street === street)?.action.type;
        const folded = player.status === 'folded';
        const shown = result?.showdown && !you && !folded;
        const note = folded ? 'folded' : player.streetBet > 0 ? bb(player.streetBet) : last === 'check' ? 'check' : null;
        const state = [folded && 'folded', hand.toAct === seat && 'acting', winners.has(seat) && 'winner']
          .filter(Boolean)
          .join(' ');
        return (
          <div key={seat} className={`seat place-${seat} ${state}`}>
            {you && <Cards cards={player.hole} />}
            <div className="seat-name">
              <strong>{you ? 'You' : botAt(seat).name}</strong>
              {positions[seat] === 'BTN' && <span className="dealer">D</span>}
              {shown ? (
                <Cards cards={player.hole} />
              ) : (
                <>
                  <span>
                    {positions[seat]} · {player.status === 'all-in' ? 'all-in' : bb(player.stack)}
                  </span>
                  {!you && showStyles && <span className="style">{STYLES[botAt(seat).style].name}</span>}
                </>
              )}
            </div>
            {note && !result && <span className={player.streetBet > 0 && !folded ? 'bet put-in' : 'bet'}>{note}</span>}
          </div>
        );
      })}
    </div>
  );
}
