// The bridge between React and the engine.
//
// The engine is an ordinary object that changes itself when you call
// game.hit(), game.stand() etc. React doesn't notice those changes on its own,
// so every action goes through `act`, which runs the engine method and then
// tells React to redraw.
//
// This hook also:
//  - holds the bet you're building with chips, and the chips travelling
//    between your stack and the betting circle (see animation/chipMotion.ts),
//  - saves your bankroll after every action,
//  - runs the animation clock: after each action it builds a timeline
//    (see animation/schedule.ts) and counts the milliseconds since the action,
//    so the screen can reveal cards, flips and results at the right moments.
import { useEffect, useReducer, useRef, useState } from 'react';
import { chipPicture, queueChips, rebetChips, returnChips, sumChips, type ChipMove } from './animation/chipMotion';
import { BlackjackGame, seededRng, Shoe } from '../engine';
import type { Settings } from '../settings/settings';
import { readDevOptions } from './devOptions';
import { clearSession, loadSession, saveSession, type SavedSession } from '../stats/session';
import { buildSchedule, chooseTiming, EMPTY_SCHEDULE, snapshot, type Schedule } from './animation/schedule';
import { canAddChip, chipBreakdown, type ChipValue } from './chips';

/**
 * A new game whose shoe uses your saved deck and penetration settings.
 * Testing options from the address bar: ?seed=123, and ?cards=8,10,8 in
 * development (see devOptions.ts).
 */
function createGame(settings: Settings, saved?: SavedSession | null): BlackjackGame {
  const { numDecks, penetration, minBet, maxBet } = settings;
  const { seed, stackedCards } = readDevOptions(window.location.search, import.meta.env.DEV);
  const rng = seed ? seededRng(seed) : undefined;
  const shoe = stackedCards ? Shoe.stacked(stackedCards, numDecks, rng, penetration) : undefined;
  // No saved session = a new player with no chips yet: the buy-in screen shows.
  return new BlackjackGame({
    bankroll: saved?.bankroll ?? 0,
    totalBoughtIn: saved?.totalBoughtIn ?? 0,
    rng,
    shoe,
    rules: { numDecks, penetration, minBet, maxBet },
  });
}

/** Respect the device's "reduce motion" accessibility setting (or ?motion=off while developing). */
const REDUCE_MOTION: boolean =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
    readDevOptions(window.location.search, import.meta.env.DEV).noMotion) === true;

