// The clock of the simulated servers. By default it is the machine's; a visual capture freezes it (the same instant the
// browser clock is fixed to), so that the dates the simulation writes (alerts, runs) do not depend on the time of day.
let frozenAt: number | null = null;
let ticks = 0;

/**
 * The current instant of the simulated server, in milliseconds. Frozen, the first reading is exactly the frozen instant and each
 * next one moves 1 ms: the simulation orders events by their instant and two writes in the same millisecond would tie, which a
 * real clock never does for long. The drift stays far below a minute, so the texts "há N min" do not change, and a freeze per
 * test (the `page` fixture of the visual proof) makes the drift of a given reading the same at each run.
 */
export function simulationNow(): number {
  if (frozenAt === null) return Date.now();
  const instant = frozenAt + ticks;
  ticks += 1;
  return instant;
}

/** Freezes the simulated server clock at `instant` (milliseconds), or releases it with `null`. One test at a time per worker. */
export function freezeSimulationClock(instant: number | null): void {
  frozenAt = instant;
  ticks = 0;
}
