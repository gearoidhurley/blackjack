import { describe, expect, it } from 'vitest';
import { BlackjackGame, dealOrder, Shoe } from '../../engine';
import { cards, rigged } from '../../engine/__tests__/helpers';
import {
  activeHandAt,
  buildSchedule,
  cardId,
  chooseTiming,
  DEFAULT_TIMING,
  NO_MOTION,
  snapshot,
  speedOf,
  type Schedule,
  type TableSnapshot,
  type Timing,
} from './schedule';

// Round numbers make the expected times easy to check by eye.
const T: Timing = {
  dealGap: 100,
  dealerGap: 500,
  cardDuration: 300,
  flipDuration: 400,
  resultPause: 50,
  chipFly: 200,
  chipGap: 50,
  handPause: 250,
};

describe('animation timeline', () => {
  it('opening deal goes player, dealer, player, dealer', () => {
    const game = rigged(['10', '6'], ['9', '7']);
    const before = snapshot(game);
    game.startRound(10);
    const s = buildSchedule(before, snapshot(game), T);
    const [p1, p2] = game.playerHands[0].cards;
    const [d1, d2] = game.dealerCards;
    expect(s.delays).toEqual({
      [cardId(p1)]: 0,
      [cardId(d1)]: 100,
      [cardId(p2)]: 200,
      [cardId(d2)]: 300,
    });
    expect(s.flipDelay).toBeNull(); // hole card stays down
    expect(s.totalMs).toBe(300 + 300 + 50);
  });

  it('no hole card (European): the dealer’s second card is dealt face up after you stand, no flip', () => {
    // Deal order without a hole card: player, dealer up, player; then the dealer's cards after you stand.
    const game = rigged(['10', '9'], ['6', '10'], ['5'], { rules: { holeCard: 'none' } });
    game.startRound(10);
    expect(game.dealerCards).toHaveLength(1);
    const before = snapshot(game);
    game.stand();
    const s = buildSchedule(before, snapshot(game), T);
    const [, second, third] = game.dealerCards;
    expect(s.flipDelay).toBeNull();
    expect(s.delays[cardId(second)]).toBe(0);
    expect(s.delays[cardId(third)]).toBe(500);
  });

  it('a hit animates only the one new card', () => {
    const game = rigged(['10', '2'], ['9', '7'], ['3']);
    game.startRound(10);
    const before = snapshot(game);
    game.hit();
    const s = buildSchedule(before, snapshot(game), T);
    expect(Object.values(s.delays)).toEqual([0]);
    expect(s.flipDelay).toBeNull();
  });

  it('on stand: hole card flips first, then dealer draws one at a time', () => {
    const game = rigged(['10', '8'], ['2', '3'], ['4', '10']); // dealer 2+3+4+10 = 19
    game.startRound(10);
    const before = snapshot(game);
    game.stand();
    const s = buildSchedule(before, snapshot(game), T);
    expect(s.flipDelay).toBe(0);
    expect(s.delays[cardId(game.dealerCards[2])]).toBe(400); // after the flip
    expect(s.delays[cardId(game.dealerCards[3])]).toBe(900); // dealerGap later
    expect(s.totalMs).toBe(900 + 300 + 50);
  });

  it('blackjack on the deal: cards land, then the hole card flips', () => {
    const game = rigged(['A', 'K'], ['9', '7']);
    const before = snapshot(game);
    game.startRound(10);
    const s = buildSchedule(before, snapshot(game), T);
    expect(Object.keys(s.delays)).toHaveLength(4);
    expect(s.flipDelay).toBe(300 + 300); // last card starts at 300 and takes 300
  });

  it('split: the card moving to the new hand goes first and is marked as moved', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['3']);
    game.startRound(10);
    const before = snapshot(game);
    game.split();
    const s = buildSchedule(before, snapshot(game), T);
    const movedId = cardId(game.playerHands[1].cards[0]);
    const newId = cardId(game.playerHands[0].cards[1]);
    expect(s.moved).toEqual([movedId]);
    expect(s.delays[movedId]).toBe(0);
    expect(s.delays[newId]).toBe(100);
  });

  it('after a split, hitting one hand animates only the new card (never the other hand)', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['3', '4']);
    game.startRound(10);
    game.split(); // hand 1: 8,3   hand 2: 8 (slid across)
    const before = snapshot(game);
    game.hit(); // hand 1 gets the 4
    const s = buildSchedule(before, snapshot(game), T);
    expect(s.delays).toEqual({ [cardId(game.playerHands[0].cards[2])]: 0 });
    expect(s.moved).toEqual([]);
  });

  it('a re-split shifts the later hand along without re-animating its cards', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['8', '5']);
    game.startRound(10);
    game.split(); // hand A: 8,8   hand B: 8
    const handB = game.playerHands[1];
    const before = snapshot(game);
    game.split(); // hand A: 8,5   new hand: 8   hand B (now third): 8
    expect(game.playerHands[2]).toBe(handB);
    const s = buildSchedule(before, snapshot(game), T);
    const slid = cardId(game.playerHands[1].cards[0]);
    const dealt = cardId(game.playerHands[0].cards[1]);
    expect(s.moved).toEqual([slid]);
    expect(Object.keys(s.delays).sort()).toEqual([slid, dealt].sort()); // hand B's card is left alone
  });

  it('every card and hand keeps its own permanent ID', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['8', '5']);
    game.startRound(10);
    const ids = new Set(game.playerHands[0].cards.map(cardId));
    game.split();
    game.split();
    expect(new Set(game.playerHands.map((h) => h.id)).size).toBe(3);
    const all = [...game.playerHands.flatMap((h) => h.cards), ...game.dealerCards].map(cardId);
    expect(new Set(all).size).toBe(all.length); // no two cards share an ID
    for (const id of ids) expect(all).toContain(id); // the original two kept theirs
  });

  it('the same card in the same spot next round still counts as new', () => {
    const game = rigged(['10', '8'], ['10', '7'], ['10', '8', '10', '7']);
    game.startRound(10);
    game.stand();
    const before = snapshot(game);
    game.startRound(10); // identical cards to last round
    const s = buildSchedule(before, snapshot(game), T);
    expect(Object.keys(s.delays)).toHaveLength(4);
  });

  it('with motion switched off everything is instant', () => {
    const game = rigged(['10', '8'], ['2', '3'], ['4', '10']);
    game.startRound(10);
    const before = snapshot(game);
    game.stand();
    const s = buildSchedule(before, snapshot(game), NO_MOTION);
    expect(s.totalMs).toBe(0);
  });
});

