// The post-hand review: every decision you made, checked against basic
// strategy (and the count plays, when you were counting), plus your bet size.
// Plain logic and plain text, no screen code.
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
import { findDeviation, type InsurancePlay } from './deviations';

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
  /** True count at that moment, or null if the count was switched off. */
  trueCount: number | null;
}

export interface ReviewLine {
  /** True for a correct count play worth pointing out. */
  ok: boolean;
  text: string;
  /** Short label for the session's "most common mistakes" list. */
  mistake?: string;
}

export interface BetReview {
  /** False when the count was off, so the bet can't be judged. */
  judged: boolean;
  text: string;
  check?: BetCheck;
}

export interface HandReview {
  /** Basic-strategy mistakes. */
  mistakes: ReviewLine[];
  /** Count plays (only when the count was on): right ones and missed ones. */
  countPlays: ReviewLine[];
  /** Every decision was right. */
  perfect: boolean;
  decisions: number;
  correctDecisions: number;
  /** Whether count plays were checked. */
  countChecked: boolean;
  bet: BetReview;
}

const PLAY_NAME: Record<Action, string> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
  insurance: 'Take insurance',
  'no-insurance': 'No insurance',
};

const upName = (up: CardValue) => (up === 1 ? 'ace' : String(up));
const pairName = (v: CardValue) => (v === 1 ? 'aces' : `${v}s`);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const tcText = (tc: number) => signed(Math.round(tc * 10) / 10);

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

export interface ReviewInput {
  rules: StrategyRules & { minBet: number; maxBet: number };
  decisions: readonly Decision[];
  /** Your bet, and the true count at the start of the hand (null = count was off). */
  bet: number;
  startTrueCount: number | null;
  ramp: RampSettings;
}

/** Build the review for one finished hand. */
export function reviewHand({ rules, decisions, bet, startTrueCount, ramp }: ReviewInput): HandReview {
  const mistakes: ReviewLine[] = [];
  const countPlays: ReviewLine[] = [];
  let correctDecisions = 0;
  const countChecked = startTrueCount !== null || decisions.some((d) => d.trueCount !== null);

  for (const d of decisions) {
    const s = situationOf(d);
    const isInsurance = d.action === 'insurance' || d.action === 'no-insurance';
    const basic: Action = isInsurance
      ? 'no-insurance'
      : basicPlay(rules, { cards: s.values, up: s.up }, { canDouble: d.canDouble, canSplit: d.canSplit });

    // The count play, if counting and one of the 18 covers this spot.
    const dev =
      d.trueCount === null
        ? null
        : findDeviation(
            rules,
            isInsurance
              ? { kind: 'insurance' }
              : { kind: 'hand', total: s.total, soft: s.soft, pairValue: s.pairValue, up: s.up, canDouble: d.canDouble, canSplit: d.canSplit },
            basic,
            d.trueCount,
          );
    const correct = dev ? dev.play : basic;

    if (d.action === correct) {
      correctDecisions++;
      if (dev && correct !== basic) {
        countPlays.push({
          ok: true,
          text: `${whatYouDid(d.action, s)} Right count play: at true count ${tcText(d.trueCount!)} (index ${signed(dev.deviation.index)}) this beats basic strategy.`,
        });
      }
      continue;
    }

    const did = whatYouDid(d.action, s);
    const label = mistakeLabel(d.action, correct, s);
    if (dev && correct !== basic && d.action === basic) {
      // You played basic strategy, but the count said otherwise.
      countPlays.push({
        ok: false,
        text: `${did} Count play: ${PLAY_NAME[correct]} at true count ${tcText(d.trueCount!)} (${dev.deviation.name}: index ${signed(dev.deviation.index)}).`,
        mistake: `Count play: ${label}`,
      });
    } else {
      const countNote = dev && dev.deviation.atOrAbove === d.action ? ` (Only at true count ${signed(dev.deviation.index)} or higher.)` : '';
      mistakes.push({
        ok: false,
        text: `${did} Correct: ${PLAY_NAME[correct]}. ${reason(correct, d.action, s)}${countNote}`,
        mistake: label,
      });
    }
  }

  const betReview: BetReview =
    startTrueCount === null
      ? { judged: false, text: 'The count was off at the start of the hand, so your bet size wasn’t judged.' }
      : (() => {
          const check = checkBet(bet, startTrueCount, ramp, rules);
          const verdict = check.verdict === 'right' ? 'right on' : check.verdict === 'under' ? 'under-bet' : 'over-bet';
          const units = `${check.units} unit${check.units === 1 ? '' : 's'}`;
          return {
            judged: true,
            check,
            text: `True count ${tcText(startTrueCount)} → recommended bet ${check.recommended} (${units}). You bet ${bet}: ${verdict}.`,
          };
        })();

  return {
    mistakes,
    countPlays,
    perfect: correctDecisions === decisions.length,
    decisions: decisions.length,
    correctDecisions,
    countChecked,
    bet: betReview,
  };
}
