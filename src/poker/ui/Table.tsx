import type { Card } from '../engine/cards';
import { POSITIONS, type Chart } from '../content/ranges';
import { PlayingCard } from './PlayingCard';

/** The table before you act, turned so that you always sit at the bottom. */
export function Table({ chart, cards }: { chart: Chart; cards: Card[] }) {
  const you = POSITIONS.indexOf(chart.hero);
  return (
    <div className="table">
      <div className="felt">
        <span className="pot">Pot {chart.pot}bb</span>
      </div>
      {POSITIONS.map((seat, i) => {
        const raised = seat === chart.villain;
        const folded = i < you && !raised;
        const bet = raised ? chart.villainRaise : seat === 'SB' ? 0.5 : seat === 'BB' ? 1 : null;
        const place = (i - you + 6) % 6; // clockwise from the bottom
        return (
          <div key={seat} className={`seat place-${place}${folded ? ' folded' : ''}${raised ? ' raised' : ''}`}>
            {place === 0 && (
              <div className="hole">
                {cards.map((card) => (
                  <PlayingCard key={card} card={card} />
                ))}
              </div>
            )}
            <span className="seat-name">
              {seat}
              {seat === 'BTN' && <span className="dealer">D</span>}
            </span>
            {folded ? <span className="bet">folded</span> : bet !== null && <span className="bet chips">{bet}bb</span>}
          </div>
        );
      })}
    </div>
  );
}
