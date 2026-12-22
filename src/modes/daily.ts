// The daily challenge: the same shoe for everyone each day, 20 hands, one go.
import { browserStorage, readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../storage';
import { TableRun, type Move } from './tableRun';

export const DAILY_HANDS = 20;
export const DAILY_CHIPS = 1000;
/** Challenge number 1. */
const FIRST_DAY = Date.UTC(2026, 11, 21);

/** "2026-12-21", by your own clock. */
export const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const utcOf = (key: string) => Date.parse(`${key}T00:00:00Z`);
export const dayNumber = (key: string): number => Math.round((utcOf(key) - FIRST_DAY) / 86_400_000) + 1;

/** The day's shoe: a number worked out from the date, so everyone gets the same one. */
export function daySeed(key: string): number {
  let h = 2166136261;
  for (const c of `blackjack-daily-${key}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export interface DailyResult {
  /** Chips won or lost over the day. */
  net: number;
  /** Each hand's result, in order. */
  hands: number[];
}

export class DailyRun extends TableRun {
  hands: number[] = [];
  readonly key: string;

  constructor(key: string) {
    super(daySeed(key), DAILY_CHIPS);
    this.key = key;
  }

  finishHand(): void {
    this.hands = [...this.hands, this.game.lastRoundNet];
  }

  get done(): boolean {
    const between = this.game.phase === 'roundOver';
    return this.hands.length >= DAILY_HANDS || (between && this.game.bankroll < this.game.rules.minBet);
  }

  get result(): DailyResult {
    return { net: this.game.bankroll - DAILY_CHIPS, hands: this.hands };
  }
}

const square = (net: number) => (net > 0 ? '🟩' : net < 0 ? '🟥' : '⬜');
/** Each hand as a coloured square, in rows of ten. */
export function squares(hands: readonly number[]): string {
  const rows: string[] = [];
  for (let i = 0; i < hands.length; i += 10) rows.push(hands.slice(i, i + 10).map(square).join(''));
  return rows.join('\n');
}

export const signedNet = (n: number): string =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 1 })}`;

/** What you paste to friends: the score and how each hand went, without giving any cards away. */
export function shareText(key: string, r: DailyResult, link: string): string {
  const out = r.hands.length < DAILY_HANDS ? ` (out of chips after ${r.hands.length} hands)` : '';
  return `Blackjack daily #${dayNumber(key)}: ${signedNet(r.net)} chips${out}\n${squares(r.hands)}\n${link}`;
}

// ----- Saving -----

export const DAILY_KEY = 'blackjack.daily.v1';

export interface DailySave {
  /** The day being played, and the moves so far. */
  current: { key: string; moves: Move[] } | null;
  results: Record<string, DailyResult>;
}

const isResult = (r: unknown): r is DailyResult => {
  const x = r as DailyResult | null;
  return (
    typeof x === 'object' && x !== null && Number.isFinite(x.net) && Array.isArray(x.hands) && x.hands.every(Number.isFinite)
  );
};

export function loadDaily(storage: ReadStorage | undefined = browserStorage()): DailySave {
  const data = readJsonObject(DAILY_KEY, storage) ?? {};
  const current = data.current as DailySave['current'];
  const results = Object.entries((data.results as object | undefined) ?? {}).filter(
    ([key, r]) => /^\d{4}-\d\d-\d\d$/.test(key) && isResult(r),
  );
  return {
    current: current && typeof current.key === 'string' && Array.isArray(current.moves) ? current : null,
    results: Object.fromEntries(results) as DailySave['results'],
  };
}

export const saveDaily = (save: DailySave, storage: WriteStorage | undefined = browserStorage()) =>
  writeJson(DAILY_KEY, save, storage);

/** Days played in a row, up to today (or yesterday, if today's isn't played yet). */
export function daysInARow(results: DailySave['results'], today: string): number {
  const played = new Set(Object.keys(results).map(dayNumber));
  let day = dayNumber(today);
  if (!played.has(day)) day--;
  let n = 0;
  while (played.has(day - n)) n++;
  return n;
}
