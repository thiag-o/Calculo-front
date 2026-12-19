import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import { renderWithDraft, type RenderOptions } from '../../canvas/canvas.test-support';
import { WorkflowCanvas } from '../../canvas/WorkflowCanvas';
import { session } from '../../draft/editor.test-support';
import { useDraftEditor } from '../../draft';
import { Layers } from '../../layers/Layers';
import { PropertiesPanel } from '../../properties/PropertiesPanel';
import {
  FUNCTION_ID,
  INSTANCE_ID,
  componentDraft,
  instance,
  instanceApi,
  pinnableVersions,
  type InstanceApiOptions,
} from '../properties/instance.test-support';
import { ComponentSimulationProvider, type ComponentSimulation } from '.';
import { analysisOf } from '../../draft/analysis.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ONLY_V1 = pinnableVersions().filter((version) => version.number === 1);
const DRAFT_PROBLEM: Schemas['WorkflowProblem'] = {
  code: 'component_input_missing',
  message: 'A entrada uf de Pontuação não está ligada.',
  path: 'root.nodes[0]',
  node_id: INSTANCE_ID,
  start: null,
  end: null,
  suggestion: null,
};

/** What the analysis says about the instance: the pinned version and the latest one (`newer_available` follows them). */
function usage(version: number | null, latest: number | null): Schemas['ComponentUsage'] {
  return {
    node_id: INSTANCE_ID,
    workflow_id: FUNCTION_ID,
    workflow_name: 'pontuacao',
    version,
    latest_version: latest,
    newer_available: version !== null && latest !== null && latest > version,
  };
}

/** The instance pinned to `version` in a draft whose analysis knows `latest`. */
function draftWith(version: number | null, latest: number | null, changes: Partial<Schemas['Draft']> = {}): Schemas['Draft'] {
  return componentDraft(instance({ ref: { workflow_id: FUNCTION_ID, version } }), { components: [usage(version, latest)], ...changes });
}

interface Options extends InstanceApiOptions {
  draft?: Schemas['Draft'];
  readOnly?: boolean;
  permissions?: readonly string[];
  /** The way the module gives to open the panel; `null` is the editor without the provider. */
  simulation?: ComponentSimulation | null;
  panels?: 'properties' | 'canvas' | 'layers' | 'all';
  /** What the analysis answers to a change (its `components`); the draft's by default. */
  analysisComponents?: Schemas['ComponentUsage'][];
  /** The analysis is answered by the shared mock of the canvas tests (`renderWithDraft`), not by this file. */
  sharedAnalysis?: boolean;
}

/** Saves right away (what the bar does before "Calcular"), so the test can see the `PUT`. */
function Flush() {
  const { flush } = useDraftEditor();
  return (
    <button type="button" onClick={() => void flush()}>
      Salvar agora
    </button>
  );
}

function render({
  draft = draftWith(1, 2),
  readOnly = false,
  permissions = ['workflows.view', 'workflows.edit', 'simulations.run'],
  simulation = { openExecution: vi.fn(), canOpenExecution: true },
  panels = 'properties',
  analysisComponents,
  sharedAnalysis = false,
  ...api
}: Options = {}) {
  const answers = instanceApi(api);
  const options: RenderOptions = {
    draft,
    readOnly,
    api: ((request, url) => {
      if (request.method === 'GET' && url.pathname === '/v1/session') return json(session(permissions));
      if (request.method === 'GET' && url.pathname.endsWith('/draft')) return json(draft);
      if (!sharedAnalysis && request.method === 'POST' && url.pathname.endsWith('/draft/analysis')) {
        return json(analysisOf(draft, { components: analysisComponents ?? draft.components }));
      }
      if (request.method === 'POST' && url.pathname.endsWith('/simulations')) return json({ id: '9b1c2d3e-4f5a-4b6c-8d7e-0f1a2b3c4d5e', mode: 'simulation', status: 'pending' }, 202);
      return answers(request, url);
    }) as NonNullable<RenderOptions['api']>,
  };
  const panel = (
    <>
      <Flush />
      {panels === 'canvas' ? <WorkflowCanvas /> : null}
      {panels === 'layers' || panels === 'all' ? <Layers /> : null}
      {panels === 'properties' || panels === 'all' ? <PropertiesPanel /> : null}
    </>
  );
  const rendered = renderWithDraft(simulation ? <ComponentSimulationProvider simulation={simulation}>{panel}</ComponentSimulationProvider> : panel, options);
  if (panels === 'properties' || panels === 'all') act(() => rendered.probe.select({ type: 'node', id: INSTANCE_ID }));
  return { ...rendered, simulation };
}

