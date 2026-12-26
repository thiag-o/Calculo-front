import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { dataOrError, useApiClient, type Schemas } from '../../api';
import { EXECUTIONS_KEY } from '../api';
import { readParameters } from '../parameter-form';
import { blockedReason, type ExecutionPlanItem } from './messages';

/** The body of the plan (generated from the contract). */
export type ExecutionPlanRequest = Schemas['ExecutionPlanRequest'];
type ParameterValue = Schemas['ParameterValue'];

/** The pause after the last change of a parameter before the plan is asked (E13-46). */
export const PLAN_DELAY_MS = 400;

/** Under `['executions', 'plan', workflowId, body]`: a preview, read again at every opening. */
export function executionPlanKey(workflowId: string, body: ExecutionPlanRequest) {
  return [...EXECUTIONS_KEY, 'plan', workflowId, body] as const;
}

export interface ExecutionPlanOptions {
  mode: 'batch' | 'simulation';
  /** The values of the parameters as the form reads them, or `null` while they are not valid: nothing is asked then. */
  parameters: Readonly<Record<string, ParameterValue>> | null;
  /** The published version (batch) or the simulated one; `undefined` in a simulation is the saved draft. */
  version?: number;
  /** `false` while what is run is not known yet (the version or the draft is being read). Default: `true`. */
  enabled?: boolean;
}

/** `idle`: nothing asked (invalid parameters, or not enabled). `loading`: waiting for the pause or the answer. */
export type ExecutionPlanState =
  | { status: 'idle' | 'loading'; items: undefined }
  | { status: 'error'; items: undefined; retry: () => void; retrying: boolean }
  | { status: 'ready'; items: readonly ExecutionPlanItem[] };

/**
 * The value, `PLAN_DELAY_MS` after its last change; `null` from the change until then, even when it comes back to what was
 * settled before (what was asked then is gone).
 */
function useSettled(value: string | null): string | null {
  const [settled, setSettled] = useState<string | null>(null);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setSettled(null);
  }
  useEffect(() => {
    if (value === null) return undefined;
    const timer = setTimeout(() => setSettled(value), PLAN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return seen === value ? settled : null;
}

/**
 * The plan of the origins (`POST /v1/workflows/{id}/execution-plan`, C4) for the "Executar lote" and "Simular" dialogs: asked
 * `PLAN_DELAY_MS` after the last change of the parameters, and only while they are valid. An answer for parameters that are
 * not the current ones is never shown. A failure is a state, not an exception: the trigger does not depend on the plan.
 */
export function useExecutionPlan(workflowId: string, options: ExecutionPlanOptions): ExecutionPlanState {
  const client = useApiClient();
  const { mode, parameters, version, enabled = true } = options;
  const askable = enabled && parameters !== null && (mode === 'simulation' || version !== undefined);
  const body = useMemo<ExecutionPlanRequest>(
    () => ({ mode, parameters: parameters ?? {}, ...(version === undefined ? {} : { version }) }),
    [mode, parameters, version],
  );
  const bodyKey = askable ? JSON.stringify(body) : null;
  const settled = useSettled(bodyKey);
  const current = bodyKey !== null && settled === bodyKey;
  const query = useQuery({
    queryKey: executionPlanKey(workflowId, body),
    queryFn: ({ signal }) => dataOrError(client.POST('/v1/workflows/{id}/execution-plan', { params: { path: { id: workflowId } }, body, signal })),
    enabled: current,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  if (bodyKey === null) return { status: 'idle', items: undefined };
  if (!current) return { status: 'loading', items: undefined };
  // Retrying a query with no data goes back to `pending` (TanStack Query v5): the failure stays until the new answer, so the
  // note and its button (with the focus) do not leave the page on the click.
  if (query.data === undefined && query.errorUpdateCount > 0) {
    return { status: 'error', items: undefined, retry: () => void query.refetch(), retrying: query.isFetching };
  }
  if (query.data === undefined) return { status: 'loading', items: undefined };
  return { status: 'ready', items: query.data.items };
}

export interface FormExecutionPlanOptions extends Omit<ExecutionPlanOptions, 'parameters'> {
  /** The parameters declared by what is run, and the values typed in the form. */
  declared: Parameters<typeof readParameters>[0];
  values: Parameters<typeof readParameters>[1];
}

/**
 * The plan of the origins of a dialog with a parameter form ("Executar lote" and "Simular"): asked while the typed values read
 * well. `blocked` is why the trigger is disabled when an origin is blocked; the plan never stops it otherwise.
 */
export function useFormExecutionPlan(workflowId: string, { declared, values, ...options }: FormExecutionPlanOptions) {
  const parameters = useMemo(() => {
    const reading = readParameters(declared, values);
    return reading.ok ? reading.parameters : null;
  }, [declared, values]);
  const plan = useExecutionPlan(workflowId, { ...options, parameters });
  return { plan, blocked: blockedReason(plan.items) };
}
