import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dataOrError, useApiClient } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { EXECUTION_LISTS_KEY, executionKey } from '../api';

/**
 * The form field that carries the corrected file of a dataset (`files[<dataset_id>]`, contract `FailureRetryUpload`).
 */
export function fileFieldName(datasetId: string): string {
  return `files[${datasetId}]`;
}

/** The corrected files by dataset id: no entry for a dataset that keeps the file it read. */
export type CorrectedFiles = Readonly<Record<string, File>>;

/** The `multipart/form-data` body of the contract: one `.xlsx` per dataset, in the field `files[<dataset_id>]`. */
function multipartBody(files: CorrectedFiles): FormData {
  const form = new FormData();
  for (const [datasetId, file] of Object.entries(files)) form.append(fileFieldName(datasetId), file, file.name);
  return form;
}

/**
 * Reprocesses the failures of a finished execution (`POST /v1/executions/{id}/failure-retries`, E11-6). Without corrected
 * files it sends the empty JSON body `{}`; with them, a `multipart/form-data` with the field `files[<dataset_id>]` of each.
 * The new execution (`pending`) goes to the cache under its id; the origin is read again (its `derived_executions` gained
 * one) and so are the lists. Errors are `ApiError`: `409 no_failed_records`, `409 execution_not_reprocessable`,
 * `409 execution_not_finished`, `409 workflow_busy`, `413 file_too_large`, `422 excel_file_unreadable` and
 * `422 dataset_not_excel`.
 */
export function useRetryFailures(originId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (files: CorrectedFiles) => {
      const params = { path: { id: originId } };
      if (Object.keys(files).length === 0) return dataOrError(client.POST('/v1/executions/{id}/failure-retries', { params, body: {} }));
      // The form goes whole through the serializer: the browser sets the content type with the boundary.
      return dataOrError(
        client.POST('/v1/executions/{id}/failure-retries', { params, body: {}, bodySerializer: () => multipartBody(files) }),
      );
    },
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (execution, _files, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return;
      queryClient.setQueryData(executionKey(execution.id), execution);
      // Not awaited: the panel of the new execution opens without waiting for them.
      void queryClient.invalidateQueries({ queryKey: executionKey(originId), exact: true });
      void queryClient.invalidateQueries({ queryKey: EXECUTION_LISTS_KEY });
    },
  });
}