describe('animation speed', () => {
  it('normal speed by default', () => {
    expect(chooseTiming({ reduceMotion: false, fast: false })).toEqual(DEFAULT_TIMING);
  });

  it('Fast animations halves every timing, cards and chips alike', () => {
    const fast = chooseTiming({ reduceMotion: false, fast: true });
    for (const key of Object.keys(DEFAULT_TIMING) as (keyof Timing)[]) {
      expect(fast[key]).toBe(Math.round(DEFAULT_TIMING[key] / 2));
    }
    expect(speedOf(fast)).toBe(0.5);
  });

  it("the device's reduce-motion setting wins over Fast animations", () => {
    expect(chooseTiming({ reduceMotion: true, fast: true })).toEqual(NO_MOTION);
    expect(chooseTiming({ reduceMotion: true, fast: false })).toEqual(NO_MOTION);
    expect(speedOf(NO_MOTION)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Split hands: cards arrive in the order they were dealt, and the highlight
// waits for each hand's last card before moving on.
// ---------------------------------------------------------------------------

/** Runs one action and returns its animation plan. */
function animate(game: BlackjackGame, action: () => void): { s: Schedule; after: TableSnapshot } {
  const before = snapshot(game);
  action();
  const after = snapshot(game);
  return { s: buildSchedule(before, after, T), after };
}

/**
 * The two promises, checked for any action:
 * 1. New cards animate in exactly the order they came out of the shoe.
 * 2. The highlight leaves a hand only after that hand's last card has landed
 *    (plus the pause), and arrives before the next hand's first new card.
 */
function expectDealOrderAndHighlight(s: Schedule, after: TableSnapshot) {
  const animated = after.hands.flatMap((h) => h.cards).filter((c) => cardId(c) in s.delays && !s.moved.includes(cardId(c)));
  const byTime = [...animated].sort((a, b) => s.delays[cardId(a)] - s.delays[cardId(b)]).map(cardId);
  const byDeal = [...animated].sort((a, b) => dealOrder(a) - dealOrder(b)).map(cardId);
  expect(byTime).toEqual(byDeal);

  let current = s.activeFrom;
  for (const change of s.activeChanges) {
    const leaving = after.hands.find((h) => h.id === current);
    for (const c of leaving?.cards ?? []) {
      const delay = s.delays[cardId(c)];
      if (delay === undefined) continue;
      const pause = change.handId !== null ? T.handPause : 0;
      expect(change.at).toBeGreaterThanOrEqual(delay + T.cardDuration + pause);
    }
    const arriving = after.hands.find((h) => h.id === change.handId);
    for (const c of arriving?.cards ?? []) {
      const delay = s.delays[cardId(c)];
      if (delay !== undefined && !s.moved.includes(cardId(c))) expect(delay).toBeGreaterThanOrEqual(change.at);
    }
    current = change.handId;
  }
  expect(current).toBe(after.activeHandId); // ends on the hand the game is really on
}

describe('split hands: deal order and the highlight', () => {
  it('split 10s, double hand 1: the double card lands on hand 1 before hand 2 gets its card', () => {
    const game = rigged(['10', '10'], ['2', '7'], ['7', 'K', 'J']);
    game.startRound(10);
    game.split(); // hand 1: 10,7 (playing)   hand 2: 10 (waiting)
    const [hand1, hand2] = game.playerHands;
    const { s, after } = animate(game, () => game.double());
    const doubleCard = cardId(hand1.cards[2]);
    const secondCard = cardId(hand2.cards[1]);
    expect(hand1.cards[2].rank).toBe('K');
    expect(hand2.cards[1].rank).toBe('J');

    expect(s.delays[doubleCard]).toBe(0); // the double card goes first
    // Highlight: on hand 1 until the K has landed, a pause, then hand 2...
    expect(s.activeFrom).toBe(hand1.id);
    expect(s.activeChanges).toEqual([{ at: 0 + T.cardDuration + T.handPause, handId: hand2.id }]);
    expect(activeHandAt(s, T.cardDuration)).toBe(hand1.id);
    // ...and only then hand 2's second card.
    expect(s.delays[secondCard]).toBe(T.cardDuration + T.handPause);
    expectDealOrderAndHighlight(s, after);
  });

  it('split 8s, hit hand 1 to bust: the bust card lands before play moves on', () => {
    const game = rigged(['8', '8'], ['10', '7'], ['5', '10', '3']);
    game.startRound(10);
    game.split(); // hand 1: 8,5   hand 2: 8
    const [hand1, hand2] = game.playerHands;
    const { s, after } = animate(game, () => game.hit()); // 8,5,10 = bust
    expect(hand1.cards[2].rank).toBe('10');
    expect(s.delays[cardId(hand1.cards[2])]).toBe(0);
    expect(s.activeChanges).toEqual([{ at: T.cardDuration + T.handPause, handId: hand2.id }]);
    expect(s.delays[cardId(hand2.cards[1])]).toBe(T.cardDuration + T.handPause);
    expectDealOrderAndHighlight(s, after);
  });

  it('split aces: each ace gets its card in turn, then the dealer flips', () => {
    const game = rigged(['A', 'A'], ['10', '7'], ['5', '9']);
    game.startRound(10);
    const { s, after } = animate(game, () => game.split()); // both hands finish at once (one card each)
    const [hand1, hand2] = game.playerHands;
    const slid = cardId(hand2.cards[0]);
    const five = cardId(hand1.cards[1]);
    const nine = cardId(hand2.cards[1]);
    expect(s.moved).toEqual([slid]);
    expect(s.delays[slid]).toBe(0); // the ace slides across first
    expect(s.delays[five]).toBe(T.dealGap); // then hand 1's card
    // Hand 1's card lands, a pause, then the highlight and hand 2's card.
    const switchAt = T.dealGap + T.cardDuration + T.handPause;
    expect(s.activeChanges[0]).toEqual({ at: switchAt, handId: hand2.id });
    expect(s.delays[nine]).toBe(switchAt);
    // Turn over once hand 2's card has landed; the hole card flips after that.
    expect(s.activeChanges[1]).toEqual({ at: switchAt + T.cardDuration, handId: null });
    expect(s.flipDelay).toBe(switchAt + T.cardDuration);
    expectDealOrderAndHighlight(s, after);
  });

  it('split with 3 spots: same order, and play moves to the next spot only after the last card', () => {
    // Deal order: spot 1, spot 2, spot 3, dealer up-card, spot 1, spot 2, spot 3, hole card.
    const game = new BlackjackGame({
      shoe: Shoe.stacked(cards('10', '10', '10', '2', '10', '10', '10', '7', '7', 'K', 'J')),
    });
    game.startRound([10, 10, 10]);
    const first = game.activeHand!;
    game.split(); // the hand being played: 10,7   its split hand: 10
    const splitHand = game.playerHands[game.playerHands.indexOf(first) + 1];

    const doubled = animate(game, () => game.double());
    expect(first.cards[2].rank).toBe('K');
    expect(splitHand.cards[1].rank).toBe('J');
    expect(doubled.s.delays[cardId(first.cards[2])]).toBe(0);
    expect(doubled.s.delays[cardId(splitHand.cards[1])]).toBe(T.cardDuration + T.handPause);
    expect(doubled.s.activeChanges).toEqual([{ at: T.cardDuration + T.handPause, handId: splitHand.id }]);
    expectDealOrderAndHighlight(doubled.s, doubled.after);

    // Standing moves straight on to the next spot (no cards to wait for).
    const nextSpot = game.playerHands[game.playerHands.indexOf(splitHand) + 1];
    const stood = animate(game, () => game.stand());
    expect(game.activeHand).toBe(nextSpot);
    expect(stood.s.activeChanges).toEqual([{ at: 0, handId: nextSpot.id }]);
    expectDealOrderAndHighlight(stood.s, stood.after);
  });

  it('the shoe numbers cards in the order they are drawn', () => {
    const shoe = Shoe.stacked(cards('2', '3', '4'));
    const [a, b, c] = [shoe.draw(), shoe.draw(), shoe.draw()];
    expect(dealOrder(a)).toBeLessThan(dealOrder(b));
    expect(dealOrder(b)).toBeLessThan(dealOrder(c));
    expect(dealOrder({ rank: '5', suit: 'hearts' })).toBe(Infinity); // never drawn
  });
});
