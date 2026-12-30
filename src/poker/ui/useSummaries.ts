import { useEffect, useState } from 'react';
import { browserStorage } from '../../storage';
import { loadSummaries, saveSummaries, type HandSummary } from '../training/review';
import type { SavedHand } from '../training/table';
import { askCoach } from './askCoach';

const BATCH = 25;

/** Grades any hands that haven't been graded yet, a few at a time, in the background. */
export function useSummaries(hands: SavedHand[]): { summaries: Map<number, HandSummary>; left: number } {
  const [summaries, setSummaries] = useState(() => loadSummaries(browserStorage()));
  const [skipped, setSkipped] = useState(0);
  useEffect(() => {
    let current = true;
    const run = async () => {
      const known = loadSummaries(browserStorage());
      const todo = hands.filter((h) => !known.has(h.at)).reverse();
      let failures = 0;
      for (let i = 0; i < todo.length && current; i += BATCH) {
        const answers = await Promise.allSettled(todo.slice(i, i + BATCH).map((hand) => askCoach({ type: 'summarise', hand })));
        for (const answer of answers) {
          if (answer.status === 'fulfilled') known.set(answer.value.at, answer.value);
          else failures++; // a hand that can't be replayed is left out
        }
        if (!current) return;
        saveSummaries(known, hands, browserStorage());
        setSummaries(new Map(known));
        setSkipped(failures);
      }
    };
    void run();
    return () => {
      current = false;
    };
  }, [hands]);
  const graded = hands.filter((h) => summaries.has(h.at)).length;
  return { summaries, left: hands.length - graded - skipped };
}
