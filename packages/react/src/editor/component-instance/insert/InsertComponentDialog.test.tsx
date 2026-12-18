import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithDraft, type RenderOptions } from '../../canvas/canvas.test-support';
import {
  FUNCTION_ID,
  instanceApi,
  plainDraft,
  pontuacaoInterface,
  pontuacaoSummary,
  requested,
  type InstanceApiOptions,
} from '../properties/instance.test-support';
import { InsertComponentDialog } from './InsertComponentDialog';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  requested.length = 0;
});

function renderDialog(api: InstanceApiOptions = {}, onClose = vi.fn()) {
  const options: RenderOptions = { draft: plainDraft(), api: instanceApi(api) as NonNullable<RenderOptions['api']> };
  const rendered = renderWithDraft(<InsertComponentDialog center={{ x: 480, y: 160 }} onClose={onClose} />, options);
  return { ...rendered, onClose };
}

function deferred() {
  let release = () => {};
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
}

async function item(name: string): Promise<HTMLElement> {
  return within(await screen.findByRole('list', { name: 'Componentes' })).findByRole('button', { name: new RegExp(`^${name}`) });
}

describe('Inserir componente: a lista', () => {
  it('mostra o componente com o objetivo, a versão publicada e as contagens de entradas e saídas', async () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Inserir componente' })).toBeInTheDocument();
    const found = await item('pontuacao');
    expect(found).toHaveTextContent('Calcula os pontos de um item de nota fiscal.');
    expect(found).toHaveTextContent('v1 · publicada em 09/12');
    expect(found).toHaveTextContent('5 entradas · 2 saídas');
  });

  it('busca "pontuacao" enviando o ?name e mostra só o que tem o trecho no nome', async () => {
    const other = pontuacaoSummary({ workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d99', name: 'frete', objective: null, inputs_count: 1, outputs_count: 1 });
    const { user } = renderDialog({ components: [pontuacaoSummary(), other] });
    await item('pontuacao');
    expect(screen.getByRole('button', { name: /^frete/ })).toHaveTextContent('1 entrada · 1 saída');
    await user.type(screen.getByRole('searchbox', { name: 'Buscar componente' }), 'pontuacao');
    await waitFor(() => expect(requested).toContain('/v1/components?limit=50&name=pontuacao'));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^frete/ })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^pontuacao/ })).toBeInTheDocument();
    // The first read had no name at all.
    expect(requested[0]).toBe('/v1/components?limit=50');
  });
});

describe('Inserir componente: os quatro estados da lista', () => {
  it('carregando: esqueleto com o nome acessível "Carregando componentes"', async () => {
    const hold = deferred();
    renderDialog({ holdList: hold.promise });
    expect(await screen.findByRole('status', { name: '' })).toHaveTextContent('Carregando componentes');
    await act(async () => hold.release());
    await item('pontuacao');
    expect(screen.queryByText('Carregando componentes')).not.toBeInTheDocument();
  });

  it('erro: o texto da API e Tentar de novo, que lê outra vez', async () => {
    const { user } = renderDialog({ failList: true });
    expect(await screen.findByText('O serviço de componentes está fora do ar.')).toBeInTheDocument();
    expect(screen.getByText('Não foi possível ler os componentes')).toBeInTheDocument();
    const before = requested.length;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(requested.length).toBeGreaterThan(before));
  });

  it('vazio: diz que não há componente publicado e o que fazer', async () => {
    renderDialog({ components: [] });
    expect(await screen.findByText('Nenhum componente publicado')).toBeInTheDocument();
    expect(screen.getByText('Publique uma versão de um workflow função para usá-lo aqui.')).toBeInTheDocument();
  });

  it('vazio da busca: nenhum componente tem o trecho no nome', async () => {
    const { user } = renderDialog();
    await item('pontuacao');
    await user.type(screen.getByRole('searchbox', { name: 'Buscar componente' }), 'zzz');
    expect(await screen.findByText('Nenhum componente encontrado')).toBeInTheDocument();
    expect(screen.getByText('Nenhum componente publicado tem “zzz” no nome.')).toBeInTheDocument();
  });
});

