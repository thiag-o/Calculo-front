import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { TestCases } from '../TestCases';
import {
  ANALYSIS_ROUTE,
  API,
  CONFIGURATOR,
  CREATE_ROUTE,
  DRAFT_ROUTE,
  NAMES,
  WORKFLOW_ID,
  json,
  problem,
  respondEditor,
  savedDraft,
  section,
  simulateApi,
} from './cases.test-support';

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

const FUNCTION_ID = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e01';
const NOTICE = 'Publique Pontuação manual e escolha a versão para usar os testes.';
const LINE = 'valor_item = 100.00; grp_pontuacao.fator = 0.05; quantidde = 2 => pontos = 16.50';

/** The saved draft with one instance of a function without a published version. */
function draftWithoutVersion(): Schemas['Draft'] {
  const draft = savedDraft(31, [], [
    {
      code: 'component_without_version',
      message: 'Publique o componente Pontuação manual e escolha a versão.',
      path: 'root.nodes[0].ref.version',
      node_id: 'grp_pontuacao',
      start: null,
      end: null,
      suggestion: null,
    },
  ]);
  const instance: Schemas['ComponentNode'] = {
    id: 'grp_pontuacao',
    type: 'component',
    name: 'Pontuação manual',
    description: null,
    position: { x: 0, y: 0 },
    collapsed: true,
    ref: { workflow_id: FUNCTION_ID, version: null },
    inputs: [],
    outputs: [{ field: 'total', name: 'pontos' }],
  };
  return {
    ...draft,
    definition: {
      ...draft.definition,
      root: {
        ...draft.definition.root,
        nodes: [...draft.definition.root.nodes, instance],
        output: { fields: [{ name: 'pontos', variable: 'pontos' }] },
      },
    },
    components: [
      { node_id: 'grp_pontuacao', workflow_id: FUNCTION_ID, workflow_name: 'Pontuação manual', version: null, latest_version: null, newer_available: false },
    ],
  };
}

/** The problem on the first occurrence of `name` in the line. */
function nameProblem(line: string, name: string, code: 'test_unknown_input' | 'test_unknown_output'): Schemas['TestLineProblem'] {
  const start = [...line.slice(0, line.indexOf(name))].length;
  return { code, message: `${name} não é uma entrada deste workflow.`, start, end: start + [...name].length, suggestion: null };
}

function problemsOf(line: string) {
  if (!line.includes('=>')) return [];
  return [
    nameProblem(line, 'grp_pontuacao.fator', 'test_unknown_input'),
    nameProblem(line, 'quantidde', 'test_unknown_input'),
    nameProblem(line, 'pontos', 'test_unknown_output'),
  ];
}

function setup(draft = draftWithoutVersion()) {
  const api = simulateApi(CONFIGURATOR);
  respondEditor(api);
  api.respond(DRAFT_ROUTE, json(draft));
  api.respond(ANALYSIS_ROUTE, async (request: Request) => {
    const body = (await request.clone().json()) as Schemas['NewTestLineAnalysis'];
    return json({ problems: problemsOf(body.line), names: NAMES });
  });
  const onOpenComponent = vi.fn<(workflowId: string) => void>();
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>
          <TestCases workflowId={WORKFLOW_ID} onOpenExecution={() => {}} onOpenComponent={onOpenComponent} />
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { api, user: userEvent.setup({ delay: null }), onOpenComponent };
}

async function openNewTest(user: ReturnType<typeof userEvent.setup>) {
  const buttons = await within(section()).findAllByRole('button', { name: 'Novo teste' }, { timeout: 4000 });
  await user.click(buttons[0]!);
  const dialog = await screen.findByRole('dialog', { name: 'Novo teste' });
  await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Sem versão');
  const field = await within(dialog).findByRole('textbox', { name: 'Linha do teste' }, { timeout: 4000 });
  await user.click(field);
  await user.paste(LINE);
  return { dialog, field };
}

