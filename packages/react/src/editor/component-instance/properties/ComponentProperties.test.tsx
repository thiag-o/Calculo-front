import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import { renderWithDraft, type RenderOptions } from '../../canvas/canvas.test-support';
import { useDraftEditor } from '../../draft';
import { PropertiesPanel } from '../../properties/PropertiesPanel';
import { ComponentNavigationProvider, type ComponentNavigation } from '..';
import {
  FUNCTION_ID,
  INSTANCE_ID,
  componentDraft,
  instance,
  instanceApi,
  pontuacaoInterface,
  requested,
  withParameters,
  type InstanceApiOptions,
} from './instance.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  requested.length = 0;
});

interface Options extends InstanceApiOptions {
  draft?: Schemas['Draft'];
  readOnly?: boolean;
  navigation?: ComponentNavigation | null;
}

function navigationSpy() {
  return { openVersion: vi.fn<ComponentNavigation['openVersion']>(), openEditor: vi.fn<ComponentNavigation['openEditor']>() };
}

type Rendered = ReturnType<typeof renderWithDraft>;

/** What a componentization leaves behind (F215): the draft is read again and the instance gets the notice. */
function Adopt() {
  const { adoptComponentization } = useDraftEditor();
  return (
    <button
      type="button"
      onClick={() => void adoptComponentization({ nodeId: INSTANCE_ID, workflowId: FUNCTION_ID, name: 'Pontuação da campanha', testCasesRenamed: 0, example: null })}
    >
      Componentizar agora
    </button>
  );
}

function renderPanel({ draft = componentDraft(), readOnly = false, navigation = null, ...api }: Options = {}): Rendered {
  const answers = instanceApi(api);
  const options: RenderOptions = {
    draft,
    readOnly,
    api: ((request, url) => {
      if (request.method === 'GET' && url.pathname.endsWith('/draft')) return new Response(JSON.stringify(draft), { status: 200, headers: { 'Content-Type': 'application/json' } });
      return answers(request, url);
    }) as NonNullable<RenderOptions['api']>,
  };
  const panel = (
    <>
      <Adopt />
      <PropertiesPanel />
    </>
  );
  const rendered = renderWithDraft(navigation ? <ComponentNavigationProvider navigation={navigation}>{panel}</ComponentNavigationProvider> : panel, options);
  act(() => rendered.probe.select({ type: 'node', id: INSTANCE_ID }));
  return rendered;
}

function section(name: string): HTMLElement {
  return screen.getByRole('heading', { name, level: 3 }).closest('section')!;
}

/** The row of an input, once the interface is read and the rows are on screen. */
async function inputRow(name: string): Promise<HTMLElement> {
  const combobox = await screen.findByRole('combobox', { name: `Variável da entrada ${name}` });
  return combobox.closest('li')!;
}

function node(probe: Rendered['probe']) {
  const found = probe.definition.root.nodes.find((candidate) => candidate.id === INSTANCE_ID);
  if (found?.type !== 'component') throw new Error('a instância sumiu');
  return found;
}

