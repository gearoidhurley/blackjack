import { describe, expect, it } from 'vitest';
import { rigged } from '../engine/__tests__/helpers';
import { cardId, dealerSlot, playerSlot } from './animation/schedule';
import { countForDisplay } from './countView';

describe('count panel timing', () => {
  it('shows the engine count once everything has landed', () => {
    const game = rigged(['5', '3'], ['K', '6'], ['2', '9']);
    game.startRound(10);
    game.hit();
    game.stand();
    const view = countForDisplay(game, () => true, true);
    expect(view.running).toBe(game.runningCount);
    expect(view.running).toBe(3);
  });

  it("leaves out the dealer's cards until they land and the hole card until it flips", () => {
    // Player 10,8 (-1, 0); dealer 2 up, 3 hole; dealer then draws 4 and 10.
    const game = rigged(['10', '8'], ['2', '3'], ['4', '10']);
    game.startRound(10);
    game.stand();
    expect(game.runningCount).toBe(1); // engine: 10(-1) 8(0) 2(+1) 3(+1) 4(+1) 10(-1)

    // Moment just after Stand: nothing new has landed, hole not flipped yet.
    const dealerDraws = new Set([cardId(1, dealerSlot(2), game.dealerCards[2]), cardId(1, dealerSlot(3), game.dealerCards[3])]);
    const atStart = countForDisplay(game, (id) => !dealerDraws.has(id), false);
    expect(atStart.running).toBe(0); // only 10, 8 and the 2 up-card

    // Hole card flipped, dealer's first draw landed, second still in the air.
    const second = cardId(1, dealerSlot(3), game.dealerCards[3]);
    const midway = countForDisplay(game, (id) => id !== second, true);
    expect(midway.running).toBe(2); // + 3(+1) + 4(+1)

    // While a card is in flight, it still counts as being in the shoe.
    expect(midway.decksRemaining * 52).toBe(game.shoe.cardsRemaining + 1);
  });

  it("a new player card doesn't count until it lands", () => {
    const game = rigged(['10', '2'], ['9', '7'], ['5']);
    game.startRound(10);
    game.hit();
    const newCard = cardId(1, playerSlot(0, 2), game.playerHands[0].cards[2]);
    expect(countForDisplay(game, (id) => id !== newCard, false).running).toBe(game.runningCount - 1);
  });
});