describe('Testes › componente sem versão', () => {
  it('a tela avisa uma vez só, com Abrir componente', async () => {
    const { user, onOpenComponent } = setup();

    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Abrir componente' }));
    expect(onOpenComponent).toHaveBeenCalledWith(FUNCTION_ID);
  });

  it('no editor da linha, o aviso entra no lugar dos erros de nome que vêm da falta; os outros continuam', async () => {
    const { user } = setup();
    const { dialog } = await openNewTest(user);

    expect(within(dialog).getByText(NOTICE)).toBeInTheDocument();
    const status = within(dialog).getByRole('status', { name: 'Problemas da linha do teste' });
    await waitFor(() => expect(status).toHaveTextContent('quantidde não é uma entrada deste workflow.'), { timeout: 4000 });
    expect(status).not.toHaveTextContent('grp_pontuacao.fator');
    expect(status).not.toHaveTextContent('pontos não é');
  });

  it('a lista de problemas do 422 também não repete os erros que o aviso explica', async () => {
    const { user, api } = setup();
    api.respond(CREATE_ROUTE, problem(422, 'invalid_test_line', { detail: 'A linha do teste tem problemas.', problems: problemsOf(LINE) }));
    const { dialog } = await openNewTest(user);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    const list = await within(dialog).findByRole('list', { name: 'Problemas da linha' });
    expect(list).toHaveTextContent('quantidde');
    expect(list).not.toHaveTextContent('grp_pontuacao');
    expect(list).not.toHaveTextContent('pontos não é');
  });

  it('depois do 422, digitar antes do nome não traz de volta o erro escondido nem deixa a nota sem itens', async () => {
    const { user, api } = setup();
    const hidden = nameProblem(LINE, 'grp_pontuacao.fator', 'test_unknown_input');
    api.respond(CREATE_ROUTE, problem(422, 'invalid_test_line', { detail: 'A linha do teste tem problemas.', problems: [hidden] }));
    const { dialog, field } = await openNewTest(user);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));
    expect(await within(dialog).findByText('A linha do teste tem problemas.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('list', { name: 'Problemas da linha' })).not.toBeInTheDocument();

    await user.type(field, ' ', { initialSelectionStart: 0, initialSelectionEnd: 0 });

    await waitFor(() => expect(within(dialog).queryByText('A linha do teste tem problemas.')).not.toBeInTheDocument());
    expect(within(dialog).queryByRole('list', { name: 'Problemas da linha' })).not.toBeInTheDocument();
  });

  it('um erro que não é da linha continua na tela depois de digitar', async () => {
    const { user, api } = setup();
    api.respond(CREATE_ROUTE, problem(500, 'internal_error', { detail: 'Não foi possível salvar o teste agora.' }));
    const { dialog, field } = await openNewTest(user);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));
    expect(await within(dialog).findByText('Não foi possível salvar o teste agora.')).toBeInTheDocument();

    await user.type(field, ' ');

    expect(within(dialog).getByText('Não foi possível salvar o teste agora.')).toBeInTheDocument();
  });

  it('com a versão escolhida, sem aviso e com todos os erros', async () => {
    const { user } = setup(savedDraft(31));
    const { dialog } = await openNewTest(user);

    const status = within(dialog).getByRole('status', { name: 'Problemas da linha do teste' });
    await waitFor(() => expect(status).toHaveTextContent('grp_pontuacao.fator'), { timeout: 4000 });
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });
});

