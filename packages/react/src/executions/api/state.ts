// The values of a state in an execution (E9-26). The contract sends them as text (`"1000.00"`, `"2026-02-01"`) or as a
// boolean, without the type of the state, and executions never imports `states` (ADR 0081). The type comes from the state
// itself (`useStateValueTypes`, its own read of `GET /v1/states/{id}`) or from the frozen definition; only when neither is
// known (no `states.view`, or the state is gone) is it read from the shape of the value, as a last resort.
import { useQueries } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { dataOrError, useApiClient, type Schemas } from '../../api';
import { formatApiNumber, formatDate, formatDateTime } from '../../design-system';

/** A count in the Brazilian pattern ("1.180"). */
export function countText(value: number): string {
  return value.toLocaleString('pt-BR');
}

/** A value of a state, as the API writes it. */
export type StateScalar = Schemas['StateScalar'];
type DataType = Schemas['DataType'];

// A number has no leading zero (`007` is a text) and a date or date and time is the full ISO form.
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** The type of the value of a state: `scale` only in a `decimal`. */
export interface StateValueType {
  type: DataType;
  scale: number | null;
}

/** How long the type of a state is kept: it never changes after the state is created (`value_type` and `scale` are fixed). */
const STATE_TYPE_STALE_MS = 5 * 60 * 1000;

/**
 * The type of the value of each state, by its id (`GET /v1/states/{id}`, read by executions itself: it never imports
 * `states`). Without `states.view`, or when the state is gone, the state has no entry and the caller falls back to the shape
 * of the value; no error shows for that.
 */
export function useStateValueTypes(stateIds: readonly string[]): ReadonlyMap<string, StateValueType> {
  const client = useApiClient();
  // The ids as text: a new array with the same ids (a caller that maps on every render) is the same list here, so `combine` keeps
  // its identity and the map is the same object while nothing changed, which the `useMemo` of the callers depend on.
  const idsKey = [...new Set(stateIds)].join(',');
  const unique = useMemo(() => (idsKey === '' ? [] : idsKey.split(',')), [idsKey]);
  const combine = useCallback(
    (results: { data?: { value_type: DataType; scale: number | null } }[]) =>
      new Map(
        results.flatMap((result, index): [string, StateValueType][] =>
          result.data ? [[unique[index]!, { type: result.data.value_type, scale: result.data.scale }]] : [],
        ),
      ),
    [unique],
  );
  return useQueries({
    queries: unique.map((id) => ({
      queryKey: ['executions', 'state-value-type', id] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => dataOrError(client.GET('/v1/states/{id}', { params: { path: { id } }, signal })),
      staleTime: STATE_TYPE_STALE_MS,
      retry: false,
    })),
    combine,
  });
}

/** The type a value looks like: a number, a date, a date and time, a boolean or, otherwise, a text. The last resort only. */
export function stateScalarType(value: StateScalar): DataType {
  if (typeof value === 'boolean') return 'boolean';
  if (NUMBER.test(value)) return value.includes('.') ? 'decimal' : 'integer';
  if (DATE.test(value)) return 'date';
  if (DATE_TIME.test(value)) return 'datetime';
  return 'text';
}

/**
 * A value of a state in the Brazilian pattern: "1.000,00", "01/02/2026", "Verdadeiro"; every decimal the API sent stays. With
 * the `type` of the state (when it is known) that decides; without it, the shape of the value does.
 */
export function stateScalarText(value: StateScalar, type?: DataType): string {
  switch (type ?? stateScalarType(value)) {
    case 'boolean':
      return value ? 'Verdadeiro' : 'Falso';
    case 'integer':
    case 'decimal':
      return formatApiNumber(value as string);
    case 'date':
      return formatDate(value as string);
    case 'datetime':
      return formatDateTime(value as string);
    default:
      return value as string;
  }
}