async function choose(user: Rendered['user'], combobox: HTMLElement, option: string | RegExp) {
  await user.click(combobox);
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('propriedades da instância: as três seções', () => {
  it('o painel de propriedades mostra a instância selecionada: Componente, Entradas e Saídas', async () => {
    renderPanel();
    expect(await screen.findByRole('heading', { name: 'Componente', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Componente', level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Entradas', level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Saídas', level: 3 })).toBeInTheDocument();
    // The settings of the workflow are not what a selected instance shows.
    expect(screen.queryByRole('button', { name: 'Adicionar parâmetro' })).not.toBeInTheDocument();
  });

  it('Componente: o workflow com Abrir componente, a versão fixada, o nome e a descrição do bloco', async () => {
    const navigation = navigationSpy();
    const { user } = renderPanel({ navigation });
    const part = section('Componente');
    const open = await within(part).findByRole('button', { name: 'Abrir componente pontuacao' });
    expect(open).toHaveTextContent('pontuacao');
    await user.click(open);
    expect(navigation.openVersion).toHaveBeenCalledWith(FUNCTION_ID, 1);
    expect(await within(part).findByRole('combobox', { name: 'Versão' })).toHaveTextContent('v1 · publicada em 01/12 · substituída');
    expect(within(part).getByRole('textbox', { name: 'Nome do bloco (Pontuação)' })).toHaveValue('Pontuação');
    expect(within(part).getByRole('textbox', { name: 'Descrição curta (Pontuação)' })).toHaveValue('');
  });

  it('sem a navegação do módulo, o workflow é só o nome', async () => {
    renderPanel();
    const part = section('Componente');
    expect(await within(part).findByText('pontuacao')).toBeInTheDocument();
    expect(within(part).queryByRole('button', { name: /^Abrir componente/ })).not.toBeInTheDocument();
  });

  it('Entradas: uma linha por entrada da interface, com o nome, o tipo e a variável ligada', async () => {
    renderPanel();
    await within(section('Entradas')).findByRole('combobox', { name: 'Variável da entrada uf' });
    const rows = within(screen.getByRole('list', { name: 'Ligação das entradas' })).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('.fc-component-input-head')?.textContent)).toEqual([
      'categoriatext',
      'valor_itemdecimal(2)',
      'quantidadeinteger',
      'uftext',
      'teto_pontos_itemdecimal(2)',
    ]);
    expect(within(await inputRow('quantidade')).getByRole('combobox', { name: 'Variável da entrada quantidade' })).toHaveTextContent('quantidade');
    expect(within(await inputRow('teto_pontos_item')).getByRole('combobox')).toHaveTextContent('teto_pontos_item');
  });

  it('Saídas: uma caixa por saída da interface, marcada quando a instância a usa, com o tipo e o nome no workflow', async () => {
    renderPanel();
    const part = section('Saídas');
    expect(await within(part).findByRole('checkbox', { name: 'elegivel' })).toBeChecked();
    expect(within(part).getByRole('checkbox', { name: 'pontos' })).toBeChecked();
    expect(within(part).getByText('boolean')).toBeInTheDocument();
    expect(within(part).getByText('decimal(2)')).toBeInTheDocument();
    expect(within(part).getByRole('textbox', { name: 'Nome no workflow (pontos)' })).toHaveValue('pontos');
  });
});

describe('propriedades da instância: a versão', () => {
  it('lista as versões publicadas e substituídas com "v2 · publicada em 09/12" e pede só esses status', async () => {
    const { user } = renderPanel();
    const combobox = await within(section('Componente')).findByRole('combobox', { name: 'Versão' });
    await user.click(combobox);
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'v2 · publicada em 09/12',
      'v1 · publicada em 01/12 · substituída',
    ]);
    expect(requested).toContain(`/v1/workflows/${FUNCTION_ID}/versions?status=published&status=superseded`);
  });

  it('trocar a versão fixa a nova no rascunho, com um passo de desfazer, e lê a interface dela', async () => {
    const { user, probe } = renderPanel();
    await choose(user, await within(section('Componente')).findByRole('combobox', { name: 'Versão' }), 'v2 · publicada em 09/12');
    expect(node(probe).ref).toEqual({ workflow_id: FUNCTION_ID, version: 2 });
    await waitFor(() => expect(requested).toContain(`/v1/workflows/${FUNCTION_ID}/versions/2/interface`));
    // The links and the outputs stay: the analysis says what the new version no longer fits.
    expect(node(probe).inputs).toHaveLength(5);
    act(() => probe.undo());
    expect(node(probe).ref.version).toBe(1);
  });

  it('uma versão que não está entre as publicadas aparece como indisponível, para a pessoa ver o que está fixado', async () => {
    renderPanel({
      draft: componentDraft(instance({ ref: { workflow_id: FUNCTION_ID, version: 7 } })),
      interfaces: { [FUNCTION_ID]: { 7: pontuacaoInterface(7) } },
    });
    expect(await within(section('Componente')).findByRole('combobox', { name: 'Versão' })).toHaveTextContent('v7 · indisponível');
  });

  it('a lista de versões que falha mostra o texto da API e Tentar de novo', async () => {
    const { user } = renderPanel({ failVersions: true });
    expect(await within(section('Componente')).findByText('O serviço de versões está fora do ar.')).toBeInTheDocument();
    const before = requested.length;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(requested.length).toBeGreaterThan(before));
  });

  it('sem nenhuma versão publicada avisa que não há o que escolher', async () => {
    renderPanel({ pinnable: [] });
    expect(await within(section('Componente')).findByText('Este componente ainda não tem versão publicada.')).toBeInTheDocument();
  });
});