describe('Testes › Abrir componente no editor da linha', () => {
  const confirmation = () => screen.queryByRole('dialog', { name: 'Descartar as mudanças?' });

  async function openBlankTest(user: ReturnType<typeof userEvent.setup>) {
    const buttons = await within(section()).findAllByRole('button', { name: 'Novo teste' }, { timeout: 4000 });
    await user.click(buttons[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Novo teste' });
    await within(dialog).findByText(NOTICE);
    return dialog;
  }

  it('sem mudança, abre direto', async () => {
    const { user, onOpenComponent } = setup();
    const dialog = await openBlankTest(user);

    await user.click(within(dialog).getByRole('button', { name: 'Abrir componente' }));

    expect(onOpenComponent).toHaveBeenCalledWith(FUNCTION_ID);
    expect(confirmation()).not.toBeInTheDocument();
  });

  it.each(['Nome', 'Linha do teste'])('com %s mudado, pede confirmação antes de descartar', async (label) => {
    const { user, onOpenComponent } = setup();
    const dialog = await openBlankTest(user);
    await user.type(await within(dialog).findByRole('textbox', { name: label }, { timeout: 4000 }), 'x');

    await user.click(within(dialog).getByRole('button', { name: 'Abrir componente' }));

    expect(confirmation()).toBeInTheDocument();
    expect(onOpenComponent).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Descartar e abrir' }));
    expect(onOpenComponent).toHaveBeenCalledWith(FUNCTION_ID);
  });

  it('Continuar editando volta ao que estava escrito, com o foco em Abrir componente', async () => {
    const { user, onOpenComponent } = setup();
    const dialog = await openBlankTest(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Meu teste');
    const open = within(dialog).getByRole('button', { name: 'Abrir componente' });
    await user.click(open);

    await user.click(screen.getByRole('button', { name: 'Continuar editando' }));

    expect(confirmation()).not.toBeInTheDocument();
    expect(onOpenComponent).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('textbox', { name: 'Nome' })).toHaveValue('Meu teste');
    await waitFor(() => expect(open).toHaveFocus());
  });
});

describe('Testes › Abrir componente no editor da linha, foco e salvamento', () => {
  async function openChangedTest(user: ReturnType<typeof userEvent.setup>) {
    const opened = await openNewTest(user);
    await within(opened.dialog).findByText(NOTICE);
    return { ...opened, button: within(opened.dialog).getByRole('button', { name: 'Abrir componente' }) };
  }

  it('o foco volta a Abrir componente mesmo se o clique não focou o botão (Safari)', async () => {
    const { user } = setup();
    const { button } = await openChangedTest(user);
    // `fireEvent` does not move the focus, as a click on a button in Safari.
    fireEvent.click(button);

    await user.click(screen.getByRole('button', { name: 'Continuar editando' }));

    await waitFor(() => expect(button).toHaveFocus());
  });

  it('com o teste sendo salvo, fica desabilitado: não abre nem pede para descartar', async () => {
    const { user, api, onOpenComponent } = setup();
    api.respond(CREATE_ROUTE, () => new Promise<Response>(() => undefined));
    const { dialog } = await openChangedTest(user);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));
    await waitFor(() => expect(api.callsTo(CREATE_ROUTE)).toHaveLength(1));

    const button = within(dialog).getByRole('button', { name: 'Abrir componente' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);

    expect(screen.queryByRole('dialog', { name: 'Descartar as mudanças?' })).not.toBeInTheDocument();
    expect(onOpenComponent).not.toHaveBeenCalled();
  });
});

describe('Testes › os problemas do 422 são da linha enviada', () => {
  it('digitar com o salvamento pendente não esconde nem mostra erro de outra linha', async () => {
    const { user, api } = setup();
    let answer: (response: Response) => void = () => undefined;
    api.respond(CREATE_ROUTE, () => new Promise<Response>((resolve) => (answer = resolve)));
    const { dialog, field } = await openNewTest(user);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));
    await waitFor(() => expect(api.callsTo(CREATE_ROUTE)).toHaveLength(1));

    // Every position of the line being typed now differs from the one sent.
    await user.type(field, 'taxa = 1; ', { initialSelectionStart: 0, initialSelectionEnd: 0 });
    answer(problem(422, 'invalid_test_line', { detail: 'A linha do teste tem problemas.', problems: problemsOf(LINE) }));

    const list = await within(dialog).findByRole('list', { name: 'Problemas da linha' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['quantidde não é uma entrada deste workflow.']);
  });
});
