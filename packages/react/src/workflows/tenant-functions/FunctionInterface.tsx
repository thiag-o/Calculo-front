import { Badge, Button, Card, EmptyState, Notice, Table, Text, type TableColumn } from '../../design-system';
import { useComponentInterface, type ComponentInterface, type ComponentInterfaceInput, type ComponentInterfaceOutput } from './queries';
import {
  NO_VERSION_INTERFACE_DESCRIPTION,
  NO_VERSION_INTERFACE_TITLE,
  isNoPermission,
  loadErrorMessage,
  typeText,
} from './messages';
import './tenant-functions.css';

export interface FunctionInterfaceProps {
  /** The workflow função. */
  workflowId: string;
  /** The published version the interface comes from. Without it (`null`), the section asks for the first publication. */
  publishedVersion: number | null;
}

/**
 * The "Interface" of a workflow função (E12-29): the table of the inputs (name, type, list, "busca em fonte") and of the
 * outputs, taken from the published version. Without a published version, it asks to publish the first one. Four states:
 * loading, error (with "Tentar de novo"), without version and loaded. Needs `ApiProvider`, `QueryClientProvider`.
 */
export function FunctionInterface({ workflowId, publishedVersion }: FunctionInterfaceProps) {
  const query = useComponentInterface(workflowId, publishedVersion);

  if (publishedVersion === null) {
    return (
      <Card>
        <EmptyState title={NO_VERSION_INTERFACE_TITLE} description={NO_VERSION_INTERFACE_DESCRIPTION} />
      </Card>
    );
  }

  if (query.isError) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar a interface"
        actions={
          isNoPermission(query.error) ? undefined : (
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {loadErrorMessage(query.error)}
      </Notice>
    );
  }

  const loading = query.isPending;
  const data = query.data;
  return (
    <div className="fc-function-interface">
      <InterfaceTable kind="inputs" data={data} loading={loading} />
      <InterfaceTable kind="outputs" data={data} loading={loading} />
    </div>
  );
}

const INPUT_COLUMNS: readonly TableColumn<ComponentInterfaceInput>[] = [
  { key: 'name', title: 'Nome', cell: (input) => <Text variant="mono-13">{input.name}</Text>, skeletonWidth: 120 },
  { key: 'type', title: 'Tipo', cell: (input) => <InputType input={input} />, skeletonWidth: 90 },
  { key: 'list', title: 'Lista', cell: (input) => (input.cardinality === 'multiple' ? 'Sim' : null), skeletonWidth: 30 },
  { key: 'source', title: 'Origem', cell: (input) => (input.feeds_source ? <Badge>busca em fonte</Badge> : null), skeletonWidth: 100 },
];

const OUTPUT_COLUMNS: readonly TableColumn<ComponentInterfaceOutput>[] = [
  { key: 'name', title: 'Nome', cell: (output) => <Text variant="mono-13">{output.name}</Text>, skeletonWidth: 120 },
  { key: 'type', title: 'Tipo', cell: (output) => <Text variant="mono-13">{typeText(output.type, output.scale)}</Text>, skeletonWidth: 90 },
];

function InputType({ input }: { input: ComponentInterfaceInput }) {
  if (input.cardinality === 'linear' && input.type) return <Text variant="mono-13">{typeText(input.type, input.scale)}</Text>;
  // A list brings its fields: "lista" and, below, what each item has.
  const fields = input.fields.map((field) => `${field.name}: ${typeText(field.type, field.scale)}`).join(', ');
  return (
    <span className="fc-function-interface-list-type">
      <Text variant="mono-13">lista</Text>
      {fields ? (
        <Text variant="label-13" emphasis="secondary">
          {fields}
        </Text>
      ) : null}
    </span>
  );
}

function InterfaceTable({ kind, data, loading }: { kind: 'inputs' | 'outputs'; data: ComponentInterface | undefined; loading: boolean }) {
  const isInputs = kind === 'inputs';
  const title = isInputs ? 'Entradas' : 'Saídas';
  const common = {
    loading,
    empty: <EmptyState title={isInputs ? 'Nenhuma entrada declarada' : 'Nenhuma saída declarada'} />,
  };
  return (
    <div className="fc-function-interface-block">
      <Text as="h3" variant="label-14" medium className="fc-function-interface-title">
        {title}
      </Text>
      {isInputs ? (
        <Table caption="Entradas do componente" columns={INPUT_COLUMNS} rows={data?.inputs} rowKey={(row) => row.name} {...common} />
      ) : (
        <Table caption="Saídas do componente" columns={OUTPUT_COLUMNS} rows={data?.outputs} rowKey={(row) => row.name} {...common} />
      )}
    </div>
  );
}
