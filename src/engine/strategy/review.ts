// The post-hand review: every decision you made, checked against the correct
// play at that moment (basic strategy for these rules, changed by the
// Illustrious 18 at the true count when you made it), plus your bet size.
// Only mistakes are reported. Plain logic and plain text, no screen code.
import type { Card } from '../cards';
import {
  basicPlay,
  strategyValue,
  totalOf,
  type CardValue,
  type Play,
  type StrategyRules,
} from './basicStrategy';
import { checkBet, type BetCheck, type RampSettings } from './betRamp';
import { findDeviation, type Deviation, type InsurancePlay } from './deviations';

export type Action = Play | InsurancePlay;

/** One decision, recorded just before it was made. */
export interface Decision {
  /** Your hand before the decision (for insurance: your first two cards). */
  cards: readonly Card[];
  dealerUp: Card;
  action: Action;
  /** What the table allowed at that moment. */
  canDouble: boolean;
  canSplit: boolean;
  /** Surrender was open (first two cards, table allows it). Missing = no. */
  canSurrender?: boolean;
  /**
   * True count at that moment, saved when you made the decision (the game
   * always tracks it), or null if unknown. The review judges against this
   * saved value, never the count later on (e.g. after a reshuffle).
   */
  trueCount: number | null;
  /** The running count and decks left behind that true count, when known (for the explanation). */
  runningCount?: number;
  decksRemaining?: number;
}

/** One mistake in the review. */
export interface ReviewLine {
  text: string;
  /** Short label for the session's "most common mistakes" list. */
  mistake: string;
  /** The count changed the right play here (or you used a count play too early). */
  countBased: boolean;
}

export interface BetReview {
  /** False when the count was off, so the bet can't be judged. */
  judged: boolean;
  text: string;
  check?: BetCheck;
}

export interface HandReview {
  /** Wrong plays, in the order you made them. */
  mistakes: ReviewLine[];
  decisions: number;
  correctDecisions: number;
  bet: BetReview;
  /** Anything to show? (A wrong play, or an under- or over-bet.) A perfect hand shows nothing. */
  hasMistakes: boolean;
}

const PLAY_NAME: Record<Action, string> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
  surrender: 'Surrender',
  insurance: 'Take insurance',
  'no-insurance': 'No insurance',
};

const upName = (up: CardValue) => (up === 1 ? 'ace' : String(up));
const pairName = (v: CardValue) => (v === 1 ? 'aces' : `${v}s`);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const tcText = (tc: number) => signed(Math.round(tc * 10) / 10);

/** "+4", or "+4 (running count +8, 2.0 decks left)" when the running count was saved too. */
function countText(d: Decision): string {
  const tc = tcText(d.trueCount ?? 0);
  if (d.runningCount === undefined || d.decksRemaining === undefined) return tc;
  return `${tc} (running count ${signed(d.runningCount)}, ${d.decksRemaining.toFixed(1)} decks left)`;
}

interface Situation {
  values: CardValue[];
  up: CardValue;
  total: number;
  soft: boolean;
  pairValue: CardValue | null;
}

function situationOf(d: Decision): Situation {
  const values = d.cards.map((c) => strategyValue(c.rank));
  const { total, soft } = totalOf(values);
  const pairValue = values.length === 2 && values[0] === values[1] ? values[0] : null;
  return { values, up: strategyValue(d.dealerUp.rank), total, soft, pairValue };
}

/** "12", "soft 18" or "8,8". */
function handName(s: Situation, forSplit = false): string {
  if (s.pairValue !== null && forSplit) return pairName(s.pairValue);
  if (s.pairValue !== null) return s.pairValue === 1 ? 'A,A' : `${s.pairValue},${s.pairValue}`;
  return s.soft ? `soft ${s.total}` : String(s.total);
}

/** "You hit 12 vs dealer 4." */
function whatYouDid(action: Action, s: Situation): string {
  const vs = `vs dealer ${upName(s.up)}`;
  switch (action) {
    case 'hit':
      return `You hit ${handName(s)} ${vs}.`;
    case 'stand':
      return `You stood on ${handName(s)} ${vs}.`;
    case 'double':
      return `You doubled ${handName(s)} ${vs}.`;
    case 'split':
      return `You split ${handName(s, true)} ${vs}.`;
    case 'surrender':
      return `You surrendered ${handName(s)} ${vs}.`;
    case 'insurance':
      return 'You took insurance.';
    case 'no-insurance':
      return 'You turned down insurance.';
  }
}

