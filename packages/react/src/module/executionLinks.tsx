// What the module adds to the address and to the providers for the composite execution (epic 13).
import type { ReactNode } from 'react';
import { ComponentSimulationProvider } from '../editor';

/** The record whose drawer the panel of an execution opens (`/executions/:id?record=<result_key>`, E13-18, ADR 0097). */
const RECORD_PARAM = 'record';
/** The `result_key` of the contract: a SHA-256 in hexadecimal. */
const RESULT_KEY = /^[0-9a-f]{64}$/;

/** The record of the address, or `undefined`. The address is the person's to edit: anything that is not a `result_key` is ignored. */
export function readRecordKey(search: string): string | undefined {
  const value = new URLSearchParams(search).get(RECORD_PARAM);
  return value !== null && RESULT_KEY.test(value) ? value : undefined;
}

/** The query of the panel address that opens that record; `''` without a record. */
export function recordSearch(target?: { resultKey: string }): string {
  return target ? `?${new URLSearchParams({ [RECORD_PARAM]: target.resultKey }).toString()}` : '';
}

/**
 * The way to the panel of a simulation started from inside a workflow screen: **Simular com a v2** of a component (ADR 0108) and
 * **Simular** of a missing result in "Calcular" (E13-47), in the editor and in the screen of a version. Without a route to the
 * panel, there is no provider; without `executions.view`, the simulation is created and the notice says so.
 */
export function SimulationRoute({
  openExecution,
  canOpenExecution,
  children,
}: {
  openExecution: ((id: string) => void) | undefined;
  canOpenExecution: boolean;
  children: ReactNode;
}) {
  return openExecution ? <ComponentSimulationProvider simulation={{ openExecution, canOpenExecution }}>{children}</ComponentSimulationProvider> : children;
}
