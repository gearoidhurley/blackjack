// Grades one decision: Good, OK, Mistake or Blunder, with the reason and a
// rough cost. It sees a PlayerView, so it can't know anyone's hidden cards, and
// it never sees how the hand ended.
//
// Before the flop the charts decide where they cover the spot. Everything else
// is an estimate: equity against an assumed range, pot odds and simple fold equity.
import { handClass, topShare } from '../bots/handStrength';
import type { LeakId } from '../content/leaks';
import { CHARTS, fineActions, shareOfHands, type Chart } from '../content/ranges';
import { requiredEquity } from '../engine/equity';
import type { Action } from '../engine/hand';
import { legalRaise, potShareBet, type PlayerView } from '../engine/view';
import { estimate, type Estimate } from './estimate';
import { gradePreflop } from './preflop';
import { habitsOf, type Types } from './playerTypes';
import { assumedRange, type AssumedRange } from './range';

/** Raise the number whenever grading changes, so saved grades are worked out again. */
export const COACH_VERSION = 2;

export type Verdict = 'good' | 'ok' | 'mistake' | 'blunder';
export type Move = Action['type'];

export interface Grade {
  verdict: Verdict;
  /** Moves the coach has no quarrel with, best first. */
  fine: Move[];
  /** Rough cost in big blinds, or 0 when the move is fine. */
  cost: number;
  leak: LeakId | null;
  reason: string;
  basis: 'chart' | 'estimate';
  ranges: AssumedRange[];
}

export function gradeDecision(view: PlayerView, action: Action, types: Types): Grade {
  return view.street === 'preflop' ? preflop(view, action, types) : postflop(view, action, types);
}

/** What the coach would do, for a hint before acting. */
export function advise(view: PlayerView, types: Types): Grade & { action: Action } {
  const passive: Action = { type: view.legal.check ? 'check' : 'fold' };
  const move = gradeDecision(view, passive, types).fine[0];
  const action: Action = move === 'raise' ? legalRaise(view.legal, usualRaise(view))! : { type: move };
  return { ...gradeDecision(view, action, types), action };
}

const percent = (share: number) => `${Math.round(share * 100)}%`;
const inBlinds = (view: PlayerView, chips: number) => {
  const amount = chips / view.bigBlind;
  return `${amount >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10}bb`;
};

/** An ordinary raise size for the spot. */
function usualRaise(view: PlayerView): number {
  if (view.street !== 'preflop') return potShareBet(view, view.currentBet ? 0.75 : 2 / 3);
  const { raises, callers, chart } = preflopSpot(view);
  if (raises === 0) return ((chart?.raiseTo ?? 3) + callers) * view.bigBlind;
  if (raises === 1) return ((chart ? chart.raiseTo / chart.villainRaise! : 3.5) + callers) * view.currentBet;
  return 2.3 * view.currentBet;
}

// ---- Before the flop ----

function preflopSpot(view: PlayerView) {
  const raiseLog = view.log.filter((entry) => entry.action.type === 'raise');
  const callers = view.log.filter((entry) => entry.action.type === 'call').length;
  const raises = raiseLog.length;
  const hero = view.players[view.seat].position!;
  const villain = raises ? view.players[raiseLog[0].seat].position : null;
  const chart = raises < 2 ? CHARTS.find((c) => c.hero === hero && c.villain === villain) : undefined;
  return { raises, callers, hero, villain, chart };
}

function preflop(view: PlayerView, action: Action, types: Types): Grade {
  const { raises, callers, chart } = preflopSpot(view);
  const size = view.currentBet / view.bigBlind;
  const raiser = view.log.find((entry) => entry.action.type === 'raise')?.seat ?? -1;
  let grade: Grade;
  if (view.legal.check) grade = bigBlindOption(view, action);
  else if (raises === 0 && chart) grade = opening(view, action, chart, callers);
  // A chart for a 2.5bb raise by a solid player says little about a much bigger one, or a wild raiser.
  else if (raises === 1 && callers === 0 && chart && size <= 1.6 * chart.villainRaise! && habitsOf(types, raiser).chartsFit)
    grade = facingRaise(view, action, chart, types);
  else grade = preflopEstimate(view, action, types);
  return action.type === 'raise' && raises < 2 ? checkSize(view, action.to, grade) : grade;
}

/**
 * Charts say what to do but not what a mistake costs. This is a rough guess from
 * how far the hand is from the border: near nothing at the border, more for
 * folding a premium hand or playing a hopeless one.
 */
