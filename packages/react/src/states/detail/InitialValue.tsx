import { useId } from 'react';
import type { Schemas } from '../../api';
import { useDatasetList, useDatasetVariables } from '../../catalog';
import { Card, Skeleton, Text } from '../../design-system';
import { useSession } from '../../session';
import { scalarText, type State } from '../api';

/** The permission to read the catalog (datasets and variables), where the names of the dataset initial value come from. */
const CATALOG_VIEW_PERMISSION = 'connections.view';

type DatasetInitialValue = Schemas['DatasetStateInitialValue'];
type Filter = DatasetInitialValue['filters'][number];

/** The operators as the batch source writes them in words (E5-17). */
const OPERATOR_TEXT: Readonly<Record<Filter['operator'], string>> = {
  '=': '=',
  '<>': '≠',
  '>': '>',
  '>=': '>=',
  '<': '<',
  '<=': '<=',
  between: 'entre',
  in: 'em',
  is_null: 'é nulo',
  is_not_null: 'não é nulo',
};

/** "id = 1", "id entre 1 e 5", "id em 1, 2", "id é nulo". */
function filterText(filter: Filter, variableName: string): string {
  const operator = OPERATOR_TEXT[filter.operator];
  if (filter.operator === 'is_null' || filter.operator === 'is_not_null') return `${variableName} ${operator}`;
  if (filter.operator === 'between') return `${variableName} ${operator} ${filter.values[0] ?? ''} e ${filter.values[1] ?? ''}`;
  return `${variableName} ${operator} ${filter.values.join(', ')}`;
}

/** The note of the box (E9-27). */
const NOTE = 'Usado só enquanto o estado (ou a chave) ainda não tem valor.';

/** What the box says when the names of the dataset and of the variables cannot be read (no catalog access, or gone). */
export const DATASET_WITHOUT_NAMES = 'De um dataset do catálogo';

/**
 * "De campanha.campanhas, orcamento_total, onde id = 1": the dataset, the variable of the value and the filters, by the names
 * of the catalog. Read only with `connections.view`; a name that left the catalog falls back to the text without names.
 */
function DatasetSource({ initial }: { initial: DatasetInitialValue }) {
  const datasets = useDatasetList();
  const variables = useDatasetVariables(initial.dataset_id);
  if (datasets.isPending || variables.isPending) {
    return (
      <>
        <span className="fc-state-visually-hidden">Carregando o valor inicial</span>
        <Skeleton width="70%" />
      </>
    );
  }
  const dataset = datasets.data?.find((item) => item.id === initial.dataset_id);
  const nameOf = (id: string) => variables.data?.find((variable) => variable.id === id)?.name;
  const valueName = nameOf(initial.variable_id);
  const filterNames = initial.filters.map((filter) => nameOf(filter.variable_id));
  if (!dataset || !valueName || filterNames.some((name) => name === undefined)) return <>{DATASET_WITHOUT_NAMES}</>;
  const filters = initial.filters.map((filter, index) => filterText(filter, filterNames[index]!));
  return <>{`De ${dataset.name}, ${valueName}${filters.length > 0 ? `, onde ${filters.join(' e ')}` : ''}`}</>;
}

/**
 * The box **Valor inicial** of the state (E9-27): "De campanha.campanhas, orcamento_total, onde id = 1" or "Valor fixo: 200,00",
 * with the note "Usado só enquanto o estado (ou a chave) ainda não tem valor.".
 */
export function InitialValue({ state }: { state: State }) {
  const titleId = useId();
  const canReadCatalog = useSession().hasPermission(CATALOG_VIEW_PERMISSION);
  const initial = state.initial_value;
  return (
    <Card as="section" className="fc-state-box" aria-labelledby={titleId}>
      <Text as="h2" variant="heading-16" id={titleId}>
        Valor inicial
      </Text>
      <Text as="p" variant="label-14" className="fc-state-initial">
        {initial.kind === 'fixed' ? (
          `Valor fixo: ${scalarText(initial.value, state.value_type)}`
        ) : canReadCatalog ? (
          <DatasetSource initial={initial} />
        ) : (
          DATASET_WITHOUT_NAMES
        )}
      </Text>
      <Text as="p" variant="label-13" emphasis="secondary">
        {NOTE}
      </Text>
    </Card>
  );
}
