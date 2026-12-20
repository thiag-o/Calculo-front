import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiffList, WorkflowDiff } from './WorkflowDiff';
import { DIFF_V2, EMPTY_DIFF, WORKFLOW_ID, json, problem, renderScreen, simulateApi } from './description.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Diff em texto', () => {
  it('mostra a frase do diff com o badge "Mudou", sob a seção, e os valores como vieram', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/diff`, json(DIFF_V2));
    renderScreen(<WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'version', number: 2 }} />);

    const section = await screen.findByRole('region', { name: 'Decisões e cálculos, em ordem' });
    const change = within(section).getByRole('listitem');
    expect(change).toHaveTextContent('Mudou');
    expect(change).toHaveTextContent('Multiplicador, regra 4: multiplicador passou de 1,10 para 1,25.');
  });

  it('manda o against na consulta da versão e usa a rota do rascunho contra a publicada', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/3/diff`, json(DIFF_V2));
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft/diff`, json(DIFF_V2));
    renderScreen(
      <>
        <WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'version', number: 3 }} against={1} />
        <WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'draft' }} />
      </>,
    );
    await screen.findAllByText('Mudou');
    expect(new URL(api.callsTo(`GET /v1/workflows/${WORKFLOW_ID}/versions/3/diff`)[0]!.url).searchParams.get('against')).toBe('1');
    expect(api.callsTo(`GET /v1/workflows/${WORKFLOW_ID}/draft/diff`)).toHaveLength(1);
  });

  it('sem mudança, diz "Nenhuma mudança no fluxo."', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft/diff`, json(EMPTY_DIFF));
    renderScreen(<WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'draft' }} />);
    expect(await screen.findByText('Nenhuma mudança no fluxo.')).toBeInTheDocument();
  });

  it('mostra o carregando e o erro com "Tentar de novo"', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft/diff`, problem(500, 'internal_error'), json(DIFF_V2));
    const { user } = renderScreen(<WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'draft' }} />);
    expect(await screen.findByText('Não foi possível carregar o que muda')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Mudou')).toBeInTheDocument();
  });

  it('mostra o carregando enquanto o diff não chega', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft/diff`, new Promise<Response>(() => {}));
    renderScreen(<WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'draft' }} />);
    expect(await screen.findByText('Carregando o que muda')).toBeInTheDocument();
  });

  it('entrega o diff carregado a quem quer desenhar os testes (render prop)', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft/diff`, json({ ...DIFF_V2, tests: [] }));
    renderScreen(
      <WorkflowDiff workflowId={WORKFLOW_ID} target={{ kind: 'draft' }}>
        {(diff) => <p>{diff.changes.length} mudança</p>}
      </WorkflowDiff>,
    );
    expect(await screen.findByText('1 mudança')).toBeInTheDocument();
  });
});

describe('DiffList', () => {
  it('agrupa por seção na ordem da descrição e põe o badge do removido em vermelho', () => {
    renderScreen(
      <DiffList
        changes={[
          { section: 'output', node_id: null, kind: 'removed', segments: [{ kind: 'text', text: 'Saída removida.', workflow_id: null, version: null }] },
          { section: 'records', node_id: 'a', kind: 'added', segments: [{ kind: 'code', text: 'nota_id', workflow_id: null, version: null }] },
          { section: 'steps', node_id: 'b', kind: 'moved', segments: [{ kind: 'text', text: 'Mudou de lugar.', workflow_id: null, version: null }] },
        ]}
      />,
    );
    const titles = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
    expect(titles).toEqual(['De onde vêm os registros', 'Decisões e cálculos, em ordem', 'Saída']);
    expect(screen.getByText('Novo')).toHaveClass('fc-badge-gray');
    expect(screen.getByText('Moveu')).toHaveClass('fc-badge-gray');
    expect(screen.getByText('Removido')).toHaveClass('fc-badge-red');
    expect(screen.getByText('nota_id').tagName).toBe('CODE');
  });
});
