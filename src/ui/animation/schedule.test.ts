import { describe, expect, it } from 'vitest';
import { rigged } from '../../engine/__tests__/helpers';
import {
  buildSchedule,
  cardId,
  chooseTiming,
  DEFAULT_TIMING,
  NO_MOTION,
  snapshot,
  speedOf,
  type Timing,
} from './schedule';

// Round numbers make the expected times easy to check by eye.
const T: Timing = { dealGap: 100, dealerGap: 500, cardDuration: 300, flipDuration: 400, resultPause: 50, chipFly: 200, chipGap: 50 };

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
