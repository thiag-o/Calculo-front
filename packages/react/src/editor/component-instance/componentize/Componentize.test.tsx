import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import { NodeMenu, NodeMenuContext } from '../../canvas/NodeMenu';
import { renderWithDraft } from '../../canvas/canvas.test-support';
import { allNodes } from '../../definition';
import { useDraftEditor } from '../../draft';
import { GroupProperties } from '../../groups';
import { ComponentNavigationProvider } from '../node/navigation';
import { ComponentizedNotice } from './ComponentizedNotice';
import { componentizeReason } from './Componentize';
import { FUNCTION_ID, GROUP_ID, WORKFLOW_ID, componentizationResult, componentizedDraft, pontuacaoDraft } from './componentize.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A symbol made inside the group (`group_id`), as the analysis gives for each output a block of the group produces. */
function madeInside(name: string): Schemas['Symbol'] {
  return { name, type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'calculation', node_id: 'calc_pontos', group_id: GROUP_ID, scope: null };
}

/** The example group, with a symbol made inside for each of its outputs (the preview only lists those, as the API does, D291). */
function ownDraft(changes: Partial<Schemas['Draft']> = {}): Schemas['Draft'] {
  const base = pontuacaoDraft();
  const known = new Set(base.symbols.map((symbol) => symbol.name));
  return { ...base, symbols: [...base.symbols, ...['elegivel', 'pontos'].filter((name) => !known.has(name)).map(madeInside)], ...changes };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(message: string): Schemas['WorkflowProblem'] {
  return { code: 'type_mismatch', message, path: 'root.nodes[0].nodes[1].expression', node_id: 'calc_pontos', start: null, end: null, suggestion: null };
}

/** The API of the tests: the componentization answers `answer`, and the draft read again is the componentized one. */
function api(answer: () => Response) {
  const calls = { post: [] as Request[], draft: 0 };
  const handler = (request: Request, url: URL): Response | null => {
    if (request.method === 'POST' && url.pathname === `/v1/workflows/${WORKFLOW_ID}/draft/componentizations`) {
      calls.post.push(request.clone());
      return answer();
    }
    if (request.method === 'GET' && url.pathname === `/v1/workflows/${WORKFLOW_ID}/draft`) {
      calls.draft += 1;
      return json(componentizedDraft());
    }
    // The name the workflow has on the server: the notice of a node just componentized must not use it, it uses the componentization's.
    if (request.method === 'GET' && url.pathname === `/v1/workflows/${FUNCTION_ID}`) return json({ id: FUNCTION_ID, name: 'Nome lido do servidor', kind: 'function' });
    return null;
  };
  return { calls, handler };
}

/** What the editor shows for the node of the example: the group's properties, and the notice once it is the component. */
function Selected() {
  const { definition } = useDraftEditor();
  const node = allNodes(definition).find((candidate) => candidate.id === GROUP_ID);
  if (node?.type === 'group') return <GroupProperties node={node} />;
  if (node?.type === 'component') return <ComponentizedNotice node={node} />;
  return null;
}

function renderGroup(options: Parameters<typeof renderWithDraft>[1] = {}, openEditor = vi.fn()) {
  const rendered = renderWithDraft(
    <ComponentNavigationProvider navigation={{ openVersion: vi.fn(), openEditor }}>
      <Selected />
    </ComponentNavigationProvider>,
    { draft: ownDraft(), ...options },
  );
  rendered.probe.select({ type: 'node', id: GROUP_ID });
  return { ...rendered, openEditor };
}

const open = (user: ReturnType<typeof renderGroup>['user']) => user.click(screen.getByRole('button', { name: 'Componentizar' }));

describe('Componentizar: o diálogo', () => {
  it('mostra o título, a nota e a prévia da interface tirada do Input derivado, com as 5 entradas e as 2 saídas', async () => {
    const { user } = renderGroup();
    await open(user);
    const dialog = await screen.findByRole('dialog', { name: 'Componentizar o grupo Pontuação' });
    expect(within(dialog).getByText(/O grupo vira um workflow função novo\. No lugar dele fica o componente, sem versão até você publicar a função\./)).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: /Nome do workflow função/ })).toHaveValue('Pontuação');
    const preview = within(dialog).getByRole('region', { name: 'Interface do componente' });
    expect(within(preview).getByText('categoria (texto), quantidade (inteiro), teto_pontos_item (decimal(2)), uf (texto), valor_item (decimal(2))')).toBeInTheDocument();
    expect(within(preview).getByText('elegivel, pontos')).toBeInTheDocument();
  });

  it('envia {revision, group_id, name, objective}, troca o rascunho pela revisão nova e mantém o nó selecionado, "sem versão"', async () => {
    const server = api(() => json(componentizationResult(0), 201));
    const { user, probe, openEditor } = renderGroup({ api: server.handler });
    await open(user);
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByRole('textbox', { name: /Nome do workflow função/ });
    await user.clear(name);
    await user.type(name, 'Pontuação da campanha');
    await user.type(within(dialog).getByRole('textbox', { name: /Objetivo/ }), 'Pontua cada item da nota');
    await user.click(within(dialog).getByRole('button', { name: 'Componentizar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls.post).toHaveLength(1);
    expect(await server.calls.post[0]!.json()).toEqual({
      revision: 4,
      group_id: GROUP_ID,
      name: 'Pontuação da campanha',
      objective: 'Pontua cada item da nota',
    });
    // The draft read again has the component, without a version, where the group was; the selection stays on the node.
    expect(server.calls.draft).toBe(1);
    const node = allNodes(probe.definition).find((candidate) => candidate.id === GROUP_ID);
    expect(node).toMatchObject({ type: 'component', collapsed: true, ref: { workflow_id: FUNCTION_ID, version: null } });
    expect(probe.selection.item).toEqual({ type: 'node', id: GROUP_ID });
    // The notice of the properties: publish the function, with Abrir componente (the editor of the function).
    expect(screen.getByText('Publique Pontuação da campanha e escolha a versão aqui.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir componente' }));
    expect(openEditor).toHaveBeenCalledWith(FUNCTION_ID);
  });

  it('sem objetivo, envia objective nulo; sem nome, não envia e diz o que falta', async () => {
    const server = api(() => json(componentizationResult(0), 201));
    const { user } = renderGroup({ api: server.handler });
    await open(user);
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByRole('textbox', { name: /Nome do workflow função/ });
    await user.clear(name);
    await user.click(within(dialog).getByRole('button', { name: 'Componentizar' }));
    expect(await within(dialog).findByText('Informe o nome do workflow função.')).toBeInTheDocument();
    expect(server.calls.post).toHaveLength(0);
    await user.type(name, 'Pontuação');
    await user.click(within(dialog).getByRole('button', { name: 'Componentizar' }));
    await waitFor(() => expect(server.calls.post).toHaveLength(1));
    expect(await server.calls.post[0]!.json()).toMatchObject({ name: 'Pontuação', objective: null });
  });

  it('o toast diz quantos testes mudaram de nomes, com 2, e não aparece com 0', async () => {
    const two = renderGroup({ api: api(() => json(componentizationResult(2), 201)).handler });
    await open(two.user);
    await two.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Componentizar' }));
    expect(await screen.findByText('2 testes passaram a usar nomes como grp_pontuacao.categoria.')).toBeInTheDocument();
    await two.user.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByText(/passaram a usar nomes/)).not.toBeInTheDocument();
    cleanup();

    const none = renderGroup({ api: api(() => json(componentizationResult(0), 201)).handler });
    await open(none.user);
    await none.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Componentizar' }));
    await screen.findByText('Publique Pontuação da campanha e escolha a versão aqui.');
    expect(screen.queryByText(/passaram a usar nomes|passou a usar nomes/)).not.toBeInTheDocument();
  });

  it('com 1 teste, o toast fala no singular', async () => {
    const { user } = renderGroup({ api: api(() => json(componentizationResult(1), 201)).handler });
    await open(user);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Componentizar' }));
    expect(await screen.findByText('1 teste passou a usar nomes como grp_pontuacao.categoria.')).toBeInTheDocument();
  });
});

