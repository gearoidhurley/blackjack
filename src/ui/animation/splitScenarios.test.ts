// After a split, an action on one hand must never touch the other hand:
// not its cards, bet or "Doubled" flag (game logic), and not its animations
// (only the card just dealt may animate; cards already on the table stay still).
import { describe, expect, it } from 'vitest';
import { BlackjackGame, Shoe, type PlayerHand, type Rank } from '../../engine';
import { cards } from '../../engine/__tests__/helpers';
import { buildSchedule, cardId, DEFAULT_TIMING, snapshot, type Schedule } from './schedule';

/** One spot, 8,8 against a dealer 6 (hole card 10), then `extra` in order. */
function eights(extra: Rank[]) {
  const game = new BlackjackGame({ bankroll: 1000, shoe: Shoe.stacked(cards('8', '6', '8', '10', ...extra)) });
  game.startRound(10);
  return game;
}

/** A frozen copy of a hand, to check later that nothing about it changed. */
function freeze(hand: PlayerHand) {
  return { hand, cards: [...hand.cards], ids: hand.cards.map(cardId), bet: hand.bet, doubled: hand.doubled };
}

function expectUntouched(frozen: ReturnType<typeof freeze>) {
  const { hand } = frozen;
  expect(hand.cards).toHaveLength(frozen.cards.length);
  // The very same card objects, so the same permanent IDs: nothing re-created.
  frozen.cards.forEach((card, i) => expect(hand.cards[i]).toBe(card));
  expect(hand.cards.map(cardId)).toEqual(frozen.ids);
  expect(hand.bet).toBe(frozen.bet);
  expect(hand.doubled).toBe(frozen.doubled);
}

/** Run one action and return the animation plan for it. */
function act(game: BlackjackGame, action: (g: BlackjackGame) => void): Schedule {
  const before = snapshot(game);
  action(game);
  return buildSchedule(before, snapshot(game), DEFAULT_TIMING);
}

/** The player cards that animate in this plan (dealer cards left out). */
function animatedPlayerCards(game: BlackjackGame, s: Schedule): string[] {
  const playerIds = new Set(game.playerHands.flatMap((h) => h.cards.map(cardId)));
  return Object.keys(s.delays).filter((id) => playerIds.has(id));
}

