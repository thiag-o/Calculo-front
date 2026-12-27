import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { currentSession } from '../../session';
import {
  ANALYSIS_ROUTE,
  CONFIGURATOR,
  CREATE_ROUTE,
  DRAFT_ROUTE,
  DRAFT_SOURCE,
  EXECUTION_SOURCE,
  NO_TEST_EDIT,
  PROPOSAL,
  TRACE_LACKS_ITEMS_TEXT,
  WORKFLOW_ID,
  json,
  problem,
  problemBody,
  proposalRoute,
  renderAction,
  savedDraft,
  respondEditor,
  simulateApi,
} from './save-as-test.test-support';

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

const PROPOSALS = proposalRoute(WORKFLOW_ID);

async function bodyOf(request: Request): Promise<unknown> {
  return request.clone().json();
}

const action = () => screen.findByRole('button', { name: 'Salvar como teste' });

describe('Salvar como teste', () => {
  it('pelo Calcular: pede a proposta com a revisão, a chave e os parâmetros e abre o diálogo com o nome e a linha da API', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(PROPOSALS, json(PROPOSAL));
    respondEditor(api);
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await user.click(await action());

    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    expect(await bodyOf(api.callsTo(PROPOSALS)[0]!)).toEqual({ source: DRAFT_SOURCE });
    expect(within(dialog).getByRole('textbox', { name: 'Nome' })).toHaveValue('Registro nota_id 10, item_seq 2');
    expect(await within(dialog).findByRole('textbox', { name: 'Linha do teste' })).toHaveValue(PROPOSAL.line);
    expect(within(dialog).getByText('Confira as saídas esperadas: elas vieram do resultado de hoje.')).toBeInTheDocument();
    // The line is checked against the revision of the saved draft, as in the editor of the tests.
    await waitFor(() => expect(api.callsTo(ANALYSIS_ROUTE).length).toBeGreaterThan(0));
  });

  it('pela gaveta do trace: pede a proposta com o id da execução e a chave do resultado', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(PROPOSALS, json(PROPOSAL));
    respondEditor(api);
    const { user } = renderAction(WORKFLOW_ID, EXECUTION_SOURCE);

    await user.click(await action());

    await screen.findByRole('dialog', { name: 'Salvar como teste' });
    expect(await bodyOf(api.callsTo(PROPOSALS)[0]!)).toEqual({
      source: {
        kind: 'execution_record',
        execution_id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c32',
        result_key: '4f6c1d2e9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d',
      },
    });
  });

  it('Salvar teste cria o teste com o nome e a linha editados, fecha o diálogo e devolve o foco à ação', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(PROPOSALS, json(PROPOSAL));
    respondEditor(api);
    const created = { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e09', name: 'PE com 15 unidades' };
    api.respond(CREATE_ROUTE, json(created, 201));
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await user.click(await action());
    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    const name = within(dialog).getByRole('textbox', { name: 'Nome' });
    await user.clear(name);
    await user.click(name);
    await user.paste('PE com 15 unidades');
    const line = await within(dialog).findByRole('textbox', { name: 'Linha do teste' });
    const edited = PROPOSAL.line.replace('quantidade = 15', 'quantidade = 16');
    await user.clear(line);
    await user.click(line);
    await user.paste(edited);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    await waitFor(() => expect(api.callsTo(CREATE_ROUTE)).toHaveLength(1));
    expect(await bodyOf(api.callsTo(CREATE_ROUTE)[0]!)).toEqual({ name: 'PE com 15 unidades', line: edited });
    expect(await screen.findByText('Teste PE com 15 unidades criado.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar como teste' })).toHaveFocus());
  });

  it('o nome já usado fica no diálogo, no campo do nome, com o texto da API', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(PROPOSALS, json(PROPOSAL));
    respondEditor(api);
    api.respond(CREATE_ROUTE, problem(409, 'test_case_name_taken'));
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await user.click(await action());
    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    await within(dialog).findByRole('textbox', { name: 'Linha do teste' });
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    expect(await within(dialog).findByText(problemBody(409, 'test_case_name_taken').detail)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Salvar como teste' })).toBeInTheDocument();
  });

  it('Cancelar fecha sem criar e devolve o foco à ação', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(PROPOSALS, json(PROPOSAL));
    respondEditor(api);
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await user.click(await action());
    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(CREATE_ROUTE)).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar como teste' })).toHaveFocus());
  });

  it('Esc fecha o diálogo e devolve o foco à ação', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(PROPOSALS, json(PROPOSAL));
    respondEditor(api);
    const { user } = renderAction(WORKFLOW_ID, EXECUTION_SOURCE);

    await user.click(await action());
    await screen.findByRole('dialog', { name: 'Salvar como teste' });
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar como teste' })).toHaveFocus());
  });

  it('o 409 trace_lacks_items diz o texto da API sob a ação, sem abrir o diálogo', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(
      PROPOSALS,
      new Response(
        JSON.stringify({ type: 'about:blank', title: 'Conflito', status: 409, detail: TRACE_LACKS_ITEMS_TEXT, code: 'trace_lacks_items' }),
        { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    );
    const { user } = renderAction(WORKFLOW_ID, EXECUTION_SOURCE);

    await user.click(await action());

    expect(await screen.findByRole('alert')).toHaveTextContent(TRACE_LACKS_ITEMS_TEXT);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.callsTo(DRAFT_ROUTE)).toHaveLength(0);
  });

  it('outros 409 (registro que não chegou ao fim) também dizem o texto da API', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(PROPOSALS, problem(409, 'record_not_ok'));
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await user.click(await action());

    expect(await screen.findByRole('alert')).toHaveTextContent(problemBody(409, 'record_not_ok').detail);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('mostra os avisos do registro no diálogo, para conferir antes de salvar', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(
      PROPOSALS,
      json({ ...PROPOSAL, warnings: [{ node_id: 'pontos', code: 'null_input', message: 'valor_item veio vazio e foi tratado como 0.', values: {} }] }),
    );
    respondEditor(api);
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await user.click(await action());

    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    expect(within(dialog).getByRole('list', { name: 'Avisos do registro' })).toHaveTextContent('valor_item veio vazio e foi tratado como 0.');
  });

  it('sem test_cases.edit a ação não aparece, com a sessão já resolvida', async () => {
    const api = simulateApi(NO_TEST_EDIT);
    const { queryClient } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    // The session arrived with the permissions: only then the absence says something.
    await waitFor(() => expect(currentSession(queryClient)?.permissions).toEqual(NO_TEST_EDIT));
    expect(screen.queryByRole('button', { name: 'Salvar como teste' })).not.toBeInTheDocument();
    expect(api.callsTo(PROPOSALS)).toHaveLength(0);
  });

  it('com test_cases.edit, a mesma sessão resolvida mostra a ação', async () => {
    simulateApi(CONFIGURATOR);
    const { queryClient } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await waitFor(() => expect(currentSession(queryClient)?.permissions).toEqual(CONFIGURATOR));
    expect(screen.getByRole('button', { name: 'Salvar como teste' })).toBeInTheDocument();
  });
});