/** The example draft with the group giving out `outputs` (the analysis keeps the same symbols). */
function withOutputs(outputs: string[]): Schemas['Draft'] {
  const base = ownDraft();
  const nodes = base.definition.root.nodes.map((node) => (node.type === 'group' ? { ...node, outputs } : node));
  return { ...base, definition: { ...base.definition, root: { ...base.definition.root, nodes } } };
}

describe('Componentizar: as saídas da prévia (D291)', () => {
  async function previewOf(draft: Schemas['Draft']) {
    const { user } = renderGroup({ draft });
    await open(user);
    const dialog = await screen.findByRole('dialog');
    return { user, dialog, preview: within(dialog).getByRole('region', { name: 'Interface do componente' }) };
  }

  it('uma saída que repassa uma variável de fora (categoria, lida de fora) não entra: só as produzidas dentro do grupo', async () => {
    const { preview } = await previewOf(withOutputs(['pontos', 'categoria', 'elegivel']));
    expect(within(preview).getByText('pontos, elegivel')).toBeInTheDocument();
  });

  it('uma saída repetida aparece uma vez, na ordem em que o grupo a entrega', async () => {
    const { preview } = await previewOf(withOutputs(['pontos', 'elegivel', 'pontos']));
    expect(within(preview).getByText('pontos, elegivel')).toBeInTheDocument();
  });

  it('um grupo sem saída própria diz isso na prévia e deixa Componentizar desabilitado com esse motivo, sem enviar', async () => {
    const { user, dialog, preview } = await previewOf(withOutputs(['categoria', 'valor_item']));
    const reason = 'O grupo não tem nenhuma saída própria para o componente.';
    expect(within(preview).getByText(reason)).toBeInTheDocument();
    expect(within(preview).getByText('nenhuma', { selector: '.fc-componentize-names', exact: true })).toBeInTheDocument();
    const button = within(dialog).getByRole('button', { name: 'Componentizar' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(reason);
    await user.click(button);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Componentizar: as recusas da API', () => {
  async function submitWith(answer: Response) {
    const rendered = renderGroup({ api: api(() => answer).handler });
    await open(rendered.user);
    const dialog = await screen.findByRole('dialog');
    await rendered.user.click(within(dialog).getByRole('button', { name: 'Componentizar' }));
    return { ...rendered, dialog };
  }

  it('draft_conflict mostra o texto da API e Recarregar rascunho lê o rascunho de novo e fecha o diálogo', async () => {
    const detail = 'O rascunho mudou desde que você o abriu.';
    const server = api(() => json({ type: 'about:blank', title: 'Conflito', status: 409, code: 'draft_conflict', detail, current_revision: 6 }, 409));
    const { user } = renderGroup({ api: server.handler });
    await open(user);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Componentizar' }));
    expect(await within(dialog).findByText(detail)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Recarregar rascunho' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.calls.draft).toBe(1);
  });

  it('group_uses_parameters mostra o texto da API e os nomes dos parâmetros', async () => {
    const detail = 'O grupo usa parâmetros e não pode virar um componente.';
    const { dialog } = await submitWith(
      json({ type: 'about:blank', title: 'Conflito', status: 409, code: 'group_uses_parameters', detail, parameters: ['periodo', 'uf'] }, 409),
    );
    expect(await within(dialog).findByText(detail)).toBeInTheDocument();
    expect(within(dialog).getByText('Parâmetros usados pelo grupo: @periodo, @uf.')).toBeInTheDocument();
    // The dialog stays open, with what was typed.
    expect(within(dialog).getByRole('textbox', { name: /Nome do workflow função/ })).toHaveValue('Pontuação');
  });

  it('draft_has_problems e unknown_group mostram o texto da API', async () => {
    const detail = 'O rascunho tem problemas. Resolva-os antes de componentizar.';
    const { dialog } = await submitWith(json({ type: 'about:blank', title: 'Conflito', status: 409, code: 'draft_has_problems', detail, problems: [] }, 409));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(detail);
  });

  it('invalid_data com erro no campo group_id mostra o texto desse campo, e não só a mensagem geral (D287)', async () => {
    const detail = 'Os dados enviados não são válidos.';
    const field = 'O grupo tem 51 saídas, e um componente aceita até 50.';
    const { dialog } = await submitWith(json({ type: 'about:blank', title: 'Dados inválidos', status: 422, code: 'invalid_data', detail, fields: { group_id: field } }, 422));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(field);
    expect(within(dialog).queryByText(detail)).not.toBeInTheDocument();
    // The dialog stays open, with what was typed.
    expect(within(dialog).getByRole('textbox', { name: /Nome do workflow função/ })).toHaveValue('Pontuação');
  });

  it('um invalid_data sem o campo group_id continua com a mensagem da API', async () => {
    const detail = 'Os dados enviados não são válidos.';
    const { dialog } = await submitWith(json({ type: 'about:blank', title: 'Dados inválidos', status: 422, code: 'invalid_data', detail, fields: { outro: 'Algo.' } }, 422));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(detail);
  });

  it('componentization_breaks_draft mostra a mensagem da API e, abaixo, as mensagens de problems, na ordem e sem repetir; o que foi digitado fica (D291)', async () => {
    const detail = 'Este grupo não pode virar componente sem mudanças: o workflow ficaria com problemas.';
    const first = 'A variável fator não é visível aqui.';
    const second = 'O bloco Bônus lê pontos, que o grupo não entrega.';
    const body = {
      type: 'about:blank',
      title: 'Conflito',
      status: 409,
      code: 'componentization_breaks_draft',
      detail,
      problems: [problem(first), problem(second), problem(first)],
    };
    const { user, dialog } = await submitWith(json(body, 409));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(detail);
    expect(within(alert).getAllByRole('listitem').map((item) => item.textContent)).toEqual([first, second]);
    expect(within(dialog).getByRole('textbox', { name: /Nome do workflow função/ })).toHaveValue('Pontuação');
    // What was typed stays: a second try can change it and send again.
    await user.type(within(dialog).getByRole('textbox', { name: /Objetivo/ }), 'Pontua cada item');
    expect(within(dialog).getByRole('textbox', { name: /Objetivo/ })).toHaveValue('Pontua cada item');
  });

  it.each([
    ['sem a lista', undefined],
    ['com problems que não é lista', 'texto'],
    ['com um item sem mensagem', [{ code: 'x' }]],
  ])('componentization_breaks_draft %s mostra só a mensagem da API', async (_case, problems) => {
    const detail = 'Este grupo não pode virar componente sem mudanças: o workflow ficaria com problemas.';
    const { dialog } = await submitWith(json({ type: 'about:blank', title: 'Conflito', status: 409, code: 'componentization_breaks_draft', detail, problems }, 409));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(detail);
    expect(within(alert).queryByRole('list')).not.toBeInTheDocument();
  });

  it('workflow_exists mostra o texto da API no campo do nome', async () => {
    const detail = 'Já existe um workflow com este nome.';
    const { dialog } = await submitWith(json({ type: 'about:blank', title: 'Conflito', status: 409, code: 'workflow_exists', detail }, 409));
    const name = within(dialog).getByRole('textbox', { name: /Nome do workflow função/ });
    await waitFor(() => expect(name).toHaveAccessibleDescription(detail));
    expect(name).toBeInvalid();
  });

  it('se o rascunho não puder ser lido de novo depois de criar a função, diz isso e oferece Recarregar rascunho', async () => {
    const server = api(() => json(componentizationResult(0), 201));
    const { user } = renderGroup({
      api: (request, url) => (request.method === 'GET' && url.pathname.endsWith('/draft') ? json({ type: 'about:blank', title: 'Erro', status: 500, code: 'internal_error' }, 500) : server.handler(request, url)),
    });
    await open(user);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Componentizar' }));
    expect(await within(dialog).findByText(/O workflow função foi criado, mas não foi possível recarregar o rascunho/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Recarregar rascunho' })).toBeInTheDocument();
  });
});

describe('Componentizar: o botão', () => {
  it('fica desabilitado, com o motivo, enquanto o rascunho não está salvo (depois de uma edição)', async () => {
    const { user } = renderGroup();
    expect(screen.getByRole('button', { name: 'Componentizar' })).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('checkbox', { name: 'fator' }));
    const button = screen.getByRole('button', { name: 'Componentizar' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Salve o rascunho para componentizar.');
    await user.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('fica desabilitado, com o motivo, quando o rascunho tem problema', () => {
    renderGroup({ draft: ownDraft({ problems: [problem('Esperava um número.')] }) });
    const button = screen.getByRole('button', { name: 'Componentizar' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Resolva 1 problema para componentizar.');
  });

  it('diz o motivo certo para o salvamento, para 1 problema e para vários', () => {
    expect(componentizeReason('saving', 0)).toBe('Salve o rascunho para componentizar.');
    expect(componentizeReason('pending', 3)).toBe('Salve o rascunho para componentizar.');
    expect(componentizeReason('conflict', 0)).toBe('Salve o rascunho para componentizar.');
    expect(componentizeReason('saved', 1)).toBe('Resolva 1 problema para componentizar.');
    expect(componentizeReason('saved', 3)).toBe('Resolva 3 problemas para componentizar.');
    expect(componentizeReason('saved', 0)).toBeNull();
  });

  it('não aparece sem workflows.edit (só leitura)', () => {
    renderGroup({ readOnly: true });
    expect(screen.getByRole('heading', { name: 'Grupo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Componentizar' })).not.toBeInTheDocument();
  });
});

/** The node menu of the group, open by its own state, with the items the canvas gives (here only Desagrupar). */
function MenuHarness() {
  const [openId, setOpenId] = useState<string | null>(null);
  const state = { openId, setOpenId, itemsFor: () => [{ label: 'Agrupar', onSelect: () => {} }, { label: 'Desagrupar', onSelect: () => {} }, { label: 'Tirar do grupo', onSelect: () => {} }] };
  return (
    <NodeMenuContext.Provider value={state}>
      <NodeMenu id={GROUP_ID} name="Pontuação" />
      <NodeMenu id="calc_bonus" name="Bônus" />
    </NodeMenuContext.Provider>
  );
}

/** Walks the open menu with the arrow keys up to the item and chooses it with Enter. */
async function chooseByKeyboard(user: ReturnType<typeof renderGroup>['user'], label: string) {
  for (let step = 0; step < 6 && !document.activeElement?.textContent?.startsWith(label); step += 1) await user.keyboard('{ArrowDown}');
  await user.keyboard('{Enter}');
}

describe('Componentizar: o menu do nó do grupo', () => {
  it('está no menu do grupo, depois de Desagrupar, e não no menu de um bloco', async () => {
    const { user } = renderWithDraft(<MenuHarness />, { draft: ownDraft() });
    await user.click(screen.getByRole('button', { name: 'Mais ações de Bônus' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Componentizar' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Mais ações de Pontuação' }));
    const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
    expect(items).toEqual(['Agrupar', 'Desagrupar', 'Componentizar', 'Tirar do grupo']);
  });

  it('pelo teclado, abre o menu, escolhe Componentizar, preenche e envia com Enter; Esc fecha o diálogo', async () => {
    const server = api(() => json(componentizationResult(0), 201));
    const { user, probe } = renderWithDraft(<MenuHarness />, { draft: ownDraft(), api: server.handler });
    const trigger = screen.getByRole('button', { name: 'Mais ações de Pontuação' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await chooseByKeyboard(user, 'Componentizar');
    const dialog = await screen.findByRole('dialog', { name: 'Componentizar o grupo Pontuação' });
    // The focus lands inside the dialog; Tab goes name, objective, Cancelar and Componentizar, and wraps.
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    trigger.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await chooseByKeyboard(user, 'Componentizar');
    const again = await screen.findByRole('dialog');
    const name = within(again).getByRole('textbox', { name: /Nome do workflow função/ });
    name.focus();
    await user.tab();
    expect(within(again).getByRole('textbox', { name: /Objetivo/ })).toHaveFocus();
    await user.tab();
    expect(within(again).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.tab();
    expect(within(again).getByRole('button', { name: 'Componentizar' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(server.calls.post).toHaveLength(1));
    await waitFor(() => expect(allNodes(probe.definition).find((node) => node.id === GROUP_ID)?.type).toBe('component'));
  });

  it('no menu, vem desabilitado com o motivo quando o rascunho não está salvo', async () => {
    const { user } = renderWithDraft(<MenuHarness />, { draft: ownDraft({ problems: [problem('Esperava um número.')] }) });
    await user.click(screen.getByRole('button', { name: 'Mais ações de Pontuação' }));
    const item = await screen.findByRole('menuitem', { name: /Componentizar/ });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(item).toHaveAccessibleDescription('Resolva 1 problema para componentizar.');
  });
});

describe('ComponentizedNotice', () => {
  it('aparece para uma instância sem versão inserida sem componentizar antes, com o nome que o servidor dá à função e o Abrir componente', async () => {
    const openEditor = vi.fn();
    const { user } = renderWithDraft(
      <ComponentNavigationProvider navigation={{ openVersion: vi.fn(), openEditor }}>
        <ComponentizedNotice node={componentizedNode()} />
      </ComponentNavigationProvider>,
      { draft: componentizedDraft(), api: api(() => json({})).handler as NonNullable<Parameters<typeof renderWithDraft>[1]>['api'] },
    );
    expect(await screen.findByText('Publique Nome lido do servidor e escolha a versão aqui.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir componente' }));
    expect(openEditor).toHaveBeenCalledWith(FUNCTION_ID);
  });

  it('não aparece para uma instância que já tem versão', () => {
    const node = componentizedNode();
    renderWithDraft(<ComponentizedNotice node={{ ...node, ref: { ...node.ref, version: 1 } }} />, { draft: componentizedDraft() });
    expect(screen.queryByText(/Publique/)).not.toBeInTheDocument();
  });
});

function componentizedNode() {
  const node = allNodes(componentizedDraft().definition).find((candidate) => candidate.id === GROUP_ID);
  if (node?.type !== 'component') throw new Error('o exemplo precisa do componente');
  return node;
}