export function useGame(settings: Settings) {
  const [game, setGame] = useState(() => createGame(settings, loadSession()));
  // The chips you bet last hand, in order (for Rebet).
  const [lastChips, setLastChips] = useState<ChipValue[]>(() => lastChipsFrom(loadSession()));
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // Normal, fast, or instant (reduce motion). Worked out each render, so the setting applies at once.
  const timing = chooseTiming({ reduceMotion: REDUCE_MOTION, fast: settings.fastAnimations });

  // ----- Animation clock -----
  const [schedule, setSchedule] = useState<Schedule>(EMPTY_SCHEDULE);
  const [elapsed, setElapsed] = useState(Infinity); // ms since the last action
  const [bankrollBefore, setBankrollBefore] = useState(game.bankroll);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);

  // A plain ~60-per-second timer that reads the real clock each tick. (Not
  // requestAnimationFrame: browsers pause that in background tabs, which would
  // leave the game stuck mid-deal. Timers only slow down, and since we read the
  // real time, the game simply catches up.)
  const startClock = (totalMs: number) => {
    clearInterval(timer.current);
    const start = performance.now();
    setElapsed(0);
    timer.current = setInterval(() => {
      const ms = performance.now() - start;
      setElapsed(ms);
      if (ms >= totalMs) clearInterval(timer.current);
    }, 16);
  };

  // Deck / penetration changes wait for the next shuffle (never mid-shoe).
  useEffect(() => {
    const next = game.shoe.nextShuffleConfig;
    if (next.numDecks !== settings.numDecks || next.penetration !== settings.penetration) {
      game.shoe.setNextShuffle({ numDecks: settings.numDecks, penetration: settings.penetration });
    }
  }, [game, settings.numDecks, settings.penetration]);

  // Table limits apply between hands straight away, otherwise once the hand is over.
  useEffect(() => {
    const target = game.pendingTableLimits ?? game.rules;
    if (target.minBet !== settings.minBet || target.maxBet !== settings.maxBet) {
      game.setTableLimits({ minBet: settings.minBet, maxBet: settings.maxBet });
      redraw(); // the betting panel needs to show the new limits
    }
  }, [game, settings.minBet, settings.maxBet]);

  /** True while cards are still moving; buttons and results wait for this. */
  const busy = elapsed < schedule.totalMs;

  /** Has this card's moment arrived (so it should be on the table)? */
  const hasStarted = (id: string) => (schedule.delays[id] ?? -Infinity) <= elapsed;
  /** Has this card mostly landed (so it counts in the total shown)? */
  const hasLanded = (id: string) => (schedule.delays[id] ?? -Infinity) + timing.cardDuration * 0.6 <= elapsed;
  const isMoved = (id: string) => schedule.moved.includes(id);

  const flip = schedule.flipDelay;
  /** The hole card is drawn face down until its flip time. */
  const holeFaceDown = !game.holeCardRevealed || (flip !== null && elapsed < flip);
  /** The dealer's full total is shown once the flip is half done. */
  const holeCounted = !holeFaceDown && (flip === null || elapsed >= flip + timing.flipDuration / 2);

  // ----- Betting: chips travelling to and from the circle -----
  const betting = game.phase === 'betting' || game.phase === 'roundOver';
  const [placed, setPlaced] = useState<ChipMove[]>([]); // the bet being built, in order
  const [returning, setReturning] = useState<ChipMove[]>([]); // chips on their way home after Clear
  /**
   * Have you started your next bet (a chip, Rebet or New bet)? Until then,
   * last hand's cards and result stay up with the New bet / Rebet menu.
   */
  const [betStarted, setBetStarted] = useState(false);
  const nextChipId = useRef(1);
  const [now, setNow] = useState(() => performance.now());

  // A clock that ticks only while some chip is still waiting or moving.
  const chipsDoneAt = Math.max(0, ...placed.map((m) => m.landAt), ...returning.map((m) => m.landAt));
  useEffect(() => {
    if (chipsDoneAt <= performance.now()) return;
    const tick = setInterval(() => {
      const t = performance.now();
      setNow(t);
      if (t >= chipsDoneAt) clearInterval(tick);
    }, 16);
    return () => clearInterval(tick);
  }, [chipsDoneAt]);

  const chips = chipPicture(placed, returning, now);
  /** The bet in the circle (including chips still on their way): what Deal will bet. */
  const bet = sumChips(placed.map((m) => m.value));

  // Bets leave the bankroll straight away; winnings only show once the cards finish.
  // While you build a bet, each chip comes off the number as it leaves your stack.
  const displayBankroll = (busy ? Math.min(bankrollBefore, game.bankroll) : game.bankroll) - chips.awayFromStack;

  const act = (action: (game: BlackjackGame) => void) => {
    if (busy) return; // ignore clicks while cards are moving
    const before = snapshot(game);
    setBankrollBefore(game.bankroll);
    action(game);
    save();
    const next = buildSchedule(before, snapshot(game), timing);
    setSchedule(next);
    startClock(next.totalMs);
    redraw();
  };

  function save(lastBetChips = lastChips) {
    saveSession({
      bankroll: game.bankroll,
      lastBet: sumChips(lastBetChips),
      ...(lastBetChips.length > 0 && { lastBetChips }),
      totalBoughtIn: game.totalBoughtIn,
    });
  }

  /** True until the player has bought in for this session. */
  const needsBuyIn = game.totalBoughtIn === 0;

  /** Add chips between hands. Returns an error message if it isn't allowed right now. */
  const buyIn = (amount: number): string | null => {
    if (busy || !game.canBuyIn()) return 'You can only buy in between hands.';
    try {
      game.buyIn(amount);
    } catch (e) {
      return e instanceof Error ? e.message : 'Could not buy in.';
    }
    setBankrollBefore(game.bankroll);
    save();
    redraw();
    return null;
  };

  /**
   * Send chips from your stack to the circle, one after another, if they fit
   * the bet so far. Built on the latest list (not the one from the last
   * redraw), so very fast taps each count and can't push past the limit.
   */
  const sendChips = (pick: (betSoFar: ChipMove[]) => ChipValue[] | null) => {
    const t = performance.now();
    setPlaced((prev) => {
      const values = pick(prev);
      if (!values || values.length === 0) return prev;
      const moves = queueChips(values, t, prev, timing, nextChipId.current);
      nextChipId.current += moves.length;
      return [...prev, ...moves];
    });
    setBetStarted(true);
    setNow(t);
  };

  const addChip = (value: ChipValue) => {
    if (!betting || busy) return;
    sendChips((prev) => {
      const soFar = sumChips(prev.map((m) => m.value));
      return canAddChip(soFar, value, game.bankroll, game.rules) ? [value] : null;
    });
  };

  /** Rebet (times 1) or Rebet x2: last hand's exact chips, in the same order. */
  const rebet = (times: 1 | 2) => {
    if (!betting || busy || bet > 0) return;
    sendChips((prev) => (prev.length > 0 ? null : rebetChips(lastChips, times, game.bankroll, game.rules)));
  };

  /** New bet: clear last hand away and start from an empty circle. */
  const startNewBet = () => {
    if (betting && !busy) setBetStarted(true);
  };

  /** Clear / New bet: the chips go back to your stack. */
  const clearBet = () => {
    if (chips.moving || placed.length === 0) return;
    const t = performance.now();
    const back = returnChips(placed, t, timing, nextChipId.current);
    nextChipId.current += back.length;
    setReturning(back);
    setPlaced([]);
    setNow(t);
  };

  const deal = () => {
    if (chips.moving || busy) return;
    const betChips = placed.map((m) => m.value);
    act((g) => g.startRound(bet));
    setLastChips(betChips);
    save(betChips); // (act saved before the new chip list was set)
    // The chips now belong to the hand on the table.
    setPlaced([]);
    setReturning([]);
    setBetStarted(false);
  };

  /** End this session: clear the bankroll, fresh shoe, and ask for a new buy-in. */
  const newSession = () => {
    clearInterval(timer.current);
    clearSession();
    const fresh = createGame(settings, null);
    setGame(fresh);
    setSchedule(EMPTY_SCHEDULE);
    setElapsed(Infinity);
    setBankrollBefore(fresh.bankroll);
    setLastChips([]);
    setPlaced([]);
    setReturning([]);
    setBetStarted(false);
  };

  const canRebet = (times: 1 | 2) =>
    betting && !busy && bet === 0 && !chips.moving && rebetChips(lastChips, times, game.bankroll, game.rules) !== null;

  return {
    game,
    timing,
    act,
    bet,
    betting,
    busy,
    addChip,
    clearBet,
    rebet,
    canRebet,
    /** What last hand's bet was (0 = none yet). */
    lastBet: sumChips(lastChips),
    startNewBet,
    /** Between hands, before you've started your next bet: show New bet / Rebet. */
    showRebetMenu: betting && !busy && !betStarted && bet === 0 && lastChips.length > 0,
    /** Where every chip is right now: in the circle, or in the air. */
    chips,
    /** Show the betting circle (rather than last hand's cards). */
    showSpot: game.playerHands.length === 0 || betStarted,
    deal,
    buyIn,
    needsBuyIn,
    newSession,
    hasStarted,
    hasLanded,
    isMoved,
    holeFaceDown,
    holeCounted,
    displayBankroll,
  };
}

/** Last bet's chips from the save: the exact list if we have it, otherwise rebuilt from the amount. */
function lastChipsFrom(saved: SavedSession | null): ChipValue[] {
  if (!saved || saved.lastBet <= 0) return [];
  if (saved.lastBetChips) return saved.lastBetChips;
  const { chips, remainder } = chipBreakdown(saved.lastBet);
  return remainder === 0 ? chips : [];
}
