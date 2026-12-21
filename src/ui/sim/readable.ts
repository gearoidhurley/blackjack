// Turning simulation numbers into plain English: the one-line verdict at the
// top of the results, and sensible rounding for chips and percentages.
import { bankrollForRisk, riskOfRuin } from '../../sim/risk';
import type { SimResult } from '../../sim/simulate';

const minus = '−';

/**
 * Chips, rounded the way a person would say them: whole chips below 1,000,
 * then three significant figures (24,901 → 24,900; 1,234,567 → 1,230,000).
 * Small amounts keep one decimal so they don't all show as 0.
 */
export function chips(n: number): string {
  const a = Math.abs(n);
  let text: string;
  if (a < 9.95 && a >= 0.05 && !Number.isInteger(Math.round(a * 10) / 10)) text = a.toFixed(1);
  else if (a < 1000) text = Math.round(a).toLocaleString('en-US');
  else {
    const digits = Math.floor(Math.log10(a)) + 1;
    const step = 10 ** (digits - 3);
    text = (Math.round(a / step) * step).toLocaleString('en-US');
  }
  return (n < 0 && text !== '0' && text !== '0.0' ? minus : '') + text;
}

/** "+24,900" / "−310" / "0". */
export function signedChips(n: number): string {
  const text = chips(n);
  if (text === '0' || text === '0.0') return '0';
  return n > 0 ? `+${text}` : text;
}

/** A chance as people say it: "under 0.1%", "0.4%", "23%", "100%". */
export function chance(p: number): string {
  if (p >= 0.9995) return '100%';
  if (p < 0.001) return 'under 0.1%';
  if (p < 0.01) return `${(p * 100).toFixed(1)}%`;
  if (p > 0.99) return 'over 99%';
  return `${Math.round(p * 100)}%`;
}

/** An edge with its sign and no trailing zeros beyond two places: "+0.13%", "−0.5%". */
export function edgeText(edge: number): string {
  const v = Math.round(edge * 10000) / 100;
  if (v === 0) return '0%';
  return `${v < 0 ? minus : '+'}${Math.abs(v)}%`;
}

export type Tone = 'good' | 'warn' | 'bad';

export interface Headline {
  edge: number;
  /** ± for a 95% range around the edge. */
  margin: number;
  /** Average result per hour in chips. */
  perHour: number;
  /** Chance of losing the bankroll. */
  risk: number;
  /** Chips needed for a 5% risk, or null when no bankroll is enough (no edge). */
  bankrollFor5: number | null;
  /** Hands until skill beats luck, or null (no edge). */
  handsToBeatLuck: number | null;
}

/** Why the risk card and the share of sessions going broke are different numbers. */
export function riskVersusSessions(risk: number, brokeShare: number, length: number): string {
  const sessions = `In these ${chips(length)}-hand sessions, ${chance(brokeShare)} went broke`;
  if (risk - brokeShare < 0.02) return `${sessions}, about the same as the ${chance(risk)} risk above: most of the danger comes early.`;
  return `${sessions}. The ${chance(risk)} risk above is higher because it never stops the clock: it’s the chance of ever going broke if you keep playing. Pick longer sessions and this number climbs towards it.`;
}

/** The four headline numbers (in chips) for a bankroll and a pace. */
export function headlineOf(r: SimResult, unit: number, bankrollChips: number, handsPerHour: number): Headline {
  const needed = bankrollForRisk(r.evPerHand, r.sdPerHand, 0.05);
  return {
    edge: r.edge,
    margin: r.edgeMargin95,
    perHour: r.evPerHand * handsPerHour * unit,
    risk: riskOfRuin(r.evPerHand, r.sdPerHand, bankrollChips / unit),
    bankrollFor5: needed === null ? null : needed * unit,
    handsToBeatLuck: r.evPerHand > 0 ? (r.sdPerHand / r.evPerHand) ** 2 : null,
  };
}

/**
 * One sentence that sums it all up, and its colour:
 * green = an edge and a safe bankroll; amber = an edge but real risk (or an
 * edge too small to be sure of); red = the house is ahead, or you'd most
 * likely go broke.
 */
export function verdict(h: Headline, mode: 'flat' | 'count', bankrollChips: number): { tone: Tone; text: string } {
  const doing = mode === 'count' ? 'Counting this way' : 'Playing this way';
  const size = h.edge < 0.005 ? 'a small edge' : 'an edge';
  const edge = edgeText(h.edge);
  const bank = chips(bankrollChips);
  if (h.edge <= 0) {
    return {
      tone: 'bad',
      text: `The casino has the edge (${edge.replace(minus, '')}): on average you’d lose about ${chips(-h.perHour)} chips an hour, and with the house ahead any bankroll runs out if you keep playing.`,
    };
  }
  // The edge is real only if the whole 95% range is above zero.
  const unsure = h.edge - h.margin <= 0;
  const caveat = unsure ? ' The edge is so small the simulation can’t be sure it’s there: try more hands.' : '';
  if (h.risk >= 0.5) {
    return {
      tone: 'bad',
      text: `${doing} gives you ${size} (${edge}), but with ${bank} chips you’d most likely go broke before it pays off (${chance(h.risk)} risk).${caveat}`,
    };
  }
  if (h.risk > 0.05 || unsure) {
    const risk =
      h.risk > 0.05
        ? `, but there’s a ${chance(h.risk)} chance of losing your ${bank} chips first. About ${chips(h.bankrollFor5!)} chips would bring that down to 5%.`
        : `, with a ${chance(h.risk)} risk of losing your ${bank} chips.`;
    return { tone: 'warn', text: `${doing} gives you ${size} (${edge})${risk}${caveat}` };
  }
  return {
    tone: 'good',
    text: `${doing} gives you ${size} (${edge}), worth about ${chips(h.perHour)} chips an hour, with only a ${chance(h.risk)} risk of losing your ${bank} chips.`,
  };
}
