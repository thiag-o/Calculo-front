import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkflowDescription } from './WorkflowDescription';
import { WorkflowDiff } from './WorkflowDiff';
import {
  DESCRIPTION_OF_FUNCTION,
  DESCRIPTION_WITH_COMPONENT,
  DIFF_COMPONENT_VERSION,
  WORKFLOW_ID,
  json,
  renderScreen,
  respondPublished,
  simulateApi,
} from './description.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Same reason as WorkflowDescription.test.tsx: three requests in a row under load (D12).
const SLOW = { timeout: 4000 };

describe('Descrição com componentes (E12-31)', () => {
  it('mostra o passo do componente com o nome da função em mono, sem link, as entradas e as saídas', async () => {
    const api = simulateApi();
    respondPublished(api);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`, json(DESCRIPTION_WITH_COMPONENT));
    renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);

    const step = (await screen.findByText('Pontuação', undefined, SLOW)).closest('li')!;
    expect(step).toHaveTextContent('Componente Pontuação da campanha na versão 1.');
    const name = within(step).getByText('Pontuação da campanha');
    expect(name.tagName).toBe('CODE');
    expect(name).toHaveClass('fc-mono-13');
    expect(within(step).queryByRole('link')).not.toBeInTheDocument();
    expect(step).toHaveTextContent('Entradas: categoria ← categoria, valor_item ← valor_item.');
    expect(step).toHaveTextContent('Saídas: elegivel, pontos.');
  });

  it('a função mostra a seção "Entradas do componente" com os nomes em mono e os tipos', async () => {
    const api = simulateApi();
    respondPublished(api);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`, json(DESCRIPTION_OF_FUNCTION));
    renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);

    const section = await screen.findByRole('region', { name: 'Entradas do componente' }, SLOW);
    const items = within(section).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toContain('categoria: texto.');
    expect(within(section).getByText('valor_item').tagName).toBe('CODE');
    expect(section).toHaveTextContent('valor_item: decimal com 2 casas.');
    expect(section).toHaveTextContent('itens: lista.');
  });

  it('o diff mostra a frase da versão do componente como a API mandou', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/diff`, json(DIFF_COMPONENT_VERSION));
    renderScreen(<WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'version', number: 2 }} />);

    const section = await screen.findByRole('region', { name: 'Decisões e cálculos, em ordem' });
    const change = within(section).getByRole('listitem');
    expect(change).toHaveTextContent('Mudou');
    expect(change).toHaveTextContent('Pontuação: o componente passou da v1 para a v2.');
  });
});