describe('propriedades da instância: as entradas', () => {
  it('liga uma entrada a outra variável visível, em um combobox com o tipo de cada uma', async () => {
    const draft = componentDraft();
    draft.symbols = [
      ...draft.symbols,
      { name: 'texto_extra', type: 'text', scale: null, cardinality: 'linear', list: null, origin: 'calculation', node_id: 'calc_bonus', group_id: null, scope: null },
      // Another group's variable and the instance's own outputs are not offered.
      { name: 'de_outro_grupo', type: 'text', scale: null, cardinality: 'linear', list: null, origin: 'calculation', node_id: 'x', group_id: 'grp_outro', scope: null },
    ];
    const { user, probe } = renderPanel({ draft });
    const combobox = await within(await inputRow('uf')).findByRole('combobox');
    await user.click(combobox);
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(options).toContain('texto_extra · text');
    expect(options).toContain('teto_pontos_item · decimal(2)');
    expect(options).not.toContain('de_outro_grupo · text');
    expect(options).not.toContain('pontos · decimal(2)');
    await user.click(screen.getByRole('option', { name: 'texto_extra · text' }));
    expect(node(probe).inputs.find((link) => link.name === 'uf')).toEqual({ name: 'uf', variable: 'texto_extra' });
  });

  it('liga uma entrada a um @periodo.inicio, que os parâmetros period dão como datas', async () => {
    const spec = pontuacaoInterface(1, {
      inputs: [{ name: 'inicio', type: 'date', scale: null, cardinality: 'linear', fields: [], feeds_source: false }],
    });
    const draft = withParameters(componentDraft(instance({ inputs: [] })), [
      { name: 'periodo', type: 'period', required: true, list: false, scale: null, default: null, allowed_values: null, description: null },
      { name: 'limite', type: 'decimal', required: false, list: false, scale: 2, default: null, allowed_values: null, description: null },
      { name: 'faixas', type: 'text', required: false, list: true, scale: null, default: null, allowed_values: null, description: null },
    ]);
    const { user, probe } = renderPanel({ draft, interfaces: { [FUNCTION_ID]: { 1: spec } } });
    const combobox = await within(await inputRow('inicio')).findByRole('combobox');
    expect(combobox).toHaveTextContent('Escolha a variável');
    await user.click(combobox);
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(options).toEqual(expect.arrayContaining(['@periodo.inicio · date', '@periodo.fim · date', '@limite · decimal(2)']));
    // A list parameter is not scalar: it is never offered.
    expect(options.some((text) => text?.startsWith('@faixas'))).toBe(false);
    await user.click(screen.getByRole('option', { name: '@periodo.inicio · date' }));
    expect(node(probe).inputs).toEqual([{ name: 'inicio', variable: '@periodo.inicio' }]);
    expect(combobox).toHaveTextContent('@periodo.inicio · date');
  });

  it('mostra na linha o texto da API do erro component_input_type_mismatch', async () => {
    const mismatch: Schemas['WorkflowProblem'] = {
      code: 'component_input_type_mismatch',
      message: 'A entrada uf de Pontuação é texto; quantidade é inteiro.',
      path: 'root.nodes[0].inputs[3].variable',
      node_id: INSTANCE_ID,
      start: null,
      end: null,
      suggestion: null,
    };
    renderPanel({ draft: componentDraft(instance(), { problems: [mismatch] }) });
    const row = await inputRow('uf');
    expect(await within(row).findByText('A entrada uf de Pontuação é texto; quantidade é inteiro.')).toBeInTheDocument();
    expect(within(row).getByRole('combobox')).toBeInvalid();
    // Only that row has it, and nothing repeats it at the top of the panel.
    expect(within(await inputRow('categoria')).queryByText(/é texto/)).not.toBeInTheDocument();
    expect(screen.getAllByText('A entrada uf de Pontuação é texto; quantidade é inteiro.')).toHaveLength(1);
  });

  it('um problema da instância sem campo na tela aparece no alto do painel, com o texto da API', async () => {
    const cycle: Schemas['WorkflowProblem'] = {
      code: 'component_cycle',
      message: 'Ciclo entre workflows: Pontuação → Bônus → Pontuação.',
      path: 'root.nodes[0].ref',
      node_id: INSTANCE_ID,
      start: null,
      end: null,
      suggestion: null,
    };
    renderPanel({ draft: componentDraft(instance(), { problems: [cycle] }) });
    const problems = await screen.findByRole('list', { name: 'Problemas' });
    expect(within(problems).getByText('Ciclo entre workflows: Pontuação → Bônus → Pontuação.')).toBeInTheDocument();
  });

  it('a nota do feeds_source aparece quando a entrada que busca numa fonte está ligada a uma variável calculada', async () => {
    const draft = componentDraft();
    draft.symbols = [
      ...draft.symbols,
      { name: 'categoria_calculada', type: 'text', scale: null, cardinality: 'linear', list: null, origin: 'calculation', node_id: 'calc_bonus', group_id: null, scope: null },
    ];
    const { user } = renderPanel({ draft });
    const row = await inputRow('categoria');
    await within(row).findByRole('combobox');
    // Linked to a variable that is read (an input): no note.
    expect(screen.queryByText('Esta entrada busca dados numa fonte: use uma variável lida.')).not.toBeInTheDocument();
    await choose(user, within(row).getByRole('combobox'), 'categoria_calculada · text');
    expect(within(row).getByText('Esta entrada busca dados numa fonte: use uma variável lida.')).toBeInTheDocument();
    // The note belongs to its field.
    expect(within(row).getByRole('combobox')).toHaveAccessibleDescription('Esta entrada busca dados numa fonte: use uma variável lida.');
    // Another input, which does not feed a Fonte, linked to a calculated variable, has no note.
    await choose(user, within(await inputRow('uf')).getByRole('combobox'), 'categoria_calculada · text');
    expect(within(await inputRow('uf')).queryByText(/busca dados/)).not.toBeInTheDocument();
  });

  it('a variável ligada que já não é oferecida continua na lista, para a pessoa ver o que está ligado', async () => {
    renderPanel({ draft: componentDraft(instance({ inputs: [{ name: 'uf', variable: 'variavel_sumida' }] })) });
    expect(await within(await inputRow('uf')).findByRole('combobox')).toHaveTextContent('variavel_sumida');
  });

  it('uma entrada que é lista oferece as listas do workflow e mostra os campos que pede', async () => {
    const list = pontuacaoInterface(1, {
      inputs: [
        { name: 'compras', type: null, scale: null, cardinality: 'multiple', fields: [{ name: 'valor_compra', type: 'decimal', scale: 2 }], feeds_source: false },
      ],
    });
    const draft = componentDraft(instance({ inputs: [] }));
    draft.symbols = [
      ...draft.symbols,
      { name: 'compras', type: null, scale: null, cardinality: 'multiple', list: null, origin: 'input', node_id: null, group_id: null, scope: null },
      { name: 'valor_compra', type: 'decimal', scale: 2, cardinality: 'multiple', list: 'compras', origin: 'input', node_id: null, group_id: null, scope: null },
    ];
    const { user, probe } = renderPanel({ draft, interfaces: { [FUNCTION_ID]: { 1: list } } });
    const row = await inputRow('compras');
    expect(await within(row).findByText('lista')).toBeInTheDocument();
    expect(within(row).getByText('Campos: valor_compra (decimal(2))')).toBeInTheDocument();
    await user.click(within(row).getByRole('combobox'));
    // Only the list: a field of the list and the linear variables are not offered.
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual(['compras · lista']);
    await user.click(screen.getByRole('option', { name: 'compras · lista' }));
    expect(node(probe).inputs).toEqual([{ name: 'compras', variable: 'compras' }]);
  });

  it('navega o combobox pelo teclado: Enter abre, as setas andam, Enter escolhe e o foco volta ao campo', async () => {
    const { user, probe } = renderPanel({ draft: componentDraft(instance({ inputs: [] })) });
    const combobox = await within(await inputRow('uf')).findByRole('combobox');
    combobox.focus();
    await user.keyboard('{Enter}');
    const options = await screen.findAllByRole('option');
    await user.keyboard('{ArrowDown}');
    expect(options[1]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(combobox).toHaveFocus();
    expect(node(probe).inputs).toHaveLength(1);
    expect(node(probe).inputs[0]).toMatchObject({ name: 'uf' });
  });

  it('as entradas esperam a interface: carregando, e erro com o texto da API e Tentar de novo', async () => {
    const loading = renderPanel({ holdInterface: new Promise<void>(() => {}) });
    expect(await screen.findByText('Carregando a interface do componente')).toBeInTheDocument();
    loading.unmount();
    cleanup();

    const { user } = renderPanel({ failInterface: true });
    expect((await within(section('Entradas')).findAllByText('O serviço de versões está fora do ar.')).length).toBeGreaterThan(0);
    const before = requested.length;
    await user.click(within(section('Entradas')).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(requested.length).toBeGreaterThan(before));
  });
});

describe('propriedades da instância: as saídas', () => {
  it('renomear uma saída muda o nome dela no workflow e nada mais', async () => {
    const { user, probe } = renderPanel();
    const name = await within(section('Saídas')).findByRole('textbox', { name: 'Nome no workflow (pontos)' });
    await user.clear(name);
    await user.type(name, 'pontos_item');
    expect(node(probe).outputs).toEqual([
      { field: 'elegivel', name: 'elegivel' },
      { field: 'pontos', name: 'pontos_item' },
    ]);
  });

  it('o nome inválido fica só no campo, com o que fazer, e o duplicado é avisado na hora', async () => {
    const { user, probe } = renderPanel();
    const name = await within(section('Saídas')).findByRole('textbox', { name: 'Nome no workflow (pontos)' });
    await user.clear(name);
    await user.type(name, 'Pontos');
    expect(await screen.findByText(/Use de 1 a 63 caracteres/)).toBeInTheDocument();
    expect(node(probe).outputs[1]?.name).not.toBe('Pontos');
    await user.clear(name);
    await user.type(name, 'bonus');
    expect(await screen.findByText('Já existe uma variável com este nome. Escolha outro.')).toBeInTheDocument();
  });

  it('a última saída marcada vem desabilitada, com o motivo; marcar a outra a libera', async () => {
    const { user, probe } = renderPanel({ draft: componentDraft(instance({ outputs: [{ field: 'pontos', name: 'pontos' }] })) });
    const part = section('Saídas');
    const last = await within(part).findByRole('checkbox', { name: 'pontos' });
    expect(last).toBeDisabled();
    expect(last).toHaveAccessibleDescription('O componente precisa entregar ao menos uma saída.');
    expect(within(part).getByText('O componente precisa entregar ao menos uma saída.')).toBeInTheDocument();
    // The other one can be checked, which frees the first.
    await user.click(within(part).getByRole('checkbox', { name: 'elegivel' }));
    expect(node(probe).outputs).toEqual([
      { field: 'elegivel', name: 'elegivel' },
      { field: 'pontos', name: 'pontos' },
    ]);
    expect(within(part).getByRole('checkbox', { name: 'pontos' })).toBeEnabled();
    await user.click(within(part).getByRole('checkbox', { name: 'pontos' }));
    expect(node(probe).outputs).toEqual([{ field: 'elegivel', name: 'elegivel' }]);
    expect(within(part).getByRole('checkbox', { name: 'elegivel' })).toBeDisabled();
  });

  it('marcar uma saída de volta a põe na ordem da interface, com o nome dela', async () => {
    const { user, probe } = renderPanel({ draft: componentDraft(instance({ outputs: [{ field: 'pontos', name: 'pontos' }] })) });
    await user.click(await within(section('Saídas')).findByRole('checkbox', { name: 'elegivel' }));
    expect(node(probe).outputs.map((output) => output.field)).toEqual(['elegivel', 'pontos']);
    await user.click(within(section('Saídas')).getByRole('checkbox', { name: 'pontos' }));
    expect(node(probe).outputs).toEqual([{ field: 'elegivel', name: 'elegivel' }]);
    // `pontos` is no variable of the workflow now, so it comes back under its own name, after `elegivel`.
    await user.click(within(section('Saídas')).getByRole('checkbox', { name: 'pontos' }));
    expect(node(probe).outputs).toEqual([
      { field: 'elegivel', name: 'elegivel' },
      { field: 'pontos', name: 'pontos' },
    ]);
  });
});

describe('propriedades da instância: o nome de uma saída marcada', () => {
  it('ganha o primeiro nome livre quando o workflow já tem uma variável com o nome da saída', async () => {
    // The workflow has the Calculation "Bônus", whose variable is `bonus`: the output of the same name cannot take it.
    const spec = pontuacaoInterface(1, {
      outputs: [
        { name: 'pontos', type: 'decimal', scale: 2 },
        { name: 'bonus', type: 'decimal', scale: 2 },
      ],
    });
    const { user, probe } = renderPanel({
      draft: componentDraft(instance({ outputs: [{ field: 'pontos', name: 'pontos' }] })),
      interfaces: { [FUNCTION_ID]: { 1: spec } },
    });
    await user.click(await within(section('Saídas')).findByRole('checkbox', { name: 'bonus' }));
    expect(node(probe).outputs).toEqual([
      { field: 'pontos', name: 'pontos' },
      { field: 'bonus', name: 'bonus_2' },
    ]);
    expect(within(section('Saídas')).getByRole('textbox', { name: 'Nome no workflow (bonus)' })).toHaveValue('bonus_2');
  });
});

describe('propriedades da instância: o nome e a descrição do bloco', () => {
  it('editar o nome e a descrição vai ao rascunho; o nome não fica vazio', async () => {
    const { user, probe } = renderPanel();
    const name = await within(section('Componente')).findByRole('textbox', { name: 'Nome do bloco (Pontuação)' });
    await user.clear(name);
    expect(await screen.findByText(/Informe o nome do bloco/)).toBeInTheDocument();
    expect(node(probe).name).toBe('Pontuação');
    await user.type(name, 'Pontos da NF');
    expect(node(probe).name).toBe('Pontos da NF');
    const description = await within(section('Componente')).findByRole('textbox', { name: 'Descrição curta (Pontos da NF)' });
    await user.type(description, 'Item de nota');
    expect(node(probe).description).toBe('Item de nota');
    await user.clear(description);
    expect(node(probe).description).toBeNull();
  });
});

describe('propriedades da instância: só leitura', () => {
  it('sem permissão para editar, os campos ficam desabilitados com o motivo', async () => {
    renderPanel({ readOnly: true });
    expect(await screen.findByText('Você não tem permissão para editar este workflow')).toBeInTheDocument();
    expect(await within(section('Componente')).findByRole('combobox', { name: 'Versão' })).toBeDisabled();
    expect(await screen.findByRole('combobox', { name: 'Variável da entrada uf' })).toBeDisabled();
    expect(within(section('Saídas')).getByRole('checkbox', { name: 'pontos' })).toBeDisabled();
    expect(within(section('Componente')).getByRole('textbox', { name: 'Nome do bloco (Pontuação)' })).toBeDisabled();
  });
});

describe('propriedades da instância sem versão (D239, ComponentizedNotice da F215)', () => {
  const unpinned = () => componentDraft(instance({ ref: { workflow_id: FUNCTION_ID, version: null }, inputs: [], outputs: [] }));
  const adopt = (user: Rendered['user']) => user.click(screen.getByRole('button', { name: 'Componentizar agora' }));

  it('depois da componentização avisa "Publique … e escolha a versão aqui." e leva ao editor da função pelo Abrir componente', async () => {
    const navigation = navigationSpy();
    const { user } = renderPanel({ draft: unpinned(), navigation });
    await adopt(user);
    expect(await screen.findByText('Publique Pontuação da campanha e escolha a versão aqui.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir componente' }));
    expect(navigation.openEditor).toHaveBeenCalledWith(FUNCTION_ID);
    expect(navigation.openVersion).not.toHaveBeenCalled();
  });

  it('sem a navegação do módulo o aviso fica sem o botão', async () => {
    const { user } = renderPanel({ draft: unpinned() });
    await adopt(user);
    expect(await screen.findByText('Publique Pontuação da campanha e escolha a versão aqui.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir componente' })).not.toBeInTheDocument();
  });

  it('as entradas e as saídas pedem a versão antes, nada é lido da interface e escolher a versão as libera e tira o aviso', async () => {
    const { user, probe } = renderPanel({ draft: unpinned() });
    await adopt(user);
    expect(await screen.findByText('Publique Pontuação da campanha e escolha a versão aqui.')).toBeInTheDocument();
    expect(await within(section('Entradas')).findByText('Escolha uma versão para ligar as entradas e as saídas.')).toBeInTheDocument();
    expect(within(section('Saídas')).getByText('Escolha uma versão para ligar as entradas e as saídas.')).toBeInTheDocument();
    expect(requested.some((url) => url.endsWith('/interface'))).toBe(false);
    const version = await within(section('Componente')).findByRole('combobox', { name: 'Versão' });
    expect(version).toHaveTextContent('Escolha a versão');
    await choose(user, version, 'v2 · publicada em 09/12');
    expect(node(probe).ref.version).toBe(2);
    expect(await within(section('Entradas')).findByRole('combobox', { name: 'Variável da entrada uf' })).toBeInTheDocument();
    expect(screen.queryByText(/escolha a versão aqui/)).not.toBeInTheDocument();
  });

  it('uma instância com versão não tem o aviso, nem depois da componentização', async () => {
    const { user } = renderPanel();
    await adopt(user);
    await within(section('Entradas')).findByRole('combobox', { name: 'Variável da entrada uf' });
    expect(screen.queryByText(/escolha a versão aqui/)).not.toBeInTheDocument();
  });

  it('sem a componentização feita aqui, o aviso aparece com o nome do workflow e o problema component_without_version mostra o texto da API no campo da versão', async () => {
    const without: Schemas['WorkflowProblem'] = {
      code: 'component_without_version',
      message: 'Publique o componente pontuacao e escolha a versão.',
      path: 'root.nodes[0].ref.version',
      node_id: INSTANCE_ID,
      start: null,
      end: null,
      suggestion: null,
    };
    const navigation = navigationSpy();
    const { user } = renderPanel({ draft: componentDraft(instance({ ref: { workflow_id: FUNCTION_ID, version: null }, inputs: [], outputs: [] }), { problems: [without] }), navigation });
    expect(await screen.findByText('Publique o componente pontuacao e escolha a versão.')).toBeInTheDocument();
    expect(await screen.findByText('Publique pontuacao e escolha a versão aqui.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir componente' }));
    expect(navigation.openEditor).toHaveBeenCalledWith(FUNCTION_ID);
  });
});
