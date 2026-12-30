// Finds and checks the decisions in content/spots.json. Only the build script
// uses this (see scripts/build-poker-spots.mjs); the app just reads the result.
//
// A decision is kept if the coach's first choice also wins clearly more when the
// hand is played out. For that check the opponent's cards are dealt
// again each time, from the hands with which that type of bot really plays this
// way. That doesn't use the coach's own assumptions, so it tests them.
import { decide } from '../bots/decide';
import { HANDS } from '../bots/handStrength';
import type { StyleId } from '../bots/styles';
import { choicesIn } from '../coach/choices';
import { gradeDecision } from '../coach/grade';
import { estimate } from '../coach/estimate';
import type { PlayedSpot, SpotKind } from '../content/spots';
import type { Card } from '../engine/cards';
import { seededRng, type Rng } from '../engine/deck';
import { applyAction, type Action, type HandState } from '../engine/hand';
import { viewToAct, type PlayerView } from '../engine/view';
import { BIG_BLIND, BOTS, dealHand, savedActions, YOU } from './table';

const STYLE_IDS: StyleId[] = ['station', 'nit', 'maniac', 'regular'];
const FIRST_RUN = 160;
const SECOND_RUN = 640;

export interface Candidate extends PlayedSpot {
  street: string;
  /** The opponent's type. */
  style: StyleId;
  /** Why it was dropped, or null if it is good to use. */
  dropped: string | null;
}

export const actionCode = (action: Action) =>
  action.type === 'raise' ? `r${action.to}` : { fold: 'f', check: 'k', call: 'c' }[action.type];

/** Plays hands and returns the decisions it checked. */
export function findSpots(hands: number, firstSeed: number, limit = Infinity): Candidate[] {
  const found: Candidate[] = [];
  /** Whether there are still too few like this. */
  const wanted: Wanted = (kind, answer, style) =>
    found.filter((s) => !s.dropped && s.id.startsWith(`${kind}:`) && s.answer === answer && s.style === style).length < limit;
  for (let h = 0; h < hands; h++) {
    const seed = firstSeed + h;
    const rng = seededRng(seed * 31);
    const button = h % 6;
    let state = dealHand(button, seed);
    const states = [state];
    while (state.toAct !== null) {
      if (state.toAct === YOU && state.street !== 'preflop') found.push(...checkSpot(states, seed, button, wanted));
      state = applyAction(state, decide(viewToAct(state), state.toAct === YOU ? 'regular' : BOTS[state.toAct - 1].style, rng));
      states.push(state);
    }
  }
  return found;
}

type Wanted = (kind: SpotKind, answer: PlayedSpot['answer'], style: StyleId) => boolean;

function checkSpot(states: HandState[], seed: number, button: number, wanted: Wanted): Candidate[] {
  const state = states.at(-1)!;
  const others = state.players.flatMap((p, i) => (i !== YOU && p.status !== 'folded' ? [i] : []));
  if (others.length !== 1 || state.players[others[0]].status !== 'active') return [];
  const [villain] = others;
  const view = viewToAct(state);
  const usual = BOTS.map((bot) => bot.style);
  const actions = state.log.map((entry) => actionCode(entry.action)).join(' ');

  const results = STYLE_IDS.flatMap((style) => {
    const bots = usual.map((s, i) => (i === villain - 1 ? style : s));
    const kind = kindFor(view, bots);
    const answer = coachChoice(view, bots);
    if (!kind || !answer) return [];
    return [{ style, bots, kind, answer }];
  });
  // The same cards and bets, with a different best play against different people.
  const differs = new Set(results.map((r) => r.answer.type)).size > 1;

  return results.flatMap(({ style, bots, kind, answer }) => {
    const real = style === usual[villain - 1];
    // Bots here rarely give a good reason to bluff or to check a fair hand, so take those against any type.
    const scarce = (kind === 'bluff' && answer.type === 'raise') || (kind === 'value' && answer.type === 'check');
    const kinds = [...(real || scarce ? [kind] : []), ...(differs ? ['adjust' as const] : [])];
    if (!kinds.some((k) => wanted(k, answer.type, style))) return [];
    const choices = choicesIn(view)!;
    const other = choices.find((a) => a.type !== answer.type)!;
    const rng = seededRng(seed * 101 + state.log.length);
    const holes = likelyHoles(states, villain, style, rng);
    const { gain, error } = holes ? playBoth(state, villain, style, holes, answer, other, rng) : { gain: 0, error: 0 };
    const enough = Math.max(0.5, (0.08 * view.pot) / BIG_BLIND);
    const dropped = !holes ? 'rare line' : gain < -2 * error ? 'disagrees' : gain < enough || gain < 3 * error ? 'close' : null;
    const spot = (k: SpotKind) => ({
      id: `${k}:${seed}-${state.log.length}${k === 'adjust' || !real ? `-${style}` : ''}`,
      seed,
      button,
      bots,
      actions,
      answer: answer.type,
      gain: Math.round(gain * 10) / 10,
      street: state.street,
      style,
      dropped,
    });
    return kinds.map(spot);
  });
}