describe('after a split, each hand is played on its own', () => {
  it('split: only the card sliding across and hand 1’s new card animate', () => {
    const game = eights(['3']);
    const [first, second] = game.playerHands[0].cards;
    const s = act(game, (g) => g.split());
    const [h1, h2] = game.playerHands;
    expect(h1.cards).toEqual([first, h1.cards[1]]);
    expect(h2.cards[0]).toBe(second); // the same card object slid across
    expect(s.moved).toEqual([cardId(second)]);
    expect(animatedPlayerCards(game, s).sort()).toEqual([cardId(second), cardId(h1.cards[1])].sort());
    expect([h1.bet, h2.bet]).toEqual([10, 10]);
  });

  it('hit hand 1: only hand 1 gets the card; hand 2 is untouched and does not animate', () => {
    const game = eights(['3', '2']);
    game.split(); // hand 1: 8,3
    const h2 = freeze(game.playerHands[1]);
    const s = act(game, (g) => g.hit()); // hand 1: 8,3,2
    const h1 = game.playerHands[0];
    expect(h1.cards.map((c) => c.rank)).toEqual(['8', '3', '2']);
    expectUntouched(h2);
    expect(animatedPlayerCards(game, s)).toEqual([cardId(h1.cards[2])]);
    expect(s.moved).toEqual([]);
  });

  it('double hand 1: hand 1 doubles; hand 2 only gets its own second card, which is the only other card to animate', () => {
    const game = eights(['3', '10', '2']);
    game.split(); // hand 1: 8,3
    const h2 = freeze(game.playerHands[1]); // just the 8 that slid across
    const s = act(game, (g) => g.double()); // hand 1: 8,3,10 doubled; hand 2 gets the 2
    const [h1, after2] = game.playerHands;
    expect(h1.bet).toBe(20);
    expect(h1.doubled).toBe(true);
    expect(after2.bet).toBe(10);
    expect(after2.doubled).toBe(false);
    expect(after2.cards[0]).toBe(h2.cards[0]); // its first card is the same object
    expect(after2.cards.map((c) => c.rank)).toEqual(['8', '2']);
    expect(animatedPlayerCards(game, s).sort()).toEqual([cardId(h1.cards[2]), cardId(after2.cards[1])].sort());
    expect(s.moved).toEqual([]);
  });

  it('moving on to hand 2 deals it exactly one card and animates only that card', () => {
    const game = eights(['3', '2']);
    game.split();
    const h1 = freeze(game.playerHands[0]);
    const s = act(game, (g) => g.stand());
    const h2 = game.playerHands[1];
    expectUntouched(h1);
    expect(h2.cards.map((c) => c.rank)).toEqual(['8', '2']);
    expect(animatedPlayerCards(game, s)).toEqual([cardId(h2.cards[1])]);
  });

  it('hit hand 2: hand 1 (already played) is untouched and does not animate', () => {
    const game = eights(['3', '2', '5']);
    game.split();
    game.stand(); // hand 2: 8,2
    const h1 = freeze(game.playerHands[0]);
    const s = act(game, (g) => g.hit()); // hand 2: 8,2,5
    const h2 = game.playerHands[1];
    expectUntouched(h1);
    expect(h2.cards.map((c) => c.rank)).toEqual(['8', '2', '5']);
    expect(animatedPlayerCards(game, s)).toEqual([cardId(h2.cards[2])]);
  });

  it('double hand 2: only hand 2 doubles; hand 1’s cards, bet and Doubled flag are untouched', () => {
    const game = eights(['3', '2', '9', '10']);
    game.split();
    game.stand(); // hand 2: 8,2
    const h1 = freeze(game.playerHands[0]);
    const s = act(game, (g) => g.double()); // hand 2: 8,2,9; dealer 6,10 draws 10
    const h2 = game.playerHands[1];
    expectUntouched(h1);
    expect(h1.hand.doubled).toBe(false);
    expect(h2.doubled).toBe(true);
    expect(h2.bet).toBe(20);
    expect(animatedPlayerCards(game, s)).toEqual([cardId(h2.cards[2])]);
    // Each hand settles on its own: hand 1 (11) and hand 2 (19) both beat the dealer's bust.
    expect(game.playerHands.map((h) => [h.outcome, h.payout])).toEqual([
      ['win', 20],
      ['win', 40],
    ]);
  });

  it('a double on hand 1 and a double on hand 2 each change only their own hand', () => {
    const game = eights(['3', '10', '2', '9', '10']);
    game.split();
    game.double(); // hand 1: 8,3,10 (21) doubled; hand 2 gets the 2
    const h1 = freeze(game.playerHands[0]);
    game.double(); // hand 2: 8,2,9 (19) doubled
    expectUntouched(h1);
    expect(game.playerHands.map((h) => [h.bet, h.doubled])).toEqual([
      [20, true],
      [20, true],
    ]);
  });

  it('re-split: only the card sliding across and the new card animate; the other hands stay put', () => {
    const game = eights(['8', '3']);
    game.split(); // hand 1: 8,8 again; hand 2: 8
    const h2 = freeze(game.playerHands[1]);
    const [, sliding] = game.playerHands[0].cards;
    const s = act(game, (g) => g.split()); // hand 1: 8,3; new hand: 8; old hand 2 is now third
    expect(game.playerHands).toHaveLength(3);
    expect(game.playerHands[2]).toBe(h2.hand); // the same hand, just one place further along
    expectUntouched(h2);
    expect(game.playerHands[1].cards).toEqual([sliding]);
    expect(s.moved).toEqual([cardId(sliding)]);
    expect(animatedPlayerCards(game, s).sort()).toEqual([cardId(sliding), cardId(game.playerHands[0].cards[1])].sort());
  });

  it('after a re-split, playing each hand animates only that hand’s new cards', () => {
    const game = eights(['8', '3', '10', '2', '5', '7', '4', '9']);
    game.split();
    game.split(); // hands: 8,3 / 8 / 8
    const steps: [string, (g: BlackjackGame) => void][] = [
      ['double hand 1', (g) => g.double()], // 8,3,10; hand 2 gets the 2
      ['hit hand 2', (g) => g.hit()], // 8,2,5
      ['stand hand 2', (g) => g.stand()], // hand 3 gets the 7
      ['hit hand 3', (g) => g.hit()], // 8,7,4
    ];
    for (const [, step] of steps) {
      const beforeHands = game.playerHands.map(freeze);
      const before = new Set(game.playerHands.flatMap((h) => h.cards.map(cardId)));
      const s = act(game, step);
      // Every card that was already on the table stays exactly where it was and doesn't animate.
      for (const id of animatedPlayerCards(game, s)) expect(before.has(id)).toBe(false);
      beforeHands.forEach((f, i) => f.cards.forEach((card, j) => expect(game.playerHands[i].cards[j]).toBe(card)));
    }
    expect(game.playerHands.map((h) => h.cards.map((c) => c.rank).join(','))).toEqual(['8,3,10', '8,2,5', '8,7,4']);
    expect(game.playerHands.map((h) => h.doubled)).toEqual([true, false, false]);
  });

  it('two spots: playing a split on spot 1 never touches spot 2, and spot 2 animates only its own cards', () => {
    // Deal order: spot 1, spot 2, dealer up, spot 1, spot 2, hole.
    const game = new BlackjackGame({
      bankroll: 1000,
      shoe: Shoe.stacked(cards('8', '10', '6', '8', '9', '10', '3', '10', '2', '4')),
    });
    game.startRound([10, 20]);
    const spot2 = freeze(game.playerHands[1]);
    // Split (8,3 / 8), double hand 1 (8,3,10; hand 2 gets the 2), hit hand 2 (8,2,4), stand.
    const steps = [(g: BlackjackGame) => g.split(), (g: BlackjackGame) => g.double(), (g: BlackjackGame) => g.hit(), (g: BlackjackGame) => g.stand()];
    for (const step of steps) {
      const s = act(game, step);
      expectUntouched(spot2);
      for (const card of spot2.cards) expect(s.delays[cardId(card)]).toBeUndefined();
    }
    // Spot 1's hands are done; now spot 2 plays and spot 1 stays put.
    const spot1 = game.playerHands.filter((h) => h.spot === 0).map(freeze);
    expect(game.activeHand).toBe(spot2.hand);
    const s = act(game, (g) => g.stand());
    spot1.forEach(expectUntouched);
    expect(animatedPlayerCards(game, s)).toEqual([]);
  });

  it('every card on the table has its own ID', () => {
    const game = eights(['8', '3', '10', '2', '5']);
    game.split();
    game.split();
    game.double();
    game.hit();
    const ids = [...game.playerHands.flatMap((h) => h.cards), ...game.dealerCards].map(cardId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