describe('Inserir componente: escolher', () => {
  it('cria a instância na v1, com as 5 ligações automáticas e as 2 saídas, a seleciona e fecha o diálogo', async () => {
    const { user, probe, onClose } = renderDialog();
    await user.click(await item('pontuacao'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    const [node] = probe.definition.root.nodes;
    expect(node).toMatchObject({
      id: 'comp_1',
      type: 'component',
      name: 'pontuacao',
      collapsed: true,
      ref: { workflow_id: FUNCTION_ID, version: 1 },
      inputs: [
        { name: 'categoria', variable: 'categoria' },
        { name: 'valor_item', variable: 'valor_item' },
        { name: 'quantidade', variable: 'quantidade' },
        { name: 'uf', variable: 'uf' },
        { name: 'teto_pontos_item', variable: 'teto_pontos_item' },
      ],
      outputs: [
        { field: 'elegivel', name: 'elegivel' },
        { field: 'pontos', name: 'pontos' },
      ],
    });
    expect(probe.selection.item).toEqual({ type: 'node', id: 'comp_1' });
    expect(requested).toContain(`/v1/workflows/${FUNCTION_ID}/versions/1/interface`);
  });

  it('não liga a entrada cujo variável tem tipo que não serve: a instância nasce sem essa ligação', async () => {
    const draft = plainDraft();
    draft.symbols = draft.symbols.map((symbol) => (symbol.name === 'quantidade' ? { ...symbol, type: 'text', scale: null } : symbol));
    const options: RenderOptions = { draft, api: instanceApi() as NonNullable<RenderOptions['api']> };
    const { user, probe } = renderWithDraft(<InsertComponentDialog onClose={vi.fn()} />, options);
    await user.click(await item('pontuacao'));
    await waitFor(() => expect(probe.definition.root.nodes).toHaveLength(1));
    const node = probe.definition.root.nodes[0];
    expect(node?.type === 'component' && node.inputs.map((link) => link.name)).toEqual(['categoria', 'valor_item', 'uf', 'teto_pontos_item']);
  });

  it('com a interface fora do ar: o texto da API no diálogo, nada é criado e dá para tentar outra vez', async () => {
    const { user, probe, onClose } = renderDialog({ failInterface: true });
    await user.click(await item('pontuacao'));
    expect(await screen.findByText('O serviço de versões está fora do ar.')).toBeInTheDocument();
    expect(screen.getByText('Não foi possível inserir o componente')).toBeInTheDocument();
    expect(probe.definition.root.nodes).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^pontuacao/ })).toBeEnabled();
  });

  it('enquanto lê a interface, avisa e não deixa escolher duas vezes', async () => {
    const hold = deferred();
    const { user, probe } = renderDialog({ holdInterface: hold.promise });
    const found = await item('pontuacao');
    await user.click(found);
    expect(await screen.findByText('Inserindo o componente…')).toBeInTheDocument();
    await user.click(found);
    await act(async () => hold.release());
    await waitFor(() => expect(probe.definition.root.nodes).toHaveLength(1));
    expect(requested.filter((url) => url.endsWith('/interface'))).toHaveLength(1);
  });

  it('dá a cada nova instância um id e nomes de saída livres', async () => {
    const draft = plainDraft();
    const { user, probe } = renderWithDraft(<InsertComponentDialog onClose={vi.fn()} />, { draft, api: instanceApi() as NonNullable<RenderOptions['api']> });
    await user.click(await item('pontuacao'));
    await waitFor(() => expect(probe.definition.root.nodes).toHaveLength(1));
    cleanup();
    // A second instance, over the draft that already has the first one.
    const again = plainDraft({ definition: probe.definition });
    const second = renderWithDraft(<InsertComponentDialog onClose={vi.fn()} />, { draft: again, api: instanceApi() as NonNullable<RenderOptions['api']> });
    await second.user.click(await item('pontuacao'));
    await waitFor(() => expect(second.probe.definition.root.nodes).toHaveLength(2));
    const added = second.probe.definition.root.nodes[1];
    expect(added?.id).toBe('comp_2');
    expect(added?.type === 'component' && added.outputs.map((output) => output.name)).toEqual(['elegivel_2', 'pontos_2']);
  });
});

describe('Inserir componente: teclado', () => {
  it('Seta para baixo vai da busca ao primeiro item e entre os itens; Seta para cima volta à busca; Enter escolhe', async () => {
    const other = pontuacaoSummary({ workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d99', name: 'frete', objective: null });
    const { user, probe, onClose } = renderDialog({
      components: [pontuacaoSummary(), other],
      interfaces: { [FUNCTION_ID]: { 1: pontuacaoInterface(1) }, '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d99': { 1: pontuacaoInterface(1, { workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d99' }) } },
    });
    await item('pontuacao');
    // The dialog opens with the focus on the search.
    expect(screen.getByRole('searchbox', { name: 'Buscar componente' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: /^pontuacao/ })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: /^frete/ })).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('searchbox', { name: 'Buscar componente' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{End}{Enter}');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const node = probe.definition.root.nodes[0];
    expect(node?.type === 'component' && node.name).toBe('frete');
  });

  it('Esc fecha o diálogo sem criar nada', async () => {
    const { user, probe, onClose } = renderDialog();
    await item('pontuacao');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
    expect(probe.definition.root.nodes).toHaveLength(0);
  });
});