function chartCost(top: number, border: number, folded: boolean): number {
  if (folded) return 0.15 + 2.5 * Math.max(0, (border - top) / border) ** 3;
  return 0.15 + 0.85 * Math.max(0, (top - border) / (1 - border));
}
const chartVerdict = (cost: number): Verdict => (cost < 0.25 ? 'ok' : cost < 1.8 ? 'mistake' : 'blunder');

const good = (fine: Move[], reason: string, basis: Grade['basis'], ranges: AssumedRange[] = []): Grade => ({
  verdict: 'good',
  fine,
  cost: 0,
  leak: null,
  reason,
  basis,
  ranges,
});
const bad = (
  cost: number,
  leak: LeakId,
  rest: Omit<Grade, 'verdict' | 'cost' | 'leak'>,
  verdict = chartVerdict(cost),
): Grade => ({
  ...rest,
  cost,
  leak,
  verdict,
});

function opening(view: PlayerView, action: Action, chart: Chart, limpers: number): Grade {
  const hand = handClass(view.hole);
  const fine = fineActions(chart, hand) as Move[];
  const top = topShare(view.hole);
  const width = shareOfHands(chart, 'raise');
  const chartSays = gradePreflop(chart, hand, 'fold').reason;
  const reason = limpers
    ? `Someone has called already, which the charts don’t cover. As a guide: ${lowerFirst(chartSays)}`
    : chartSays;
  const rest = { fine, reason, basis: limpers ? ('estimate' as const) : ('chart' as const), ranges: [] };
  if (fine.includes(action.type)) return good(fine, reason, rest.basis);
  if (action.type === 'fold') return bad(chartCost(top, width, true), 'open-tight', rest);
  if (action.type === 'raise') return bad(chartCost(top, width, false), 'open-loose', rest);

  // Just calling. After other callers it is a reasonable choice with a hand near the border.
  if (limpers && top < width + 0.2)
    return good([...fine, 'call'], `${reason} Calling cheaply behind them is fine too.`, 'estimate');
  const text = `${reason} Just calling can’t win the blinds at once, so the charts never do it.`;
  if (fine.includes('raise')) return bad(0.2, 'open-tight', { ...rest, reason: text });
  return bad(chartCost(top, width, false) * 0.7, 'open-loose', { ...rest, reason: text });
}

function facingRaise(view: PlayerView, action: Action, chart: Chart, types: Types): Grade {
  const hand = handClass(view.hole);
  const top = topShare(view.hole);
  const fine = fineActions(chart, hand) as Move[];
  const { reason } = gradePreflop(chart, hand, 'fold');
  const raiser = view.log.find((entry) => entry.action.type === 'raise')!.seat;
  const rest = { fine, reason, basis: 'chart' as const, ranges: [assumedRange(view, raiser, types)] };
  if (fine.includes(action.type)) return good(fine, reason, 'chart', rest.ranges);
  const width = shareOfHands(chart, 'raise') + shareOfHands(chart, 'call');
  // More is at stake than when opening.
  const stakes = Math.max(1, view.legal.call / view.bigBlind / 2);
  if (action.type === 'fold') return bad(chartCost(top, width, true) * stakes, 'facing-tight', rest);
  if (fine.includes('call') || fine.includes('raise')) {
    // Worth playing, but played the other way: a small matter.
    const text =
      action.type === 'call' && !chart.canCall
        ? `${reason} That chart never calls from your seat, though some good players do.`
        : reason;
    return bad(0.2, action.type === 'call' ? 'facing-tight' : 'facing-loose', { ...rest, reason: text });
  }
  const cost = chartCost(top, width, false) * stakes;
  if (action.type === 'call') {
    // The chart folds, but if the price looks right by the estimate too, it isn't worth calling a mistake.
    const needed = requiredEquity({ toCall: view.legal.call, pot: view.pot });
    const { equity, playsOn } = estimate(view, types);
    if (equity * playsOn[0] >= needed) return bad(Math.min(cost, 0.2), 'facing-loose', rest);
  }
  return bad(cost, 'facing-loose', rest);
}

