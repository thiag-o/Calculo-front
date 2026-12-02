import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api';
import { FluxoRoot } from '../../design-system';
import { DraftEditorProvider, useDraftEditor } from '../draft';
import type { StateBlockNode } from './definition';
import { PropertiesPanel } from './PropertiesPanel';
import { API, exampleDraft, simulateApi } from './properties.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ORCAMENTO: StateBlockNode = {
  id: 'orcamento',
  type: 'state',
  name: 'Orçamento',
  description: null,
  position: { x: 720, y: 0 },
  state_id: '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01',
  key: [],
  update: 'estado - MÍN(pontos, estado)',
  outputs: [{ name: 'pontos_concedidos', type: 'decimal', scale: 2, expression: 'estado_antes - estado_depois' }],
  rounding_mode: null,
};

function SelectBlock() {
  const { select } = useDraftEditor();
  useEffect(() => select({ type: 'node', id: 'orcamento' }), [select]);
  return null;
}

function renderWith(stateBlock?: (node: StateBlockNode) => ReactNode) {
  const draft = exampleDraft();
  draft.definition.root.nodes.push(ORCAMENTO);
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={createQueryClient()}>
          <DraftEditorProvider draft={draft} readOnly={false}>
            <SelectBlock />
            <PropertiesPanel stateBlock={stateBlock} />
          </DraftEditorProvider>
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
}

describe('Propriedades de um bloco de Estado', () => {
  it('mostra o formulário que o editor entrega pela render prop stateBlock', async () => {
    simulateApi();
    renderWith((node) => <p>Formulário de {node.name}</p>);
    expect(await screen.findByText('Formulário de Orçamento')).toBeInTheDocument();
  });

  it('sem a render prop, o bloco de Estado não mostra nada (nem as configurações do workflow)', () => {
    simulateApi();
    renderWith();
    expect(screen.queryByRole('heading', { name: 'Workflow' })).not.toBeInTheDocument();
  });
});
