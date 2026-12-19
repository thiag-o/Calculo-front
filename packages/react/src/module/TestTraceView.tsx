import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { completeDefinition, dataOrError, useApiClient, type CompleteDefinition } from '../api';
import { Button, Loading, Notice, Skeleton } from '../design-system';
import { UnitRunResult } from '../editor';
import type { RenderTestTrace, TestTraceArgs } from '../test-cases';
import { useDefinitionSymbols, useVersionDefinition, workflowDraftKey } from '../workflows';

/** The definition a test ran against: the saved draft (the editor and the Testes screen) or a version (its screen). */
export type TestTraceTarget = { kind: 'draft' } | { kind: 'version'; number: number };

type Trace = TestTraceArgs['trace'];
type DefinitionQuery = Pick<UseQueryResult<Definition>, 'isPending' | 'isFetching' | 'data' | 'refetch'>;
type Definition = CompleteDefinition;
type Symbols = Parameters<typeof UnitRunResult>[0]['symbols'];

/**
 * The definition behind a test trace. The trace names blocks and types values with it, and the run did not send it back, so the
 * module reads it: the saved draft, or the frozen definition of the version (the same query as "Calcular" on the version). Each
 * target is its own component, so the query of the other one does not exist (it would stay `pending` in the cache, unused).
 */
function TestTraceView({ workflowId, target, trace }: { workflowId: string; target: TestTraceTarget; trace: Trace }) {
  return target.kind === 'version' ? (
    <VersionTrace workflowId={workflowId} number={target.number} trace={trace} />
  ) : (
    <DraftTrace workflowId={workflowId} trace={trace} />
  );
}

function DraftTrace({ workflowId, trace }: { workflowId: string; trace: Trace }) {
  const client = useApiClient();
  const query = useQuery({
    queryKey: [...workflowDraftKey(workflowId), 'test-trace'],
    queryFn: async ({ signal }) =>
      completeDefinition((await dataOrError(client.GET('/v1/workflows/{id}/draft', { params: { path: { id: workflowId } }, signal }))).definition),
    staleTime: 0,
  });
  const symbols = useDefinitionSymbols(workflowId, ['test-trace'], query.data);
  return <TraceBody query={query} symbols={symbols} trace={trace} />;
}

function VersionTrace({ workflowId, number, trace }: { workflowId: string; number: number; trace: Trace }) {
  const query = useVersionDefinition(workflowId, number);
  const symbols = useDefinitionSymbols(workflowId, ['version', number], query.data);
  return <TraceBody query={query} symbols={symbols} trace={trace} />;
}

/** The trace of a test (**Ver trace**, E10-28), drawn like the one of "Calcular" and with the definition of what ran. */
function TraceBody({ query, symbols, trace }: { query: DefinitionQuery; symbols: Symbols; trace: Trace }) {
  if (query.isPending) {
    return (
      <Loading label="Carregando a definição do teste">
        <Skeleton width="60%" />
        <Skeleton width="100%" />
      </Loading>
    );
  }
  if (!query.data) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar a definição do teste"
        actions={
          <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        Tente de novo em instantes.
      </Notice>
    );
  }
  return <UnitRunResult run={trace} definition={query.data} symbols={symbols} hideState />;
}

/** The `renderTrace` of the tests of a workflow, for the draft or for one of its versions. */
export function renderTestTraceFor(workflowId: string, target: TestTraceTarget): RenderTestTrace {
  const key = target.kind === 'version' ? `version-${String(target.number)}` : 'draft';
  return ({ trace }) => <TestTraceView key={key} workflowId={workflowId} target={target} trace={trace} />;
}
