import { ApiError, type Schemas } from '../../../api';

/** The origin without a result of a `409 dependency_result_missing` (C4), or `null` for any other error. */
export function missingDependency(error: unknown): Schemas['DependencyRef'] | null {
  if (!(error instanceof ApiError) || error.code !== 'dependency_result_missing') return null;
  return (error.body as Partial<Schemas['DependencyProblem']> | undefined)?.dependency ?? null;
}
