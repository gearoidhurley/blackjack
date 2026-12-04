// Shared pieces of the possible-sessions chart: its colours, what it draws
// for each setup, and the sentence about a session you tap.
import type { SessionPaths } from '../../sim/sessions';
import { chips, signedChips } from './readable';

export interface ChartSetup {
  name: string;
  /** Line colour (checked for colour-blind separation against the felt and each other). */
  color: string;
  paths: SessionPaths;
}

export interface Selected {
  setup: number;
  line: number;
}

/** Colours: your setup, the one you compare with, and sessions that went broke. */
export const SETUP_COLORS = ['#c0952c', '#5a9cf0'] as const;
export const BROKE_COLOR = '#f0527c';

/** What the session you tapped did. */
export function describeSession(setup: ChartSetup, line: number, unit: number): string {
  const { paths } = setup;
  const d = paths.details[line];
  const start = paths.bankroll * unit;
  const who = `Session ${line + 1}${setup.name ? ` (${setup.name})` : ''}`;
  if (d.brokeAt !== null)
    return `${who}: went broke after ${chips(d.brokeAt)} hands. Its biggest drop was ${chips(d.drawdown * unit)} chips.`;
  return `${who}: finished at ${chips(d.final * unit)} chips (${signedChips(d.final * unit - start)}). Lowest point ${chips(d.lowest * unit)} chips; biggest drop from a high ${chips(d.drawdown * unit)} chips.`;
}
