// Animation timeline.
//
// The engine finishes an action instantly (e.g. Stand -> dealer flips, draws
// three cards and pays out, all at once). To make it feel like a real table we
// compare the table *before* and *after* the action, then work out when each
// new card should land and when the hole card should flip.
//
// This file is plain logic with no React, so it has its own unit tests.
import { cardKey, dealOrder, type BlackjackGame, type Card } from '../../engine';

/** The cards on the table at one moment, as plain data. */
export interface TableSnapshot {
  round: number;
  dealer: Card[];
  /** Each player hand with its permanent ID, in playing order. */
  hands: { id: number; cards: Card[] }[];
  holeRevealed: boolean;
  /** The hand being played (highlighted), or null outside the player's turn. */
  activeHandId: number | null;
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
  /** Pause after a hand's last card lands before play (and the highlight) moves to the next hand. */
  handPause: number;
}

export const DEFAULT_TIMING: Timing = {
  dealGap: 100, // the opening four cards are down in about half a second
  dealerGap: 340,
  cardDuration: 240,
  flipDuration: 280,
  resultPause: 60,
  chipFly: 220,
  chipGap: 60,
  handPause: 220,
};

export const NO_MOTION: Timing = {
  dealGap: 0,
  dealerGap: 0,
  cardDuration: 0,
  flipDuration: 0,
  resultPause: 0,
  chipFly: 0,
  chipGap: 0,
  handPause: 0,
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
  /** The highlighted hand at the start of the action (null = none). */
  activeFrom: number | null;
  /** When the highlight moves to another hand during the action, in order. */
  activeChanges: { at: number; handId: number | null }[];
}

export const EMPTY_SCHEDULE: Schedule = {
  delays: {},
  moved: [],
  flipDelay: null,
  totalMs: 0,
  activeFrom: null,
  activeChanges: [],
};

/** The hand to highlight `elapsed` ms into an action. */
export function activeHandAt(schedule: Schedule, elapsed: number): number | null {
  let id = schedule.activeFrom;
  for (const change of schedule.activeChanges) if (change.at <= elapsed) id = change.handId;
  return id;
}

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
    activeHandId: game.phase === 'playerTurn' ? (game.activeHand?.id ?? null) : null,
  };
}

interface Placed {
  id: string;
  /** Which hand it's in (position in playing order), and its place in that hand. */
  hand: number;
  index: number;
  /** Already on the table, but now in a different hand (slid across by a split). */
  moved: boolean;
  /** When it came out of the shoe (see dealOrder). */
  dealt: number;
  /** The hand's permanent id. */
  handId: number;
}

function playerCards(s: TableSnapshot): Placed[] {
  return s.hands.flatMap((h, hand) =>
    h.cards.map((c, index) => ({ id: cardId(c), hand, index, moved: false, handId: h.id, dealt: dealOrder(c) })),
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
  // The highlighted hand, as the animation goes along.
  const activeFrom = freshDeal ? null : before.activeHandId;
  let active = activeFrom;
  const activeChanges: { at: number; handId: number | null }[] = [];

  if (freshDeal) {
    // Casino order: one card to each spot (right to left), the dealer's up-card,
    // a second card to each spot, then the dealer's hole card.
    const firsts = newPlayer.filter((p) => p.index === 0).map((p) => p.id);
    const seconds = newPlayer.filter((p) => p.index === 1).map((p) => p.id);
    const [d1, d2] = newDealer;
    for (const id of [...firsts, d1, ...seconds, d2]) if (id) place(id, t.dealGap);
  } else {
    // Player cards in the order they came out of the shoe. A card sliding to
    // a new hand on a split was dealt earlier, so it moves first.
    newPlayer.sort((a, b) => a.dealt - b.dealt);
    for (const p of newPlayer) {
      if (p.moved) {
        moved.push(p.id); // slid across by a split: play stays on the hand being played
      } else if (p.handId !== active) {
        // A card for the next hand: let this hand's last card land, pause, then move on.
        if (active !== null) next = Math.max(next, end + t.handPause);
        active = p.handId;
        activeChanges.push({ at: next, handId: active });
      }
      place(p.id, t.dealGap);
    }
  }

  // Play moves on without a new card (e.g. the next spot already has its two
  // cards), or the player's turn ends: once everything so far has landed
  // (and, when moving to another hand, after the same pause).
  if (after.activeHandId !== active) {
    const pause = active !== null && after.activeHandId !== null && end > 0 ? t.handPause : 0;
    const at = end + pause;
    activeChanges.push({ at, handId: after.activeHandId });
    end = at;
    next = Math.max(next, at);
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

  return { delays, moved, flipDelay, totalMs: end > 0 ? end + t.resultPause : 0, activeFrom, activeChanges };
}