/** One line on why the right play is right. */
export function reason(correct: Action, did: Action, s: Situation): string {
  const u = upName(s.up);
  const weakDealer = s.up >= 2 && s.up <= 6;
  const t = s.soft ? `soft ${s.total}` : String(s.total);

  if (correct === 'no-insurance') {
    return 'Insurance only pays when over a third of the cards left are tens; without a high count it loses money.';
  }
  if (correct === 'insurance') return 'At true count +3 or higher enough tens are left that insurance pays.';

  if (correct === 'surrender') {
    return `${t} against a ${u} loses well over half the time: giving up half your bet loses less than playing it.`;
  }
  if (did === 'surrender') {
    return `${t} against a ${u} isn’t bad enough to give up: playing it on loses less than half a bet on average.`;
  }

  if (correct === 'split') {
    if (s.pairValue === 1) return 'Two hands starting with an ace are far stronger than one soft 12.';
    if (s.pairValue === 8) return '16 is the worst hand there is; two hands starting with 8 lose much less.';
    if (s.pairValue === 10) return 'With this many tens left, two hands starting with 10 earn more than one 20.';
    if (weakDealer) return `The dealer is weak showing a ${u}: get more money on the table against them.`;
    return `Two hands starting with ${s.pairValue} do better than ${s.total} against a ${u}.`;
  }
  if (did === 'split') {
    if (s.pairValue === 10) return '20 already wins most of the time; don’t break it up.';
    if (s.pairValue === 5) return 'Two hands starting with 5 are weak; 10 is a strong total as one hand.';
    if (s.pairValue === 4) return 'Two hands starting with 4 are weak; play 8 as one hand.';
    return `Against a ${u}, ${s.total} as one hand loses less than two hands of ${pairName(s.pairValue ?? 2)}.`;
  }

  if (correct === 'double') {
    if (s.soft) return `Soft ${s.total} can’t bust with one card and the dealer is weak showing a ${u}: double.`;
    return `${t} vs a ${u} is a strong spot: double your bet while the odds are on your side.`;
  }
  if (did === 'double') {
    if (correct === 'stand') return `Standing on ${t} does better; doubling forces a card you don’t need.`;
    return `Against a ${u}, ${t} isn’t strong enough to stake twice on one card.`;
  }

  if (correct === 'stand') {
    if (s.soft) return `Soft ${s.total} already beats what the dealer usually makes showing a ${u}.`;
    if (s.total >= 17) return `${s.total} is strong enough; hitting busts too often.`;
    if (weakDealer) return `Dealer busts often showing a ${u}; don’t risk busting yourself.`;
    return `At this count, standing on ${s.total} against a ${u} loses less than hitting.`;
  }
  // correct === 'hit'
  if (s.total <= 11 && !s.soft) return `You can’t bust taking one card on ${s.total}.`;
  if (s.soft) return `Soft ${s.total} can’t bust with one card, and it needs improving against a ${u}.`;
  if (weakDealer) return `${s.total} vs a ${u}: the dealer doesn’t bust often enough to stand.`;
  return `Dealer showing a ${u} usually makes 17 or more; ${s.total} loses unless you improve it.`;
}

/** Label for the "most common mistakes" list, e.g. "Hit 12 vs 4 (should Stand)". */
function mistakeLabel(did: Action, correct: Action, s: Situation): string {
  if (did === 'insurance' || did === 'no-insurance') return `${PLAY_NAME[did]} (should ${PLAY_NAME[correct]})`;
  return `${PLAY_NAME[did]} ${handName(s)} vs ${s.up === 1 ? 'A' : s.up} (should ${PLAY_NAME[correct]})`;
}

/** The right play for a decision, and how it relates to basic strategy. */
export interface CorrectPlay {
  /** What you should have done at that true count. */
  correct: Action;
  /** Basic strategy alone. */
  basic: Action;
  /** The count play covering this spot (if any), whether or not it changed the play. */
  deviation: Deviation | null;
}

/**
 * The correct play: basic strategy for these rules, changed by the
 * Illustrious 18 (and the Fab 4 surrenders, when the table has surrender)
 * whenever the true count says so.
 */
