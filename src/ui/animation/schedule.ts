// Animation timeline.
//
// The engine finishes an action instantly (e.g. Stand -> dealer flips, draws
// three cards and pays out, all at once). To make it feel like a real table we
// compare the table *before* and *after* the action, then work out when each
// new card should land and when the hole card should flip.
//
// This file is plain logic with no React, so it has its own unit tests.
import type { BlackjackGame, Card } from '../../engine';

/** The cards on the table at one moment, as plain data. */
export interface TableSnapshot {
  round: number;
  dealer: Card[];
  hands: Card[][];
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
}

export const DEFAULT_TIMING: Timing = {
  dealGap: 280,
  dealerGap: 600,
  cardDuration: 380,
  flipDuration: 450,
  resultPause: 150,
};

export const NO_MOTION: Timing = { dealGap: 0, dealerGap: 0, cardDuration: 0, flipDuration: 0, resultPause: 0 };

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
 * A card's identity on the table: round + position + the card itself.
 * The round number means the same card in the same spot next round still counts as new.
 */
export function cardId(round: number, slot: string, card: Card): string {
  return `${round}:${slot}:${card.rank}${card.suit}`;
}

export const dealerSlot = (i: number) => `d${i}`;
export const playerSlot = (hand: number, i: number) => `p${hand}-${i}`;

export function snapshot(game: BlackjackGame): TableSnapshot {
  return {
    round: game.roundNumber,
    dealer: [...game.dealerCards],
    hands: game.playerHands.map((h) => [...h.cards]),
    holeRevealed: game.holeCardRevealed,
  };
}

interface Placed {
  id: string;
  hand: number;
  index: number;
}

function dealerIds(s: TableSnapshot): string[] {
  return s.dealer.map((c, i) => cardId(s.round, dealerSlot(i), c));
}

function playerCards(s: TableSnapshot): Placed[] {
  return s.hands.flatMap((cards, hand) =>
    cards.map((c, index) => ({ id: cardId(s.round, playerSlot(hand, index), c), hand, index })),
  );
}

export function buildSchedule(before: TableSnapshot, after: TableSnapshot, t: Timing = DEFAULT_TIMING): Schedule {
  const seen = new Set([...dealerIds(before), ...playerCards(before).map((p) => p.id)]);
  const delays: Record<string, number> = {};
  const moved: string[] = [];

  let next = 0; // when the next card may start
  let end = 0; // when the last thing finishes
  const place = (id: string, gap: number) => {
    delays[id] = next;
    end = Math.max(end, next + t.cardDuration);
    next += gap;
  };

  const newDealer = dealerIds(after).filter((id) => !seen.has(id));
  const newPlayer = playerCards(after).filter((p) => !seen.has(p.id));
  const freshDeal = after.round !== before.round;

  if (freshDeal) {
    // Casino order: player, dealer, player, dealer.
    const [p1, p2] = newPlayer;
    const [d1, d2] = newDealer;
    for (const id of [p1?.id, d1, p2?.id, d2]) if (id) place(id, t.dealGap);
  } else {
    // Player cards first. Sorting by position in the hand means that on a
    // split the card sliding to the new hand moves before new cards arrive.
    newPlayer.sort((a, b) => a.index - b.index || a.hand - b.hand);
    for (const p of newPlayer) {
      if (p.index === 0 && p.hand > 0) moved.push(p.id); // created by a split
      place(p.id, t.dealGap);
    }
  }

  // The hole card flips once the player's cards have landed.
  let flipDelay: number | null = null;
  if (after.holeRevealed && (freshDeal || !before.holeRevealed)) {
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
