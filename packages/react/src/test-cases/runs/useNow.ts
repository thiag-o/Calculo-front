import { useEffect, useState } from 'react';

/** The current time, read again every `intervalMs` (30 s by default), so "rodados há 1 min" keeps up while the screen is open. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
