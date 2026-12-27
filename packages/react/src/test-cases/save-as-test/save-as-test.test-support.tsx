// Support for the "Salvar como teste" tests (not a test and not shipped in the package): the proposals of the contract examples
// (`TestCaseProposalRecord`, `NewTestCaseProposalDraft`, `NewTestCaseProposalExecution`, `TraceLacksItems`) and the providers.
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiProvider, createQueryClient, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { SaveAsTest } from './SaveAsTest';
import type { TestCaseProposalSource } from './queries';

export {
  ALL_TESTS,
  ANALYSIS_ROUTE,
  API,
  CONFIGURATOR,
  CREATE_ROUTE,
  DRAFT_ROUTE,
  LIST_ROUTE,
  VIEWER,
  WORKFLOW_ID,
  json,
  problem,
  problemBody,
  respondEditor,
  savedDraft,
  simulateApi,
} from '../cases/cases.test-support';

/** The Configurator without `test_cases.edit`: the action does not show. */
export const NO_TEST_EDIT = ['workflows.view', 'workflows.edit', 'simulations.run', 'executions.view'];

/** The source of the "Calcular" by the key of the record nota_id 10 · item_seq 2 (contract example `NewTestCaseProposalDraft`). */
export const DRAFT_SOURCE = {
  kind: 'draft_record',
  revision: 31,
  record_key: { nota_id: '10', item_seq: '2' },
  parameters: { periodo: { start: '2026-02-01', end: '2026-02-28' } },
} satisfies TestCaseProposalSource;

/** The source of the trace drawer (contract example `NewTestCaseProposalExecution`). */
export const EXECUTION_SOURCE = {
  kind: 'execution_record',
  execution_id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c32',
  result_key: '4f6c1d2e9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d',
} satisfies TestCaseProposalSource;

/** The line proposed for the record 10 · 2 (contract example `TestCaseProposalRecord`). */
export const PROPOSAL: Schemas['TestCaseProposal'] = {
  name: 'Registro nota_id 10, item_seq 2',
  line: 'nota_id = 10; item_seq = 2; cod_produto = "P08"; quantidade = 15; valor_item = 634.50; cancelado = falso; emissao = DATA(2026, 2, 12); loja_id = 2; cliente_id = 6; uf = "PE"; categoria = "ELE"; teto_pontos_item = 150.00; fator = 0.06; @periodo = {inicio: DATA(2026, 2, 1); fim: DATA(2026, 2, 28)} => pontos = 45.68; elegivel = verdadeiro',
  warnings: [],
};

/** `409 trace_lacks_items` of the contract (`TraceLacksItems`). */
export const TRACE_LACKS_ITEMS_TEXT = 'O trace desta execução guardou só a contagem dos itens. Use o Calcular ou uma execução com o trace completo.';

export function proposalRoute(workflowId: string) {
  return `POST /v1/workflows/${workflowId}/test-cases/proposals`;
}

export function renderAction(workflowId: string, source: TestCaseProposalSource, onOpenComponent?: (workflowId: string) => void) {
  const user = userEvent.setup({ delay: null });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl="https://api.teste">
        <QueryClientProvider client={queryClient}>
          <SaveAsTest workflowId={workflowId} source={source} onOpenComponent={onOpenComponent} />
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user, queryClient };
}
