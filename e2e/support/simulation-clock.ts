// The clock of the simulated servers. By default it is the machine's; a visual capture freezes it (the same instant the
// browser clock is fixed to), so that the dates the simulation writes (alerts, runs) do not depend on the time of day.
let frozenAt: number | null = null;
let ticks = 0;

/**
 * The current instant of the simulated server, in milliseconds. Frozen, it still moves 1 ms at each reading: the simulation
 * orders events by their instant and two writes in the same millisecond would tie, which a real clock never does for long.
 * The drift stays far below a minute, so the texts "há N min" do not change.
 */
export function simulationNow(): number {
  if (frozenAt === null) return Date.now();
  ticks += 1;
  return frozenAt + ticks;
}

/** Freezes the simulated server clock at `instant` (milliseconds), or releases it with `null`. One test at a time per worker. */
export function freezeSimulationClock(instant: number | null): void {
  frozenAt = instant;
  ticks = 0;
}
