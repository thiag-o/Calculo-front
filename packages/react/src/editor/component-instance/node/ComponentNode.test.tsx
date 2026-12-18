import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import { renderWithDraft, type RenderOptions } from '../../canvas/canvas.test-support';
import { WorkflowCanvas } from '../../canvas/WorkflowCanvas';
import { findNode } from '../../groups';
import { ComponentNavigationProvider, type ComponentNavigation } from '..';
import {
  FUNCTION_ID,
  INNER_FUNCTION_ID,
  INSTANCE_ID,
  asked,
  componentDraft,
  functionApi,
  functionNodes,
  instance,
  type FunctionApiOptions,
} from './node.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(() => {
  asked.length = 0;
});

function navigationSpy() {
  return { openVersion: vi.fn<ComponentNavigation['openVersion']>(), openEditor: vi.fn<ComponentNavigation['openEditor']>() };
}

interface Options extends FunctionApiOptions {
  draft?: Schemas['Draft'];
  readOnly?: boolean;
  navigation?: ComponentNavigation | null;
}

async function renderCanvas({ draft = componentDraft(), readOnly = false, navigation = null, ...api }: Options = {}) {
  const options: RenderOptions = { draft, readOnly, api: functionApi(api) as NonNullable<RenderOptions['api']> };
  const canvas = <WorkflowCanvas />;
  const rendered = renderWithDraft(navigation ? <ComponentNavigationProvider navigation={navigation}>{canvas}</ComponentNavigationProvider> : canvas, options);
  await screen.findByRole('group', { name: /^Pontuação, Componente/ });
  return rendered;
}

function box(): HTMLElement {
  return screen.getByRole('group', { name: /^Pontuação, Componente/ });
}

function linkLabels(): (string | null)[] {
  return [...document.querySelectorAll('.react-flow__edge')].map((link) => link.getAttribute('aria-label'));
}

function texts(list: HTMLElement): string[] {
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '');
}

