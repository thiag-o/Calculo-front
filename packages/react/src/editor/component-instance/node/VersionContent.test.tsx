import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../../api';
import { FluxoRoot } from '../../../design-system';
import { API } from '../../canvas/canvas.test-support';
import { FUNCTION_ID, INNER_FUNCTION_ID, functionApi, functionNodes, instance } from './node.test-support';
import { VersionContent, type InnerRun } from './VersionContent';

// D255: a component inside a version opens by itself when it holds the failure of a run, also when another record changes
// which node failed with the canvas already open, and not only when it is mounted. Who closed it by hand does not see it
// open again for the same failure.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NESTED_ID = 'grp_interno';
/** The version of the outer function holds one component: "Bônus", the version 1 of the inner function. */
const OUTER_NODES = [instance({ id: NESTED_ID, name: 'Bônus', ref: { workflow_id: INNER_FUNCTION_ID, version: 1 } })];

function run(failedNode: string | null): InnerRun {
  return { render: () => null, failed: (_scope, nodeId) => nodeId === failedNode };
}

function renderVersion(initial: InnerRun) {
  const api = functionApi({
    versions: { [FUNCTION_ID]: { 1: OUTER_NODES }, [INNER_FUNCTION_ID]: { 1: functionNodes() } },
    names: { [FUNCTION_ID]: 'pontuacao', [INNER_FUNCTION_ID]: 'bonus' },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => (await api(request, new URL(request.url))) ?? new Response('rota não simulada', { status: 599 })),
  );
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  const tree = (current: InnerRun) => (
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>
          <VersionContent workflowId={FUNCTION_ID} version={1} name="Pontuação" scope={['grp_pontuacao']} run={current} />
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>
  );
  const rendered = render(tree(initial));
  return { show: (next: InnerRun) => rendered.rerender(tree(next)) };
}

const toggle = async () => screen.findByRole('button', { name: /^(Expandir|Recolher) Bônus$/ });

describe('VersionContent: o componente que falhou abre sozinho', () => {
  it('abre quando o nó é montado já com a falha', async () => {
    renderVersion(run(NESTED_ID));
    expect(await toggle()).toHaveAttribute('aria-expanded', 'true');
  });

  it('abre quando outro registro passa a falhar nele, com o canvas já aberto', async () => {
    const { show } = renderVersion(run(null));
    expect(await toggle()).toHaveAttribute('aria-expanded', 'false');

    show(run(NESTED_ID));

    expect(await toggle()).toHaveAttribute('aria-expanded', 'true');
  });

  it('quem o fechou à mão não o vê reabrir para a mesma falha', async () => {
    const { show } = renderVersion(run(NESTED_ID));
    fireEvent.click(await toggle());
    expect(await toggle()).toHaveAttribute('aria-expanded', 'false');

    // Another render of the same failure (a new record with the failure in the same node, the canvas redrawn).
    show(run(NESTED_ID));

    expect(await toggle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('abre de novo numa falha nova, depois de um registro sem falha', async () => {
    const { show } = renderVersion(run(NESTED_ID));
    fireEvent.click(await toggle());
    show(run(null));
    expect(await toggle()).toHaveAttribute('aria-expanded', 'false');

    show(run(NESTED_ID));

    expect(await toggle()).toHaveAttribute('aria-expanded', 'true');
  });
});