/** The analysis of an edit is only asked 400 ms after it (the debounce): the waits for it get 5 s, not the 1 s default, under load (D267). */
const ANALYSIS_WAIT = { timeout: 5000 };

const strip = (options?: { timeout: number }) => screen.findByRole('region', { name: 'Versão nova do componente' }, options);

/** The reads of the list of versions of the function (not the definition or the interface of one version). */
function listRequests(): string[] {
  return vi
    .mocked(fetch)
    .mock.calls.map(([request]) => new URL((request as Request).url).pathname)
    .filter((path) => /\/workflows\/[^/]+\/versions$/.test(path));
}

function pinned(probe: ReturnType<typeof render>['probe']) {
  const found = probe.definition.root.nodes.find((candidate) => candidate.id === INSTANCE_ID);
  if (found?.type !== 'component') throw new Error('a instância sumiu');
  return found.ref.version;
}

function savedBodies(): Promise<{ definition: Schemas['WorkflowDefinition'] }[]> {
  const puts = vi.mocked(fetch).mock.calls.map(([request]) => request as Request).filter((request) => request.method === 'PUT');
  return Promise.all(puts.map((request) => request.clone().json()));
}

describe('a faixa de versão nova nas propriedades', () => {
  it('com a versão nova, diz qual é, quando foi publicada, por quem e a mensagem, com os dois botões', async () => {
    render();
    const notice = await strip();

    expect(within(notice).getByText('v2 disponível')).toBeInTheDocument();
    expect(await within(notice).findByText('Há uma versão nova de pontuacao: v2, publicada em 09/12 por Ana Souza.')).toBeInTheDocument();
    expect(within(notice).getByText('Mensagem: Teto por categoria')).toBeInTheDocument();
    expect(await within(notice).findByRole('button', { name: 'Simular com a v2' })).toBeInTheDocument();
    expect(within(notice).getByRole('button', { name: 'Atualizar para a v2' })).toBeInTheDocument();
  });

  it('sem versão nova (a fixada é a última), a faixa não aparece', async () => {
    render({ draft: draftWith(2, 2) });
    await screen.findByRole('combobox', { name: 'Versão' });

    expect(screen.queryByRole('region', { name: 'Versão nova do componente' })).not.toBeInTheDocument();
    expect(screen.queryByText(/v2 disponível/)).not.toBeInTheDocument();
  });

  it('com uma só versão publicada, a faixa não aparece', async () => {
    render({ draft: draftWith(1, 1), pinnable: ONLY_V1 });
    await screen.findByRole('combobox', { name: 'Versão' });

    expect(screen.queryByRole('region', { name: 'Versão nova do componente' })).not.toBeInTheDocument();
  });

  it('sem versão fixada não há faixa de versão nova (quem fala é o aviso de publicar)', async () => {
    render({ draft: draftWith(null, 2) });
    await screen.findByRole('combobox', { name: 'Versão' });

    expect(screen.queryByRole('region', { name: 'Versão nova do componente' })).not.toBeInTheDocument();
  });

  it('se a lista de versões não carrega, a faixa fica com a versão que a análise sabe, sem data, autor e mensagem, e os botões seguem', async () => {
    render({ failVersions: true });
    const notice = await strip();

    expect(await screen.findByText('Não foi possível ler as versões')).toBeInTheDocument();
    expect(within(notice).getByText('Há uma versão nova de pontuacao: v2.')).toBeInTheDocument();
    expect(within(notice).queryByText(/Mensagem:/)).not.toBeInTheDocument();
    expect(within(notice).getByRole('button', { name: 'Atualizar para a v2' })).not.toHaveAttribute('aria-disabled');
    expect(await within(notice).findByRole('button', { name: 'Simular com a v2' })).not.toHaveAttribute('aria-disabled');
  });

  it('enquanto a lista de versões carrega, a faixa já aparece sem data, autor e mensagem, com os dois botões, e se completa quando a lista chega', async () => {
    let release: () => void = () => {};
    const { user } = render({ holdVersions: new Promise<void>((resolve) => (release = resolve)) });
    const notice = await strip();

    expect(within(notice).getByText('Há uma versão nova de pontuacao: v2.')).toBeInTheDocument();
    expect(within(notice).queryByText(/Mensagem:/)).not.toBeInTheDocument();
    expect(within(notice).getByRole('button', { name: 'Atualizar para a v2' })).not.toHaveAttribute('aria-disabled');
    expect(await within(notice).findByRole('button', { name: 'Simular com a v2' })).not.toHaveAttribute('aria-disabled');

    release();
    expect(await within(notice).findByText('Há uma versão nova de pontuacao: v2, publicada em 09/12 por Ana Souza.')).toBeInTheDocument();
    expect(within(notice).getByText('Mensagem: Teto por categoria')).toBeInTheDocument();
    // Still the same strip, with the actions that were there.
    await user.click(within(notice).getByRole('button', { name: 'Atualizar para a v2' }));
    expect(screen.queryByRole('region', { name: 'Versão nova do componente' })).not.toBeInTheDocument();
  });

  it('a análise de uma edição traz o aviso: a faixa aparece sem recarregar o rascunho', async () => {
    const { user } = render({ draft: draftWith(1, 1), analysisComponents: [usage(1, 2)] });
    await screen.findByRole('combobox', { name: 'Versão' });
    expect(screen.queryByRole('region', { name: 'Versão nova do componente' })).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Descrição curta (Pontuação)' }), 'Teto');
    await user.tab();

    expect(await strip(ANALYSIS_WAIT)).toBeInTheDocument();
  });

  it('o aviso não é problema: não entra no painel de problemas', async () => {
    const { probe } = render();
    await strip();

    expect(probe.definition.root.nodes).toHaveLength(2);
    expect(screen.queryByText(/1 problema/)).not.toBeInTheDocument();
  });
});

