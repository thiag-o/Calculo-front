import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { currentDefinition } from '../properties/properties.test-support';
import { CAMPAIGN_ID, addButton, declared, draftWith, item, renderSection, simulateApi } from './dependencies.test-support';

// Only the Monaco editor is replaced: the parameters of a dependency use the rest of the vertical.
vi.mock('../../formula', async (original) => ({ ...(await original<typeof import('../../formula')>()), FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const source = (id: string, name: string, dependency: string | null) =>
  ({
    id,
    type: 'source',
    name,
    description: null,
    position: { x: 0, y: 0 },
    mode: 'multiple',
    dataset_id: null,
    dependency,
    list_name: id,
    links: [],
    filters: [],
    order_by: [],
    no_items: 'empty_list',
    row_limit: 10000,
    current_record: 'exclude',
    error_policy: null,
    rounding_mode: null,
    outputs: [],
  }) as unknown as Schemas['WorkflowDefinition']['root']['nodes'][number];

/** The dependency "campanha" used by the batch source and by a Fonte inside a group. */
function usedDraft() {
  const draft = draftWith([declared('campanha'), declared('frete')]);
  const group = {
    id: 'grp_campanha',
    type: 'group',
    name: 'Grupo',
    description: null,
    position: { x: 0, y: 0 },
    collapsed: false,
    outputs: [],
    nodes: [source('itens', 'Itens da campanha', 'campanha')],
  } as unknown as Schemas['WorkflowDefinition']['root']['nodes'][number];
  draft.definition = {
    ...draft.definition,
    root: {
      ...draft.definition.root,
      inputs: [],
      batch_source: { dataset_id: null, dependency: 'campanha', key: [], filters: [], order_by: [], outputs: [] },
      nodes: [group],
    },
  };
  return draft;
}

function dependenciesOfSources() {
  const { root } = currentDefinition();
  const group = root.nodes[0] as { nodes: { dependency: string }[] };
  return [root.batch_source?.dependency, group.nodes[0]!.dependency];
}

const alias = (name: string) => within(item(name)).getByRole('textbox', { name: `Apelido (${name})` });

async function retype(user: UserEvent, field: HTMLElement, text: string) {
  await user.tripleClick(field);
  await user.paste(text);
}

describe('Dependências: o apelido', () => {
  it('renomear troca o dependency da fonte do lote e da fonte dentro do grupo, com um desfazer só', async () => {
    simulateApi();
    const { user } = renderSection({ draft: usedDraft() });

    await user.tripleClick(alias('campanha'));
    await user.keyboard('origem{Enter}');

    expect(currentDefinition().dependencies.map((dependency) => dependency.alias)).toEqual(['origem', 'frete']);
    expect(dependenciesOfSources()).toEqual(['origem', 'origem']);
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(currentDefinition().dependencies.map((dependency) => dependency.alias)).toEqual(['campanha', 'frete']);
    expect(dependenciesOfSources()).toEqual(['campanha', 'campanha']);
  });

  it.each([
    ['Campanha', 'maiúsculas'],
    ['1campanha', 'começa por número'],
    ['a'.repeat(60), '60 caracteres'],
  ])('o apelido inválido (%s: %s) não é gravado e mostra o motivo no campo', async (text) => {
    simulateApi();
    const { user } = renderSection({ draft: usedDraft() });

    await retype(user, alias('campanha'), text);
    await user.tab();

    expect(screen.getByText(/Use de 1 a 59 caracteres: letras minúsculas sem acento, números e _, começando por letra\./)).toBeVisible();
    expect(currentDefinition().dependencies[0]!.alias).toBe('campanha');
    expect(dependenciesOfSources()).toEqual(['campanha', 'campanha']);
  });

  it('o apelido repetido não é gravado e diz que já foi usado', async () => {
    simulateApi();
    const { user } = renderSection({ draft: usedDraft() });

    await retype(user, alias('campanha'), 'frete');
    await user.tab();

    expect(screen.getByText(/Este apelido já foi usado\./)).toBeVisible();
    expect(currentDefinition().dependencies[0]!.alias).toBe('campanha');
  });
});

describe('Dependências: o apelido digitado letra por letra', () => {
  const unchanged = () => {
    expect(currentDefinition().dependencies.map((dependency) => dependency.alias)).toEqual(['campanha', 'frete']);
    expect(dependenciesOfSources()).toEqual(['campanha', 'campanha']);
  };
  const renamed = (name: string) => {
    expect(currentDefinition().dependencies.map((dependency) => dependency.alias)).toEqual([name, 'frete']);
    expect(dependenciesOfSources()).toEqual([name, name]);
  };
  const undo = (user: UserEvent) => user.click(screen.getByRole('button', { name: 'Desfazer' }));

  async function type(user: UserEvent, text: string) {
    const field = alias('campanha');
    await user.tripleClick(field);
    await user.keyboard(text);
    return field;
  }

  it('o repetido não grava nada e não mexe nas fontes, em nenhuma tecla nem ao sair', async () => {
    simulateApi();
    const { user, editor } = renderSection({ draft: usedDraft() });
    const before = editor().definition;

    const field = await type(user, 'frete');
    expect(editor().definition).toBe(before);
    await user.tab();

    expect(editor().definition).toBe(before);
    expect(editor().canUndo).toBe(false);
    unchanged();
    expect(field).toHaveValue('frete');
    expect(field).toHaveAccessibleDescription(expect.stringContaining('Este apelido já foi usado.'));
  });

  it('o válido só é gravado ao sair do campo, uma vez, com um desfazer', async () => {
    simulateApi();
    const { user, editor } = renderSection({ draft: usedDraft() });
    const before = editor().definition;

    await type(user, 'origem');
    expect(editor().definition).toBe(before);
    await user.tab();

    renamed('origem');
    await undo(user);
    unchanged();
    expect(editor().canUndo).toBe(false);
  });

  it('Enter grava, o foco fica no campo, e sair depois não grava outra vez', async () => {
    simulateApi();
    const { user, editor } = renderSection({ draft: usedDraft() });

    const field = await type(user, 'origem{Enter}');
    renamed('origem');
    expect(field).toHaveFocus();
    await user.tab();

    await undo(user);
    unchanged();
    expect(editor().canUndo).toBe(false);
  });

  it('o inválido, ao sair, mantém o anterior gravado e o erro visível', async () => {
    simulateApi();
    const { user, editor } = renderSection({ draft: usedDraft() });

    const field = await type(user, 'ori gem');
    await user.tab();

    unchanged();
    expect(editor().canUndo).toBe(false);
    expect(field).toHaveValue('ori gem');
    expect(screen.getByText(/Use de 1 a 59 caracteres/)).toBeVisible();
  });

  // Another item selected: the field leaves the screen without a blur.
  it('o válido ainda não confirmado é gravado quando o campo sai da tela, com um desfazer', async () => {
    simulateApi();
    const { user, editor } = renderSection({ draft: usedDraft() });

    await type(user, 'origem');
    act(() => editor().select({ type: 'node', id: 'grp_campanha' }));

    expect(screen.queryByRole('group', { name: 'Dependências' })).not.toBeInTheDocument();
    renamed('origem');
    await undo(user);
    unchanged();
    expect(editor().canUndo).toBe(false);
  });

  it.each(['ori gem', 'frete'])('o inválido (%s) é descartado quando o campo sai da tela', async (text) => {
    simulateApi();
    const { user, editor } = renderSection({ draft: usedDraft() });
    const before = editor().definition;

    await type(user, text);
    act(() => editor().select({ type: 'node', id: 'grp_campanha' }));

    expect(editor().definition).toBe(before);
    expect(editor().canUndo).toBe(false);
  });

  it('o válido ainda não confirmado é salvo quando a pessoa sai do editor', async () => {
    const api = simulateApi();
    const { user, unmount } = renderSection({ draft: usedDraft() });

    await type(user, 'origem');
    unmount();

    await waitFor(() => expect(api.saved).toHaveLength(1));
    expect(api.saved[0]!.dependencies?.map((dependency) => dependency.alias)).toEqual(['origem', 'frete']);
  });
});

describe('Dependências: remover', () => {
  it('sem uso, remove direto e o foco vai para Adicionar dependência', async () => {
    simulateApi();
    const { user } = renderSection({ draft: usedDraft() });

    await user.click(within(item('frete')).getByRole('button', { name: 'Remover dependência frete' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentDefinition().dependencies.map((dependency) => dependency.alias)).toEqual(['campanha']);
    expect(addButton()).toHaveFocus();
  });

  it('em uso, pede confirmação com os nomes dos blocos; cancelar não muda nada', async () => {
    simulateApi();
    const { user } = renderSection({ draft: usedDraft() });

    await user.click(within(item('campanha')).getByRole('button', { name: 'Remover dependência campanha' }));
    const confirm = screen.getByRole('dialog', { name: 'Remover dependência' });
    expect(confirm).toHaveTextContent('A dependência campanha é usada por Fonte do lote e Itens da campanha.');
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));

    expect(currentDefinition().dependencies).toHaveLength(2);
  });

  it('confirmada, a dependência sai e as fontes ficam com o apelido', async () => {
    simulateApi();
    const { user } = renderSection({ draft: usedDraft() });

    await user.click(within(item('campanha')).getByRole('button', { name: 'Remover dependência campanha' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover dependência' }));

    expect(currentDefinition().dependencies.map((dependency) => dependency.alias)).toEqual(['frete']);
    expect(dependenciesOfSources()).toEqual(['campanha', 'campanha']);
    await waitFor(() => expect(addButton()).toHaveFocus());
  });
});

describe('Dependências: a versão', () => {
  it('oferece só as publicadas e substituídas e troca a versão fixada', async () => {
    const api = simulateApi();
    const { user } = renderSection({ draft: draftWith([declared('campanha')]) });

    await user.click(await within(item('campanha')).findByRole('combobox', { name: 'Versão (campanha)' }));
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(options).toEqual(['v2 · publicada em 09/12', 'v1 · publicada em 09/12 · substituída']);
    expect(api.requested).toContain(`/v1/workflows/${CAMPAIGN_ID}/versions?status=published&status=superseded`);
    await user.click(screen.getByRole('option', { name: 'v2 · publicada em 09/12' }));

    expect(currentDefinition().dependencies[0]).toMatchObject({ version: 2 });
    expect(within(item('campanha')).getByText('v2')).toBeVisible();
  });

  it('dá o texto inteiro no title do valor escolhido e no nome acessível do grupo', async () => {
    simulateApi();
    renderSection({ draft: draftWith([declared('campanha')]) });
    const chosen = 'v1 · publicada em 09/12 · substituída';

    const group = await within(item('campanha')).findByRole('group', { name: `Versão (campanha): ${chosen}` });
    const value = within(group).getByText(chosen, { selector: '[title] *, [title]' });

    expect(value.closest('[title]')).toHaveAttribute('title', chosen);
    expect(within(group).getByRole('combobox', { name: 'Versão (campanha)' }).closest('[title]')).toBeNull();
  });

  it('a falha das versões mostra o texto da API e Tentar de novo', async () => {
    const api = simulateApi({ failVersions: true });
    const { user } = renderSection({ draft: draftWith([declared('campanha')]) });

    expect(await within(item('campanha')).findByText('O serviço de versões está fora do ar.')).toBeVisible();
    const before = api.requested.length;
    await user.click(within(item('campanha')).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(api.requested.length).toBeGreaterThan(before));
  });

  it('a falha do resultado mostra o texto da API e Tentar de novo', async () => {
    const api = simulateApi({ failInterface: true });
    const { user } = renderSection({ draft: draftWith([declared('campanha')]) });

    expect(await within(item('campanha')).findByText('O serviço de resultados está fora do ar.')).toBeVisible();
    const before = api.requested.filter((url) => url.endsWith('/result-interface')).length;
    await user.click(within(item('campanha')).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(api.requested.filter((url) => url.endsWith('/result-interface')).length).toBeGreaterThan(before));
  });
});