function bigBlindOption(view: PlayerView, action: Action): Grade {
  const top = topShare(view.hole);
  const hand = handClass(view.hole);
  const place = `${hand} is in the top ${percent(Math.max(0.01, top))} of starting hands`;
  if (top <= 0.12) {
    const rest = {
      fine: ['raise'] as Move[],
      reason: `${place}, so raise the callers while you are likely ahead.`,
      basis: 'estimate' as const,
      ranges: [],
    };
    return action.type === 'raise' ? good(rest.fine, rest.reason, 'estimate') : bad(top < 0.05 ? 0.5 : 0.2, 'open-tight', rest);
  }
  const fine: Move[] = top <= 0.25 ? ['check', 'raise'] : ['check'];
  const reason = `${place}. Checking costs nothing${fine.length > 1 ? ', and raising is close.' : ', and you would raise into players who already like their hands.'}`;
  if (fine.includes(action.type)) return good(fine, reason, 'estimate');
  return bad(chartCost(top, 0.25, false), 'open-loose', { fine, reason, basis: 'estimate', ranges: [] });
}

/** Hands the charts don't cover: callers in between, a 3-bet or more, or a very big raise. */
function preflopEstimate(view: PlayerView, action: Action, types: Types): Grade {
  const spot = estimate(view, types);
  const call = view.legal.call;
  const needed = requiredEquity({ toCall: call, pot: view.pot });
  const allIn = isLastBet(view);
  // Weak hands win less than their raw equity, because they often fold later. How
  // much less is uncertain, so between the two numbers calling and folding are both fine.
  const cautious = allIn ? spot.equity : spot.equity * spot.playsOn[0];
  const finalPot = view.pot + call;
  const callFine = spot.equity * (allIn ? 1 : spot.playsOn[1]) >= needed - (allIn ? 0.02 : 0.06);
  const foldFine = cautious <= needed + 0.02;
  const raised = view.legal.raise && spot.raise(legalAmount(view, usualRaise(view)));
  const callValue = cautious * finalPot - call;
  const raiseFine = raised !== null && (raised.called >= 0.45 || raised.value > Math.max(0, callValue));

  const fine: Move[] = [];
  if (raiseFine) fine.push('raise');
  if (callFine) fine.push('call');
  if (foldFine && !(raiseFine && raised.called >= 0.5)) fine.push('fold');
  if (fine.length === 0) fine.push('fold');
  if (!raiseFine && callFine && foldFine && cautious < needed) fine.reverse();

  const reason =
    `The charts don’t cover this spot, so this is an estimate. Calling needs ${percent(needed)}, and you have about ` +
    `${percent(spot.equity)} against ${handsOf(spot, types)}${allIn ? '' : ', a bit less in practice because there is more betting to come'}.` +
    (raiseFine
      ? ` A raise to ${inBlinds(view, legalAmount(view, usualRaise(view)))} wins at once about ${percent(raised.folds)} of the time, and you have about ${percent(raised.called)} when it is called.`
      : '');
  const rest = { fine, reason, basis: 'estimate' as const, ranges: spot.ranges };
  if (fine.includes(action.type)) return good(fine, reason, 'estimate', spot.ranges);

  const toBlinds = (chips: number) => Math.max(0.15, chips / view.bigBlind);
  if (action.type === 'fold') {
    const cost = toBlinds(cautious * finalPot - call);
    return bad(cost, 'facing-tight', rest, estimateVerdict(cost, cost * view.bigBlind, finalPot));
  }
  if (action.type === 'call') {
    const cost = toBlinds(call - cautious * finalPot);
    return bad(cost, 'facing-loose', rest, estimateVerdict(cost, cost * view.bigBlind, finalPot));
  }
  if (action.type === 'raise') {
    const { called, value } = spot.raise(action.to);
    const cost = toBlinds(Math.max(0, callValue) - value);
    const text = `${reason} If a raise is called you have only about ${percent(called)}.`;
    return bad(
      cost,
      'facing-loose',
      { ...rest, reason: text },
      callFine && cost < 1 ? 'ok' : estimateVerdict(cost, cost * view.bigBlind, finalPot),
    );
  }
  return good(fine, reason, 'estimate', spot.ranges);
}

/** A fine hand raised to a silly size. Bets after the flop are judged by what they are worth instead. */
function checkSize(view: PlayerView, to: number, grade: Grade): Grade {
  const usual = legalAmount(view, usualRaise(view));
  if (to <= 2 * usual) return grade;
  const over = (to - usual) / view.bigBlind;
  const cost = Math.min(1.5, 0.15 + 0.03 * over);
  if (grade.cost >= cost) return grade;
  const reason = `${grade.reason} The size is the problem: about ${inBlinds(view, usual)} does the job, and ${inBlinds(view, to)} mostly gets called by hands that beat you.`;
  return bad(cost, 'preflop-size', { ...grade, reason });
}

