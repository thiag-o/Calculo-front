import { useEffect, useState, type MutableRefObject } from 'react';
import { DATASET_TYPE_LABELS, useDatasetList, useDatasetVariables, type Variable } from '../../catalog';
import { Badge, Button, FieldMessage, Loading, Notice, Select, Text, textClasses } from '../../design-system';
import { itemKey, removeItem, replaceItem } from '../properties';
import { FilterList, type FilterEntry, type FilterVariable } from '../sources';
import { DatasetSearch } from '../sources/batch-source';
import { INITIAL_PARAMETER_REFUSAL, VALUE_TYPE_LABELS } from './labels';
import type { InitialValueFilter } from './queries';
import { servesValue, type StateForm } from './stateForm';

export interface InitialDatasetFieldsProps {
  form: StateForm;
  errorOf: (field: string, typed?: boolean) => string | undefined;
  onChange: (next: (current: StateForm) => StateForm) => void;
  /** Where the variables of the dataset go once they loaded (`null` before, or when loading failed), for the dialog to read. */
  loadedVariables: MutableRefObject<readonly Variable[] | null>;
}

/** A dataset variable as an option: "orcamento_total · Decimal". */
function optionOf(variable: Variable) {
  return { value: variable.id, label: `${variable.name} · ${VALUE_TYPE_LABELS[variable.type]}` };
}

/**
 * The initial value read from a dataset (E9-22): the dataset of the catalog, the variable of the value (only the ones of the
 * state's type), one variable of the dataset per part of the key (of the part's type) and the filters, with fixed values
 * only: the value is read before any run, so a run parameter is refused (`AllowedValuesFilter`).
 */
export function InitialDatasetFields({ form, errorOf, onChange, loadedVariables }: InitialDatasetFieldsProps) {
  const datasets = useDatasetList();
  const [searching, setSearching] = useState(false);
  const datasetError = errorOf('dataset');

  if (form.datasetId === null || searching) {
    return (
      <div className="fc-state-dataset">
        <DatasetSearch
          value={form.datasetId}
          path={null}
          error={datasetError}
          autoFocus={searching}
          onChoose={(dataset) => {
            setSearching(false);
            // Another dataset: its variables are other ones.
            if (dataset.id !== form.datasetId) {
              onChange((current) => ({ ...current, datasetId: dataset.id, variableId: '', keyVariableIds: {}, filters: [] }));
            }
          }}
        />
        {form.datasetId !== null ? (
          <div>
            <Button size="small" variant="ghost" onClick={() => setSearching(false)}>
              Manter dataset
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  const dataset = datasets.data?.find((item) => item.id === form.datasetId);
  return (
    <div className="fc-state-dataset">
      <div className="fc-state-dataset-chosen">
        <Text as="span" variant="label-13" emphasis="secondary">
          Dataset
        </Text>
        <div className="fc-state-dataset-line">
          <span className={textClasses({ variant: 'label-14', medium: true })}>
            {dataset ? dataset.name : datasets.isPending ? 'Carregando dataset' : 'Dataset fora do catálogo'}
          </span>
          {dataset ? <Badge>{DATASET_TYPE_LABELS[dataset.type]}</Badge> : null}
          <Button size="small" onClick={() => setSearching(true)}>
            Trocar dataset
          </Button>
        </div>
        {datasetError ? <FieldMessage type="error">{datasetError}</FieldMessage> : null}
      </div>
      <DatasetVariables datasetId={form.datasetId} form={form} errorOf={errorOf} onChange={onChange} loadedVariables={loadedVariables} />
    </div>
  );
}

interface DatasetVariablesProps extends InitialDatasetFieldsProps {
  datasetId: string;
}

/** What needs the dataset's variables: the variable of the value, the variable of each part and the filters. */
function DatasetVariables({ datasetId, form, errorOf, onChange, loadedVariables }: DatasetVariablesProps) {
  const variables = useDatasetVariables(datasetId);
  const loaded = variables.data;

  // The StateDialog reads the variables that loaded when a type or the places change, to drop a choice that no longer serves.
  useEffect(() => {
    loadedVariables.current = loaded ?? null;
    return () => {
      loadedVariables.current = null;
    };
  }, [loaded, loadedVariables]);

  if (variables.isPending) return <Loading label="Carregando as variáveis do dataset" rows={2} />;
  if (variables.isError) {
    return (
      <Notice type="error" actions={<Button size="small" onClick={() => void variables.refetch()}>Tentar de novo</Button>}>
        Não foi possível carregar as variáveis do dataset. A variável do valor e os filtros aparecem quando elas carregarem.
      </Notice>
    );
  }
  const all = variables.data;
  const valueOptions = all.filter((variable) => servesValue(variable, form)).map(optionOf);
  const parts = form.shape === 'global' ? [] : form.parts;
  const filterVariables: FilterVariable[] = all.map((variable) => ({ key: variable.id, name: variable.name, type: variable.type, scale: variable.scale }));
  const filters = form.filters;
  const entries: FilterEntry[] = filters.map((filter) => ({ variable: filter.variable_id, operator: filter.operator, values: filter.values }));
  const toFilter = (entry: FilterEntry): InitialValueFilter => ({ variable_id: entry.variable, operator: entry.operator, values: [...entry.values] });
  const filtersError = errorOf('filters');

  return (
    <>
      <Select
        label="Variável do valor"
        className="fc-properties-mono"
        value={form.variableId}
        options={valueOptions}
        placeholder={valueOptions.length > 0 ? 'Escolha a variável' : 'Nenhuma variável deste tipo'}
        disabled={valueOptions.length === 0}
        tooltip={`Só aparecem as variáveis do tipo ${VALUE_TYPE_LABELS[form.valueType]}.`}
        error={errorOf('variable')}
        onValueChange={(variableId) => onChange((current) => ({ ...current, variableId }))}
      />
      {parts.map((part, index) => {
        const options = all.filter((variable) => variable.type === part.type).map(optionOf);
        const name = part.name || `parte ${index + 1}`;
        return (
          <Select
            key={part.id}
            label={`Variável de ${name}`}
            className="fc-properties-mono"
            value={form.keyVariableIds[part.id] ?? ''}
            options={options}
            placeholder={options.length > 0 ? 'Escolha a variável' : 'Nenhuma variável deste tipo'}
            disabled={options.length === 0}
            error={errorOf(`keyVariable:${part.id}`)}
            onValueChange={(variableId) => onChange((current) => ({ ...current, keyVariableIds: { ...current.keyVariableIds, [part.id]: variableId } }))}
          />
        );
      })}
      <fieldset className="fc-properties-group fc-state-filters">
        <legend className="fc-properties-group-title">Filtros</legend>
        <FilterList
          filters={entries}
          keys={filters.map((filter) => itemKey(filter))}
          paths={filters.map(() => null)}
          variableField="variable_id"
          variables={filterVariables}
          problems={[]}
          mergeKeyPrefix="state-initial-value"
          refuseParameters={INITIAL_PARAMETER_REFUSAL}
          onAdd={(entry) => onChange((current) => ({ ...current, filters: [...current.filters, toFilter(entry)] }))}
          onChange={(index, entry) => {
            const filter = filters[index];
            if (filter) onChange((current) => ({ ...current, filters: [...replaceItem(current.filters, filter, () => toFilter(entry))] }));
          }}
          onRemove={(index) => {
            const filter = filters[index];
            if (filter) onChange((current) => ({ ...current, filters: removeItem(current.filters, filter) }));
          }}
        />
        {filtersError ? <FieldMessage type="error">{filtersError}</FieldMessage> : null}
      </fieldset>
    </>
  );
}