/** Plays a stored spot out again with new deals: how much more its answer makes, in big blinds. */
export function playAgain(spot: PlayedSpot, times: number, seed: number): number {
  const rng = seededRng(seed);
  const states = [dealHand(spot.button, spot.seed)];
  for (const action of savedActions(spot)) states.push(applyAction(states.at(-1)!, action));
  const state = states.at(-1)!;
  const villain = state.players.findIndex((p, i) => i !== YOU && p.status !== 'folded');
  const style = spot.bots[villain - 1];
  const choices = choicesIn(viewToAct(state))!;
  const answer = choices.find((action) => action.type === spot.answer)!;
  const other = choices.find((action) => action !== answer)!;
  return compare(state, villain, style, likelyHoles(states, villain, style, rng)!, answer, other, rng, times).gain;
}

/** Which of the two choices the coach prefers. Null if it would rather do something else. */
function coachChoice(view: PlayerView, bots: StyleId[]): Action | null {
  const choices = choicesIn(view);
  const { fine } = gradeDecision(view, { type: view.legal.check ? 'check' : 'fold' }, [null, ...bots]);
  const first = fine.find((move) => choices?.some((action) => action.type === move));
  return choices?.find((action) => action.type === first) ?? null;
}

function kindFor(view: PlayerView, bots: StyleId[]): SpotKind | null {
  if (!view.legal.check) return 'read';
  const before = view.log.filter((entry) => entry.street === 'preflop' && entry.action.type === 'raise');
  if (view.street === 'flop' && before.at(-1)?.seat === YOU) return 'cbet';
  const { equity } = estimate(view, [null, ...bots]);
  return equity >= 0.45 ? 'value' : equity < 0.4 ? 'bluff' : null;
}

/** Hands with which this type of bot takes the actions seen. Null if it hardly ever does. */
function likelyHoles(states: HandState[], villain: number, style: StyleId, rng: Rng): Card[][] | null {
  const now = states.at(-1)!;
  const known = new Set([...now.players[YOU].hole, ...now.board]);
  const steps = states.slice(0, -1).flatMap((s, i) => (s.toAct === villain ? [{ state: s, did: now.log[i].action }] : []));
  const fits = (hole: Card[], { state, did }: (typeof steps)[number]) => {
    const players = state.players.map((p, i) => (i === villain ? { ...p, hole } : p));
    const would = decide(viewToAct({ ...state, players }), style, rng);
    if (would.type !== did.type) return false;
    if (would.type !== 'raise' || did.type !== 'raise') return true;
    return would.to / did.to > 0.6 && would.to / did.to < 1.67;
  };
  const preflop = steps.filter((step) => step.state.street === 'preflop');
  const later = steps.filter((step) => step.state.street !== 'preflop');
  // Twice each, because charts sometimes mix two actions with one hand.
  const start = [...HANDS, ...HANDS].filter(
    (hole) => !hole.some((card) => known.has(card)) && preflop.every((step) => fits(hole as Card[], step)),
  ) as Card[][];
  if (start.length < 20) return null;
  const holes: Card[][] = [];
  for (let tries = 0; tries < 3_000 && holes.length < 150; tries++) {
    const hole = start[Math.floor(rng() * start.length)];
    if (later.every((step) => fits(hole, step))) holes.push(hole);
  }
  return holes.length >= 40 ? holes : null;
}

/** A short run, and then a longer one if that looks good. */
function playBoth(state: HandState, villain: number, style: StyleId, holes: Card[][], a: Action, b: Action, rng: Rng) {
  const first = compare(state, villain, style, holes, a, b, rng, FIRST_RUN);
  if (first.gain < first.error) return first;
  // Judged on fresh deals only, so a lucky first run can't get a spot in.
  return compare(state, villain, style, holes, a, b, rng, SECOND_RUN);
}

/** How much more `a` wins than `b`, in big blinds, with the same cards for both. */
function compare(
  state: HandState,
  villain: number,
  style: StyleId,
  holes: Card[][],
  a: Action,
  b: Action,
  rng: Rng,
  times: number,
) {
  let [sum, squares] = [0, 0];
  for (let n = 0; n < times; n++) {
    const hole = holes[Math.floor(rng() * holes.length)];
    const used = new Set([...hole, ...state.players[YOU].hole, ...state.board]);
    const deck: Card[] = [];
    for (let card = 0; card < 52; card++) if (!used.has(card)) deck.push(card);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const dealt = { ...state, deck, players: state.players.map((p, i) => (i === villain ? { ...p, hole } : p)) };
    const luck = Math.floor(rng() * 1e9);
    const end = (action: Action) => {
      const same = seededRng(luck);
      let next = applyAction(dealt, action);
      while (next.toAct !== null) next = applyAction(next, decide(viewToAct(next), next.toAct === YOU ? 'regular' : style, same));
      return next.players[YOU].stack;
    };
    const gain = (end(a) - end(b)) / BIG_BLIND;
    sum += gain;
    squares += gain * gain;
  }
  const mean = sum / times;
  return { gain: mean, error: Math.sqrt((squares / times - mean * mean) / times) };
}
