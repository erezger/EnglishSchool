'use client';

import { useCallback, useRef } from 'react';
import { canEarnToday, capLeft } from './earning';
import { todayStr } from './review';

/**
 * For practice pages: `earnToday(key, amount)` returns what this item will pay now — `amount` the
 * first time today (less if today's coin cap is nearly used up), 0 after that. Pass the same key to `payDaily` inside the progress op, which is
 * what really guards against paying twice.
 */
export function useEarnToday(data: Record<string, unknown>) {
  const ref = useRef(data);
  ref.current = data;
  const claimed = useRef(new Set<string>());
  // coins promised since the last render (the data catches up on the next one)
  const spent = useRef(0);
  const seen = useRef(data);
  if (seen.current !== data) {
    seen.current = data;
    spent.current = 0;
  }
  return useCallback((key: string, amount: number): number => {
    const tag = `${todayStr()}:${key}`;
    if (amount <= 0 || claimed.current.has(tag) || !canEarnToday(ref.current, key)) return 0;
    claimed.current.add(tag);
    const paid = Math.min(amount, capLeft(ref.current) - spent.current);
    spent.current += Math.max(0, paid);
    return Math.max(0, paid);
  }, []);
}
