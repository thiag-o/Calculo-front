import { useEffect, useState } from 'react';

/** The current time, read again every `intervalMs` (1 min by default), so "há 2 h" keeps up while the screen is open. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
