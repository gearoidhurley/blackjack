// Playing several spots (betting circles) at once, like a real table.
import { describe, expect, it } from 'vitest';
import type { Rank } from '../cards';
import { hiLoCount } from '../count';
import { BlackjackGame } from '../game';
import { Shoe } from '../shoe';
import { cards } from './helpers';

/**
 * A 3-spot game whose shoe deals these cards first. Deal order is: a card to
 * each spot, dealer up-card, a second card to each spot, dealer hole card,
 * then `extra` in order.
 */
function riggedSpots(spots: [Rank, Rank][], dealer: [Rank, Rank], extra: Rank[] = [], bankroll = 1000) {
  const order: Rank[] = [...spots.map((s) => s[0]), dealer[0], ...spots.map((s) => s[1]), dealer[1], ...extra];
  return new BlackjackGame({ bankroll, shoe: Shoe.stacked(cards(...order)) });
}

describe('playing several spots', () => {
  it('deals a card to each spot, the dealer, a second card to each spot, then the hole card', () => {
    const game = riggedSpots(
      [
        ['2', '3'],
        ['4', '5'],
        ['6', '7'],
      ],
      ['10', '8'],
    );
    game.startRound([10, 20, 30]);
    expect(game.playerHands.map((h) => h.cards.map((c) => c.rank))).toEqual([
      ['2', '3'],
      ['4', '5'],
      ['6', '7'],
    ]);
    expect(game.playerHands.map((h) => [h.spot, h.bet])).toEqual([
      [0, 10],
      [1, 20],
      [2, 30],
    ]);
    expect(game.bankroll).toBe(940);
    expect(game.activeHandIndex).toBe(0); // the first spot plays first
  });

  it('a 3-spot round settles each hand on its own', () => {
    // Dealer 10,7 = 17. Spot 1: 10,10 = 20 (wins). Spot 2: 10,6 hits a 10 (busts).
    // Spot 3: 10,7 = 17 (pushes).
    const game = riggedSpots(
      [
        ['10', '10'],
        ['10', '6'],
        ['10', '7'],
      ],
      ['10', '7'],
      ['10'],
    );
    game.startRound([10, 25, 50]);
    game.stand(); // spot 1
    game.hit(); // spot 2 busts and moves on by itself
    expect(game.activeHandIndex).toBe(2);
    game.stand(); // spot 3
    expect(game.phase).toBe('roundOver');
    expect(game.playerHands.map((h) => [h.outcome, h.payout])).toEqual([
      ['win', 20],
      ['bust', 0],
      ['push', 50],
    ]);
    expect(game.lastRoundNet).toBe(10 - 25 + 0);
    expect(game.bankroll).toBe(985);
  });

  it('a spot with blackjack is passed over and paid 3:2', () => {
    const game = riggedSpots(
      [
        ['A', 'K'],
        ['10', '8'],
      ],
      ['9', '7'],
      ['K'], // dealer 16 draws K and busts
    );
    game.startRound([10, 10]);
    expect(game.phase).toBe('playerTurn');
    expect(game.activeHandIndex).toBe(1); // straight to the second spot
    game.stand();
    expect(game.playerHands.map((h) => [h.outcome, h.payout])).toEqual([
      ['blackjack', 25],
      ['win', 20],
    ]);
  });

  it('splits and doubles work per hand, and split hands stay on their spot', () => {
    // Spot 1: 8,8 split; spot 2: 6,5 double.
    const game = riggedSpots(
      [
        ['8', '8'],
        ['6', '5'],
      ],
      ['10', '7'],
      ['10', '10', '9'],
    );
    game.startRound([10, 10]);
    game.split(); // 8,10
    game.stand();
    game.stand(); // 8,10
    game.double(); // 6,5,9 = 20
    expect(game.playerHands.map((h) => [h.spot, h.bet, h.outcome])).toEqual([
      [0, 10, 'win'],
      [0, 10, 'win'],
      [1, 20, 'win'],
    ]);
  });

  it('the split limit is per spot', () => {
    const game = riggedSpots(
      [
        ['8', '8'],
        ['8', '8'],
      ],
      ['10', '7'],
      ['8', '8', '8'],
    );
    game.startRound([10, 10]);
    game.split();
    game.split();
    game.split(); // spot 1 now has 4 hands: the limit
    expect(game.canSplit()).toBe(false);
    while (game.activeHand!.spot === 0) game.stand();
    expect(game.canSplit()).toBe(true); // spot 2 can still split
  });

  it('insurance is asked spot by spot and settled per spot', () => {
    // Dealer A up, K hole: blackjack.
    const game = riggedSpots(
      [
        ['10', '9'],
        ['10', '8'],
      ],
      ['A', 'K'],
    );
    game.startRound([20, 40]);
    expect(game.insuranceHand).toBe(game.playerHands[0]);
    game.resolveInsurance(true); // 10 on spot 1
    expect(game.phase).toBe('insurance');
    expect(game.insuranceHand).toBe(game.playerHands[1]);
    game.resolveInsurance(false);
    expect(game.insuranceBets).toEqual([10, 0]);
    expect(game.phase).toBe('roundOver');
    expect(game.insuranceResult).toBe('won');
    // Both hands lose (60); insurance on spot 1 pays 2:1 (+20).
    expect(game.lastRoundNet).toBe(-60 + 20);
  });

  it('the table minimum and maximum apply to each spot; together the bets must fit the bankroll', () => {
    const game = new BlackjackGame({ bankroll: 100 });
    expect(game.betsError([10, 5])).toBe('Minimum bet is 10');
    expect(game.betsError([10, 600])).toBe('Maximum bet is 500');
    expect(game.betsError([50, 40, 20])).toBe('Not enough chips');
    expect(game.betsError([10, 10, 10, 10, 10, 10, 10, 10])).toBe('Play 1 to 7 spots');
    expect(game.betsError([40, 30, 30])).toBeNull();
  });

  it('the count includes every card on every spot', () => {
    // Spot cards: 2,3 (+2), 4,5 (+2), 10,K (-2); dealer 6 up (+1), 9 hole (hidden).
    const game = riggedSpots(
      [
        ['2', '3'],
        ['4', '5'],
        ['10', 'K'],
      ],
      ['6', '9'],
      ['5', '10'],
    );
    game.startRound([10, 10, 10]);
    expect(game.runningCount).toBe(3);
    game.hit(); // spot 1 takes the 5 (+1)
    expect(game.runningCount).toBe(4);
    game.stand();
    game.stand();
    game.stand(); // hole 9 (0) revealed; dealer 6,9 = 15 draws the 10 (-1)
    const everyCard = [...game.playerHands.flatMap((h) => h.cards), ...game.dealerCards];
    expect(everyCard).toHaveLength(6 + 1 + 3);
    expect(game.runningCount).toBe(hiLoCount(everyCard));
    expect(game.runningCount).toBe(3);
  });

  it('an empty circle (bet 0) sits the round out; the others keep their spot numbers', () => {
    // Spots 1 and 3 play; spot 2 is empty. Cards: spot 1, spot 3, dealer, spot 1, spot 3, hole.
    const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards('10', '9', '10', '8', '9', '7')) });
    game.startRound([10, 0, 25]);
    expect(game.seatCount).toBe(3);
    expect(game.playerHands.map((h) => [h.spot, h.bet, h.cards.map((c) => c.rank)])).toEqual([
      [0, 10, ['10', '8']],
      [2, 25, ['9', '9']],
    ]);
    expect(game.bankroll).toBe(965);
    game.stand();
    game.stand(); // dealer 10,7 = 17
    expect(game.playerHands.map((h) => h.outcome)).toEqual(['win', 'win']);
    expect(game.lastRoundNet).toBe(35);
  });

  it('a full table: seven spots are dealt and played in order, each settled on its own', () => {
    // Spots get 10 + (2..8); dealer 10,7 = 17. Totals 12..18: 12-16 lose, 17 pushes, 18 wins.
    const firsts: Rank[] = ['10', '10', '10', '10', '10', '10', '10'];
    const seconds: Rank[] = ['2', '3', '4', '5', '6', '7', '8'];
    const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards(...firsts, '10', ...seconds, '7')) });
    game.startRound([10, 10, 10, 10, 10, 10, 10]);
    expect(game.seatCount).toBe(7);
    expect(game.playerHands.map((h) => h.spot)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (let i = 0; i < 7; i++) {
      expect(game.activeHandIndex).toBe(i);
      game.stand();
    }
    expect(game.playerHands.map((h) => h.outcome)).toEqual(['lose', 'lose', 'lose', 'lose', 'lose', 'push', 'win']);
    expect(game.lastRoundNet).toBe(-50 + 0 + 10);
  });

  it('at least one circle needs a bet; empty circles are not held to the minimum', () => {
    const game = new BlackjackGame({ bankroll: 1000 });
    expect(game.betsError([0, 0, 0])).toBe('Place a bet');
    expect(game.betsError([0, 10, 0])).toBeNull();
    expect(game.betsError([5, 0, 0])).toBe('Minimum bet is 10');
  });
});
