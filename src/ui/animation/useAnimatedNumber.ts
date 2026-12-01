import { useEffect, useRef, useState } from 'react';

/**
 * Smoothly counts from the previous value to `target` (used for the bankroll),
 * easing out so it slows down as it arrives. Uses a timer that reads the real
 * clock, so it still finishes correctly if the tab is in the background.
 */
export function useAnimatedNumber(target: number, durationMs: number): number {
  const [value, setValue] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    const from = current.current;
    if (durationMs === 0 || from === target) {
      current.current = target;
      setValue(target);
      return;
    }
    const start = performance.now();
    const timer = setInterval(() => {
      const progress = Math.min(1, (performance.now() - start) / durationMs);
      const eased = 1 - (1 - progress) ** 3;
      // Whole numbers while moving; the exact value (maybe a half chip) at the end.
      const next = progress < 1 ? Math.round(from + (target - from) * eased) : target;
      current.current = next;
      setValue(next);
      if (progress >= 1) clearInterval(timer);
    }, 16);
    return () => clearInterval(timer);
  }, [target, durationMs]);

  return value;
}
