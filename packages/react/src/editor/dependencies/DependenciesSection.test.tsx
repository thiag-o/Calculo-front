import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentDefinition, exampleDraft, problem } from '../properties/properties.test-support';
import { ProblemList } from '../problems/ProblemList';
import {
  SELF_ORIGIN,
  addButton,
  declared,
  draftWith,
  item,
  origin,
  renderSection,
  section,
  simulateApi,
} from './dependencies.test-support';

// Only the Monaco editor is replaced: the parameters of a dependency use the rest of the vertical.
vi.mock('../../formula', async (original) => ({ ...(await original<typeof import('../../formula')>()), FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const dialog = () => screen.getByRole('dialog', { name: 'Adicionar dependência' });
const origins = () => within(dialog()).findByRole('list', { name: 'Workflows de lote' });

describe('Dependências: a seção', () => {
  it('sem nenhuma, diz como usar o resultado de outro workflow e fica depois de Parâmetros', () => {
    simulateApi();
    renderSection();

    expect(within(section()).getByText('Nenhuma dependência. Adicione uma para usar o resultado de outro workflow.')).toBeVisible();
    const parameters = screen.getByRole('group', { name: 'Parâmetros' });
    expect(parameters.compareDocumentPosition(section()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('não aparece no workflow função', () => {
    simulateApi();
    const draft = exampleDraft();
    draft.definition = { ...draft.definition, kind: 'function' };
    renderSection({ draft });

    expect(screen.queryByRole('group', { name: 'Dependências' })).not.toBeInTheDocument();
  });

  it('mostra o apelido, o workflow, o badge da versão e o que o resultado tem', async () => {
    simulateApi();
    renderSection({ draft: draftWith([declared('campanha')]) });

    const campaign = item('campanha');
    expect(within(campaign).getByRole('textbox', { name: 'Apelido (campanha)' })).toHaveValue('campanha');
    expect(within(campaign).getByText('Campanha de referência')).toBeVisible();
    expect(within(campaign).getByText('v1')).toBeVisible();
    expect(await within(campaign).findByText('1 parâmetro · 2 colunas')).toBeVisible();
  });

  it('com 10 dependências, o botão fica desabilitado com o motivo', () => {
    simulateApi();
    renderSection({ draft: draftWith(Array.from({ length: 10 }, (_, index) => declared(`d${index}`))) });

    expect(addButton()).toHaveAttribute('aria-disabled', 'true');
    expect(within(section()).getByText('O máximo é 10 dependências.')).toBeInTheDocument();
  });

  it('com 9, o botão segue habilitado', () => {
    simulateApi();
    renderSection({ draft: draftWith(Array.from({ length: 9 }, (_, index) => declared(`d${index}`))) });

    expect(addButton()).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('sem workflows.edit, tudo fica só para leitura, com o motivo de hoje', async () => {
    simulateApi();
    renderSection({ draft: draftWith([declared('campanha')]), readOnly: true });

    const campaign = item('campanha');
    expect(within(campaign).getByRole('textbox', { name: 'Apelido (campanha)' })).toBeDisabled();
    expect(await within(campaign).findByRole('combobox', { name: 'Versão (campanha)' })).toBeDisabled();
    expect(within(campaign).getByRole('button', { name: /^Remover dependência campanha/ })).toHaveAttribute('aria-disabled', 'true');
    expect(addButton()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('Você não tem permissão para editar este workflow').length).toBeGreaterThan(0);
  });
});

describe('Adicionar dependência', () => {
  it('busca os workflows de lote, mostra a versão publicada e grava o apelido, a versão e os parâmetros vazios', async () => {
    const api = simulateApi({ origins: [origin()] });
    const { user } = renderSection();

    await user.click(addButton());
    const list = await origins();
    const found = within(list).getByRole('button', { name: /^Campanha de referência/ });
    expect(within(found).getByText('v1')).toBeVisible();
    expect(found).toHaveTextContent('v1 · publicada em 09/12');
    expect(api.requested.some((url) => url.startsWith('/v1/workflows?') && url.includes('kind=batch'))).toBe(true);
    await user.type(within(dialog()).getByRole('searchbox', { name: 'Buscar workflow' }), 'camp');
    await waitFor(() => expect(api.requested.some((url) => url.includes('name=camp'))).toBe(true));
    await user.click(await within(await origins()).findByRole('button', { name: /^Campanha de referência/ }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentDefinition().dependencies).toEqual([
      { alias: 'campanha', workflow_id: origin().id, version: 1, parameters: [] },
    ]);
    expect(within(item('campanha')).getByText('Campanha de referência')).toBeVisible();
    expect(within(item('campanha')).getByText('v1')).toBeVisible();
    await waitFor(() => expect(api.saved.at(-1)?.dependencies).toEqual(currentDefinition().dependencies), { timeout: 5000 });
    expect(api.saved.at(-1)?.schema_version).toBe(8);
  });

  it('o segundo workflow de mesma primeira palavra ganha outro apelido', async () => {
    simulateApi();
    const { user } = renderSection({ draft: draftWith([declared('campanha')]) });

    await user.click(addButton());
    await user.click(within(await origins()).getByRole('button', { name: /^Campanha de referência/ }));

    expect(currentDefinition().dependencies.map((dependency) => dependency.alias)).toEqual(['campanha', 'campanha_2']);
  });

  it('o próprio workflow aparece desabilitado, com o motivo, e não é escolhido', async () => {
    simulateApi({ origins: [SELF_ORIGIN, origin()] });
    const { user } = renderSection();

    await user.click(addButton());
    const own = within(await origins()).getByRole('button', { name: /^Pontuação de exemplo/ });
    expect(own).toHaveAttribute('aria-disabled', 'true');
    expect(own).toHaveAccessibleDescription('Um workflow não pode depender dele mesmo.');
    await user.click(own);

    expect(dialog()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(currentDefinition().dependencies).toEqual([]);
  });

  it('o workflow sem versão publicada não entra na lista', async () => {
    simulateApi({ origins: [origin(), origin({ id: '1c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', name: 'Rascunho', published_version: null })] });
    const { user } = renderSection();

    await user.click(addButton());

    expect(within(await origins()).queryByRole('button', { name: /^Rascunho/ })).not.toBeInTheDocument();
  });

  it('carregando: mostra o esqueleto até a lista chegar', async () => {
    let release = () => {};
    simulateApi({ holdOrigins: new Promise<void>((resolve) => (release = resolve)) });
    const { user } = renderSection();

    await user.click(addButton());
    expect(within(dialog()).getByText('Carregando workflows')).toBeInTheDocument();
    await act(async () => release());

    await origins();
    expect(within(dialog()).queryByText('Carregando workflows')).not.toBeInTheDocument();
  });

  it('erro: o texto da API e Tentar de novo, que lê outra vez', async () => {
    const api = simulateApi({ failOrigins: true });
    const { user } = renderSection();

    await user.click(addButton());
    expect(await within(dialog()).findByText('O serviço de workflows está fora do ar.')).toBeInTheDocument();
    expect(within(dialog()).getByText('Não foi possível ler os workflows')).toBeInTheDocument();
    const before = api.requested.length;
    await user.click(within(dialog()).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(api.requested.length).toBeGreaterThan(before));
  });

  it('vazia: diz que só um workflow de lote publicado pode ser origem, e a busca sem resultado diz o texto buscado', async () => {
    simulateApi({ origins: [] });
    const { user } = renderSection();

    await user.click(addButton());
    expect(await within(dialog()).findByText('Nenhum workflow publicado')).toBeInTheDocument();
    await user.type(within(dialog()).getByRole('searchbox', { name: 'Buscar workflow' }), 'xyz');

    expect(await within(dialog()).findByText('Nenhum workflow de lote publicado tem “xyz” no nome.')).toBeInTheDocument();
  });

  it('pelo teclado: da busca às opções com as setas, Enter escolhe e o foco volta ao botão', async () => {
    simulateApi({ origins: [origin(), origin({ id: '1c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', name: 'Frete mensal' })] });
    const { user } = renderSection();

    addButton().focus();
    await user.keyboard('{Enter}');
    const list = await origins();
    const [first, second] = within(list).getAllByRole('button');
    within(dialog()).getByRole('searchbox', { name: 'Buscar workflow' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(first).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(second).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(within(dialog()).getByRole('searchbox', { name: 'Buscar workflow' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{End}{Enter}');

    expect(currentDefinition().dependencies.map((dependency) => dependency.alias)).toEqual(['frete']);
    await waitFor(() => expect(addButton()).toHaveFocus());
  });

  it('Esc fecha sem adicionar e devolve o foco ao botão', async () => {
    simulateApi();
    const { user } = renderSection();

    await user.click(addButton());
    await origins();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentDefinition().dependencies).toEqual([]);
    await waitFor(() => expect(addButton()).toHaveFocus());
  });
});

describe('Dependências: os problemas', () => {
  const problems = [
    problem('dependency_version_not_published', 'A versão 1 de Campanha de referência não está publicada. Escolha uma versão publicada.', 'dependencies[0].version'),
    problem('dependency_parameter_missing', 'Preencha o parâmetro periodo de Campanha de referência. Ele é obrigatório.', 'dependencies[0].parameters'),
    problem('dependency_parameter_type_mismatch', 'O parâmetro periodo de Campanha de referência é período, e o valor é texto.', 'dependencies[1].parameters[0].value'),
    problem('dependency_cycle', 'Ciclo entre workflows: A → B → A.', 'dependencies[1]'),
    problem('dependency_depth_exceeded', 'As dependências passam de 5 níveis: A → B → C → D → E → F.', 'dependencies[1].version'),
    problem('dependency_total_exceeded', 'Contando as dependências das dependências, este workflow usa 31 resultados. O máximo é 30.', 'dependencies[1]'),
    problem('dependency_links_missing', 'O bloco Itens usa o resultado de Campanha de referência sem nenhuma ligação. Ligue ao menos uma coluna.', 'root.nodes[0].links', 'td_elegibilidade'),
  ];
  const dependencies = [declared('campanha'), declared('frete')];

  it('cada item mostra os seus, com o texto da API, uma vez só, e os da fonte ficam fora', async () => {
    simulateApi();
    renderSection({ draft: draftWith(dependencies, { problems }) });
    await within(item('campanha')).findByRole('combobox', { name: 'Versão (campanha)' });
    await within(item('frete')).findByRole('combobox', { name: 'Versão (frete)' });

    expect(within(item('campanha')).getByText(problems[0]!.message)).toBeVisible();
    expect(within(item('campanha')).getByText(problems[1]!.message)).toBeVisible();
    for (const index of [2, 3, 4, 5]) expect(within(item('frete')).getAllByText(problems[index]!.message)).toHaveLength(1);
    expect(within(item('campanha')).queryByText(problems[3]!.message)).not.toBeInTheDocument();
    expect(screen.queryByText(problems[6]!.message)).not.toBeInTheDocument();
  });

  it('o do apelido aparece no campo Apelido, com o texto da API, e o clique no painel leva a esse campo', async () => {
    simulateApi();
    const taken = problem('dependency_unused', 'A dependência campanha não é usada por nenhuma fonte. Remova-a ou use o resultado.', 'dependencies[0].alias');
    const { user } = renderSection({ draft: draftWith(dependencies, { problems: [taken] }), extra: <ProblemList /> });

    const field = within(item('campanha')).getByRole('textbox', { name: 'Apelido (campanha)' });
    expect(field).toHaveAccessibleDescription(expect.stringContaining(taken.message));
    expect(within(item('campanha')).getAllByText(taken.message)).toHaveLength(1);
    expect(within(item('frete')).queryByText(taken.message)).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Problemas por bloco' });
    await user.click(within(list).getByRole('button', { name: /não é usada por nenhuma fonte/ }));

    await waitFor(() => expect(field).toHaveFocus());
  });

  it('no painel de problemas, o clique leva ao item (ao campo da versão, ou ao próprio item)', async () => {
    simulateApi();
    const { user } = renderSection({ draft: draftWith(dependencies, { problems }), extra: <ProblemList /> });
    const version = await within(item('campanha')).findByRole('combobox', { name: 'Versão (campanha)' });
    await within(item('frete')).findByRole('combobox', { name: 'Versão (frete)' });
    const list = screen.getByRole('list', { name: 'Problemas por bloco' });
    expect(within(list).getAllByRole('button', { name: /Ciclo entre workflows/ })).toHaveLength(1);

    await user.click(within(list).getByRole('button', { name: /não está publicada/ }));
    await waitFor(() => expect(version).toHaveFocus());
    await user.click(within(list).getByRole('button', { name: /Ciclo entre workflows/ }));
    await waitFor(() => expect(item('frete')).toHaveFocus());
    await user.click(within(list).getByRole('button', { name: /é período, e o valor é texto/ }));
    await waitFor(() => expect(item('frete')).toHaveFocus());
  });
});
