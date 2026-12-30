// How a bot chooses its action. It sees only a PlayerView: its own cards, the
// board, the chips and what everyone has done.
import { CHARTS, frequency } from '../content/ranges';
import type { Rng } from '../engine/deck';
import { requiredEquity } from '../engine/equity';
import type { Action } from '../engine/hand';
import { legalRaise, potShareBet, type PlayerView } from '../engine/view';
import { estimateEquity, handClass, topShare } from './handStrength';
import { STYLES, type Plan, type StyleId } from './styles';

const SAMPLES = 200;
/** A raise that uses this much of the stack may as well be all-in. */
const COMMITTED = 0.45;

export function decide(view: PlayerView, styleId: StyleId, rng: Rng): Action {
  return view.street === 'preflop' ? preflop(view, styleId, rng) : postflop(view, styleId, rng);
}

/** Checks if that is free, and folds if it isn't. */
const giveUp = (view: PlayerView): Action => ({ type: view.legal.check ? 'check' : 'fold' });
const callOrCheck = (view: PlayerView): Action => ({ type: view.legal.check ? 'check' : 'call' });

function raise(view: PlayerView, to: number): Action {
  const max = view.legal.raise?.max ?? 0;
  return legalRaise(view.legal, to > COMMITTED * max ? max : to) ?? callOrCheck(view);
}

// ---- Before the flop ----

function preflop(view: PlayerView, styleId: StyleId, rng: Rng): Action {
  const style = STYLES[styleId];
  const position = view.players[view.seat].position!;
  const raises = view.log.filter((entry) => entry.action.type === 'raise');
  const callers = view.log.filter((entry) => entry.action.type === 'call').length;
  const { bigBlind, currentBet } = view;

  if (style.usesCharts && raises.length < 2 && callers === 0) {
    const raiser = raises.length ? view.players[raises[0].seat].position : null;
    const chart = CHARTS.find((c) => c.hero === position && c.villain === raiser);
    if (chart) {
      const hand = handClass(view.hole);
      const roll = rng();
      const raising = frequency(chart, hand, 'raise');
      // Keep the chart's proportions when the raise faced is a different size.
      const size = raiser ? (chart.raiseTo / chart.villainRaise!) * currentBet : chart.raiseTo * bigBlind;
      if (roll < raising) return raise(view, size);
      return roll < raising + frequency(chart, hand, 'call') ? callOrCheck(view) : giveUp(view);
    }
  }

  const plan: Plan =
    raises.length === 0
      ? style.open[position]
      : [style.facing.raise, style.facing.threeBet, style.facing.more][Math.min(raises.length, 3) - 1];
  const top = topShare(view.hole);
  if (top <= plan.raise) {
    if (raises.length === 0) return raise(view, (style.openSize + callers) * bigBlind);
    // Out of position a bigger raise makes up for acting first later on.
    const times = raises.length > 1 ? 2.3 : position === 'SB' || position === 'BB' ? 4 : 3;
    return raise(view, (times + callers) * currentBet);
  }
  return top <= plan.play ? callOrCheck(view) : giveUp(view);
}

// ---- After the flop ----

/** A guess at the share of hands an opponent plays this way, from what they did before the flop. */
function likelyRange(view: PlayerView, seat: number): number {
  const log = view.log.filter((entry) => entry.street === 'preflop');
  const raises = log.filter((entry) => entry.action.type === 'raise');
  const own = raises.filter((entry) => entry.seat === seat);
  if (own.length > 0) return own.at(-1) === raises[0] ? 0.3 : 0.1;
  if (!log.some((entry) => entry.seat === seat && entry.action.type === 'call')) return 1; // checked the big blind
  return raises.length === 0 ? 0.7 : raises.length === 1 ? 0.4 : 0.15;
}

function postflop(view: PlayerView, styleId: StyleId, rng: Rng): Action {
  const style = STYLES[styleId];
  const { legal, pot, seat, street } = view;
  const opponents = view.players.flatMap((p, i) => (i !== seat && (p.status === 'active' || p.status === 'all-in') ? [i] : []));
  const equity = estimateEquity(
    view.hole,
    view.board,
    opponents.map((i) => likelyRange(view, i)),
    SAMPLES,
    rng,
  );
  // The same strength against a single opponent, so one set of numbers fits any table.
  const strength = equity ** (1 / opponents.length);
  const pressure = view.log.filter(
    (e) => e.street !== 'preflop' && e.action.type === 'raise' && opponents.includes(e.seat),
  ).length;
  const fear = style.respect * pressure;
  const size = potShareBet(view, style.betSize * (0.8 + 0.4 * rng()));

  if (legal.check) {
    if (strength - fear >= style.betAt) return raise(view, size);
    const lastRaise = view.log.findLast((e) => e.street === 'preflop' && e.action.type === 'raise');
    // The preflop raiser bluffs more, and nobody bluffs much into a crowd.
    const bluff = (style.bluff * (lastRaise?.seat === seat ? 1.5 : 0.6)) / opponents.length;
    return rng() < bluff ? raise(view, size) : { type: 'check' };
  }

  const raisesHere = view.log.filter((e) => e.street === street && e.action.type === 'raise').length;
  // Each raise makes the next one mean more, so a raising war soon needs a very strong hand.
  if (strength - fear >= style.raiseAt + 0.05 * (raisesHere - 1)) return raise(view, size);
  if (raisesHere === 1 && opponents.length === 1 && rng() < style.bluffRaise) return raise(view, size);
  return equity - fear >= requiredEquity({ toCall: legal.call, pot }) + style.caution ? { type: 'call' } : { type: 'fold' };
}
