import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  ALL_TESTS,
  ANALYSIS_ROUTE,
  APPROVER,
  CLIENT_FILE,
  CONFIGURATOR,
  CONFIGURATOR_TEST,
  CREATE_ROUTE,
  DRAFT_ROUTE,
  LIST_ROUTE,
  T1,
  T1_CHANGES,
  T1_INPUT_CHANGED,
  T1_OUTPUT_CHANGED,
  TESTS,
  VIEWER,
  actionsButton,
  changesRoute,
  deleteRoute,
  json,
  problem,
  problemBody,
  renderTestCases,
  respondEditor,
  row,
  savedDraft,
  section,
  simulateApi,
  simulateUploads,
  testList,
  tooManyDecimals,
  updateRoute,
} from './cases.test-support';

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

/** The body of a request, as JSON. */
async function bodyOf(request: Request): Promise<unknown> {
  return request.clone().json();
}

/** Opens the "…" of a test and picks an item. */
async function pick(user: UserEvent, testName: string, item: string) {
  await user.click(await screen.findByRole('button', { name: `Mais ações para o teste ${testName}` }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
}

/** The line field of the editor dialog, once the saved draft arrived. */
async function lineField(dialog: HTMLElement): Promise<HTMLElement> {
  return within(dialog).findByRole('textbox', { name: 'Linha do teste' }, { timeout: 4000 });
}

/** Writes a new line in the field (paste: no pause per character, F43). */
async function writeLine(user: UserEvent, field: HTMLElement, line: string) {
  await user.clear(field);
  await user.click(field);
  await user.paste(line);
}

describe('Testes do workflow › lista', () => {
  it('mostra os 5 testes do exemplo, com a contagem, a origem e a linha de cada um', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    renderTestCases();

    expect(await screen.findByText('5 testes · 4 do cliente')).toBeInTheDocument();
    const list = within(section()).getByRole('list', { name: 'Testes do workflow' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(within(list).getAllByText('Cliente')).toHaveLength(4);
    expect(within(list).getAllByText('Configurador')).toHaveLength(1);
    for (const test of TESTS) {
      expect(within(row(test.name)).getByText(test.origin === 'client' ? 'Cliente' : 'Configurador')).toBeInTheDocument();
      expect(within(row(test.name)).getByText(test.line)).toBeInTheDocument();
    }
    // The section comes before the reference file.
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(['Testes do workflow', 'Arquivo de referência']);
    expect(within(section()).getByRole('button', { name: 'Novo teste' })).toBeInTheDocument();
    expect(within(section()).getByRole('button', { name: 'Importar testes' })).toBeInTheDocument();
  });

  it('sem testes: o vazio com Novo teste, que abre o editor', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList([]));
    respondEditor(api);
    const { user } = renderTestCases();

    expect(await screen.findByText('Nenhum teste ainda')).toBeInTheDocument();
    expect(screen.getByText('Escreva um teste em linha ou importe os casos do cliente.')).toBeInTheDocument();
    const buttons = within(section()).getAllByRole('button', { name: 'Novo teste' });
    await user.click(buttons[buttons.length - 1]!);
    expect(await screen.findByRole('dialog', { name: 'Novo teste' })).toBeInTheDocument();
  });

  it('sem testes e sem permissão de editar: o vazio sem ações', async () => {
    const api = simulateApi(VIEWER);
    api.respond(LIST_ROUTE, testList([]));
    renderTestCases();

    expect(await screen.findByText('Nenhum teste ainda')).toBeInTheDocument();
    expect(screen.getByText('Quem edita os testes deste workflow ainda não escreveu nenhum.')).toBeInTheDocument();
    expect(within(section()).queryByRole('button', { name: 'Novo teste' })).not.toBeInTheDocument();
    expect(within(section()).queryByRole('button', { name: 'Importar testes' })).not.toBeInTheDocument();
  });

  it('erro ao carregar: a nota com Tentar de novo, que lê a lista de novo', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, problem(500, 'internal_error'), testList());
    const { user } = renderTestCases();

    expect(await screen.findByText('Não foi possível carregar os testes do workflow')).toBeInTheDocument();
    expect(screen.getByText('Texto do servidor para internal_error.')).toBeInTheDocument();
    await user.click(within(section()).getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('5 testes · 4 do cliente')).toBeInTheDocument();
    expect(api.callsTo(LIST_ROUTE)).toHaveLength(2);
  });

  it('sem permissão de ver: a nota sem Tentar de novo', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, problem(403, 'no_permission'));
    renderTestCases();

    expect(await screen.findByText('Você não tem permissão para ver os testes deste workflow. Peça acesso a um Admin.')).toBeInTheDocument();
    expect(within(section()).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('o teste do cliente aberto mostra a linha inteira, o arquivo e o SHA-256 cortado, com o inteiro no title e na cópia', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    const { user } = renderTestCases();

    const toggle = await screen.findByRole('button', { name: T1.name, expanded: false });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const item = row(T1.name);
    expect(within(item).getByText(CLIENT_FILE.name)).toBeInTheDocument();
    const short = within(item).getByText('4d17ccffba98…');
    expect(short).toHaveAttribute('title', CLIENT_FILE.sha256);
    expect(within(item).getByText(/^Bruno Lima em 10\/12\/2026 às \d{2}:55$/)).toBeInTheDocument();

    await user.click(within(item).getByRole('button', { name: `Copiar SHA-256 de ${CLIENT_FILE.name}` }));
    expect(await navigator.clipboard.readText()).toBe(CLIENT_FILE.sha256);
    expect(await screen.findByText(`SHA-256 de ${CLIENT_FILE.name} copiado.`)).toBeInTheDocument();

    await user.click(toggle);
    expect(within(row(T1.name)).queryByText('4d17ccffba98…')).not.toBeInTheDocument();
  });

  it('o teste do configurador aberto não tem arquivo nem SHA-256', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    const { user } = renderTestCases();

    await user.click(await screen.findByRole('button', { name: CONFIGURATOR_TEST.name, expanded: false }));
    const item = row(CONFIGURATOR_TEST.name);
    expect(within(item).getByText('Configurador: escrito à mão')).toBeInTheDocument();
    expect(within(item).queryByText('SHA-256')).not.toBeInTheDocument();
  });
});

