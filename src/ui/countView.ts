// What the count panel shows right now.
//
// The engine's count is instant: after you click Stand it already includes
// the dealer's hole card and every card the dealer is about to draw. Showing
// that straight away would give the cards away before they appear, so the
// panel leaves out any card that hasn't landed yet (and the hole card until
// its flip is half done), the same way the hand totals wait.
import { hiLoCount, trueCount, type BlackjackGame, type Card } from '../engine';
import { cardId, dealerSlot, playerSlot } from './animation/schedule';

export interface CountView {
  running: number;
  decksRemaining: number;
  trueCount: number;
}

export function countForDisplay(
  game: BlackjackGame,
  hasLanded: (id: string) => boolean,
  holeCounted: boolean,
): CountView {
  const round = game.roundNumber;
  const notYetShown: Card[] = [];
  let stillInFlight = 0;

  game.playerHands.forEach((hand, h) =>
    hand.cards.forEach((card, i) => {
      if (!hasLanded(cardId(round, playerSlot(h, i), card))) {
        notYetShown.push(card);
        stillInFlight++;
      }
    }),
  );

  game.dealerCards.forEach((card, i) => {
    const landed = hasLanded(cardId(round, dealerSlot(i), card));
    if (!landed) stillInFlight++;
    if (i === 1) {
      // The engine only counts the hole card once revealed; on screen it must
      // also have landed and be half-way through its flip.
      if (game.holeCardRevealed && (!landed || !holeCounted)) notYetShown.push(card);
    } else if (!landed) {
      notYetShown.push(card);
    }
  });

  const running = game.runningCount - hiLoCount(notYetShown);
  // Cards still flying out of the shoe count as still in it.
  const cardsRemaining = game.shoe.cardsRemaining + stillInFlight;
  return { running, decksRemaining: cardsRemaining / 52, trueCount: trueCount(running, cardsRemaining) };
}
