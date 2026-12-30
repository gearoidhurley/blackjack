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
//  - notes each decision you make (with the true count at that moment) so
//    the trainer can review the hand once it's over,
//  - runs the animation clock: after each action it builds a timeline
//    (see animation/schedule.ts) and counts the milliseconds since the action,
//    so the screen can reveal cards, flips and results at the right moments.
import { useEffect, useReducer, useRef, useState } from 'react';
import { chipPicture, queueChips, rebetPlan, returnChips, sumChips, type ChipMove } from './animation/chipMotion';
import {
  addToScore,
  BlackjackGame,
  EMPTY_SCORE,
  reviewHand,
  seededRng,
  Shoe,
  type Action,
  type Decision,
  type HandReview,
  type MidHandFunding,
} from '../engine';
import { effectiveUnit } from '../settings/trainerSettings';
import { clearTrainerScore, loadTrainerScore, saveTrainerScore } from '../stats/trainerScore';
import { tableRulesOf, type Settings } from '../settings/settings';
import { readDevOptions } from './devOptions';
import { betweenHandsView, dealPress, runAnimationClock, type AnimationClock } from './tableState';
import { clearSession, loadSession, saveSession, type SavedSession } from '../stats/session';
import { addResult, clearBankrollSeries, loadBankrollSeries, saveBankrollSeries } from '../stats/bankrollSeries';
import { addToHistory, clearHistory, historyEntry, loadHistory, saveHistory } from '../stats/history';
import { activeHandAt, buildSchedule, chooseTiming, EMPTY_SCHEDULE, snapshot, type Schedule } from './animation/schedule';
import { cuesFor, feelingOf, VIBRATION, type RoundFeeling, type SoundName } from './sound/cues';
import { playSound, vibrate } from './sound/player';
import { canAddChip, chipBreakdown, trayChips, trayNeedsBuyIn, type ChipValue } from './chips';
import { decisionFor, type Move } from '../modes/tableRun';
import { dealerLine, type DealerEvent } from './dealerTalk';
import { CELEBRATE_MS, nextStreak, SLOW_FLIP_MS, slowReveal } from './moments';
import { inPlay, shownBankroll, upOrDown } from './bankrollView';

/**
 * A new game whose shoe uses your saved deck and penetration settings.
 * Testing options from the address bar: ?seed=123, and ?cards=8,10,8 in
 * development (see devOptions.ts).
 */
function createGame(settings: Settings, saved?: SavedSession | null): BlackjackGame {
  const { numDecks, penetration, minBet, maxBet, hitSplitAces, resplitAces } = settings;
  const { seed, stackedCards } = readDevOptions(window.location.search, import.meta.env.DEV);
  const rng = seed ? seededRng(seed) : undefined;
  const shoe = stackedCards ? Shoe.stacked(stackedCards, numDecks, rng, penetration) : undefined;
  // No saved session = a new player with no chips yet: the buy-in screen shows.
  return new BlackjackGame({
    bankroll: saved?.bankroll ?? 0,
    totalBoughtIn: saved?.totalBoughtIn ?? 0,
    rng,
    shoe,
    rules: { ...tableRulesOf(settings), penetration, minBet, maxBet, hitSplitAces, resplitAces },
  });
}

/**
 * Another game played on this table (Daily challenge, Heat). It has its own
 * chips and shoe, and nothing from it is saved to your normal session.
 */
export interface TableMode {
  id: 'daily' | 'heat';
  makeGame: () => BlackjackGame;
  /** Your bet before this one (coming back to a game in progress), for the Rebet button. */
  lastBet?: number;
  /** Each deal and play, just before it's made. */
  onMove?: (move: Move) => void;
  /** A hand has finished (its cards may still be moving on screen). */
  onRound?: () => void;
  /** Something else for the dealer to say, or undefined for the usual line. */
  dealerLine?: (event: DealerEvent) => string | undefined;
}

/** Respect the device's "reduce motion" accessibility setting (or ?motion=off while developing). */
const REDUCE_MOTION: boolean =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
    readDevOptions(window.location.search, import.meta.env.DEV).noMotion) === true;

/** The page's clock in milliseconds (only ever read inside click handlers and timers). */
const clockNow = () => performance.now();
/** Today's date and time in ms (for the hand history; read only after a round ends). */
const wallClock = () => Date.now();

