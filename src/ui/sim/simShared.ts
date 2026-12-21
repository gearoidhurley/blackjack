// Small helpers shared by the Simulator page's tabs.
import { useEffect, useRef, useState } from 'react';
import { tableRulesOf, type Settings } from '../../settings/settings';
import { effectiveUnit } from '../../settings/trainerSettings';
import { runInBackground, type Run } from '../../sim/runner';
import type { SimConfig, SimResult, SimRules } from '../../sim/simulate';

export const simRulesOf = (settings: Settings): SimRules => ({
  ...tableRulesOf(settings),
  penetration: settings.penetration,
});

/** Your bet unit in chips (your own, or the table minimum). */
export const unitOf = (settings: Settings) => effectiveUnit(settings.betUnit, settings.minBet);

export const HAND_OPTIONS = [100_000, 1_000_000, 5_000_000, 20_000_000] as const;
export const DEFAULT_HANDS = 1_000_000;

const minus = '−';

/** "+0.52%" / "−0.43%". */
export function pct(share: number, digits = 2): string {
  const v = share * 100;
  const text = Math.abs(v).toFixed(digits);
  if (Number(text) === 0) return `${(0).toFixed(digits)}%`;
  return `${v < 0 ? minus : '+'}${text}%`;
}

/** A size with no sign: "0.43%". */
export const pctSize = (share: number, digits = 2) => `${Math.abs(share * 100).toFixed(digits)}%`;

/** Signed number with a fixed number of decimals: "+1.3", "−0.4". */
export function signed(v: number, digits = 1): string {
  const text = Math.abs(v).toFixed(digits);
  if (Number(text) === 0) return (0).toFixed(digits);
  return `${v < 0 ? minus : '+'}${text}`;
}

export const whole = (n: number) => Math.round(n).toLocaleString('en-US');
export const money = (n: number) => `${n < 0 ? minus : ''}${whole(Math.abs(n))}`;
export const signedMoney = (n: number) => (Math.round(n) === 0 ? '0' : `${n < 0 ? minus : '+'}${whole(Math.abs(n))}`);

/** "House edge 0.43%" or "Player edge 0.52%". */
export const edgeName = (edge: number) => (edge < 0 ? 'House edge' : 'Player edge');

export interface RunState {
  running: boolean;
  /** 0-1. */
  progress: number;
  error: string | null;
}

/**
 * Run simulation jobs in the background worker, one batch at a time. Starting
 * a new batch cancels the one before; leaving the page cancels too.
 */
export function useSimRunner() {
  const [state, setState] = useState<RunState>({
    running: false,
    progress: 0,
    error: null,
  });
  const current = useRef<Run | null>(null);

  useEffect(() => () => current.current?.cancel(), []);

  const run = async (jobs: SimConfig[], share: [number, number] = [0, 1]): Promise<SimResult[] | null> => {
    current.current?.cancel();
    setState({ running: true, progress: share[0], error: null });
    const r = runInBackground(jobs, (done) =>
      setState((s) => ({
        ...s,
        progress: share[0] + done * (share[1] - share[0]),
      })),
    );
    current.current = r;
    try {
      const results = await r.results;
      if (current.current === r) {
        current.current = null;
        if (share[1] >= 1) setState({ running: false, progress: 1, error: null });
      }
      return results;
    } catch (e) {
      if (current.current === r) current.current = null;
      const message = e instanceof Error ? e.message : String(e);
      setState({
        running: false,
        progress: 0,
        error: message === 'cancelled' ? null : message,
      });
      return null;
    }
  };

  const cancel = () => {
    current.current?.cancel();
    current.current = null;
    setState({ running: false, progress: 0, error: null });
  };

  /** Mark a multi-step run finished (when the last step's share ended before 1). */
  const finish = () => setState({ running: false, progress: 1, error: null });

  return { ...state, run, cancel, finish };
}