// ---- After the flop ----

/** How far apart two actions must be before the coach takes a side, as a share of the pot. */
const CLOSE_CALL = { flop: 0.06, turn: 0.05, river: 0.035 };
const CLOSE_BET = { flop: 0.12, turn: 0.1, river: 0.07 };
/** Sizes the coach won't quibble about, as a share of the pot. Its estimates are too rough to tell them apart. */
const NORMAL_SIZES = [0.24, 1.3];

function postflop(view: PlayerView, action: Action, types: Types): Grade {
  const spot = estimate(view, types);
  const { legal, pot } = view;
  const street = view.street as 'flop' | 'turn' | 'river';
  const river = street === 'river';
  const facing = legal.call > 0;
  const base = pot + legal.call;

  const values = new Map<Move, number>();
  // Weak hands rarely get to a free showdown, so checking them is worth less than their equity.
  const checkShare = !river && spot.equity < 0.4 ? spot.equity * 0.8 : spot.equity;
  if (facing) {
    values.set('fold', 0);
    values.set('call', spot.equity * base - legal.call);
  } else values.set('check', checkShare * pot);

  const usualTo = legal.raise ? legalAmount(view, usualRaise(view)) : 0;
  const usual = legal.raise ? spot.raise(usualTo) : null;
  if (usual) values.set('raise', usual.value);
  const best = Math.max(...values.values());

  // What your own move is worth. A normal bet size is treated like the usual one.
  let own = values.get(action.type) ?? 0;
  let oddSize = false;
  let sized = usual;
  if (action.type === 'raise') {
    sized = spot.raise(action.to);
    const share = (action.to - view.currentBet) / base;
    oddSize = share < NORMAL_SIZES[0] || share > NORMAL_SIZES[1];
    own = oddSize ? sized.value : Math.max(sized.value, usual!.value);
  }

  const bettor = view.log.findLast((entry) => entry.action.type === 'raise')?.seat;
  const justCall = facing && bettor !== undefined && habitsOf(types, bettor).justCall;
  const { players, log, seat } = view;
  const opponents = players.flatMap((p, i) => (i !== seat && (p.status === 'active' || p.status === 'all-in') ? [i] : []));
  const acted = new Set(log.filter((entry) => entry.street === street).map((entry) => entry.seat));
  /** Players who still get to bet if you check. */
  const behind = opponents.filter((i) => players[i].status === 'active' && !acted.has(i)).map((i) => habitsOf(types, i));
  // Checking gives up nothing certain with a weak hand, and may earn a bet with a strong one.
  const checkFine = spot.equity < 0.4 || behind.some((habits) => habits.betsForYou !== 'rarely');
  const foldFine = bettor !== undefined && habitsOf(types, bettor).onlyBetsStrong && spot.equity < 0.75;
  /** Bluffs often work against careful players who have all checked, and against nits even before that. */
  const mayFold = opponents.every((i) => habitsOf(types, i).callsBets <= (behind.length === 0 ? 1.1 : 0.9));
  const closeness = (move: Move, value: number): number => {
    const top = [...values].find(([, v]) => v === best)![0];
    const betting = move === 'raise' || top === 'raise';
    let margin = (betting ? CLOSE_BET[street] : CLOSE_CALL[street]) * base;
    // The least certain claims need more evidence: that a call should be a raise, or that a fold was too cautious.
    if (move === 'call' && top === 'raise') margin *= justCall ? Infinity : 1.5;
    if (move === 'fold') margin *= foldFine ? Infinity : 2;
    if (move === 'check' && checkFine) margin = Infinity;
    if (move === 'raise' && !facing && mayFold) margin *= 2;
    let loss = best - value;
    // A strong hand can still win those chips on later streets.
    if (!river && top === 'raise' && (move === 'check' || move === 'call')) loss /= 2;
    return Math.max(0, loss - margin) === 0 ? 0 : loss;
  };
  const fine = [...values]
    .filter(([move, value]) => closeness(move, value) === 0)
    .sort((a, b) => b[1] - a[1])
    .map(([move]) => move);

  const prefer = (move: Move) => fine.includes(move) && fine.unshift(...fine.splice(fine.indexOf(move), 1));
  const eager = behind.some((habits) => habits.betsForYou === 'often');
  if (eager) prefer('check');
  if (justCall) prefer('call');
  if (foldFine && spot.equity < 0.6) prefer('fold');
  const loss = closeness(action.type, own);
  const why =
    foldFine && fine[0] === 'fold' && values.get('call')! > 0
      ? 'But this type of player rarely bets without a strong hand, so folding is fine.'
      : eager && fine[0] === 'check' && spot.equity >= 0.4
        ? 'A maniac often bets when you check, so checking can win more than betting.'
        : '';
  const reason = explain(view, action, spot, types, { fine, usual, usualTo, sized, oddSize: oddSize && loss > 0, why });
  if (loss === 0) return good(fine, reason, 'estimate', spot.ranges);

  const cost = loss / view.bigBlind;
  let verdict = estimateVerdict(cost, loss, base);
  const best0 = fine[0];
  // Slow-playing gives something up, but it is never a disaster.
  if (best0 === 'raise' && action.type === 'call' && !river) verdict = 'ok';
  else if (best0 === 'raise' && action.type !== 'fold' && verdict === 'blunder') verdict = 'mistake';
  const leak: LeakId =
    action.type === 'fold'
      ? 'fold-tight'
      : action.type === 'raise'
        ? 'bad-bet'
        : best0 === 'raise'
          ? 'missed-value'
          : 'call-loose';
  return { verdict, fine, cost, leak, reason, basis: 'estimate', ranges: spot.ranges };
}