/** How long the "Shuffling" message stays up. */
const SHUFFLE_MESSAGE_MS = 1600;

export function useGame(settings: Settings, mode?: TableMode) {
  const [game, setGame] = useState(() => (mode ? mode.makeGame() : createGame(settings, loadSession())));
  // The chips you bet last hand on each spot, in order (for Rebet).
  const [lastChips, setLastChips] = useState<ChipValue[][]>(() => 
    lastChipsFrom(mode ? { bankroll: 0, totalBoughtIn: 0, lastBet: mode.lastBet ?? 0 } : loadSession()),
  );
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // Normal, fast, or instant (reduce motion). Worked out each render, so the setting applies at once.
  const timing = chooseTiming({ reduceMotion: REDUCE_MOTION, fast: settings.fastAnimations });

  // ----- The dealer's table talk, the blackjack celebration and streaks -----
  const [line, setLine] = useState<{ id: number; text: string } | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  /** The streak before and after the latest round (the new one shows once the cards have settled). */
  const [streaks, setStreaks] = useState({ before: 0, after: 0 });
  /** The hole card is being turned slowly this time. */
  const [slowFlip, setSlowFlip] = useState(false);
  const lineId = useRef(0);
  const momentTimers = useRef<number[]>([]);
  const clearMoments = () => {
    momentTimers.current.forEach((id) => clearTimeout(id));
    momentTimers.current = [];
  };
  useEffect(() => clearMoments, []);
  const later = (ms: number, what: () => void) => void momentTimers.current.push(window.setTimeout(what, ms));
  /** Say something after `delay` ms; it fades a few seconds later. */
  const say = (event: DealerEvent, delay = 0) => {
    if (!settings.dealerTalk) return;
    const text = mode?.dealerLine?.(event) ?? dealerLine(event);
    if (!text) return;
    later(delay, () => {
      const id = ++lineId.current;
      setLine({ id, text });
      later(3800, () => setLine((now) => (now?.id === id ? null : now)));
    });
  };

  // ----- Animation clock -----
  const [schedule, setSchedule] = useState<Schedule>(EMPTY_SCHEDULE);
  const [elapsed, setElapsed] = useState(Infinity); // ms since the last action
  const [bankrollBefore, setBankrollBefore] = useState(game.bankroll);

  // ----- Reshuffle between hands -----
  // Once a round's cards have settled, if the cut card came out the dealer
  // shuffles right away, before you bet, and a short "Shuffling" message shows.
  const [shuffling, setShuffling] = useState(false);
  const shuffleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(shuffleTimer.current), []);
  const afterCardsSettle = () => {
    if (!game.shuffleIfDue()) return;
    setShuffling(true);
    clearTimeout(shuffleTimer.current);
    shuffleTimer.current = setTimeout(() => setShuffling(false), SHUFFLE_MESSAGE_MS);
    say({ kind: 'shuffle' }, 1200);
    redraw();
  };

  // A plain ~60-per-second timer that reads the real clock each tick. (Not
  // requestAnimationFrame: browsers pause that in background tabs, which would
  // leave the game stuck mid-deal. Timers only slow down, and since we read the
  // real time, the game simply catches up.)
  //
  // The game itself never waits for this: each action is settled in the engine
  // at once (bankroll, result, round over). The clock only decides when cards
  // and results appear. Even so, it can't get stuck: a fallback timer ends it
  // shortly after it should have finished, and hiding the page skips to the end.
  const cardClock = useRef<AnimationClock | null>(null);
  useEffect(() => () => cardClock.current?.cancel(), []);
  const startClock = (totalMs: number) => {
    cardClock.current?.cancel();
    const start = clockNow();
    setElapsed(0);
    cardClock.current = runAnimationClock(
      start + totalMs,
      clockNow,
      (t) => setElapsed(t - start),
      () => {
        cardClock.current = null;
        setElapsed(Infinity);
        afterCardsSettle();
      },
    );
  };

  // Deck / penetration changes wait for the next shuffle (never mid-shoe).
  useEffect(() => {
    const next = game.shoe.nextShuffleConfig;
    if (next.numDecks !== settings.numDecks || next.penetration !== settings.penetration) {
      game.shoe.setNextShuffle({ numDecks: settings.numDecks, penetration: settings.penetration });
    }
  }, [game, settings.numDecks, settings.penetration]);

  // Table rules (presets, soft 17, doubling, hole card, surrender…) start with
  // the next shoe, never mid-shoe. The trainer reads game.rules, so it always
  // judges by the rules actually being played.
  const shoeRules = tableRulesOf(settings);
  const shoeRulesKey = JSON.stringify(shoeRules);
  useEffect(() => {
    game.setShoeRules(JSON.parse(shoeRulesKey));
    redraw();
  }, [game, shoeRulesKey]);

  /** Shuffle now and start a new shoe (between hands), so new rules start at once. */
  const newShoe = () => {
    if (!(betting && !busy)) return;
    game.newShoe();
    setShuffling(true);
    clearTimeout(shuffleTimer.current);
    shuffleTimer.current = setTimeout(() => setShuffling(false), SHUFFLE_MESSAGE_MS);
    redraw();
  };

  // Table limits apply between hands straight away, otherwise once the hand is over.
  useEffect(() => {
    const target = game.pendingTableLimits ?? game.rules;
    if (target.minBet !== settings.minBet || target.maxBet !== settings.maxBet) {
      game.setTableLimits({ minBet: settings.minBet, maxBet: settings.maxBet });
      redraw(); // the betting panel needs to show the new limits
    }
  }, [game, settings.minBet, settings.maxBet]);

  // Split-ace rules: like the limits, between hands at once, otherwise once the hand is over.
  // The trainer reads game.rules, so it always judges by the rules you're playing.
  useEffect(() => {
    const target = game.pendingSplitAceRules ?? game.rules;
    if (target.hitSplitAces !== settings.hitSplitAces || target.resplitAces !== settings.resplitAces) {
      game.setSplitAceRules({ hitSplitAces: settings.hitSplitAces, resplitAces: settings.resplitAces });
      redraw();
    }
  }, [game, settings.hitSplitAces, settings.resplitAces]);

  /** True while cards are still moving; buttons and results wait for this. */
  const busy = elapsed < schedule.totalMs;

  /** Has this card's moment arrived (so it should be on the table)? */
  const hasStarted = (id: string) => (schedule.delays[id] ?? -Infinity) <= elapsed;
  /** Has this card mostly landed (so it counts in the total shown)? */
  const hasLanded = (id: string) => (schedule.delays[id] ?? -Infinity) + timing.cardDuration * 0.6 <= elapsed;
  const isMoved = (id: string) => schedule.moved.includes(id);
  /**
   * The hand to highlight. While cards are moving it follows the animation, so
   * it only moves on once the current hand's last card has landed.
   */
  const activeHandId = busy
    ? activeHandAt(schedule, elapsed)
    : game.phase === 'playerTurn'
      ? (game.activeHand?.id ?? null)
      : null;

  const flip = schedule.flipDelay;
  /** The hole card is drawn face down until its flip time. */
  const holeFaceDown = !game.holeCardRevealed || (flip !== null && elapsed < flip);
  /** The dealer's full total is shown once the flip is half done. */
  const flipMs = slowFlip ? SLOW_FLIP_MS : timing.flipDuration;
  const holeCounted = !holeFaceDown && (flip === null || elapsed >= flip + flipMs * (slowFlip ? 0.7 : 0.5));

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

  // A clock that ticks only while some chip is still waiting or moving. It
  // always ends with the clock at (or past) the moment the last chip lands, so
  // "chips moving" can't stay on, and a fallback timer makes sure it ends.
  const chipsDoneAt = Math.max(0, ...placed.map((m) => m.landAt), ...returning.map((m) => m.landAt));
  useEffect(() => {
    if (chipsDoneAt === 0) return;
    const clock = runAnimationClock(chipsDoneAt, clockNow, setNow, () => setNow(Math.max(clockNow(), chipsDoneAt)));
    return clock.cancel;
  }, [chipsDoneAt]);

  // The page is hidden (another tab, the phone's screen locks) or loses focus:
  // skip every animation straight to its end, so nothing is left half-done.
  useEffect(() => {
    const skipToEnd = () => {
      cardClock.current?.finish();
      setPlaced((prev) => (prev.some((m) => m.landAt > 0) ? prev.map((m) => ({ ...m, leaveAt: 0, landAt: 0 })) : prev));
      setReturning([]);
    };
    document.addEventListener('visibilitychange', skipToEnd);
    window.addEventListener('blur', skipToEnd);
    return () => {
      document.removeEventListener('visibilitychange', skipToEnd);
      window.removeEventListener('blur', skipToEnd);
    };
  }, []);

  // ----- Several spots: one betting circle each -----
  const spotCount = settings.spots;
  /**
   * With several spots: the chip you've picked from the tray. Tapping a
   * circle drops one of it there. Until you pick, it's the biggest chip that
   * isn't over the table minimum (e.g. the 10-minimum table starts on 5).
   */
  const [pickedChip, setPickedChip] = useState<ChipValue | null>(null);
  const spotIndexes = Array.from({ length: spotCount }, (_, i) => i);
  // Where every chip is right now, circle by circle.
  const spotPictures = spotIndexes.map((i) =>
    chipPicture(
      placed.filter((m) => m.spot === i),
      returning.filter((m) => m.spot === i),
      now,
    ),
  );
  const chips = {
    /** Each circle's pile and stake. */
    spots: spotPictures.map((p) => ({ onSpot: p.onSpot, staked: p.staked })),
    flying: spotPictures.flatMap((p) => p.flying),
    awayFromStack: sumChips(spotPictures.map((p) => p.awayFromStack)),
    moving: spotPictures.some((p) => p.moving),
  };
  /** Each spot's bet (including chips still on their way): what Deal will bet. */
  const bets = spotIndexes.map((i) => sumChips(placed.filter((m) => m.spot === i).map((m) => m.value)));
  /** All spots together. */
  const bet = sumChips(bets);

  // ----- The chip tray: only chips you can put down right now -----
  // (The tray is only on screen between hands, so it never changes mid-hand.)
  const tray = trayChips(game.bankroll, bets, game.rules);
  /** Too few chips for even the smallest chip or the table minimum: the tray offers Buy in instead. */
  const trayBuyIn = trayNeedsBuyIn(game.bankroll, bets, game.rules);
  // The picked chip, if it's still in the tray; otherwise the biggest one not over the table minimum.
  const selectedChip: ChipValue =
    pickedChip !== null && tray.includes(pickedChip)
      ? pickedChip
      : ([...tray].reverse().find((v) => v <= game.rules.minBet) ?? tray[0] ?? 1);

  // Bets leave the bankroll straight away; winnings only show once the cards finish.
  // While you build a bet, each chip comes off the number as it leaves your stack.
  // Up/Down only moves once a hand settles; until then its bets are "in play".
  const bankrollState = {
    bankroll: game.bankroll,
    bankrollBefore,
    busy,
    awayFromStack: chips.awayFromStack,
    betweenHands: betting,
    bankrollBeforeRound: game.bankrollBeforeRound,
  };
  const displayBankroll = shownBankroll(bankrollState);

  // ----- Trainer: what you did this hand, reviewed once it's over -----
  const decisions = useRef<Decision[]>([]);
  /** For the hand history: the ID of the hand each decision was made on (same order as decisions). */
  const decisionHands = useRef<number[]>([]);
  /** The true count when this round's bet was placed (always tracked, for the history). */
  const roundTrueCount = useRef(0);
  const [history, setHistory] = useState(() => (mode ? [] : loadHistory()));
  /**
   * Your bet (all spots together), the true count when it was placed (null =
   * count off) and the limits then: the table limits times the number of
   * spots, since the trainer judges the total you bet across all spots.
   */
  const handStart = useRef({ bet: 0, trueCount: null as number | null, minBet: 0, maxBet: 0 });
  const [review, setReview] = useState<HandReview | null>(null);
  const [trainerScore, setTrainerScore] = useState(() => loadTrainerScore());

  /** Review the hand that just finished and add it to the session score. */
  const reviewFinishedHand = () => {
    const start = handStart.current;
    const result = reviewHand({
      rules: { ...game.rules, minBet: start.minBet, maxBet: start.maxBet },
      decisions: decisions.current,
      bet: start.bet,
      startTrueCount: start.trueCount,
      ramp: { unit: effectiveUnit(settings.betUnit, start.minBet), maxUnits: settings.betSpread },
    });
    // Only mistakes are shown: a perfect hand gets no panel at all.
    setReview(result.hasMistakes ? result : null);
    const score = addToScore(trainerScore, result);
    setTrainerScore(score);
    saveTrainerScore(score);
  };

  const resetTrainerScore = () => {
    setTrainerScore(EMPTY_SCORE);
    clearTrainerScore();
  };

  // ----- Sounds and vibration, in time with the cards -----
  const soundTimers = useRef<number[]>([]);
  useEffect(() => () => soundTimers.current.forEach((id) => clearTimeout(id)), []);
  const sound = (name: SoundName) => {
    if (settings.soundOn) playSound(name, settings.volume);
  };
  const playCues = (next: Schedule, feeling: RoundFeeling | null) => {
    soundTimers.current.forEach((id) => clearTimeout(id));
    soundTimers.current = [];
    if (settings.soundOn) {
      for (const cue of cuesFor(next, feeling)) {
        soundTimers.current.push(window.setTimeout(() => sound(cue.sound), cue.at));
      }
    }
    const pattern = feeling && settings.haptics ? VIBRATION[feeling] : undefined;
    if (pattern) soundTimers.current.push(window.setTimeout(() => vibrate(pattern), next.totalMs));
  };

  const act = (action: (game: BlackjackGame) => void, event?: DealerEvent | (() => DealerEvent)) => {
    if (busy) return; // ignore clicks while cards are moving
    const before = snapshot(game);
    setBankrollBefore(game.bankroll);
    const wasOver = game.phase === 'roundOver';
    action(game);
    if (game.phase === 'roundOver' && !wasOver) {
      if (mode) {
        mode.onRound?.();
      } else {
        if (settings.trainer) reviewFinishedHand();
        recordHistory();
      }
    }
    save();
    const roundEnded = game.phase === 'roundOver' && !wasOver;
    const outcomes = game.playerHands.map((h) => h.outcome);
    const slow =
      roundEnded &&
      slowReveal({
        normalSpeed: !REDUCE_MOTION && !settings.fastAnimations,
        up: game.dealerUpCard,
        bet: sumChips(game.playerHands.map((h) => h.bet)),
        minBet: game.rules.minBet,
        outcomes,
      });
    setSlowFlip(slow);
    const next = buildSchedule(before, snapshot(game), slow ? { ...timing, flipDuration: SLOW_FLIP_MS } : timing);
    // Table talk and the celebration, in time with the cards.
    clearMoments();
    setLine(null);
    setCelebrating(false);
    if (event) say(typeof event === 'function' ? event() : event, timing.cardDuration);
    if (game.phase === 'insurance') say({ kind: 'insurance' }, next.totalMs);
    if (roundEnded) {
      const feeling = feelingOf(outcomes);
      const streak = nextStreak(streaks.after, game.lastRoundNet);
      setStreaks({ before: streaks.after, after: streak });
      if (feeling) say({ kind: 'result', feeling, dealer: [...game.dealerCards], streak }, next.totalMs);
      if (feeling === 'blackjack' && !REDUCE_MOTION) {
        later(next.totalMs, () => {
          setCelebrating(true);
          later(CELEBRATE_MS, () => setCelebrating(false));
        });
      }
    }
    playCues(next, roundEnded ? feelingOf(game.playerHands.map((h) => h.outcome)) : null);
    setSchedule(next);
    startClock(next.totalMs);
    redraw();
  };

  /** Add the round that just finished to the hand history (last 50, saved). */
  function recordHistory() {
    const entry = historyEntry(game, decisions.current, decisionHands.current, roundTrueCount.current, wallClock());
    setHistory((prev) => {
      const next = addToHistory(prev, entry);
      saveHistory(next);
      return next;
    });
    saveBankrollSeries(addResult(loadBankrollSeries(), game.sessionResult));
  }

  function save(lastSpotChips = lastChips) {
    if (mode) return; // other games keep their own score
    const all = lastSpotChips.flat();
    saveSession({
      bankroll: game.bankroll,
      lastBet: sumChips(all),
      ...(all.length > 0 && { lastBetChips: all, lastSpotChips }),
      totalBoughtIn: game.totalBoughtIn,
    });
  }

  /** True until the player has bought in for this session. */
  const needsBuyIn = game.totalBoughtIn === 0;

  /** Add chips between hands. Returns an error message if it isn't allowed right now. */
  const buyIn = (amount: number): string | null => {
    if (mode || busy || !game.canBuyIn()) return 'You can only buy in between hands.';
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

  /** Is there room for this chip on this circle? (The table maximum, and your bankroll after the other circles.) */
  const canAdd = (value: ChipValue, spot: number, soFar: readonly ChipMove[] = placed) => {
    const onSpot = sumChips(soFar.filter((m) => m.spot === spot).map((m) => m.value));
    const elsewhere = sumChips(soFar.filter((m) => m.spot !== spot).map((m) => m.value));
    return canAddChip(onSpot, value, game.bankroll - elsewhere, game.rules);
  };

  /** Send one chip from your stack to a circle (spot 0 with a single spot). */
  const addChip = (value: ChipValue, spot = 0) => {
    if (!betting || busy || spot >= spotCount) return;
    const t = clockNow();
    if (canAdd(value, spot, placed)) sound('chip');
    setPlaced((prev) => {
      if (!canAdd(value, spot, prev)) return prev;
      const moves = queueChips([value], t, prev, timing, nextChipId.current, spot);
      nextChipId.current += moves.length;
      return [...prev, ...moves];
    });
    setBetStarted(true);
    setNow(t);
  };

  /** Put last hand's exact chips back on every spot, in the same order. */
  const placeLastBet = () => {
    if (!betting || busy || bet > 0) return;
    const plan = sameBet;
    if (!plan) return;
    const t = clockNow();
    setPlaced((prev) => {
      if (prev.length > 0) return prev;
      const values = plan.flat();
      const spots = plan.flatMap((chips, spot) => chips.map(() => spot));
      const moves = queueChips(values, t, prev, timing, nextChipId.current, spots);
      nextChipId.current += moves.length;
      return moves;
    });
    setBetStarted(true);
    setNow(t);
  };

  /** Several spots: tapping a circle drops the picked chip there. */
  const betOnSpot = (spot: number) => addChip(selectedChip, spot);

  /** Last hand's chips again, or null if that isn't possible now. */
  const sameBet = rebetPlan(lastChips, 1, spotCount, game.bankroll, game.rules);
  const canDealAgain =
    betting && !busy && bet === 0 && !chips.moving && sameBet !== null && game.betsError(sameBet.map(sumChips)) === null;

  /** One press after a hand: the same bet, dealt straight away. */
  const dealAgain = () => {
    if (canDealAgain && sameBet) startHand(sameBet);
  };

  /** Change bet: clear last hand away and start from the same chips, if you still can. */
  const changeBet = () => {
    if (!betting || busy) return;
    setBetStarted(true);
    placeLastBet();
  };

  /** Twice the chips in every circle, or null if it's over the maximum or your bankroll. */
  const chipsOnSpots = spotIndexes.map((i) => placed.filter((m) => m.spot === i).map((m) => m.value));
  const canDoubleBet =
    betting && !busy && bet > 0 && !chips.moving && rebetPlan(chipsOnSpots, 2, spotCount, game.bankroll, game.rules) !== null;
  const doubleBet = () => {
    if (!canDoubleBet) return;
    const t = clockNow();
    const more = placed.map((m) => m.value);
    const moves = queueChips(more, t, placed, timing, nextChipId.current, placed.map((m) => m.spot));
    nextChipId.current += moves.length;
    sound('chip');
    setPlaced([...placed, ...moves]);
    setNow(t);
  };

  /** Clear / New bet: the chips go back to your stack. */
  const clearBet = () => {
    if (chips.moving || placed.length === 0) return;
    setDealQueued(false);
    const t = clockNow();
    const back = returnChips(placed, t, timing, nextChipId.current);
    nextChipId.current += back.length;
    setReturning(back);
    setPlaced([]);
    setNow(t);
  };

  /** Deal was pressed while chips were still flying: it deals as soon as they land. */
  const [dealQueued, setDealQueued] = useState(false);

  const deal = () => {
    const press = dealPress({ betReady: bet > 0 && game.betsError(bets) === null, chipsMoving: chips.moving, busy });
    if (press === 'wait') return setDealQueued(true); // never dropped: see the effect below
    setDealQueued(false);
    if (press === 'not-ready') return;
    startHand(chipsOnSpots);
  };

  /** Deal a hand with these chips on each spot. */
  function startHand(betChips: ChipValue[][]) {
    const bets = betChips.map(sumChips);
    const bet = sumChips(bets);
    // Normally the shoe was already shuffled when the last round ended; this is just a safety net.
    game.shuffleIfDue();
    // For the trainer: the total bet and the true count it was placed at (saved now, before the deal).
    handStart.current = {
      bet,
      trueCount: settings.showCount ? game.trueCount : null,
      // Judged on the circles dealt in: the limits times how many there are.
      minBet: game.rules.minBet * Math.max(1, bets.filter((b) => b > 0).length),
      maxBet: game.rules.maxBet * Math.max(1, bets.filter((b) => b > 0).length),
    };
    decisions.current = [];
    decisionHands.current = [];
    roundTrueCount.current = game.trueCount;
    setReview(null);
    mode?.onMove?.({ bet });
    act((g) => g.startRound(bets), { kind: 'deal', bet, minBet: game.rules.minBet * Math.max(1, bets.filter((b) => b > 0).length), streak: streaks.after });
    setLastChips(betChips);
    save(betChips); // (act saved before the new chip list was set)
    // The chips now belong to the hand on the table.
    setPlaced([]);
    setReturning([]);
    setBetStarted(false);
  }

  // A waiting Deal goes ahead the moment the chips have landed.
  useEffect(() => {
    if (!dealQueued || chips.moving || busy) return;
    const go = setTimeout(deal, 0);
    return () => clearTimeout(go);
  });

  /** End this session: clear the bankroll, fresh shoe, and ask for a new buy-in. */
  const newSession = () => {
    cardClock.current?.cancel();
    cardClock.current = null;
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
    setReview(null);
    resetTrainerScore();
    clearMoments();
    setLine(null);
    setCelebrating(false);
    setStreaks({ before: 0, after: 0 });
    setHistory([]);
    clearHistory();
    clearBankrollSeries();
  };

  // ----- Short of chips to double or split: the popup -----
  const [shortOf, setShortOf] = useState<'double' | 'split' | null>(null);

  /**
   * Hit, stand, double, split or answer insurance, noting the decision for the
   * trainer first. Double or split without enough chips opens the popup
   * instead; it calls back here with how you chose to pay (`funding`).
   */
  const play = (action: Action, funding?: MidHandFunding) => {
    if (busy) return;
    if (!game.dealerUpCard) return;
    // The game always tracks the count, so count plays are judged even with the count panel hidden.
    // The count is saved with the decision (running count, decks left, true count),
    // so the review judges it against the count at this moment, never a later one.
    if (action === 'insurance' || action === 'no-insurance') {
      if (game.phase !== 'insurance') return;
      decisions.current.push(decisionFor(game, action));
      decisionHands.current.push(game.insuranceHand!.id);
      mode?.onMove?.({ play: action });
      act((g) => g.resolveInsurance(action === 'insurance'));
      return;
    }
    const hand = game.activeHand;
    if (!hand) return;
    if (action === 'double' || action === 'split') {
      const allowed = action === 'double' ? game.doubleAllowedByRules() : game.splitAllowedByRules();
      if (!allowed) return;
      if (!funding && game.shortfall > 0) {
        setShortOf(action); // ask how to pay for it
        return;
      }
    }
    if (action === 'surrender' && !game.canSurrender()) return;
    decisions.current.push(decisionFor(game, action));
    decisionHands.current.push(hand.id);
    setShortOf(null);
    mode?.onMove?.({ play: action, ...(funding?.forLess && { forLess: true }) });
    const said: DealerEvent | (() => DealerEvent) =
      action === 'hit'
        ? () => ({ kind: 'hit', cards: [...hand.cards] })
        : action === 'split'
          ? { kind: 'split', card: hand.cards[0] }
          : { kind: action };
    act((g) => {
      if (action === 'hit') g.hit();
      else if (action === 'stand') g.stand();
      else if (action === 'double') g.double(funding);
      else if (action === 'surrender') g.surrender();
      else g.split(funding);
    }, said);
  };

  /** From the popup: buy in this many chips, then double or split. */
  const buyInAndPlay = (amount: number): string | null => {
    if (!shortOf || mode) return null;
    if (game.bankroll + amount < game.activeHand!.bet) return `You need at least ${Math.ceil(game.shortfall)} more.`;
    play(shortOf, { buyIn: amount });
    return null;
  };

  /** Why Deal isn't ready yet (a bet outside the limits, or more than your bankroll), or null. Empty circles just sit out. */
  const betProblem = bet === 0 ? null : game.betsError(bets);

  // New bet / Rebet, or the circles: between hands there's always a way to bet.
  const view = betweenHandsView({
    betting,
    busy,
    betStarted,
    handsOnTable: game.playerHands.length > 0,
    bet,
    lastChips,
  });

  return {
    game,
    timing,
    act,
    /** All spots together. */
    bet,
    /** Each spot's bet. */
    bets,
    spotCount,
    /** Several spots: the chip picked in the tray, and picking another. */
    selectedChip,
    /** Pick a chip (several spots). Picking one also starts your next bet, so the circles show. */
    pickChip: (value: ChipValue) => {
      setPickedChip(value);
      if (betting && !busy) setBetStarted(true);
    },
    betOnSpot,
    /** Can the picked chip go on this circle right now? */
    canBetOnSpot: (spot: number) => betting && !busy && canAdd(selectedChip, spot),
    betProblem,
    /** At least one circle has a bet within the limits. (Pressed while chips fly, Deal waits for them.) */
    readyToDeal: bet > 0 && betProblem === null,
    /** Deal was pressed and is waiting for the chips to land. */
    dealQueued,
    /** The chips in the tray: only ones you can put down right now. */
    trayChips: tray,
    /** Show Buy in in the tray instead of chips. */
    trayBuyIn,
    betting,
    busy,
    addChip,
    clearBet,
    /** One press: the same bet again, dealt at once. */
    dealAgain,
    canDealAgain,
    changeBet,
    doubleBet,
    canDoubleBet,
    /** What "Deal again" would bet now, all spots together (0 = no last bet). */
    lastBet: sumChips((rebetPlan(lastChips, 1, spotCount, Infinity, { maxBet: Infinity }) ?? []).flat()),
    /** Between hands, before you've started your next bet: show New bet / Rebet. */
    showRebetMenu: view.showRebetMenu,
    /** Where every chip is right now: in the circle, or in the air. */
    chips,
    /** Show the betting circle (rather than last hand's cards). */
    showSpot: view.showSpot,
    deal,
    play,
    /** Start a new shoe now (between hands), so changed rules start at once. */
    newShoe,
    /** Double or split you couldn't cover: the popup is open for this play (or null). */
    shortOf,
    shortfall: game.shortfall,
    buyInAndPlay,
    doubleForLess: () => play('double', { forLess: true }),
    cancelShort: () => setShortOf(null),
    /** The dealer is shuffling a fresh shoe (shown briefly between hands). */
    shuffling,
    /** The trainer's review of the last hand: shown after it, until you start your next bet. */
    review: settings.trainer && betting && !busy && !betStarted ? review : null,
    dismissReview: () => setReview(null),
    trainerScore,
    resetTrainerScore,
    /** The last 50 rounds, newest first. */
    history,
    buyIn,
    needsBuyIn,
    newSession,
    hasStarted,
    hasLanded,
    isMoved,
    activeHandId,
    holeFaceDown,
    holeCounted,
    /** How long the hole card takes to turn this time. */
    flipMs,
    slowFlip,
    /** What the dealer is saying (or null). */
    dealerSays: line,
    /** You were just dealt a winning blackjack. */
    celebrating,
    /** Wins (+) or losses (−) in a row, counting the latest round once its cards have settled. */
    streak: busy ? streaks.before : streaks.after,
    redraw,
    displayBankroll,
    /** Up (+) or down (-) for the session: the settled bankroll minus everything bought in. */
    upDown: upOrDown(bankrollState, game.totalBoughtIn),
    /** Chips bet but not yet won or lost (Up/Down = bankroll shown + in play - bought in). */
    inPlay: inPlay(bankrollState),
  };
}

/**
 * Last bet's chips from the save, per spot: the exact lists if we have them,
 * otherwise one spot rebuilt from the chip list or the amount.
 */
function lastChipsFrom(saved: SavedSession | null): ChipValue[][] {
  if (!saved || saved.lastBet <= 0) return [];
  if (saved.lastSpotChips) return saved.lastSpotChips;
  if (saved.lastBetChips) return [saved.lastBetChips];
  const { chips, remainder } = chipBreakdown(saved.lastBet);
  return remainder === 0 ? [chips] : [];
}