describe('Testes do workflow › permissão pela origem', () => {
  it('sem client_test_cases.edit: Editar e Apagar do teste do cliente desabilitados com o motivo', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    const { user } = renderTestCases();

    await user.click(await screen.findByRole('button', { name: `Mais ações para o teste ${T1.name}` }));
    const edit = await screen.findByRole('menuitem', { name: 'Editar' });
    const remove = screen.getByRole('menuitem', { name: 'Apagar' });
    for (const item of [edit, remove]) {
      expect(item).toHaveAttribute('aria-disabled', 'true');
      expect(item).toHaveAccessibleDescription('Só quem pode alterar testes do cliente muda este teste.');
    }
    expect(screen.getByRole('menuitem', { name: 'Ver histórico' })).not.toHaveAttribute('aria-disabled');
    await user.click(edit);
    expect(screen.queryByRole('dialog', { name: 'Editar teste' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    // The test of the configurator is the Configurator's.
    await user.click(actionsButton(CONFIGURATOR_TEST.name));
    expect(await screen.findByRole('menuitem', { name: 'Editar' })).not.toHaveAttribute('aria-disabled');
  });

  it('sem test_cases.edit: o teste do configurador desabilitado com "Você não pode alterar testes."', async () => {
    const api = simulateApi(VIEWER);
    api.respond(LIST_ROUTE, testList());
    const { user } = renderTestCases();

    await user.click(await screen.findByRole('button', { name: `Mais ações para o teste ${CONFIGURATOR_TEST.name}` }));
    const edit = await screen.findByRole('menuitem', { name: 'Editar' });
    expect(edit).toHaveAttribute('aria-disabled', 'true');
    expect(edit).toHaveAccessibleDescription('Você não pode alterar testes.');
    expect(screen.getByRole('menuitem', { name: 'Apagar' })).toHaveAccessibleDescription('Você não pode alterar testes.');
  });

  it('o Aprovador, só com client_test_cases.edit, edita T1 e não tem Novo teste nem Importar testes', async () => {
    const api = simulateApi(APPROVER);
    api.respond(LIST_ROUTE, testList(), testList(TESTS.map((test) => (test.id === T1.id ? { ...T1, line: T1_INPUT_CHANGED, revision: 3 } : test))));
    respondEditor(api);
    api.respond(updateRoute(T1.id), json({ ...T1, line: T1_INPUT_CHANGED, revision: 3 }));
    const { user } = renderTestCases();

    expect(await screen.findByText('5 testes · 4 do cliente')).toBeInTheDocument();
    expect(within(section()).queryByRole('button', { name: 'Novo teste' })).not.toBeInTheDocument();
    expect(within(section()).queryByRole('button', { name: 'Importar testes' })).not.toBeInTheDocument();

    await pick(user, T1.name, 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar teste' });
    await writeLine(user, await lineField(dialog), T1_INPUT_CHANGED);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    await waitFor(() => expect(api.callsTo(updateRoute(T1.id))).toHaveLength(1));
    expect(await bodyOf(api.callsTo(updateRoute(T1.id))[0]!)).toEqual({ expected_revision: 2, name: T1.name, line: T1_INPUT_CHANGED, justification: null });
    expect(await screen.findByText(`Teste ${T1.name} salvo.`)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // The test of the configurator stays out of reach.
    await user.click(actionsButton(CONFIGURATOR_TEST.name));
    expect(await screen.findByRole('menuitem', { name: 'Editar' })).toHaveAccessibleDescription('Você não pode alterar testes.');
  });
});

describe('Testes do workflow › criar', () => {
  it('cria um teste do configurador: o envio {name, line} e a lista lida de novo', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList(TESTS.filter((test) => test.id !== CONFIGURATOR_TEST.id)), testList());
    respondEditor(api);
    api.respond(CREATE_ROUTE, json(CONFIGURATOR_TEST, 201));
    const { user } = renderTestCases();

    await user.click(await within(section()).findByRole('button', { name: 'Novo teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo teste' });
    const save = within(dialog).getByRole('button', { name: 'Salvar teste' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByText('Escreva o nome e a linha do teste para salvar')).toBeInTheDocument();

    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), CONFIGURATOR_TEST.name);
    // A blank line does not go out, whatever the line editor says (it shows no problem while the line is empty).
    expect(within(dialog).getByText('Escreva a linha do teste para salvar')).toBeInTheDocument();
    await user.click(save);
    expect(api.callsTo(CREATE_ROUTE)).toHaveLength(0);

    await writeLine(user, await lineField(dialog), CONFIGURATOR_TEST.line);
    // The button is drawn again without the reason: looked up again.
    const enabled = within(dialog).getByRole('button', { name: 'Salvar teste' });
    expect(enabled).not.toHaveAttribute('aria-disabled');
    await user.click(enabled);

    await waitFor(() => expect(api.callsTo(CREATE_ROUTE)).toHaveLength(1));
    expect(await bodyOf(api.callsTo(CREATE_ROUTE)[0]!)).toEqual({ name: CONFIGURATOR_TEST.name, line: CONFIGURATOR_TEST.line });
    expect(await screen.findByText(`Teste ${CONFIGURATOR_TEST.name} criado.`)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('5 testes · 4 do cliente')).toBeInTheDocument();
    // The line was checked against the revision of the saved draft.
    expect(api.callsTo(ANALYSIS_ROUTE).length).toBeGreaterThan(0);
    expect(await bodyOf(api.callsTo(ANALYSIS_ROUTE)[0]!)).toMatchObject({ revision: 31 });
  });

  it('o 422 invalid_test_line: a nota com o texto da API e o problema sublinhado na linha', async () => {
    const line = `${CONFIGURATOR_TEST.line.split(' => ')[0]} => pontos = 16.505; elegivel = verdadeiro`;
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    // The analysis of the old revision saw no problem; the saved draft moved on, and the line has one against it.
    // The screen reads the draft first (D324), then the line editor.
    api.respond(DRAFT_ROUTE, json(savedDraft(31)), json(savedDraft(31)), json(savedDraft(32)));
    api.respond(ANALYSIS_ROUTE, async (request: Request) => {
      const body = (await request.clone().json()) as Schemas['NewTestLineAnalysis'];
      return json({ problems: body.revision === 32 ? [tooManyDecimals(body.line)] : [], names: { inputs: [], parameters: [], states: [], outputs: [] } });
    });
    api.respond(
      CREATE_ROUTE,
      problem(422, 'invalid_test_line', {
        detail: 'A linha do teste tem problemas. Confira os trechos marcados.',
        problems: [tooManyDecimals(line)],
      }),
    );
    const { user } = renderTestCases();

    await user.click(await within(section()).findByRole('button', { name: 'Novo teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo teste' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Três casas');
    const field = await lineField(dialog);
    await writeLine(user, field, line);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    const note = await within(dialog).findByRole('alert');
    expect(note).toHaveTextContent('A linha do teste tem problemas. Confira os trechos marcados.');
    expect(within(note).getByRole('list', { name: 'Problemas da linha' })).toHaveTextContent('pontos tem 2 casas; o valor tem 3.');
    // The revision is read again and the editor underlines the problem against it.
    await waitFor(() => expect(api.callsTo(DRAFT_ROUTE)).toHaveLength(3));
    const underlined = await lineField(dialog);
    await waitFor(() => expect(underlined).toHaveAttribute('aria-invalid', 'true'), { timeout: 4000 });
    expect(underlined).toHaveAccessibleDescription('pontos tem 2 casas; o valor tem 3.');
    expect(screen.getByRole('dialog', { name: 'Novo teste' })).toBeInTheDocument();
  });

  it('o 409 test_case_name_taken vai para o campo Nome', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    api.respond(CREATE_ROUTE, problem(409, 'test_case_name_taken', { detail: 'Já existe um teste com esse nome neste workflow.' }));
    const { user } = renderTestCases();

    await user.click(await within(section()).findByRole('button', { name: 'Novo teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo teste' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), T1.name);
    await writeLine(user, await lineField(dialog), T1.line);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    const name = within(dialog).getByRole('textbox', { name: 'Nome' });
    await waitFor(() => expect(name).toHaveAccessibleDescription('Já existe um teste com esse nome neste workflow.'));
    expect(name).toHaveAttribute('aria-invalid', 'true');
  });

  it('a linha conferida contra uma revisão antiga (409 draft_conflict): o rascunho é lido de novo e o editor usa a revisão nova', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    // The screen reads the draft first (D324), then the line editor.
    api.respond(DRAFT_ROUTE, json(savedDraft(31)), json(savedDraft(31)), json(savedDraft(32)));
    api.respond(ANALYSIS_ROUTE, async (request: Request) => {
      const body = (await request.clone().json()) as Schemas['NewTestLineAnalysis'];
      if (body.revision === 31) return problem(409, 'draft_conflict', { detail: 'O rascunho mudou.', current_revision: 32 });
      return json({ problems: [], names: { inputs: [], parameters: [], states: [], outputs: [] } });
    });
    const { user } = renderTestCases();

    await user.click(await within(section()).findByRole('button', { name: 'Novo teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo teste' });
    await lineField(dialog);

    await waitFor(() => expect(api.callsTo(DRAFT_ROUTE)).toHaveLength(3));
    await waitFor(async () => {
      const revisions = await Promise.all(api.callsTo(ANALYSIS_ROUTE).map(async (request) => ((await bodyOf(request)) as { revision: number }).revision));
      expect(revisions).toContain(32);
    });
    await waitFor(() => expect(within(dialog).queryByText(/Não foi possível conferir a linha do teste/)).not.toBeInTheDocument());
  });
});

describe('Testes do workflow › editar', () => {
  it('T1 mudando só a entrada: salva sem pedir justificativa, com a expected_revision', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    api.respond(updateRoute(T1.id), json({ ...T1, line: T1_INPUT_CHANGED, revision: 3 }));
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar teste' });
    expect(within(dialog).getByRole('textbox', { name: 'Nome' })).toHaveValue(T1.name);
    const field = await lineField(dialog);
    expect(field).toHaveValue(T1.line);
    await writeLine(user, field, T1_INPUT_CHANGED);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    await waitFor(() => expect(api.callsTo(updateRoute(T1.id))).toHaveLength(1));
    expect(screen.queryByRole('dialog', { name: 'Justificativa da mudança' })).not.toBeInTheDocument();
    expect(await bodyOf(api.callsTo(updateRoute(T1.id))[0]!)).toEqual({
      expected_revision: 2,
      name: T1.name,
      line: T1_INPUT_CHANGED,
      justification: null,
    });
    expect(await screen.findByText(`Teste ${T1.name} salvo.`)).toBeInTheDocument();
    // The focus goes back to the "…" of the test.
    await waitFor(() => expect(actionsButton(T1.name)).toHaveFocus());

    // The note is about the last action: it goes away when another one starts.
    await pick(user, T1.name, 'Editar');
    expect(await screen.findByRole('dialog', { name: 'Editar teste' })).toBeInTheDocument();
    expect(screen.queryByText(`Teste ${T1.name} salvo.`)).not.toBeInTheDocument();
  });

  it('T1 mudando a saída: o modal pede a justificativa e o envio a traz', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    api.respond(updateRoute(T1.id), json({ ...T1, line: T1_OUTPUT_CHANGED, revision: 3 }));
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar teste' });
    await writeLine(user, await lineField(dialog), T1_OUTPUT_CHANGED);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    const justification = await screen.findByRole('dialog', { name: 'Justificativa da mudança' });
    expect(api.callsTo(updateRoute(T1.id))).toHaveLength(0);
    const confirm = within(justification).getByRole('button', { name: 'Salvar teste' });
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    expect(within(justification).getByText('Escreva a justificativa')).toBeInTheDocument();
    const field = within(justification).getByRole('textbox', { name: 'Justificativa' });
    expect(field).toHaveFocus();
    const typed = '  Cliente aprovou o multiplicador de 1,25 para PE.  ';
    await user.type(field, typed);
    expect(within(justification).getByText(`${typed.length}/500 caracteres`)).toBeInTheDocument();
    await user.click(within(justification).getByRole('button', { name: 'Salvar teste' }));

    await waitFor(() => expect(api.callsTo(updateRoute(T1.id))).toHaveLength(1));
    expect(await bodyOf(api.callsTo(updateRoute(T1.id))[0]!)).toEqual({
      expected_revision: 2,
      name: T1.name,
      line: T1_OUTPUT_CHANGED,
      justification: 'Cliente aprovou o multiplicador de 1,25 para PE.',
    });
    expect(await screen.findByText(`Teste ${T1.name} salvo.`)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o 422 justification_required da API também abre o modal da justificativa', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    api.respond(
      updateRoute(T1.id),
      problem(422, 'justification_required', { detail: 'A saída esperada mudou. Explique o porquê na justificativa.' }),
      json({ ...T1, revision: 3 }),
    );
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar teste' });
    // The screen sees only the inputs changed; the API, the judge of the expected output, says otherwise.
    await writeLine(user, await lineField(dialog), T1_INPUT_CHANGED);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    const justification = await screen.findByRole('dialog', { name: 'Justificativa da mudança' });
    await user.type(within(justification).getByRole('textbox', { name: 'Justificativa' }), 'Três casas.');
    await user.click(within(justification).getByRole('button', { name: 'Salvar teste' }));
    await waitFor(() => expect(api.callsTo(updateRoute(T1.id))).toHaveLength(2));
    expect(await bodyOf(api.callsTo(updateRoute(T1.id))[1]!)).toMatchObject({ justification: 'Três casas.' });
  });

  it('o 409 test_case_conflict: mostra o teste como está agora e o próximo envio vai com a revisão dele', async () => {
    const current = { ...T1, revision: 3, updated_by: { id: 'x', name: 'Carla Dias' }, line: T1_INPUT_CHANGED };
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    api.respond(
      updateRoute(T1.id),
      problem(409, 'test_case_conflict', {
        detail: 'O teste mudou desde que você o abriu. Confira o teste atual e salve de novo.',
        current,
      }),
      json({ ...T1, revision: 4 }),
    );
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar teste' });
    await writeLine(user, await lineField(dialog), T1.line.replace('uf = "PE"', 'uf = "SP"'));
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    expect(await within(dialog).findByText('O teste mudou desde que você o abriu')).toBeInTheDocument();
    expect(within(dialog).getByText(/^Alterado por Carla Dias em/)).toBeInTheDocument();
    expect(within(dialog).getByText(T1_INPUT_CHANGED)).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo(LIST_ROUTE).length).toBeGreaterThan(1));

    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));
    await waitFor(() => expect(api.callsTo(updateRoute(T1.id))).toHaveLength(2));
    expect(await bodyOf(api.callsTo(updateRoute(T1.id))[1]!)).toMatchObject({ expected_revision: 3, justification: null });
  });

  it('o 409 test_case_conflict sem o teste atual: a nota com o texto da API e a lista lida de novo', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    api.respond(updateRoute(T1.id), problem(409, 'test_case_conflict', { detail: 'O teste mudou desde que você o abriu. Confira o teste atual e salve de novo.' }));
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar teste' });
    await writeLine(user, await lineField(dialog), T1_INPUT_CHANGED);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('O teste mudou desde que você o abriu. Confira o teste atual e salve de novo.');
    expect(within(dialog).queryByText('O teste mudou desde que você o abriu')).not.toBeInTheDocument();
    await waitFor(() => expect(api.callsTo(LIST_ROUTE).length).toBeGreaterThan(1));
  });

  it('o 403 ao salvar: a nota com o texto da API, e o editor fica aberto', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList());
    respondEditor(api);
    api.respond(updateRoute(T1.id), problem(403, 'no_permission', { detail: 'Só quem pode alterar testes do cliente muda este teste.' }));
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar teste' });
    await writeLine(user, await lineField(dialog), T1_INPUT_CHANGED);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Só quem pode alterar testes do cliente muda este teste.');
    expect(screen.getByRole('dialog', { name: 'Editar teste' })).toBeInTheDocument();
  });

  it('o 404 test_case_not_found ao salvar: a nota com o texto da API e a lista lida de novo', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList(), testList(TESTS.filter((test) => test.id !== T1.id)));
    respondEditor(api);
    api.respond(updateRoute(T1.id), problem(404, 'test_case_not_found', { detail: 'Este teste não existe mais. Ele pode ter sido apagado por outra pessoa.' }));
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar teste' });
    await writeLine(user, await lineField(dialog), T1_INPUT_CHANGED);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Este teste não existe mais. Ele pode ter sido apagado por outra pessoa.');
    await waitFor(() => expect(api.callsTo(LIST_ROUTE)).toHaveLength(2));
    expect(await screen.findByText('4 testes · 3 do cliente')).toBeInTheDocument();
  });
});

