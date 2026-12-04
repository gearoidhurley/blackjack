// Animation timeline.
//
// The engine finishes an action instantly (e.g. Stand -> dealer flips, draws
// three cards and pays out, all at once). To make it feel like a real table we
// compare the table *before* and *after* the action, then work out when each
// new card should land and when the hole card should flip.
//
// This file is plain logic with no React, so it has its own unit tests.
import { cardKey, type BlackjackGame, type Card } from '../../engine';

/** The cards on the table at one moment, as plain data. */
export interface TableSnapshot {
  round: number;
  dealer: Card[];
  /** Each player hand with its permanent ID, in playing order. */
  hands: { id: number; cards: Card[] }[];
  holeRevealed: boolean;
}

export interface Timing {
  /** Gap between cards dealt to the player / opening deal (ms). */
  dealGap: number;
  /** Gap between the dealer's own draws, a bit slower for suspense. */
  dealerGap: number;
  /** How long one card takes to fly in. */
  cardDuration: number;
  /** How long the hole-card flip takes. */
  flipDuration: number;
  /** Short pause after the last card before results show. */
  resultPause: number;
  /** How long one chip takes to travel between your stack and the betting circle. */
  chipFly: number;
  /** Gap between chips when several move one after another. */
  chipGap: number;
}

export const DEFAULT_TIMING: Timing = {
  dealGap: 280,
  dealerGap: 600,
  cardDuration: 380,
  flipDuration: 450,
  resultPause: 150,
  chipFly: 320,
  chipGap: 110,
};

export const NO_MOTION: Timing = {
  dealGap: 0,
  dealerGap: 0,
  cardDuration: 0,
  flipDuration: 0,
  resultPause: 0,
  chipFly: 0,
  chipGap: 0,
};

/** "Fast animations" runs everything in half the time. */
export const FAST_FACTOR = 0.5;

/** Every timing multiplied by `factor` (0.5 = twice as fast). */
export function scaleTiming(timing: Timing, factor: number): Timing {
  const scaled = { ...timing };
  for (const key of Object.keys(scaled) as (keyof Timing)[]) scaled[key] = Math.round(timing[key] * factor);
  return scaled;
}

/**
 * The timing to use. The device's "reduce motion" setting always wins
 * (everything instant); otherwise normal speed, or half the time when the
 * player has switched on Fast animations.
 */
export function chooseTiming({ reduceMotion, fast }: { reduceMotion: boolean; fast: boolean }): Timing {
  if (reduceMotion) return NO_MOTION;
  return fast ? scaleTiming(DEFAULT_TIMING, FAST_FACTOR) : DEFAULT_TIMING;
}

/** How fast animations run compared with normal: 1, 0.5 (fast) or 0 (none). Used by CSS. */
export function speedOf(timing: Timing): number {
  return timing.cardDuration / DEFAULT_TIMING.cardDuration;
}

export interface Schedule {
  /** Start time (ms after the action) for each newly appearing card, by card id. */
  delays: Record<string, number>;
  /** Cards that slid over from a split rather than coming from the shoe. */
  moved: string[];
  /** When the dealer's hole card starts flipping, or null if it doesn't flip in this action. */
  flipDelay: number | null;
  /** When everything is finished and results can be shown. */
  totalMs: number;
}

export const EMPTY_SCHEDULE: Schedule = { delays: {}, moved: [], flipDelay: null, totalMs: 0 };

/**
 * A card's identity on the table: its own permanent ID (see cardKey in the
 * engine). It never depends on where the card sits, so a card keeps the same
 * ID when hands are split or shifted along, and is never "new" twice.
 */
export function cardId(card: Card): string {
  return `c${cardKey(card)}`;
}

export function snapshot(game: BlackjackGame): TableSnapshot {
  return {
    round: game.roundNumber,
    dealer: [...game.dealerCards],
    hands: game.playerHands.map((h) => ({ id: h.id, cards: [...h.cards] })),
    holeRevealed: game.holeCardRevealed,
  };
}

interface Placed {
  id: string;
  /** Which hand it's in (position in playing order), and its place in that hand. */
  hand: number;
  index: number;
  /** Already on the table, but now in a different hand (slid across by a split). */
  moved: boolean;
}

function playerCards(s: TableSnapshot): (Placed & { handId: number })[] {
  return s.hands.flatMap((h, hand) =>
    h.cards.map((c, index) => ({ id: cardId(c), hand, index, moved: false, handId: h.id })),
  );
}

export function buildSchedule(before: TableSnapshot, after: TableSnapshot, t: Timing = DEFAULT_TIMING): Schedule {
  // Which hand every card was in before the action (dealer cards: -1).
  const wasIn = new Map<string, number>();
  for (const c of before.dealer) wasIn.set(cardId(c), -1);
  for (const p of playerCards(before)) wasIn.set(p.id, p.handId);

  const delays: Record<string, number> = {};
  const moved: string[] = [];

  let next = 0; // when the next card may start
  let end = 0; // when the last thing finishes
  const place = (id: string, gap: number) => {
    delays[id] = next;
    end = Math.max(end, next + t.cardDuration);
    next += gap;
  };

  const newDealer = after.dealer.map(cardId).filter((id) => !wasIn.has(id));
  // Only cards that are new to the table, or that changed hands: everything
  // else is already sitting there and must not animate again.
  const newPlayer: Placed[] = [];
  for (const p of playerCards(after)) {
    const from = wasIn.get(p.id);
    if (from === undefined) newPlayer.push(p);
    else if (from !== p.handId) newPlayer.push({ ...p, moved: true });
  }
  const freshDeal = after.round !== before.round;

  if (freshDeal) {
    // Casino order: one card to each spot (right to left), the dealer's up-card,
    // a second card to each spot, then the dealer's hole card.
    const firsts = newPlayer.filter((p) => p.index === 0).map((p) => p.id);
    const seconds = newPlayer.filter((p) => p.index === 1).map((p) => p.id);
    const [d1, d2] = newDealer;
    for (const id of [...firsts, d1, ...seconds, d2]) if (id) place(id, t.dealGap);
  } else {
    // Player cards first. Sorting by position in the hand means that on a
    // split the card sliding to the new hand moves before new cards arrive.
    newPlayer.sort((a, b) => a.index - b.index || a.hand - b.hand);
    for (const p of newPlayer) {
      if (p.moved) moved.push(p.id); // slid across by a split
      place(p.id, t.dealGap);
    }
  }

  // The hole card flips once the player's cards have landed. (With no hole
  // card, European style, the dealer's second card is simply dealt face up.)
  let flipDelay: number | null = null;
  const holeOnTable = freshDeal ? after.dealer.length >= 2 : before.dealer.length >= 2;
  if (after.holeRevealed && holeOnTable && (freshDeal || !before.holeRevealed)) {
    flipDelay = end;
    end = flipDelay + t.flipDuration;
    next = end;
  }

  // Then the dealer draws, one card at a time.
  if (!freshDeal) {
    for (const id of newDealer) place(id, t.dealerGap);
  }

  return { delays, moved, flipDelay, totalMs: end > 0 ? end + t.resultPause : 0 };
}
