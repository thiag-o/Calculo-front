import { useQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient } from '../api';
import { Button, Loading, Notice, Skeleton } from '../design-system';
import { UnitRunResult } from '../editor';
import type { RenderTestTrace, TestTraceArgs } from '../test-cases';
import { useDefinitionSymbols, useVersionDefinition, workflowDraftKey } from '../workflows';

/** The definition a test ran against: the saved draft (the editor and the Testes screen) or a version (its screen). */
export type TestTraceTarget = { kind: 'draft' } | { kind: 'version'; number: number };

/**
 * The definition behind a test trace. The trace names blocks and types values with it, and the run did not send it back, so the
 * module reads it: the saved draft, or the frozen definition of the version (the same query as "Calcular" on the version).
 */
function useTraceDefinition(workflowId: string, target: TestTraceTarget) {
  const client = useApiClient();
  const draft = useQuery({
    queryKey: [...workflowDraftKey(workflowId), 'test-trace'],
    queryFn: async ({ signal }) => (await dataOrError(client.GET('/v1/workflows/{id}/draft', { params: { path: { id: workflowId } }, signal }))).definition,
    staleTime: 0,
    enabled: target.kind === 'draft',
  });
  const version = useVersionDefinition(workflowId, target.kind === 'version' ? target.number : 0, target.kind === 'version');
  const query = target.kind === 'version' ? version : draft;
  const symbols = useDefinitionSymbols(workflowId, target.kind === 'version' ? ['version', target.number] : ['test-trace'], query.data);
  return { query, symbols };
}

/** The trace of a test (**Ver trace**, E10-28), drawn like the one of "Calcular" and with the definition of what ran. */
function TestTraceView({ workflowId, target, trace }: { workflowId: string; target: TestTraceTarget; trace: TestTraceArgs['trace'] }) {
  const { query, symbols } = useTraceDefinition(workflowId, target);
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