describe('Testes do workflow › apagar', () => {
  it('sempre pede a justificativa e a envia no corpo', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList(), testList(TESTS.filter((test) => test.id !== CONFIGURATOR_TEST.id)));
    api.respond(deleteRoute(CONFIGURATOR_TEST.id), new Response(null, { status: 204 }));
    const { user } = renderTestCases();

    await pick(user, CONFIGURATOR_TEST.name, 'Apagar');
    const dialog = await screen.findByRole('dialog', { name: 'Apagar teste' });
    const confirm = within(dialog).getByRole('button', { name: 'Apagar teste' });
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await user.click(confirm);
    expect(api.callsTo(deleteRoute(CONFIGURATOR_TEST.id))).toHaveLength(0);

    await user.type(within(dialog).getByRole('textbox', { name: 'Justificativa' }), 'O caso já está coberto pelo teste Teto do item.');
    await user.click(within(dialog).getByRole('button', { name: 'Apagar teste' }));

    await waitFor(() => expect(api.callsTo(deleteRoute(CONFIGURATOR_TEST.id))).toHaveLength(1));
    expect(await bodyOf(api.callsTo(deleteRoute(CONFIGURATOR_TEST.id))[0]!)).toEqual({ justification: 'O caso já está coberto pelo teste Teto do item.' });
    expect(await screen.findByText(`Teste ${CONFIGURATOR_TEST.name} apagado.`)).toBeInTheDocument();
    expect(await screen.findByText('4 testes · 4 do cliente')).toBeInTheDocument();
    // The row is gone: the focus goes to the section title.
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Testes do workflow' })).toHaveFocus());
  });

  it('um erro da API fica no modal, com o texto dela', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList());
    api.respond(deleteRoute(T1.id), problem(403, 'no_permission', { detail: 'Só quem pode alterar testes do cliente muda este teste.' }));
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Apagar');
    const dialog = await screen.findByRole('dialog', { name: 'Apagar teste' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Justificativa' }), 'Saiu do escopo.');
    await user.click(within(dialog).getByRole('button', { name: 'Apagar teste' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Só quem pode alterar testes do cliente muda este teste.');
  });

  it('o 404 test_case_not_found: a nota com o texto da API e a lista lida de novo, sem o teste', async () => {
    const api = simulateApi(ALL_TESTS);
    api.respond(LIST_ROUTE, testList(), testList(TESTS.filter((test) => test.id !== T1.id)));
    api.respond(deleteRoute(T1.id), problem(404, 'test_case_not_found', { detail: 'Este teste não existe mais. Ele pode ter sido apagado por outra pessoa.' }));
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Apagar');
    const dialog = await screen.findByRole('dialog', { name: 'Apagar teste' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Justificativa' }), 'Saiu do escopo.');
    await user.click(within(dialog).getByRole('button', { name: 'Apagar teste' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Este teste não existe mais. Ele pode ter sido apagado por outra pessoa.');
    await waitFor(() => expect(api.callsTo(LIST_ROUTE)).toHaveLength(2));
    expect(await screen.findByText('4 testes · 3 do cliente')).toBeInTheDocument();
  });
});

describe('Testes do workflow › histórico', () => {
  it('Ver histórico abre a gaveta com a mudança "saída esperada alterada", a justificativa, quem e quando', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    api.respond(changesRoute(T1.id), json(T1_CHANGES));
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Ver histórico');
    const drawer = await screen.findByRole('dialog', { name: 'Histórico do teste' });
    const changes = await within(drawer).findByRole('list', { name: 'Mudanças do teste' });
    const [updated, imported] = within(changes).getAllByRole('listitem');
    expect(within(updated!).getByText('Alterado')).toBeInTheDocument();
    expect(within(updated!).getByText('saída esperada alterada')).toBeInTheDocument();
    expect(within(updated!).getByText('Cliente aprovou o multiplicador de 1,25 para PE.')).toBeInTheDocument();
    expect(within(updated!).getByText(/^Bruno Lima · 10\/12\/2026 às \d{2}:55$/)).toBeInTheDocument();
    expect(within(updated!).getByText(T1_CHANGES.items[0]!.before!.line)).toBeInTheDocument();
    expect(within(updated!).getByText(T1.line)).toBeInTheDocument();
    expect(within(imported!).getByText('Importado')).toBeInTheDocument();
    expect(within(imported!).queryByText('saída esperada alterada')).not.toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(actionsButton(T1.name)).toHaveFocus();
  });

  it('Carregar mais traz a página seguinte pelo cursor', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    api.respond(
      changesRoute(T1.id),
      json({ items: [T1_CHANGES.items[0]], next_cursor: 'c2' }),
      json({ items: [T1_CHANGES.items[1]], next_cursor: null }),
    );
    const { user } = renderTestCases();

    await pick(user, T1.name, 'Ver histórico');
    const drawer = await screen.findByRole('dialog', { name: 'Histórico do teste' });
    await user.click(await within(drawer).findByRole('button', { name: 'Carregar mais' }));
    expect(await within(drawer).findByText('Importado')).toBeInTheDocument();
    expect(new URL(api.callsTo(changesRoute(T1.id))[1]!.url).searchParams.get('cursor')).toBe('c2');
    expect(within(drawer).queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });
});

describe('Testes do workflow › importar', () => {
  const IMPORT_URL = `/v1/workflows/${T1.workflow_id}/test-cases/imports`;

  function txt(name: string, size = 512): File {
    const file = new File(['teste "PE com 2 unidades" valor_item = 300.00 => pontos = 16.50'], name, { type: 'text/plain' });
    Object.defineProperty(file, 'size', { value: size });
    return file;
  }

  it('a importação certa: "4 testes importados de …" e a lista lida de novo', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList([CONFIGURATOR_TEST]), testList());
    const uploads = simulateUploads();
    const { user } = renderTestCases();

    await user.click(await within(section()).findByRole('button', { name: 'Importar testes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Importar testes' });
    expect(within(dialog).getByText('teste "PE com 2 unidades" valor_item = 300.00; quantidade = 2 => pontos = 16.50')).toBeInTheDocument();
    const send = within(dialog).getByRole('button', { name: 'Importar testes' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByText('Escolha um arquivo .txt')).toBeInTheDocument();

    await user.upload(within(dialog).getByLabelText('Arquivo de testes (.txt)'), txt('casos-do-cliente.txt'));
    await user.click(within(dialog).getByRole('button', { name: 'Importar testes' }));
    const upload = await uploads.nth(1);
    expect(upload.url).toContain(IMPORT_URL);
    expect(upload.file?.name).toBe('casos-do-cliente.txt');
    upload.respond(201, {
      items: TESTS.filter((test) => test.origin === 'client'),
      source_file: { name: 'casos-do-cliente.txt', sha256: CLIENT_FILE.sha256 },
    });

    expect(await screen.findByText('4 testes importados de casos-do-cliente.txt.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('5 testes · 4 do cliente')).toBeInTheDocument();
    await waitFor(() => expect(within(section()).getByRole('button', { name: 'Importar testes' })).toHaveFocus());
  });

  it('a importação errada: a lista de erros por linha, e nada muda', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    const uploads = simulateUploads();
    const { user } = renderTestCases();

    await user.click(await within(section()).findByRole('button', { name: 'Importar testes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Importar testes' });
    await user.upload(within(dialog).getByLabelText('Arquivo de testes (.txt)'), txt('casos-do-cliente.txt'));
    await user.click(within(dialog).getByRole('button', { name: 'Importar testes' }));
    (await uploads.nth(1)).respond(422, {
      type: 'about:blank',
      title: 'Dados inválidos',
      status: 422,
      detail: 'O arquivo tem linhas com problema. Nada foi importado.',
      code: 'invalid_test_file',
      errors: [
        {
          line: 3,
          problems: [{ code: 'test_unknown_input', message: 'valor_iten não é uma entrada deste workflow. Você quis dizer valor_item?', start: 22, end: 32, suggestion: 'valor_item' }],
          message: null,
        },
        { line: 5, problems: null, message: 'O nome PE com 2 unidades já aparece na linha 2.' },
      ],
    });

    const note = await within(dialog).findByRole('alert');
    expect(note).toHaveTextContent('O arquivo tem linhas com problema. Nada foi importado.');
    const lines = within(note).getAllByRole('listitem').map((item) => item.textContent);
    expect(lines).toEqual([
      'Linha 3: valor_iten não é uma entrada deste workflow. Você quis dizer valor_item?',
      'Linha 5: O nome PE com 2 unidades já aparece na linha 2.',
    ]);
    expect(screen.getByRole('dialog', { name: 'Importar testes' })).toBeInTheDocument();
    expect(api.callsTo(LIST_ROUTE)).toHaveLength(1);
    expect(screen.getByText('5 testes · 4 do cliente')).toBeInTheDocument();

    // The refused file does not stay chosen: the field is empty and the import waits for a new choice.
    const input = within(dialog).getByLabelText<HTMLInputElement>('Arquivo de testes (.txt)');
    expect(input.files).toHaveLength(0);
    expect(within(dialog).getByRole('button', { name: 'Importar testes' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByText('Escolha um arquivo .txt')).toBeInTheDocument();
    await user.upload(input, txt('casos-corrigidos.txt'));
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Importar testes' }));
    expect((await uploads.nth(2)).file?.name).toBe('casos-corrigidos.txt');
  });

  /** Opens the import, chooses a file and sends it; returns the dialog and the upload. */
  async function sendFile(user: UserEvent, uploads: ReturnType<typeof simulateUploads>, file: File) {
    await user.click(await within(section()).findByRole('button', { name: 'Importar testes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Importar testes' });
    await user.upload(within(dialog).getByLabelText('Arquivo de testes (.txt)'), file);
    await user.click(within(dialog).getByRole('button', { name: 'Importar testes' }));
    return { dialog, upload: await uploads.nth(1) };
  }

  it('um arquivo acima de 1 MB nem chega à API', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    const uploads = simulateUploads();
    const { user } = renderTestCases();

    await user.click(await within(section()).findByRole('button', { name: 'Importar testes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Importar testes' });
    await user.upload(within(dialog).getByLabelText('Arquivo de testes (.txt)'), txt('casos.txt', 1024 * 1024 + 1));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('O arquivo passa de 1 MB. Divida os testes em mais de um arquivo e importe cada um.');
    expect(within(dialog).getByRole('button', { name: 'Importar testes' })).toHaveAttribute('aria-disabled', 'true');
    expect(uploads.sent).toHaveLength(0);
  });

  it.each([
    ['o 413 file_too_large: o texto da API', 413, problemBody(413, 'file_too_large', { detail: 'O arquivo passa de 1 MB.' }), 'O arquivo passa de 1 MB.'],
    [
      'o 413 de um proxy, sem problem+json: a mensagem do limite',
      413,
      '<html><body>413 Request Entity Too Large</body></html>',
      'O arquivo passa de 1 MB. Divida os testes em mais de um arquivo e importe cada um.',
    ],
    [
      'o 422 invalid_data: o erro de fields.file',
      422,
      problemBody(422, 'invalid_data', { fields: { file: 'O nome do arquivo tem caracteres que não são aceitos.' } }),
      'O nome do arquivo tem caracteres que não são aceitos.',
    ],
    [
      'o 409 too_many_test_cases: o texto da API',
      409,
      problemBody(409, 'too_many_test_cases', { detail: 'O workflow passaria de 500 testes. Apague alguns antes de importar.' }),
      'O workflow passaria de 500 testes. Apague alguns antes de importar.',
    ],
  ])('%s, e nada muda', async (_name, status, body, message) => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    const uploads = simulateUploads();
    const { user } = renderTestCases();

    const { dialog, upload } = await sendFile(user, uploads, txt('casos-do-cliente.txt'));
    upload.respond(status, body);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    expect(within(dialog).queryByRole('list', { name: 'Linhas com problema' })).not.toBeInTheDocument();
    expect(api.callsTo(LIST_ROUTE)).toHaveLength(1);
  });

  it('um arquivo que não é .txt nem chega à API', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    const uploads = simulateUploads();
    // The file picker offers only .txt; a file dropped on it by other means is checked again.
    const { user } = renderTestCases({ applyAccept: false });

    await user.click(await within(section()).findByRole('button', { name: 'Importar testes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Importar testes' });
    await user.upload(within(dialog).getByLabelText('Arquivo de testes (.txt)'), txt('casos.csv'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Só dá para importar arquivos .txt');
    expect(within(dialog).getByRole('button', { name: 'Importar testes' })).toHaveAttribute('aria-disabled', 'true');
    expect(uploads.sent).toHaveLength(0);
  });
});

describe('Testes do workflow › teclado', () => {
  it('Tab passa pelas ações e pelas linhas; Enter abre a linha e o menu; Esc fecha e o foco volta ao "…"', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    api.respond(changesRoute(TESTS[0]!.id), json({ items: [], next_cursor: null }));
    const { user } = renderTestCases();
    const first = TESTS[0]!;

    await screen.findByText('5 testes · 4 do cliente');
    // Rodar testes, at the top of the screen, comes first (E10-28).
    await user.tab();
    expect(screen.getByRole('button', { name: 'Rodar testes' })).toHaveFocus();
    await user.tab();
    expect(within(section()).getByRole('button', { name: 'Novo teste' })).toHaveFocus();
    await user.tab();
    expect(within(section()).getByRole('button', { name: 'Importar testes' })).toHaveFocus();
    await user.tab();
    const toggle = screen.getByRole('button', { name: first.name, expanded: false });
    expect(toggle).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.tab();
    // The copy of the SHA-256, in the open row, then the "…".
    expect(screen.getByRole('button', { name: `Copiar SHA-256 de ${CLIENT_FILE.name}` })).toHaveFocus();
    await user.tab();
    expect(actionsButton(first.name)).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(await screen.findByRole('menuitem', { name: 'Editar' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Ver histórico' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Histórico do teste' })).toBeInTheDocument();
    expect(await screen.findByText('Nenhuma mudança registrada neste teste.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(actionsButton(first.name)).toHaveFocus();
  });
});