describe('a resposta da análise de uma edição', () => {
  it('chega com a instância na tela e o aviso continua certo, sem quebrar', async () => {
    const { user } = render({ sharedAnalysis: true });
    await strip();
    // The mock of the canvas answers the analysis; this wrapper adds a problem to its answer, a fact that only the analysis has.
    // It is the signal that the answer was applied: the strip reads it ("Resolva 1 problema para simular.") only after that.
    const answer = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input) => {
      const request = input as Request;
      const response = await answer(request);
      if (request.method !== 'POST' || !request.url.endsWith('/draft/analysis')) return response;
      return json({ ...(await response.json()), problems: [DRAFT_PROBLEM] });
    });

    await user.type(screen.getByRole('textbox', { name: 'Descrição curta (Pontuação)' }), 'Teto');
    await user.tab();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Simular com a v2' })).toHaveAccessibleDescription('Resolva 1 problema para simular.'), ANALYSIS_WAIT);
    expect(await strip()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atualizar para a v2' })).toBeInTheDocument();
  });
});

describe('Atualizar para a v2', () => {
  it('troca o ref.version no rascunho, salva como qualquer edição e o desfazer volta a troca', async () => {
    const { user, probe } = render();
    await user.click(await screen.findByRole('button', { name: 'Atualizar para a v2' }));

    expect(pinned(probe)).toBe(2);
    expect(screen.queryByRole('region', { name: 'Versão nova do componente' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar agora' }));
    await waitFor(async () => {
      const [saved] = await savedBodies();
      const node = saved?.definition.root.nodes.find((candidate) => candidate.id === INSTANCE_ID);
      expect(node?.type === 'component' ? node.ref.version : null).toBe(2);
    });

    act(() => probe.undo());
    expect(pinned(probe)).toBe(1);
    expect(await strip()).toBeInTheDocument();
  });

  it('o foco fica na confirmação "Atualizado para a v2." em vez de cair na página', async () => {
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'Atualizar para a v2' }));

    const note = await screen.findByRole('status');
    expect(note).toHaveTextContent('Atualizado para a v2.');
    expect(note).toHaveFocus();
  });

  it('sem poder editar, o botão vem desabilitado com o motivo e não troca nada', async () => {
    const { user, probe } = render({ readOnly: true });
    const update = await screen.findByRole('button', { name: 'Atualizar para a v2' });

    expect(update).toHaveAttribute('aria-disabled', 'true');
    expect(update).toHaveAccessibleDescription('Você não tem permissão para editar este workflow');
    await user.click(update);
    expect(pinned(probe)).toBe(1);
  });

  it('o ponto das Camadas some na hora, sem esperar a análise, e o desfazer o traz de volta', async () => {
    const { user, probe } = render({ panels: 'all' });
    const item = await screen.findByRole('treeitem', { name: /^Pontuação/ });
    await within(item).findByRole('img', { name: 'v2 disponível' });

    await user.click(await screen.findByRole('button', { name: 'Atualizar para a v2' }));
    expect(within(item).queryByRole('img', { name: 'v2 disponível' })).not.toBeInTheDocument();

    act(() => probe.undo());
    expect(await within(screen.getByRole('treeitem', { name: /^Pontuação/ })).findByRole('img', { name: 'v2 disponível' })).toBeInTheDocument();
  });
});

