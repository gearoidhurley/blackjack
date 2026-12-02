// The bridge between React and the engine.
//
// The engine is an ordinary object that changes itself when you call
// game.hit(), game.stand() etc. React doesn't notice those changes on its own,
// so every action goes through `act`, which runs the engine method and then
// tells React to redraw.
//
// This hook also:
//  - holds the bet you're building with chips,
//  - saves your bankroll after every action,
//  - runs the animation clock: after each action it builds a timeline
//    (see animation/schedule.ts) and counts the milliseconds since the action,
//    so the screen can reveal cards, flips and results at the right moments.
import { useEffect, useReducer, useRef, useState } from 'react';
import { BlackjackGame, seededRng, Shoe } from '../engine';
import type { Settings } from '../settings/settings';
import { readDevOptions } from './devOptions';
import { clearSession, loadSession, saveSession, type SavedSession } from '../stats/session';
import { buildSchedule, chooseTiming, EMPTY_SCHEDULE, snapshot, type Schedule } from './animation/schedule';
import { canAddChip, maxAllowedBet } from './chips';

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
  const [pendingBet, setPendingBet] = useState(() => loadSession()?.lastBet ?? settings.minBet);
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

  // Bets leave the bankroll straight away; winnings only show once the cards finish.
  const displayBankroll = busy ? Math.min(bankrollBefore, game.bankroll) : game.bankroll;

  // ----- Betting -----
  const betting = game.phase === 'betting' || game.phase === 'roundOver';
  // If you can no longer afford your last bet, start from zero instead.
  const bet = pendingBet <= maxAllowedBet(game.bankroll, game.rules) ? pendingBet : 0;

  const act = (action: (game: BlackjackGame) => void) => {
    if (busy) return; // ignore clicks while cards are moving
    const before = snapshot(game);
    setBankrollBefore(game.bankroll);
    action(game);
    save(bet);
    const next = buildSchedule(before, snapshot(game), timing);
    setSchedule(next);
    startClock(next.totalMs);
    redraw();
  };

  function save(lastBet: number) {
    saveSession({ bankroll: game.bankroll, lastBet, totalBoughtIn: game.totalBoughtIn });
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
    // Save the bet you've chosen (not `bet`, which may have been cut to 0 while you had no chips).
    save(pendingBet);
    redraw();
    return null;
  };

  const addChip = (value: number) => {
    if (betting && !busy && canAddChip(bet, value, game.bankroll, game.rules)) setPendingBet(bet + value);
  };

  const clearBet = () => setPendingBet(0);

  const deal = () => act((g) => g.startRound(bet));

  /** End this session: clear the bankroll, fresh shoe, and ask for a new buy-in. */
  const newSession = () => {
    clearInterval(timer.current);
    clearSession();
    const fresh = createGame(settings, null);
    setGame(fresh);
    setSchedule(EMPTY_SCHEDULE);
    setElapsed(Infinity);
    setBankrollBefore(fresh.bankroll);
    setPendingBet(settings.minBet);
  };

  return {
    game,
    timing,
    act,
    bet,
    betting,
    busy,
    addChip,
    clearBet,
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