export function correctPlay(rules: StrategyRules, d: Decision): CorrectPlay {
  const s = situationOf(d);
  const isInsurance = d.action === 'insurance' || d.action === 'no-insurance';
  const options = { canDouble: d.canDouble, canSplit: d.canSplit, canSurrender: d.canSurrender ?? false };
  const basic: Action = isInsurance ? 'no-insurance' : basicPlay(rules, { cards: s.values, up: s.up }, options);
  if (d.trueCount === null) return { correct: basic, basic, deviation: null };
  const found = findDeviation(
    rules,
    isInsurance
      ? { kind: 'insurance' }
      : { kind: 'hand', total: s.total, soft: s.soft, pairValue: s.pairValue, up: s.up, ...options },
    basic,
    d.trueCount,
  );
  return { correct: found ? found.play : basic, basic, deviation: found ? found.deviation : null };
}

/** "Stand on 15 vs 10", "Double 11 vs ace", "Split 10s vs 6", "take insurance". */
function playOn(play: Action, s: Situation): string {
  const vs = `vs ${upName(s.up)}`;
  switch (play) {
    case 'hit':
      return `Hit ${handName(s)} ${vs}`;
    case 'stand':
      return `Stand on ${handName(s)} ${vs}`;
    case 'double':
      return `Double ${handName(s)} ${vs}`;
    case 'split':
      return `Split ${handName(s, true)} ${vs}`;
    case 'surrender':
      return `Surrender ${handName(s)} ${vs}`;
    case 'insurance':
      return 'Take insurance';
    case 'no-insurance':
      return 'No insurance';
  }
}

export interface ReviewInput {
  rules: StrategyRules & { minBet: number; maxBet: number };
  decisions: readonly Decision[];
  /** Your bet, and the true count at the start of the hand (null = bet size not judged). */
  bet: number;
  startTrueCount: number | null;
  ramp: RampSettings;
}

/** Build the review for one finished hand: mistakes only. */
export function reviewHand({ rules, decisions, bet, startTrueCount, ramp }: ReviewInput): HandReview {
  const mistakes: ReviewLine[] = [];
  let correctDecisions = 0;

  for (const d of decisions) {
    const { correct, basic, deviation } = correctPlay(rules, d);
    if (d.action === correct) {
      correctDecisions++;
      continue;
    }
    const s = situationOf(d);
    const did = whatYouDid(d.action, s);
    const label = mistakeLabel(d.action, correct, s);
    const tc = d.trueCount === null ? '' : countText(d);

    if (deviation && correct !== basic) {
      // The count changed the right play, and you didn't make it.
      const basicSays = correct === 'insurance' ? 'never take it' : PLAY_NAME[basic];
      mistakes.push({
        text: `${did} True count ${tc}: correct play is ${playOn(correct, s)} (basic strategy says ${basicSays}).`,
        mistake: `${label} · count`,
        countBased: true,
      });
    } else if (deviation && d.action === deviation.atOrAbove) {
      // You made the high-count play, but the count wasn't there for it yet.
      const when = `${PLAY_NAME[d.action]} only at true count ${signed(deviation.index)} or higher`;
      mistakes.push({
        text: `${did} True count ${tc}: correct play is ${playOn(correct, s)} (${when}).`,
        mistake: `${label} · count`,
        countBased: true,
      });
    } else {
      mistakes.push({
        text: `${did} Correct: ${PLAY_NAME[correct]}. ${reason(correct, d.action, s)}`,
        mistake: label,
        countBased: false,
      });
    }
  }

  const betReview: BetReview =
    startTrueCount === null
      ? { judged: false, text: 'Bet size not judged (the count was off).' }
      : (() => {
          const check = checkBet(bet, startTrueCount, ramp, rules);
          const verdict = check.verdict === 'right' ? 'right on' : check.verdict === 'under' ? 'under-bet' : 'over-bet';
          const units = `${check.units} unit${check.units === 1 ? '' : 's'}`;
          return {
            judged: true,
            check,
            text: `True count ${tcText(startTrueCount)} → recommended bet ${check.recommended.toLocaleString('en-US')} (${units}). You bet ${bet.toLocaleString('en-US')}: ${verdict}.`,
          };
        })();

  const badBet = betReview.judged && betReview.check!.verdict !== 'right';
  return {
    mistakes,
    decisions: decisions.length,
    correctDecisions,
    bet: betReview,
    hasMistakes: mistakes.length > 0 || badBet,
  };
}
