import { memo, type ReactNode } from 'react';
import { ApiError } from '../../../api';
import { DATASET_TYPE_LABELS, useDatasetList } from '../../../catalog';
import { textClasses } from '../../../design-system';
import { NewerDependencyDot } from '../../dependencies/version-notice';
import { useDraftEditor, type DraftSymbol } from '../../draft';
import { batchSourceBarRows, type BatchSource, type BatchSourceBarRow } from './batchSource';
import { KeyIcon } from './icons';
import { BATCH_SOURCE_TITLE, DATASET_LOAD_FAILED, DATASET_NO_PERMISSION, LOADING_DATASET, UNKNOWN_DATASET, datasetsErrorMessage, resultOriginLabel } from './messages';
import './batch-source.css';

export interface BatchSourceBarProps {
  source: BatchSource;
  /** The symbols of the analysis: the type of each variable brought (origin `batch_source`). */
  symbols: readonly DraftSymbol[];
  /** Selected on the canvas (estilos §8: border and 1px outline in gray-1000). */
  selected?: boolean;
  /** The problems mark of the header (the canvas draws the same one in every node). */
  problems?: ReactNode;
  /** What anchors the links of a variable (the canvas puts a React Flow handle here); nothing by default. */
  renderHandle?: (row: BatchSourceBarRow) => ReactNode;
}

/** What stands in the place of the dataset name: loading, the reason the read failed (never a loading with no end) or unknown. */
function datasetLabel(datasets: { isError: boolean; isSuccess: boolean; error: unknown }): string {
  if (datasets.isError) {
    if (datasets.error instanceof ApiError && datasets.error.code === 'no_permission') return DATASET_NO_PERMISSION;
    return `${DATASET_LOAD_FAILED}. ${datasetsErrorMessage(datasets.error)}`;
  }
  return datasets.isSuccess ? UNKNOWN_DATASET : LOADING_DATASET;
}

/**
 * The Fonte do lote bar of the canvas (E5-17), in the place of the Entradas bar when the workflow has a batch source: the
 * origin (the dataset, with its type, or "Resultado de {workflow} · v1", E13-44), and the variables brought, the key ones with the key icon. It uses the canvas bar classes,
 * so it looks like the Entradas and Saída bars beside it.
 */
export const BatchSourceBar = memo(function BatchSourceBar({ source, symbols, selected = false, problems, renderHandle }: BatchSourceBarProps) {
  const { definition, workflowDependencies } = useDraftEditor();
  const datasets = useDatasetList();
  const alias = source.dependency ?? null;
  const declared = alias === null ? undefined : definition.dependencies.find((candidate) => candidate.alias === alias);
  let result: string | null = null;
  if (alias !== null) {
    const usage = workflowDependencies.find((candidate) => candidate.alias === alias && candidate.workflow_id === declared?.workflow_id);
    result = declared ? resultOriginLabel(usage?.workflow_name ?? alias, declared.version) : `Resultado de ${alias}`;
  }
  const dataset = datasets.data?.find((candidate) => candidate.id === source.dataset_id);
  const rows = batchSourceBarRows(source, symbols);
  return (
    <div className="fc-canvas-bar fc-batch-source-bar" data-bar="batch-source" data-selected={selected ? 'true' : undefined}>
      <div className="fc-canvas-bar-head">
        <span className="fc-canvas-category" data-kind="inputs" aria-hidden="true" />
        <span className="fc-canvas-bar-title">{BATCH_SOURCE_TITLE}</span>
        {problems}
      </div>
      <p className={`fc-batch-source-bar-dataset ${textClasses({ variant: 'label-12', emphasis: 'secondary' })}`}>
        <span className="fc-batch-source-bar-dataset-name" role={result === null && datasets.isError ? 'alert' : undefined}>
          {result ?? (dataset ? dataset.name : datasetLabel(datasets))}
        </span>
        {dataset ? <span> · {DATASET_TYPE_LABELS[dataset.type]}</span> : null}
        {declared ? <NewerDependencyDot workflowId={declared.workflow_id} version={declared.version} /> : null}
      </p>
      {rows.length > 0 ? (
        <ul className="fc-canvas-ports" aria-label="Variáveis da fonte do lote">
          {rows.map((row) => (
            <li key={row.name} className="fc-canvas-port" data-side="out" data-key={row.key ? 'true' : undefined}>
              {renderHandle?.(row)}
              {row.key ? (
                <span className="fc-batch-source-key" role="img" aria-label="chave">
                  <KeyIcon size={12} />
                </span>
              ) : null}
              <span className={`fc-canvas-port-name ${textClasses({ variant: 'mono-12' })}`}>{row.name}</span>
              {row.type ? <span className={`fc-canvas-port-type ${textClasses({ variant: 'mono-12', emphasis: 'tertiary' })}`}>{row.type}</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className={`fc-canvas-bar-empty ${textClasses({ variant: 'label-12', emphasis: 'tertiary' })}`}>Nenhuma variável</p>
      )}
    </div>
  );
});
