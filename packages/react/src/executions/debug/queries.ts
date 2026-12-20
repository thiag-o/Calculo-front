// The data of the "Depurar" screen (E11-22): the analysis of the frozen definition, the records of the same error group and
// the first record of a group (the "Depurar o primeiro" of the panel). No route is new (E11-9 of the back).
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { dataOrError, toWrittenDefinition, useApiClient, type Schemas } from '../../api';
import { buildRecordsQuery, executionKey, useExecutionRecords, type ExecutionDefinition, type ExecutionRecordFilter, type RecordFailureCode } from '../api';

/** An error group: the node (`null` in the batch source) and the code. */
export interface DebugGroup {
  nodeId: string | null;
  code: RecordFailureCode;
}

/** The analysis of the frozen definition of an execution: `['executions', id, 'analysis']`. */
export function debugAnalysisKey(executionId: string) {
  return [...executionKey(executionId), 'analysis'] as const;
}

/**
 * The analysis of the definition the execution ran (`POST /v1/workflows/{id}/draft/analysis`, `workflows.edit` or
 * `traces.view`, B313): what each block reads, who produces each name and the Input of each group, for the links of the
 * canvas and the inputs of the panel. Nothing is saved. The frozen definition never changes, so it is analyzed once; a
 * refusal or a failure is not tried again: the screen goes on without the links.
 */
export function useDefinitionAnalysis(executionId: string, workflowId: string | undefined, definition: ExecutionDefinition['definition'] | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: debugAnalysisKey(executionId),
    queryFn: ({ signal }) =>
      dataOrError(client.POST('/v1/workflows/{id}/draft/analysis', { params: { path: { id: workflowId! } }, body: { definition: toWrittenDefinition(definition!) }, signal })),
    enabled: workflowId !== undefined && definition !== undefined,
    staleTime: Infinity,
    retry: false,
    // A refusal is not asked again for each record (the screen mounts again): only "Tentar de novo" reads it again.
    retryOnMount: false,
    refetchOnWindowFocus: false,
  });
}

/** The records with the error of the group: status `error`, the node (or none) and the code. */
export function groupFilter(group: DebugGroup): ExecutionRecordFilter {
  return { statuses: ['error'], ...(group.nodeId ? { nodeId: group.nodeId } : { withoutNode: true }), code: group.code };
}

/** The records of the error group of the record on screen (`null`: the record has no error, nothing is asked). */
export function useGroupRecords(executionId: string, group: DebugGroup | null) {
  return useExecutionRecords(executionId, group ? groupFilter(group) : {}, group !== null);
}

/**
 * The first record of an error group that has a trace (`result_key`), read from the first page of the group: `null` when no
 * record of the page has one (the key errors are never calculated).
 */
export function useFirstRecordOfGroup(executionId: string) {
  const client = useApiClient();
  return useCallback(
    async (group: DebugGroup, signal?: AbortSignal): Promise<string | null> => {
      const page: Schemas['ExecutionRecordList'] = await dataOrError(
        client.GET('/v1/executions/{id}/records', { params: { path: { id: executionId }, query: buildRecordsQuery(groupFilter(group), null) }, signal }),
      );
      return page.items.find((record) => record.result_key !== null)?.result_key ?? null;
    },
    [client, executionId],
  );
}
