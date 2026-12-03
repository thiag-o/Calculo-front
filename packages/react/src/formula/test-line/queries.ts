import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { dataOrError, useApiClient, type Schemas } from '../../api';

/** The problems of a test line and the names valid in it (generated from the contract). */
export type TestLineAnalysis = Schemas['TestLineAnalysis'];
/** The names valid in a test line: inputs (with the fields of a list), parameters, State blocks and outputs. */
export type TestLineNames = Schemas['TestLineNames'];
/** A problem of a test line, with `start` and `end` in code points (generated from the contract). */
export type TestLineProblem = Schemas['TestLineProblem'];

/** The analysis runs 400 ms after the last change, as the draft analysis (E4-23). */
export const LINE_ANALYSIS_DELAY_MS = 400;

/**
 * Cache key of the analysis of one line against one revision. A POST without effect is a query (ADR 0025); under the
 * workflow's test cases (`['test-cases', workflowId, …]`), and never kept (`gcTime: 0`).
 */
export function testLineAnalysisKey(workflowId: string, revision: number, line: string) {
  return ['test-cases', workflowId, 'line-analysis', revision, line] as const;
}

/** An analysis that came back, with the line it was computed on (its positions belong to that text). */
export interface AnalyzedLine {
  line: string;
  analysis: TestLineAnalysis;
}

/**
 * The analysis of the line (`POST /v1/workflows/{id}/test-cases/line-analysis`): the line as it is when the field mounts,
 * then 400 ms after the last change. Returns the last analysis that came back (it stays while the next one runs, and after
 * a failure, so the autocomplete keeps its names), the error of the last request and `retry`. `enabled: false` (read-only
 * field) asks nothing: the route requires `test_cases.edit` or `client_test_cases.edit`.
 */
export function useTestLineAnalysis(workflowId: string, revision: number, line: string, enabled: boolean) {
  const client = useApiClient();
  const [target, setTarget] = useState(line);

  useEffect(() => {
    if (line === target) return;
    const timer = setTimeout(() => setTarget(line), LINE_ANALYSIS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [line, target]);

  const query = useQuery({
    queryKey: testLineAnalysisKey(workflowId, revision, target),
    queryFn: async ({ signal }): Promise<AnalyzedLine> => ({
      line: target,
      analysis: await dataOrError(
        client.POST('/v1/workflows/{id}/test-cases/line-analysis', {
          params: { path: { id: workflowId } },
          body: { revision, line: target },
          signal,
        }),
      ),
    }),
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });

  // The last analysis that came back, for this workflow: kept through the next request and through a failure.
  const [last, setLast] = useState<{ workflowId: string; result: AnalyzedLine } | null>(null);
  const arrived = query.data && !query.isPlaceholderData ? query.data : null;
  if (arrived && (last?.result !== arrived || last.workflowId !== workflowId)) {
    // Adjusting state during render (React's pattern for deriving from a new result), without an extra effect pass.
    setLast({ workflowId, result: arrived });
  }

  return {
    analyzed: arrived ?? (last?.workflowId === workflowId ? last.result : null),
    error: query.isError ? query.error : null,
    retry: () => void query.refetch(),
  };
}
