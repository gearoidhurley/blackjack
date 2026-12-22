// What the dealer says: the ordinary things a dealer says out loud. They call
// totals and results and wish you luck. They never say whether a play was
// right or wrong (that's the Trainer's job, and only when it's on).
import { cardValue, handValue, type Card } from '../engine';
import type { RoundFeeling } from './sound/cues';

export type DealerEvent =
  | { kind: 'deal'; bet: number; minBet: number; streak: number }
  | { kind: 'insurance' }
  | { kind: 'shuffle' }
  | { kind: 'hit'; cards: readonly Card[] }
  | { kind: 'stand' }
  | { kind: 'double' }
  | { kind: 'split'; card: Card }
  | { kind: 'surrender' }
  | { kind: 'result'; feeling: RoundFeeling; dealer: readonly Card[]; streak: number };

/** Picks one of `n` lines (0 to n − 1). */
export type Pick = (n: number) => number;
export const randomPick: Pick = (n) => Math.floor(Math.random() * n);

const PLURAL: Record<number, string> = { 1: 'aces', 6: 'sixes', 10: 'tens' };

/** A win or loss streak worth mentioning. */
export const STREAK_TALK = 3;

/** The dealer's line, or null to stay quiet. */
export function dealerLine(e: DealerEvent, pick: Pick = randomPick): string | null {
  const one = (...lines: (string | null)[]) => lines[pick(lines.length)];
  switch (e.kind) {
    case 'deal':
      if (e.bet >= e.minBet * 20) return one('Big bet on the table. Good luck!', 'Cheques play!');
      if (e.streak >= STREAK_TALK) return one('Let’s keep it going.', 'Good luck, not that you need it.');
      return one('Good luck.', 'Here we go.', 'No more bets.', 'Cards coming out.', null);
    case 'insurance':
      return one('Insurance?', 'Insurance is open.');
    case 'shuffle':
      return one('New shoe coming up.', 'Shuffling up.');
    case 'hit': {
      const { total, soft } = handValue([...e.cards]);
      if (total > 21) return one(`${total}. Too many.`, `That’s ${total}, bust.`);
      if (total === 21) return one('Twenty-one!', '21, there it is.');
      return soft ? `Soft ${total}.` : `${total}.`;
    }
    case 'stand':
      return one('Staying there.', 'Standing.', null, null);
    case 'double':
      return one('Doubling down. One card.', 'One card only.');
    case 'split': {
      const v = cardValue(e.card);
      return `Splitting the ${PLURAL[v] ?? `${v}s`}.`;
    }
    case 'surrender':
      return 'Half back to you.';
    case 'result': {
      if (e.feeling === 'blackjack') return one('Blackjack! Very nice.', 'Blackjack, pays the player!');
      const { total } = handValue([...e.dealer]);
      const natural = e.dealer.length === 2 && total === 21;
      if (e.feeling === 'win') {
        if (e.streak >= STREAK_TALK) return one(`That’s ${e.streak} in a row!`, 'You’re on a roll.');
        return total > 21
          ? one('Dealer busts!', `Dealer has ${total}. Everybody wins.`)
          : one(`Dealer has ${total}. You win.`, 'Winner. Well done.');
      }
      if (e.feeling === 'push') return one('Push. Your bet stays.', 'We tie.');
      if (e.feeling === 'bust') return one('Next one’s yours.', 'Better luck next hand.');
      if (natural) return one('Dealer has blackjack. Sorry.', 'Blackjack for the house.');
      return one(`Dealer has ${total}.`, `${total} for the house.`, 'Better luck next hand.');
    }
  }
}