describe('Salvar como teste › componente sem versão', () => {
  const NOTICE = 'Publique Pontuação manual e escolha a versão para usar os testes.';
  const LINE = 'grp_pontuacao.fator = 0.05; quantidde = 2 => pontos = 16.50';
  const nameProblem = (name: string, code: 'test_unknown_input' | 'test_unknown_output'): Schemas['TestLineProblem'] => {
    const start = LINE.indexOf(name);
    return { code, message: `${name} não é conhecido.`, start, end: start + name.length, suggestion: null };
  };
  const PROBLEMS = [
    nameProblem('grp_pontuacao.fator', 'test_unknown_input'),
    nameProblem('quantidde', 'test_unknown_input'),
    nameProblem('pontos', 'test_unknown_output'),
  ];

  /** The saved draft with one instance of a function without a published version, which gives `pontos`. */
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
      ref: { workflow_id: '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e01', version: null },
      inputs: [],
      outputs: [{ field: 'total', name: 'pontos' }],
    };
    return {
      ...draft,
      definition: {
        ...draft.definition,
        root: { ...draft.definition.root, nodes: [instance], output: { fields: [{ name: 'pontos', variable: 'pontos' }] } },
      },
      components: [
        { node_id: 'grp_pontuacao', workflow_id: instance.ref.workflow_id, workflow_name: 'Pontuação manual', version: null, latest_version: null, newer_available: false },
      ],
    };
  }

  async function open(onOpenComponent?: (workflowId: string) => void) {
    const api = simulateApi(CONFIGURATOR);
    api.respond(PROPOSALS, json({ ...PROPOSAL, line: LINE }));
    respondEditor(api);
    api.respond(DRAFT_ROUTE, json(draftWithoutVersion()));
    api.respond(ANALYSIS_ROUTE, json({ problems: PROBLEMS, names: { inputs: [], parameters: [], states: [], outputs: [] } }));
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE, onOpenComponent);
    await user.click(await action());
    return { api, user, dialog: await screen.findByRole('dialog', { name: 'Salvar como teste' }) };
  }

  it('mostra o aviso do editor de linha no lugar dos erros de nome que vêm da falta', async () => {
    const { dialog } = await open();

    expect(await within(dialog).findByText(NOTICE)).toBeInTheDocument();
    const status = await within(dialog).findByRole('status', { name: 'Problemas da linha do teste' }, { timeout: 4000 });
    await waitFor(() => expect(status).toHaveTextContent('quantidde não é conhecido.'), { timeout: 4000 });
    expect(status).not.toHaveTextContent('grp_pontuacao.fator');
    expect(status).not.toHaveTextContent('pontos não é');
  });

  it('a lista do 422 também não repete os erros que o aviso explica, e a nota sai ao digitar', async () => {
    const { api, user, dialog } = await open();
    api.respond(CREATE_ROUTE, problem(422, 'invalid_test_line', { detail: 'A linha do teste tem problemas.', problems: [PROBLEMS[0]] }));
    await within(dialog).findByText(NOTICE);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));
    expect(await within(dialog).findByText('A linha do teste tem problemas.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('list', { name: 'Problemas da linha' })).not.toBeInTheDocument();

    await user.type(within(dialog).getByRole('textbox', { name: 'Linha do teste' }), ' ');

    await waitFor(() => expect(within(dialog).queryByText('A linha do teste tem problemas.')).not.toBeInTheDocument());
  });

  const FUNCTION_ID = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e01';
  const confirmation = () => screen.queryByRole('dialog', { name: 'Descartar as mudanças?' });

  async function openWithComponent() {
    const onOpenComponent = vi.fn<(workflowId: string) => void>();
    const opened = await open(onOpenComponent);
    await within(opened.dialog).findByText(NOTICE);
    return { ...opened, onOpenComponent };
  }

  const openButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Abrir componente' });

  it('o aviso tem Abrir componente, que sem mudança abre o editor da função direto', async () => {
    const { user, dialog, onOpenComponent } = await openWithComponent();

    await user.click(openButton(dialog));

    expect(onOpenComponent).toHaveBeenCalledWith(FUNCTION_ID);
    expect(confirmation()).not.toBeInTheDocument();
  });

  it.each(['Nome', 'Linha do teste'])('com %s mudado, pede confirmação antes de descartar', async (label) => {
    const { user, dialog, onOpenComponent } = await openWithComponent();
    await user.type(await within(dialog).findByRole('textbox', { name: label }, { timeout: 4000 }), 'x');

    await user.click(openButton(dialog));

    expect(confirmation()).toBeInTheDocument();
    expect(onOpenComponent).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Descartar e abrir' }));
    expect(onOpenComponent).toHaveBeenCalledWith(FUNCTION_ID);
  });

  it('Continuar editando devolve o foco a Abrir componente, mesmo se o clique não focou o botão (Safari)', async () => {
    const { user, dialog, onOpenComponent } = await openWithComponent();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'x');
    const button = openButton(dialog);
    // `fireEvent` does not move the focus, as a click on a button in Safari.
    fireEvent.click(button);

    await user.click(screen.getByRole('button', { name: 'Continuar editando' }));

    expect(confirmation()).not.toBeInTheDocument();
    expect(onOpenComponent).not.toHaveBeenCalled();
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('com o teste sendo salvo, Abrir componente fica desabilitado: não abre nem pede para descartar', async () => {
    const { api, user, dialog, onOpenComponent } = await openWithComponent();
    api.respond(CREATE_ROUTE, () => new Promise<Response>(() => undefined));
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));
    await waitFor(() => expect(api.callsTo(CREATE_ROUTE)).toHaveLength(1));

    const button = openButton(dialog);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Aguarde o salvamento do teste');
    await user.click(button);

    expect(confirmation()).not.toBeInTheDocument();
    expect(onOpenComponent).not.toHaveBeenCalled();
  });

  it('os problemas do 422 são os da linha enviada: digitar com o salvamento pendente não muda o que a lista esconde', async () => {
    const { api, user, dialog } = await openWithComponent();
    let answer: (response: Response) => void = () => undefined;
    api.respond(CREATE_ROUTE, () => new Promise<Response>((resolve) => (answer = resolve)));
    const field = await within(dialog).findByRole('textbox', { name: 'Linha do teste' }, { timeout: 4000 });
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));
    await waitFor(() => expect(api.callsTo(CREATE_ROUTE)).toHaveLength(1));

    // Every position of the line being typed now differs from the one sent.
    await user.type(field, 'taxa = 1; ', { initialSelectionStart: 0, initialSelectionEnd: 0 });
    answer(problem(422, 'invalid_test_line', { detail: 'A linha do teste tem problemas.', problems: PROBLEMS.slice(0, 2) }));

    const list = await within(dialog).findByRole('list', { name: 'Problemas da linha' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['quantidde não é conhecido.']);
  });
});