describe('Simular com a v2', () => {
  it('abre o Simular do rascunho com a linha da troca, envia component_versions sem salvar e abre o painel da simulação', async () => {
    const { user, simulation } = render();
    await user.click(await screen.findByRole('button', { name: 'Simular com a v2' }));

    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    expect(await within(dialog).findByText('Pontuação: v1 → v2 só nesta simulação')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(simulation?.openExecution).toHaveBeenCalledWith('9b1c2d3e-4f5a-4b6c-8d7e-0f1a2b3c4d5e'));
    const posts = vi.mocked(fetch).mock.calls.map(([request]) => request as Request).filter((request) => request.url.endsWith('/simulations'));
    expect(posts).toHaveLength(1);
    expect(await posts[0]!.clone().json()).toEqual({
      revision: 3,
      parameters: {},
      component_versions: [{ node_id: INSTANCE_ID, version: 2 }],
    });
    // The dialog closes and the draft keeps the version it had: the swap is only for the simulation.
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Simular' })).not.toBeInTheDocument());
    expect(await savedBodies()).toEqual([]);
  });

  it('sem executions.view a simulação é criada, o aviso da barra aparece e o painel não abre', async () => {
    const { user, simulation } = render({ simulation: { openExecution: vi.fn(), canOpenExecution: false } });
    await user.click(await screen.findByRole('button', { name: 'Simular com a v2' }));
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText('Pontuação: v1 → v2 só nesta simulação');
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Simulação criada. Você não tem permissão para acompanhar as execuções.');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Simular' })).not.toBeInTheDocument());
    expect(simulation?.openExecution).not.toHaveBeenCalled();
    const posts = vi.mocked(fetch).mock.calls.map(([request]) => request as Request).filter((request) => request.url.endsWith('/simulations'));
    expect(posts).toHaveLength(1);
  });

  it('com executions.view não há aviso: a simulação abre o painel', async () => {
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'Simular com a v2' }));
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText('Pontuação: v1 → v2 só nesta simulação');
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Simular' })).not.toBeInTheDocument());
    expect(screen.queryByText(/Você não tem permissão para acompanhar/)).not.toBeInTheDocument();
  });

  it('com problema no rascunho vem desabilitado com o motivo e não abre o diálogo', async () => {
    const { user } = render({ draft: draftWith(1, 2, { problems: [DRAFT_PROBLEM] }) });
    const button = await screen.findByRole('button', { name: 'Simular com a v2' });

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Resolva 1 problema para simular.');
    await user.click(button);
    expect(screen.queryByRole('dialog', { name: 'Simular' })).not.toBeInTheDocument();
  });

  it('sem simulations.run o botão não aparece, e o Atualizar continua', async () => {
    render({ permissions: ['workflows.view', 'workflows.edit'] });
    await screen.findByRole('button', { name: 'Atualizar para a v2' });

    expect(screen.queryByRole('button', { name: 'Simular com a v2' })).not.toBeInTheDocument();
  });

  it('sem a ligação do módulo (editor avulso) o botão não aparece', async () => {
    render({ simulation: null });
    await screen.findByRole('button', { name: 'Atualizar para a v2' });

    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([request]) => (request as Request).url.endsWith('/v1/session'))).toBe(true));
    expect(screen.queryByRole('button', { name: 'Simular com a v2' })).not.toBeInTheDocument();
  });

  it('o 409 da definição trocada mostra o texto da API e não abre o painel', async () => {
    const { user, simulation } = render();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        const url = new URL(request.url);
        if (url.pathname === '/v1/session') return json(session(['workflows.view', 'workflows.edit', 'simulations.run']));
        if (request.method === 'POST' && url.pathname.endsWith('/simulations')) {
          return json({ type: 'about:blank', title: 'Conflito', status: 409, code: 'draft_has_problems', detail: 'A versão 2 mudou os tipos da saída pontos.', problems: [DRAFT_PROBLEM] }, 409);
        }
        if (url.pathname.endsWith('/draft')) return json(draftWith(1, 2));
        return instanceApi()(request, url) ?? new Response('rota não simulada', { status: 599 });
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Simular com a v2' }));
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText('Pontuação: v1 → v2 só nesta simulação');

    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await within(dialog).findByText('A versão 2 mudou os tipos da saída pontos.')).toBeInTheDocument();
    expect(simulation?.openExecution).not.toHaveBeenCalled();
  });
});

