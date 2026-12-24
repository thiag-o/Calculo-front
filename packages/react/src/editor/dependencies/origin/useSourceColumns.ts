// The columns a source can link, filter, order and bring, whatever its origin: the variables of its dataset or the columns of
// the result of its dependency (E13-44; C2), in the same shape.
import { useDatasetVariables, type Variable } from '../../../catalog';
import { useDraftEditor } from '../../draft';
import { useResultInterface, type ResultInterface } from '../queries';
import { COLUMN_GROUPS } from './messages';

/** Where a source reads from, as the definition keeps it (`dependency` absent and `null` are the same, D343). */
export interface SourceOriginValue {
  dataset_id: string | null;
  dependency?: string | null;
}

/** A column of the dataset or of the result. `group` only in a result: "Chave do registro" or "Saídas". */
export type SourceColumn = Pick<Variable, 'id' | 'name' | 'type' | 'scale'> & { group?: string };

export interface SourceColumns {
  /** `undefined` while they are not here. */
  columns: SourceColumn[] | undefined;
  /** `unavailable`: there is nothing to read (the alias is not declared, or it has no version). */
  status: 'loading' | 'error' | 'ready' | 'unavailable';
  /** The columns are the ones of the result of a workflow. */
  fromResult: boolean;
  refetch: () => void;
}

/** The key of the record first, then the outputs, keeping the order of the API inside each group. */
function resultColumns(result: ResultInterface): SourceColumn[] {
  return (['key', 'output'] as const).flatMap((origin) =>
    result.columns
      .filter((column) => column.origin === origin)
      .map((column) => ({ id: column.variable_id, name: column.name, type: column.type, scale: column.scale, group: COLUMN_GROUPS[origin] })),
  );
}

export function useSourceColumns(source: SourceOriginValue): SourceColumns {
  const { definition } = useDraftEditor();
  const alias = source.dependency ?? null;
  const declaration = alias === null ? undefined : definition.dependencies.find((dependency) => dependency.alias === alias);
  const variables = useDatasetVariables(alias === null ? (source.dataset_id ?? '') : '');
  const version = declaration?.version ?? null;
  const result = useResultInterface(declaration?.workflow_id ?? '', version);

  const fromResult = alias !== null;
  if (fromResult && version === null) return { columns: undefined, status: 'unavailable', fromResult, refetch: () => {} };
  const query = fromResult ? result : variables;
  const columns = fromResult ? (result.data ? resultColumns(result.data) : undefined) : variables.data;
  const nothingToRead = !fromResult && source.dataset_id === null;
  const status = columns ? 'ready' : query.isError ? 'error' : nothingToRead ? 'unavailable' : 'loading';
  return { columns, status, fromResult, refetch: () => void query.refetch() };
}