describe('nó do componente recolhido', () => {
  it('mostra o nome, a referência pontuacao@v1, as 5 portas de entrada e as 2 de saída, com a categoria do grupo', async () => {
    await renderCanvas();
    const node = box();
    expect(node).toHaveAccessibleName('Pontuação, Componente, versão 1');
    expect(within(node).getByText('Pontuação')).toBeInTheDocument();
    expect(await within(node).findByText('pontuacao@v1')).toBeInTheDocument();
    expect(texts(within(node).getByRole('list', { name: 'Entradas do componente' }))).toEqual([
      'categoriatext',
      'valor_itemdecimal(2)',
      'quantidadeinteger',
      'uftext',
      'teto_pontos_itemdecimal(2)',
    ]);
    expect(texts(within(node).getByRole('list', { name: 'Saídas do componente' }))).toEqual(['elegivelboolean', 'pontosdecimal(2)']);
    // The square of the category (the group's color, estilos §2.4) and the kind, not the group's dashed look.
    expect(node.querySelector('.fc-component-category')).toHaveAttribute('data-kind', 'component');
    expect(within(node).getByText('Componente')).toBeInTheDocument();
    expect(node.querySelector('.fc-group')).toBeNull();
    // Collapsed: nothing of the version is read.
    expect(within(node).queryByRole('list', { name: /^Blocos de/ })).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it('liga as portas de entrada às variáveis e as saídas a quem as usa, pelas ligações da análise', async () => {
    await renderCanvas();
    await waitFor(() => expect(linkLabels()).toHaveLength(7));
    expect(linkLabels()).toEqual([
      'categoria, de Entradas para Pontuação',
      'valor_item, de Entradas para Pontuação',
      'quantidade, de Entradas para Pontuação',
      'uf, de Entradas para Pontuação',
      'teto_pontos_item, de Entradas para Pontuação',
      'pontos, de Pontuação para Bônus',
      'bonus, de Bônus para Saída',
    ]);
    // Each link ends at the port of its input of the interface, by the name of the input.
    const ends = [...document.querySelectorAll('.react-flow__edge')].map((link) => link.getAttribute('data-id'));
    expect(ends).toContain('@inputs|var:teto_pontos_item->grp_pontuacao|in:teto_pontos_item');
    expect(ends).toContain('grp_pontuacao|out:pontos->calc_bonus|in:pontos');
  });

  it('uma entrada ligada a outro nome de variável mostra o nome da interface e liga a variável; a ligada a um @parâmetro não desenha ligação', async () => {
    const node = instance({
      inputs: [
        { name: 'valor_item', variable: 'valor_item' },
        { name: 'categoria', variable: '@periodo.inicio' },
      ],
      outputs: [{ field: 'pontos', name: 'pontos' }],
    });
    await renderCanvas({ draft: componentDraft(node) });
    expect(texts(within(box()).getByRole('list', { name: 'Entradas do componente' }))).toEqual(['valor_itemdecimal(2)', 'categoria']);
    await waitFor(() => expect(linkLabels()).toContain('valor_item, de Entradas para Pontuação'));
    expect(linkLabels().filter((label) => label?.endsWith('para Pontuação'))).toEqual(['valor_item, de Entradas para Pontuação']);
  });

  it('sem versão: a referência diz "sem versão" em âmbar, não expande e não lê nada da API', async () => {
    const draft = componentDraft(instance({ ref: { workflow_id: FUNCTION_ID, version: null }, collapsed: false }));
    await renderCanvas({ draft });
    const node = screen.getByRole('group', { name: 'Pontuação, Componente, sem versão' });
    expect(within(node).getByText('sem versão')).toHaveClass('fc-badge-amber');
    expect(within(node).queryByText(/@v/)).not.toBeInTheDocument();
    const expand = within(node).getByRole('button', { name: 'Expandir' });
    expect(expand).toHaveAttribute('aria-disabled', 'true');
    expect(expand).toHaveAccessibleDescription('Escolha uma versão do componente para ver o que há dentro.');
    // `collapsed: false` of the draft does not open an instance that has no version.
    expect(within(node).queryByRole('list', { name: /^Blocos de/ })).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it('o problema da instância marca o nó, como os outros blocos', async () => {
    const problem: Schemas['WorkflowProblem'] = {
      code: 'component_input_type_mismatch',
      message: 'A entrada uf espera texto, mas a variável é um número.',
      path: 'root.nodes[0].inputs[3]',
      node_id: INSTANCE_ID,
      start: null,
      end: null,
      suggestion: null,
    };
    await renderCanvas({ draft: componentDraft(instance(), { problems: [problem] }) });
    const node = await screen.findByRole('group', { name: 'Pontuação, Componente, versão 1, 1 problema' });
    expect(within(node).getByRole('img', { name: '1 problema' })).toBeInTheDocument();
    // The other block has none.
    expect(screen.getByRole('group', { name: 'Bônus, Cálculo' })).toBeInTheDocument();
  });
});

describe('Expandir e Recolher', () => {
  it('Expandir grava o collapsed e mostra os 4 nós da versão, o cadeado e a nota; nenhum é editável; Recolher volta, com desfazer', async () => {
    const { user, probe } = await renderCanvas();
    await user.click(within(box()).getByRole('button', { name: 'Expandir' }));
    expect(findNode(probe.definition, INSTANCE_ID)).toMatchObject({ collapsed: false });
    expect(screen.getByRole('status')).toHaveTextContent('Componente Pontuação expandido');

    const node = await screen.findByRole('group', { name: 'Pontuação, Componente, versão 1, expandido' });
    const inner = await within(node).findByRole('list', { name: 'Blocos de Pontuação' });
    expect(within(inner).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Fator da categoriaFonte Linear',
      'MultiplicadorTabela de Decisão',
      'Pontos baseCálculo',
      'PontosCálculo',
    ]);
    expect(within(node).getByText('Para mudar, abra o componente.')).toBeInTheDocument();
    // The version was read from `GET …/versions/1/definition` (the key of the cache is `['workflows', id, 'versions', 1, 'definition']`).
    expect(asked).toEqual([`/v1/workflows/${FUNCTION_ID}/versions/1/definition`]);

    // Read only: no field, no button and nothing in the tab order inside the list.
    const content = inner.closest('.fc-component-content')!;
    expect(within(content as HTMLElement).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(content as HTMLElement).queryAllByRole('button')).toHaveLength(0);
    expect(inner.querySelectorAll('[tabindex], input, button, [contenteditable]')).toHaveLength(0);
    // Clicking a node of the version selects the instance, never the node inside it.
    await user.click(within(inner).getByText('Pontos base'));
    expect(probe.selection.item).toEqual({ type: 'node', id: INSTANCE_ID });

    await user.click(within(node).getByRole('button', { name: 'Recolher' }));
    expect(findNode(probe.definition, INSTANCE_ID)).toMatchObject({ collapsed: true });
    expect(screen.getByRole('status')).toHaveTextContent('Componente Pontuação recolhido');
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Blocos de Pontuação' })).not.toBeInTheDocument());

    act(() => probe.undo());
    expect(findNode(probe.definition, INSTANCE_ID)).toMatchObject({ collapsed: false });
  });

  it('arrastar outro bloco para cima do componente expandido só o move: ele não entra no componente', async () => {
    const draft = componentDraft(instance({ collapsed: false }));
    const { probe } = await renderCanvas({ draft });
    await screen.findByRole('list', { name: 'Blocos de Pontuação' });
    const before = findNode(probe.definition, INSTANCE_ID);
    const bonus = screen.getByRole('group', { name: 'Bônus, Cálculo' });
    fireEvent.mouseDown(bonus, { button: 0, clientX: 100, clientY: 100 });
    // Over the expanded component, then released.
    fireEvent.mouseMove(document, { button: 0, clientX: 60, clientY: 90 });
    fireEvent.mouseMove(document, { button: 0, clientX: 20, clientY: 80 });
    fireEvent.mouseUp(document, { button: 0, clientX: 20, clientY: 80 });
    await waitFor(() => expect(findNode(probe.definition, 'calc_bonus')!.position).not.toEqual({ x: 960, y: 0 }));
    expect(probe.definition.root.nodes.map((node) => node.id)).toEqual([INSTANCE_ID, 'calc_bonus']);
    // The instance (and what it points to) is the same object: nothing went in.
    expect(findNode(probe.definition, INSTANCE_ID)).toBe(before);
  });

  it('dois níveis: um componente dentro da versão abre à parte, pelo próprio Expandir', async () => {
    const inner = instance({ id: 'cmp_bonus', name: 'Bônus da categoria', ref: { workflow_id: INNER_FUNCTION_ID, version: 2 }, inputs: [], outputs: [] });
    const versions = {
      [FUNCTION_ID]: { 1: [...functionNodes().slice(0, 2), inner] },
      [INNER_FUNCTION_ID]: { 2: functionNodes().slice(2) },
    };
    const draft = componentDraft(instance({ collapsed: false }));
    await renderCanvas({ draft, versions });
    const list = await screen.findByRole('list', { name: 'Blocos de Pontuação' });
    const nested = within(list).getByText('Bônus da categoria').closest('li')!;
    expect(await within(nested).findByText('bonus@v2')).toBeInTheDocument();
    // The second level stays closed until its own Expandir.
    expect(within(nested).queryByRole('list', { name: /^Blocos de/ })).not.toBeInTheDocument();
    expect(asked).toEqual([`/v1/workflows/${FUNCTION_ID}/versions/1/definition`]);

    fireEvent.click(within(nested).getByRole('button', { name: 'Expandir Bônus da categoria' }));
    const second = await within(nested).findByRole('list', { name: 'Blocos de Bônus da categoria' });
    expect(within(second).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Pontos baseCálculo', 'PontosCálculo']);
    expect(asked).toEqual([`/v1/workflows/${FUNCTION_ID}/versions/1/definition`, `/v1/workflows/${INNER_FUNCTION_ID}/versions/2/definition`]);
    // Nothing of this goes to the draft.
    fireEvent.click(within(nested).getByRole('button', { name: 'Recolher Bônus da categoria' }));
    await waitFor(() => expect(within(nested).queryByRole('list', { name: /^Blocos de/ })).not.toBeInTheDocument());
  });

  it('os quatro estados da expansão: carregando, erro com Tentar de novo, vazio e os nós', async () => {
    // Carregando: the answer is held.
    let release = () => {};
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    const draft = componentDraft(instance({ collapsed: false }));
    const first = await renderCanvas({ draft, hold: { release, promise } });
    expect(within(box()).getByRole('status')).toHaveTextContent('Carregando os blocos de Pontuação');
    release();
    expect(await screen.findByRole('list', { name: 'Blocos de Pontuação' })).toBeInTheDocument();
    first.unmount();
    cleanup();

    // Erro: the text of the API and "Tentar de novo".
    asked.length = 0;
    const { user } = await renderCanvas({ draft, failDefinition: true });
    const alert = await within(box()).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível ler a versão');
    expect(alert).toHaveTextContent('O serviço de versões está fora do ar.');
    const retry = within(box()).getByRole('button', { name: 'Tentar de novo' });
    const reads = asked.length;
    await user.click(retry);
    await waitFor(() => expect(asked.length).toBeGreaterThan(reads));
    cleanup();

    // Vazio: a version without nodes.
    await renderCanvas({ draft, versions: { [FUNCTION_ID]: { 1: [] } } });
    expect(await within(box()).findByText('Esta versão não tem blocos.')).toBeInTheDocument();
    expect(within(box()).getByText('Para mudar, abra o componente.')).toBeInTheDocument();
    cleanup();

    // A version that does not exist (404): the text of the API.
    await renderCanvas({ draft, versions: { [FUNCTION_ID]: {} } });
    expect(await within(box()).findByRole('alert')).toHaveTextContent('Esta versão não existe.');
  });

  it('só leitura: o cabeçalho expande e recolhe só nesta tela, sem mexer no rascunho', async () => {
    const { probe } = await renderCanvas({ readOnly: true });
    const before = findNode(probe.definition, INSTANCE_ID);
    // A click (no mouse down: React Flow's pan reads the window of a mouse event, which jsdom does not give).
    fireEvent.click(within(box()).getByRole('button', { name: 'Expandir' }));
    expect(await screen.findByRole('list', { name: 'Blocos de Pontuação' })).toBeInTheDocument();
    expect(findNode(probe.definition, INSTANCE_ID)).toBe(before);
    fireEvent.click(within(box()).getByRole('button', { name: 'Recolher' }));
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Blocos de Pontuação' })).not.toBeInTheDocument());
    expect(probe.canUndo).toBe(false);
    // No menu of the node in read only.
    expect(within(box()).queryByRole('button', { name: /Mais ações/ })).not.toBeInTheDocument();
  });
});

describe('Abrir componente', () => {
  it('com versão, abre a tela da versão fixada', async () => {
    const navigation = navigationSpy();
    const { user } = await renderCanvas({ navigation });
    await user.click(within(box()).getByRole('button', { name: 'Mais ações de Pontuação' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Abrir componente' }));
    expect(navigation.openVersion).toHaveBeenCalledWith(FUNCTION_ID, 1);
    expect(navigation.openEditor).not.toHaveBeenCalled();
  });

  it('sem versão, abre o editor da função', async () => {
    const navigation = navigationSpy();
    const draft = componentDraft(instance({ ref: { workflow_id: FUNCTION_ID, version: null } }));
    const { user } = await renderCanvas({ navigation, draft });
    await user.click(within(screen.getByRole('group', { name: /^Pontuação, Componente/ })).getByRole('button', { name: 'Mais ações de Pontuação' }));
    expect(await screen.findByRole('menuitem', { name: 'Expandir' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('menuitem', { name: 'Abrir componente' }));
    expect(navigation.openEditor).toHaveBeenCalledWith(FUNCTION_ID);
    expect(navigation.openVersion).not.toHaveBeenCalled();
  });

  it('o menu também expande e recolhe, e sem a navegação do módulo não há Abrir componente', async () => {
    const { user, probe } = await renderCanvas();
    await user.click(within(box()).getByRole('button', { name: 'Mais ações de Pontuação' }));
    expect(screen.queryByRole('menuitem', { name: 'Abrir componente' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Expandir' }));
    expect(findNode(probe.definition, INSTANCE_ID)).toMatchObject({ collapsed: false });
    await user.click(within(await screen.findByRole('group', { name: /expandido/ })).getByRole('button', { name: 'Mais ações de Pontuação' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Recolher' }));
    expect(findNode(probe.definition, INSTANCE_ID)).toMatchObject({ collapsed: true });
  });

  it('o menu do componente agrupa e move como o dos outros blocos', async () => {
    const { user } = await renderCanvas({ navigation: navigationSpy() });
    await user.click(within(box()).getByRole('button', { name: 'Mais ações de Pontuação' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Expandir',
      'Abrir componente',
      'Agrupar',
      'Mover para o grupo…Não há outro grupo para onde mover',
      'Tirar do grupoO bloco não está dentro de um grupo',
    ]);
  });
});

describe('teclado', () => {
  it('Tab chega ao nó, Enter o seleciona e Shift + F10 abre o menu', async () => {
    const navigation = navigationSpy();
    const { user, probe } = await renderCanvas({ navigation });
    // The nodes are in the tab order, after the Entradas bar: Entradas, Pontuação, Bônus, Saída.
    const nodes = [...document.querySelectorAll<HTMLElement>('.react-flow__node')];
    expect(nodes.map((node) => node.getAttribute('data-id'))).toEqual(['@inputs', INSTANCE_ID, 'calc_bonus', '@output']);
    expect(box()).toHaveAttribute('tabindex', '0');
    box().focus();
    expect(box()).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(probe.selection.item).toEqual({ type: 'node', id: INSTANCE_ID });

    // Enter hands the focus to the properties; back on the node, the menu key opens its menu.
    box().focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Abrir componente' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('as setas movem o componente e gravam a position, como em qualquer bloco', async () => {
    const { user, probe } = await renderCanvas();
    box().focus();
    await user.keyboard('{ArrowRight}{ArrowDown}');
    expect(findNode(probe.definition, INSTANCE_ID)!.position).toEqual({ x: 488, y: 8 });
  });
});

describe('o componente no grupo', () => {
  it('a instância dentro de um grupo conta como um bloco dele e se esconde com o grupo recolhido', async () => {
    const draft = componentDraft();
    const group: Schemas['Draft']['definition']['root']['nodes'][number] = {
      id: 'grp_externo',
      type: 'group',
      name: 'Externo',
      description: null,
      position: { x: 0, y: 0 },
      collapsed: false,
      nodes: [instance({ position: { x: 0, y: 0 } })],
      outputs: ['pontos'],
    };
    const grouped: Schemas['Draft'] = {
      ...draft,
      definition: { ...draft.definition, root: { ...draft.definition.root, nodes: [group, draft.definition.root.nodes[1]!] } },
      groups: [{ node_id: 'grp_externo', inputs: ['categoria', 'valor_item', 'quantidade', 'uf', 'teto_pontos_item'], outputs: ['pontos'], order: [INSTANCE_ID] }],
    };
    await renderCanvas({ draft: grouped });
    const outer = screen.getByRole('group', { name: 'Externo, Grupo, 1 bloco' });
    expect(within(outer).getByText('1 bloco')).toBeInTheDocument();
    await waitFor(() => expect(linkLabels()).toContain('categoria, de Input de Externo para Pontuação'));
    expect(linkLabels()).toContain('pontos, de Pontuação para Output de Externo');
  });
});
