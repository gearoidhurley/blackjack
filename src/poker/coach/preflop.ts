// Grades a preflop decision against the charts and explains it. Every number
// in an explanation is worked out from the chart, never written by hand.
import { RANKS } from '../engine/cards';
import { requiredEquity } from '../engine/equity';
import {
  chartActions,
  fineActions,
  frequency,
  HAND_CLASSES,
  secondChartShare,
  shareOfHands,
  type Chart,
  type PreflopAction,
} from '../content/ranges';

export interface PreflopGrade {
  right: boolean;
  fine: PreflopAction[];
  /** One or two sentences, with the numbers. */
  reason: string;
}

export function gradePreflop(chart: Chart, hand: string, action: PreflopAction): PreflopGrade {
  const fine = fineActions(chart, hand);
  return {
    right: fine.includes(action),
    fine,
    reason: chart.villain ? explainFacing(chart, hand) : explainOpen(chart, hand, fine),
  };
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

function explainOpen(chart: Chart, hand: string, fine: PreflopAction[]): string {
  const seat = seatName(chart.hero);
  if (fine.length > 1) {
    const often = frequency(chart, hand, 'raise');
    const first =
      often === 0
        ? `always folds ${hand}`
        : often === 1
          ? `always raises ${hand}`
          : `raises ${hand} ${percent(often)} of the time`;
    const second = chart.secondChart!.includes(hand) ? 'raises' : 'folds';
    return `This one is close: from ${seat}, one chart ${first} and the other always ${second} it.`;
  }
  const shares = [shareOfHands(chart, 'raise'), secondChartShare(chart)!].map((s) => Math.round(s * 100));
  const [low, high] = [Math.min(...shares), Math.max(...shares)];
  const width = low === high ? `${low}%` : `${low} to ${high}%`;
  return `Both charts ${fine[0]} ${hand} from ${seat}, where they open ${width} of hands. ${weakestOpen(chart, hand)}`;
}

/** Hands of the same kind: the other pairs, or the same high card, suited or offsuit. */
function family(hand: string): string[] {
  return HAND_CLASSES.filter((other) =>
    hand.length === 2 ? other.length === 2 : other[0] === hand[0] && other[2] === hand[2],
  ).sort((a, b) => RANKS.indexOf(a[1]) - RANKS.indexOf(b[1]));
}

const RANK_NAMES: Record<string, string> = {
  A: 'ace',
  K: 'king',
  Q: 'queen',
  J: 'jack',
  T: 'ten',
  '9': 'nine',
  '8': 'eight',
  '7': 'seven',
  '6': 'six',
  '5': 'five',
  '4': 'four',
  '3': 'three',
  '2': 'two',
};

function weakestOpen(chart: Chart, hand: string): string {
  const name = hand.length === 2 ? 'pair' : `${hand[2] === 's' ? 'suited' : 'offsuit'} ${RANK_NAMES[hand[0]]}-high hand`;
  const weakest = family(hand).find((other) => fineActions(chart, other).join() === 'raise');
  return weakest ? `The weakest ${name} that is a clear open there is ${weakest}.` : `No ${name} is a clear open there.`;
}

function explainFacing(chart: Chart, hand: string): string {
  const own = chartActions(chart, hand);
  const alsoFine = fineActions(chart, hand).find((action) => !own.includes(action));
  const does = { fold: 'folds', call: 'calls with', raise: '3-bets' };
  const what =
    own.length === 1
      ? `The chart always ${does[own[0]]} ${hand} here.`
      : `This one is close: with ${hand} the chart ${listOf(
          [...own]
            .sort((a, b) => frequency(chart, hand, b) - frequency(chart, hand, a))
            .map((a) => `${a === 'raise' ? '3-bets' : `${a}s`} ${percent(frequency(chart, hand, a))}`),
        )} of the time.`;

  if (alsoFine) {
    const [does, instead] = alsoFine === 'call' ? ['calls', 'calling'] : ['3-bets', '3-betting'];
    return `${what} It ${does} hands right next to it, so ${instead} is fine too.`;
  }
  if (chart.canCall) {
    const needed = requiredEquity({ toCall: chart.toCall, pot: chart.pot });
    return `${what} Calling costs ${chart.toCall}bb to win ${chart.pot}bb, so it needs ${percent(needed)} equity, before any later betting.`;
  }
  return `${what} Against this raise it plays only ${percent(shareOfHands(chart, 'raise'))} of hands, all as 3-bets.`;
}

const listOf = (parts: string[]) =>
  parts.length < 3 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

export function seatName(seat: string): string {
  const names: Record<string, string> = {
    CO: 'the cutoff',
    BTN: 'the button',
    SB: 'the small blind',
    BB: 'the big blind',
    HJ: 'the hijack',
  };
  return names[seat] ?? 'under the gun';
}