describe('a faixa pelo teclado', () => {
  it('Tab leva de Simular com a v2 a Atualizar para a v2, e Enter atualiza', async () => {
    const { user, probe } = render();
    const simulate = await screen.findByRole('button', { name: 'Simular com a v2' });
    const update = screen.getByRole('button', { name: 'Atualizar para a v2' });

    simulate.focus();
    await user.tab();
    expect(update).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(pinned(probe)).toBe(2);
  });

  it('Enter em Simular com a v2 abre o diálogo e Esc devolve o foco ao botão', async () => {
    const { user } = render();
    const simulate = await screen.findByRole('button', { name: 'Simular com a v2' });
    simulate.focus();

    await user.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Simular' });
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Simular' })).not.toBeInTheDocument());
    expect(simulate).toHaveFocus();
  });
});

describe('o badge no nó e o ponto nas Camadas (vêm da análise)', () => {
  it('com a versão nova, o nó mostra o badge "v2 disponível" (ícone e texto)', async () => {
    render({ panels: 'canvas' });
    const box = await screen.findByRole('group', { name: /^Pontuação, Componente/ });

    const badge = await within(box).findByText('v2 disponível');
    expect(badge).toHaveClass('fc-badge-blue');
    expect(badge.querySelector('svg')).not.toBeNull();
  });

  it('sem versão nova (newer_available falso), o nó não mostra o badge', async () => {
    render({ panels: 'canvas', draft: draftWith(1, 1) });
    const box = await screen.findByRole('group', { name: /^Pontuação, Componente/ });

    expect(within(box).queryByText(/disponível/)).not.toBeInTheDocument();
  });

  it('o ponto azul aparece no item da instância e só nele', async () => {
    render({ panels: 'layers' });

    const item = await screen.findByRole('treeitem', { name: /^Pontuação/ });
    expect(await within(item).findByRole('img', { name: 'v2 disponível' })).toBeInTheDocument();
    expect(within(screen.getByRole('treeitem', { name: /^Bônus/ })).queryByRole('img', { name: 'v2 disponível' })).not.toBeInTheDocument();
  });

  it('sem versão nova, o item não tem ponto', async () => {
    render({ panels: 'layers', draft: draftWith(1, 1) });
    const item = await screen.findByRole('treeitem', { name: /^Pontuação/ });

    expect(within(item).queryByRole('img', { name: 'v2 disponível' })).not.toBeInTheDocument();
  });

  it('o canvas e as Camadas não fazem nenhum pedido da lista de versões', async () => {
    render({ panels: 'canvas' });
    await within(await screen.findByRole('group', { name: /^Pontuação, Componente/ })).findByText('v2 disponível');
    cleanup();
    render({ panels: 'layers' });
    await within(await screen.findByRole('treeitem', { name: /^Pontuação/ })).findByRole('img', { name: 'v2 disponível' });

    expect(listRequests()).toEqual([]);
  });
});