function estimateVerdict(cost: number, loss: number, pot: number): Verdict {
  if (cost < 0.5 || (cost < 3 && loss < 0.1 * pot)) return 'ok';
  return cost >= 5 && loss >= 0.25 * pot ? 'blunder' : 'mistake';
}

const legalAmount = (view: PlayerView, to: number) => (legalRaise(view.legal, to) as { to: number }).to;

/** Whether nothing more can be bet after a call. */
function isLastBet(view: PlayerView): boolean {
  return view.legal.call >= view.players[view.seat].stack || view.legal.raise === null;
}

function explain(
  view: PlayerView,
  action: Action,
  spot: Estimate,
  types: Types,
  more: {
    fine: Move[];
    usual: ReturnType<Estimate['raise']> | null;
    usualTo: number;
    sized: ReturnType<Estimate['raise']> | null;
    oddSize: boolean;
    why: string;
  },
): string {
  const { legal, pot, street } = view;
  const { fine, usual, usualTo, sized, oddSize, why } = more;
  const parts: string[] = [];
  const have = `you have about ${percent(spot.equity)}`;
  const against = handsOf(spot, types);
  if (legal.call > 0) {
    const needed = requiredEquity({ toCall: legal.call, pot });
    parts.push(
      `Calling ${inBlinds(view, legal.call)} to win ${inBlinds(view, pot)} needs ${percent(needed)}, and ${have} against ${against}.`,
    );
  } else parts.push(`${have[0].toUpperCase()}${have.slice(1)} against ${against}.`);

  const word = view.currentBet > 0 ? 'raise' : 'bet';
  const bet = action.type === 'raise' ? sized : usual;
  const to = action.type === 'raise' ? action.to : usualTo;
  if (bet && (action.type === 'raise' || fine[0] === 'raise')) {
    const amount = `${word === 'bet' ? 'A bet of' : 'A raise to'} ${inBlinds(view, to)}`;
    const folds = bet.folds >= 0.005 ? `wins at once about ${percent(bet.folds)} of the time` : 'almost never wins at once';
    parts.push(`${amount} ${folds}, and you have about ${percent(bet.called)} when it is called.`);
    if (oddSize) parts.push(`About ${inBlinds(view, usualTo)} is a more usual size.`);
  }
  if (
    action.type === 'call' &&
    spot.equity < requiredEquity({ toCall: legal.call, pot }) &&
    fine.includes('call') &&
    street !== 'river'
  )
    parts.push('That is close enough to call, since you can win more later if you improve.');
  if (why) parts.push(why);
  return parts.join(' ');
}

const handsOf = ({ ranges }: Estimate, types: Types) =>
  ranges.length === 1
    ? habitsOf(types, ranges[0].seat).hands
    : ranges.length === 2
      ? 'both opponents’ likely hands'
      : `the likely hands of all ${ranges.length} opponents`;

const lowerFirst = (text: string) => text[0].toLowerCase() + text.slice(1);
