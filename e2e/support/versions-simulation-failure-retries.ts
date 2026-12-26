// Epic 11 simulated API: **Reprocessar falhas** (only the keys that failed, JSON or with the corrected files).
import { createHash, randomUUID } from 'node:crypto';
import type { Request } from '@playwright/test';
import type { ParameterValues } from '../epic-7/support/engine';
import { EXAMPLES } from './contract';
import { CORRECTED_FACTORS_COLUMNS, REPEATED_FACTORS } from './failures-campaign';
import { readCorrectedFiles, readCorrectedSheet } from './reprocessing-simulation';
import { type StoredExecution, type Caller, type RouteResponse, OUTPUT_DAYS } from './versions-simulation-model';
import { json, problem, isMultipart, iso } from './versions-simulation-http';
import { datasetBody } from './versions-simulation-engine';
import { SimulationConfirmations } from './versions-simulation-confirmation';

export class SimulationFailureRetries extends SimulationConfirmations {
  /** **Reprocessar falhas** (E11-9): only the keys that failed, on the frozen definition of the origin; JSON or with the corrected files. */
  protected retryFailures(origin: StoredExecution, request: Request, caller: Caller): RouteResponse {
    const { body: originBody } = origin;
    if (!['batch', 'reprocessing', 'failure_retry'].includes(originBody.mode)) return problem(EXAMPLES.ExecutionNotReprocessable);
    if (!this.isFinal(this.current(origin))) return problem(EXAMPLES.ExecutionNotFinished);
    const workflow = this.workflows.find((each) => each.id === originBody.workflow_id);
    if (!workflow) return problem(EXAMPLES.NotFound);
    const failed = origin.records.filter((record) => record.status === 'error' && record.resultKey !== null && !origin.dismissals.has(record.resultKey));
    if (failed.length === 0) return problem(EXAMPLES.NoFailedRecords);
    const files = isMultipart(request) ? readCorrectedFiles(request.headers()['content-type'] ?? '', request.postDataBuffer()) : [];
    // The corrected sheet is read: without the columns the Fonte block asks for it is refused as unreadable; with them, the run
    // reads the category in one row only if no key repeats in it (failures-campaign.ts).
    let corrected = false;
    for (const file of files.filter((each) => each.datasetId === REPEATED_FACTORS.id)) {
      const sheet = readCorrectedSheet(file.content, CORRECTED_FACTORS_COLUMNS, 'categoria');
      if ('missing' in sheet) return problem({ ...EXAMPLES.ExcelFileUnreadable, fields: { [`files[${file.datasetId}]`]: `Falta a coluna ${sheet.missing.join(', ')}.` } });
      corrected ||= sheet.corrected;
    }

    const execution = this.run(workflow, origin.definition, originBody.parameters as ParameterValues, caller, {
      mode: 'failure_retry',
      revision: originBody.draft_revision,
      version: originBody.workflow_version,
      file: null,
      only: new Set(failed.map((record) => record.resultKey!)),
      corrected,
    });
    const delivered = execution.records.filter((record) => record.status === 'ok' || record.status === 'ok_with_warnings');
    execution.csv = this.csv(execution, delivered);
    execution.body = {
      ...execution.body,
      origin_execution: { id: originBody.id, mode: originBody.mode, created_at: originBody.created_at },
      output: { available: true, expires_at: iso(this.now() + OUTPUT_DAYS * 24 * 60 * 60 * 1000), rows: delivered.length },
      // Without a corrected file, the files the run read (the same as the origin's).
      files_read: files.length === 0 ? execution.body.files_read : files.flatMap((file) => {
        const dataset = this.catalog.find((each) => each.id === file.datasetId);
        if (!dataset) return [];
        return [
          {
            dataset_id: dataset.id,
            dataset_name: dataset.name,
            excel_file_id: datasetBody(dataset).excel_file_id ?? randomUUID(),
            file_name: file.fileName,
            sha256: createHash('sha256').update(`${file.fileName}:${file.bytes}`).digest('hex'),
            corrected: true,
            initial_value_only: false,
          },
        ];
      }),
    };
    originBody.derived_executions = [...(originBody.derived_executions ?? []), { id: execution.body.id, mode: 'failure_retry', status: execution.body.status, created_at: execution.body.created_at }];
    return json(202, execution.body);
  }
}
