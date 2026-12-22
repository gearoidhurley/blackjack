// Heat: counting cards without getting caught. The casino can't see the
// count in your head, only what you do: bets that jump when the count is
// good, insurance only at the right moment, plays only a counter would make,
// and a lot of chips going your way. Every hand is judged on that.
import {
  correctPlay,
  playValues,
  strategyValue,
  valuesFor,
  type Action,
  type Decision,
  type PlayValues,
  type StrategyRules,
} from '../engine';
import { browserStorage, readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../storage';
import { decisionFor, MODE_TABLE, TableRun, type Move } from './tableRun';

export const NIGHT_CHIPS = 2000;
/** The casino closes after this many hands. */
export const NIGHT_HANDS = 150;
/** Cards the other players get while you sit one out. */
const SIT_OUT_CARDS = 6;
/** More than this in a row and you'd lose your seat. */
export const MAX_SIT_OUTS = 3;

export type StageId = 'cool' | 'warm' | 'hot' | 'boiling' | 'out';
export interface Stage {
  id: StageId;
  /** Heat (0 to 100) it starts at. */
  from: number;
  name: string;
  text: string;
}
export const STAGES: readonly Stage[] = [
  { id: 'cool', from: 0, name: 'Cool', text: 'Nobody is watching you.' },
  { id: 'warm', from: 25, name: 'Warm', text: 'The pit boss looks over now and then.' },
  { id: 'hot', from: 50, name: 'Hot', text: 'The pit boss stands behind you. The dealer shuffles early.' },
  { id: 'boiling', from: 75, name: 'Boiling', text: 'Last warning: one more slip and you’re out.' },
  { id: 'out', from: 100, name: 'Backed off', text: '“You’re too good for us. No more blackjack tonight.”' },
];
export const stageAt = (heat: number): Stage => [...STAGES].reverse().find((s) => heat >= s.from) ?? STAGES[0];

/** One thing the casino noticed (heat up) or that put them at ease (heat down). */
export interface Note {
  hand: number;
  heat: number;
  text: string;
  /** Something you did to blend in. */
  cover?: boolean;
}

export interface HandFacts {
  hand: number;
  bet: number;
  /** Your bet the hand before (null on the first). */
  lastBet: number | null;
  /** The smallest bet you've made tonight. */
  lowestBet: number;
  /** True count when you bet. */
  trueCount: number;
  decisions: readonly Decision[];
  net: number;
  /** Chips up on the night before and after this hand. */
  profitBefore: number;
  profitAfter: number;
  /** Times you've already raised with the count tonight: the more often, the clearer the pattern. */
  pastRaises: number;
  /** You've taken insurance at a low count before, so taking it now looks like habit. */
  insuresOften: boolean;
}

const tc = (n: number) => (n >= 0.05 ? `+${n.toFixed(1)}` : n <= -0.05 ? `−${Math.abs(n).toFixed(1)}` : '0');
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
/** Your edge on the next hand at a true count: about half a percent a point, starting half a percent behind. */
const edgeAt = (trueCount: number) => 0.005 * (trueCount - 1);

const VALUE: Record<Exclude<Action, 'insurance' | 'no-insurance'>, (v: PlayValues) => number | null> = {
  hit: (v) => v.hit,
  stand: (v) => v.stand,
  double: (v) => v.double,
  split: (v) => v.split,
  surrender: (v) => v.surrender,
};

/** What the casino makes of one hand, and what your cover cost you (chips, on average). */
export function judgeHand(rules: StrategyRules, f: HandFacts): { notes: Note[]; cost: number } {
  const notes: Note[] = [];
  let cost = 0;
  const note = (heat: number, text: string, cover?: boolean) =>
    void notes.push({ hand: f.hand, heat: Math.round(heat), text, ...(cover && { cover }) });

  // ----- Your bet, against the count -----
  if (f.lastBet !== null) {
    const ratio = f.bet / f.lastBet;
    const change = `from ${fmt(f.lastBet)} to ${fmt(f.bet)}`;
    if (ratio >= 1.5 && f.trueCount >= 1) {
      note(
        Math.min(50, 14 + 8 * (ratio - 1) + 3 * (f.trueCount - 1) + 7 * f.pastRaises),
        `Raised your bet ${change} with the count at ${tc(f.trueCount)}`,
      );
    } else if (ratio >= 1.5) {
      note(-6, `Raised your bet ${change} at a poor count (${tc(f.trueCount)})`, true);
    } else if (ratio <= 0.5 && f.trueCount <= 0.5 && f.pastRaises > 0) {
      note(Math.min(25, 10 + 4 * (1 / ratio - 1)), `Dropped your bet ${change} once the count was gone (${tc(f.trueCount)})`);
    } else if (ratio <= 0.67 && f.trueCount >= 2) {
      note(-6, `Cut your bet ${change} at a good count (${tc(f.trueCount)})`, true);
      cost += (f.lastBet - f.bet) * edgeAt(f.trueCount);
    }
  }
  // Betting more than your lowest when the odds are against you.
  if (f.trueCount < 1) cost += (f.bet - f.lowestBet) * -edgeAt(f.trueCount);
  if (f.bet >= f.lowestBet * 4 && f.trueCount >= 2) {
    note(5, `Bet ${fmt(f.bet / f.lowestBet)} times your lowest bet with the count at ${tc(f.trueCount)}`);
  }

  // ----- Your plays -----
  let odd = false; // one odd play a hand is enough to look like a tourist
  for (const d of f.decisions) {
    const { correct, basic } = correctPlay(rules, d);
    const count = d.trueCount ?? 0;
    if (d.action === 'insurance') {
      if (correct === 'insurance') {
        if (f.insuresOften) note(1, 'Took insurance, as you often do');
        else note(6, `Took insurance only when the count was right (${tc(count)})`);
      } else {
        note(-4, 'Took insurance at a poor count', true);
        cost += (f.bet / 2) * Math.max(0, 0.074 - 0.0247 * count);
      }
      continue;
    }
    if (d.action === 'no-insurance') continue;
    if (d.action === correct && d.action !== basic) {
      const tens = d.action === 'split' && strategyValue(d.cards[0].rank) === 10;
      note(
        tens ? 15 : 4,
        tens ? 'Split tens: almost only counters do that' : `Made a play only a counter would make (${d.action})`,
      );
    } else if (d.action !== correct && d.action !== basic) {
      const cards = d.cards.map((c) => strategyValue(c.rank));
      const shape = { cards, up: strategyValue(d.dealerUp.rank) };
      const v = cards.length === 2 ? playValues(rules, cards[0], cards[1], shape.up) : valuesFor(rules, shape);
      const did = VALUE[d.action](v);
      const best = VALUE[basic as keyof typeof VALUE](v);
      if (did !== null && best !== null && Number.isFinite(did) && Number.isFinite(best)) cost += Math.max(0, best - did) * f.bet;
      if (!odd) note(-5, `Played a hand the wrong way (${d.action})`, true);
      odd = true;
    }
  }

  // ----- Your chips -----
  const STEP = 500;
  const steps = Math.floor(Math.max(0, f.profitAfter) / STEP) - Math.floor(Math.max(0, f.profitBefore) / STEP);
  if (steps > 0) note(6 * steps, `Went ${fmt(Math.floor(f.profitAfter / STEP) * STEP)} chips up on the night`);
  if (f.net >= 400) note(5, `Won ${fmt(f.net)} chips on one hand`);

  // Nothing to see: interest fades.
  if (!notes.some((n) => n.heat > 0)) note(-1, 'An ordinary hand');
  return { notes, cost };
}

export type NightEnd = 'backed-off' | 'walked' | 'closing' | 'broke';

/** What the screen shows; the one before is kept, so a hand's result isn't given away while its cards still move. */
export interface HeatView {
  heat: number;
  hands: number;
}

export class HeatNight extends TableRun {
  readonly seed: number;
  notes: Note[] = [];
  coverCost = 0;
  highest = 0;
  walked = false;
  view: HeatView = { heat: 0, hands: 0 };
  before: HeatView = { heat: 0, hands: 0 };
  /** Hands sat out in a row, and tonight. */
  satOut = 0;
  satOutTotal = 0;

  private bets: number[] = [];
  private startCount = 0;
  private decisions: Decision[] = [];
  private best = 0;
  private raises = 0;
  private coverInsurance = false;

  constructor(seed: number) {
    super(seed, NIGHT_CHIPS);
    this.seed = seed;
  }

  get net(): number {
    return this.game.bankroll - NIGHT_CHIPS;
  }

  /** Why the night is over, or null. */
  get end(): NightEnd | null {
    if (this.view.heat >= 100) return 'backed-off';
    if (this.walked) return 'walked';
    if (this.game.phase !== 'roundOver') return null;
    if (this.game.bankroll < this.game.rules.minBet) return 'broke';
    return this.view.hands >= NIGHT_HANDS ? 'closing' : null;
  }

  /** Watched closely: the dealer shuffles with half the shoe still to come. */
  private setCutCard(): void {
    this.game.shoe.moveCutCard(this.view.heat >= 50 ? 0.5 : MODE_TABLE.penetration);
  }

  override note(move: Move): void {
    super.note(move);
    if ('bet' in move) {
      this.setCutCard(); // the shoe may be a new one
      this.bets.push(move.bet);
      this.startCount = this.game.trueCount;
      this.decisions = [];
      this.satOut = 0;
    } else if ('play' in move) {
      this.decisions.push(decisionFor(this.game, move.play));
    }
  }

  finishHand(): void {
    const { game } = this;
    const hand = this.view.hands + 1;
    const { notes, cost } = judgeHand(game.rules, {
      hand,
      bet: this.bets.at(-1)!,
      lastBet: this.bets.at(-2) ?? null,
      lowestBet: Math.min(...this.bets),
      trueCount: this.startCount,
      decisions: this.decisions,
      net: game.lastRoundNet,
      // Only a new high for the night counts, not winning the same chips back.
      profitBefore: this.best,
      profitAfter: Math.max(this.best, this.net),
      pastRaises: this.raises,
      insuresOften: this.coverInsurance,
    });
    if (notes.some((n) => n.heat > 0 && n.text.startsWith('Raised'))) this.raises++;
    this.best = Math.max(this.best, this.net);
    if (notes.some((n) => n.cover && n.text.startsWith('Took insurance'))) this.coverInsurance = true;
    this.coverCost += cost;
    this.change(notes, hand);
  }

  private change(notes: Note[], hands: number): void {
    this.notes = [...this.notes, ...notes];
    this.before = this.view;
    const heat = notes.reduce((h, n) => h + n.heat, this.view.heat);
    this.view = { heat: Math.max(0, Math.min(100, heat)), hands };
    this.highest = Math.max(this.highest, this.view.heat);
    this.setCutCard();
  }

  get canSitOut(): boolean {
    return this.game.canBuyIn() && this.end === null && this.satOut < MAX_SIT_OUTS && this.bets.length > 0;
  }

  /** Miss a hand: the others play, you watch their cards (and count them), and the pit boss loses interest. */
  sitOut(): void {
    if (!this.canSitOut) return;
    this.note({ sitOut: true });
    this.game.shuffleIfDue();
    for (let i = 0; i < SIT_OUT_CARDS; i++) this.game.shoe.draw();
    this.satOut++;
    this.satOutTotal++;
    this.change([{ hand: this.view.hands, heat: -4, text: 'Sat a hand out' }], this.view.hands);
    this.before = this.view;
  }

  override make(move: Move): void {
    if ('sitOut' in move) this.sitOut();
    else super.make(move);
  }

  /** What gave you away, worst first. */
  get giveaways(): Note[] {
    return this.notes.filter((n) => n.heat > 1).sort((a, b) => b.heat - a.heat);
  }

  /** How often you did something to blend in. */
  get coverMoves(): number {
    return this.notes.filter((n) => n.cover).length;
  }
}

// ----- Saving -----

export const HEAT_KEY = 'blackjack.heat.v1';

export interface HeatSave {
  night: { seed: number; moves: Move[]; walked: boolean } | null;
  /** Nights finished, how many ended with you being asked to leave, and your best night's winnings. */
  nights: number;
  backedOff: number;
  best: number | null;
}

export function loadHeat(storage: ReadStorage | undefined = browserStorage()): HeatSave {
  const data = readJsonObject(HEAT_KEY, storage) ?? {};
  const night = data.night as HeatSave['night'];
  const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);
  return {
    night:
      night && Number.isInteger(night.seed) && Array.isArray(night.moves)
        ? { seed: night.seed, moves: night.moves, walked: night.walked === true }
        : null,
    nights: count(data.nights),
    backedOff: count(data.backedOff),
    best: Number.isFinite(data.best) ? (data.best as number) : null,
  };
}

export const saveHeat = (save: HeatSave, storage: WriteStorage | undefined = browserStorage()) =>
  writeJson(HEAT_KEY, save, storage);

export function nightFrom(saved: NonNullable<HeatSave['night']>): HeatNight {
  const night = new HeatNight(saved.seed).replay(saved.moves);
  night.walked = saved.walked;
  return night;
}
