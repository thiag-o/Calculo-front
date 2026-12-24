import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import { currentDefinition, problem, renderPanel } from '../../properties/properties.test-support';
import { analysisResponse } from '../../draft/analysis.test-support';
import { SAVE_DELAY_MS, type WorkflowDefinition } from '../../draft';
import { CAMPAIGN_ID, INTERFACE, addButton, declared, draftWith, item, origin, version } from '../dependencies.test-support';

// Only the Monaco editor is replaced: the parameters of a dependency use the rest of the vertical.
vi.mock('../../../formula', async (original) => ({ ...(await original<typeof import('../../../formula')>()), FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const MISSING = 'Preencha o parâmetro periodo de Campanha de referência — origem. Ele é obrigatório.';
const UNKNOWN = 'Campanha de referência v1 não tem o parâmetro antigo.';

type Target = Schemas['ResultParameter'];
type Own = Schemas['WorkflowParameter'];

const target = (name: string, type: Target['type'], required = true, changes: Partial<Target> = {}): Target => ({
  name,
  type,
  required,
  has_default: !required,
  scale: null,
  list: false,
  ...changes,
});
const own = (name: string, type: Own['type'], changes: Partial<Own> = {}) =>
  ({ name, type, scale: null, list: false, required: true, default: null, allowed_values: null, ...changes }) as unknown as Own;

const PERIOD = own('periodo', 'period');

/** The analysis: the campaign's `periodo` without a value is missing, and a stored `antigo` is unknown. */
function analysis(definition: WorkflowDefinition): Schemas['Analysis'] {
  const problems: Schemas['WorkflowProblem'][] = [];
  definition.dependencies?.forEach((dependency, n) => {
    if (!dependency.parameters.some((value) => value.name === 'periodo')) {
      problems.push(problem('dependency_parameter_missing', MISSING, `dependencies[${n}].parameters`));
    }
    dependency.parameters.forEach((value, m) => {
      if (value.name === 'antigo') problems.push(problem('dependency_parameter_unknown', UNKNOWN, `dependencies[${n}].parameters[${m}].value`));
    });
  });
  return analysisResponse({ problems });
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
}

/**
 * The API: the result of each version of the campaign has the parameters given for it. The read of the result fails while
 * `state.fail` is set, and waits for `state.hold`.
 */
function simulate(byVersion: Record<number, Target[]>) {
  const saved: WorkflowDefinition[] = [];
  const state: { fail: boolean; hold?: Promise<void> } = { fail: false };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const { pathname } = new URL(request.url);
      if (request.method !== 'GET') {
        const body = JSON.parse(await request.clone().text()) as { definition: WorkflowDefinition };
        if (pathname.endsWith('/draft/analysis')) return json(analysis(body.definition));
        saved.push(body.definition);
        return json({ ...draftWith([]), revision: 4, definition: body.definition, ...analysis(body.definition) });
      }
      if (pathname === '/v1/workflows') return json({ items: [origin({ name: 'Campanha de referência — origem' })], next_cursor: null });
      const match = /versions\/(\d+)\/result-interface$/.exec(pathname);
      if (match) {
        await state.hold;
        if (state.fail) return new Response(JSON.stringify({ code: 'internal_error', detail: 'Fora do ar.' }), { status: 500 });
        return json({ ...INTERFACE, parameters: byVersion[Number(match[1])] ?? [] });
      }
      return json({ items: [version(2, 'published'), version(1, 'published')], next_cursor: null });
    }),
  );
  return { saved, state };
}

function draft(parameters: Own[], values: Schemas['DependencyParameter'][] | null = [], readOnlyProblems = false) {
  const result = draftWith(values === null ? [] : [declared('campanha', { parameters: values })]);
  result.definition = { ...result.definition, parameters };
  if (readOnlyProblems) result.problems = analysis(result.definition as WorkflowDefinition).problems;
  return result;
}

const values = () => currentDefinition().dependencies[0]!.parameters;
const row = async (name: string) => within(item('campanha')).findByRole('group', { name: `Parâmetro ${name}` });
const field = async (name: string) => within(await row(name)).getByLabelText(`Valor (${name}, campanha)`);

async function add(user: ReturnType<typeof renderPanel>['user']) {
  await user.click(addButton());
  await user.click(await within(screen.getByRole('dialog')).findByRole('button', { name: /Campanha de referência — origem/ }));
}

describe('Parâmetros da origem: ao adicionar', () => {
  it('liga periodo ao @periodo, num desfazer só', async () => {
    simulate({ 1: [target('periodo', 'period')] });
    const { user } = renderPanel({ draft: draft([PERIOD], null) });

    await add(user);

    await waitFor(() => expect(values()).toEqual([{ name: 'periodo', value: '@periodo' }]));
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(currentDefinition().dependencies).toEqual([]);
  });

  it('a leitura que falha é refeita por Tentar de novo, com a ligação', async () => {
    const { state } = simulate({ 1: [target('periodo', 'period')] });
    state.fail = true;
    const { user } = renderPanel({ draft: draft([PERIOD], null) });

    await add(user);
    const retry = await within(item('campanha')).findByRole('button', { name: 'Tentar de novo' });
    expect(values()).toEqual([]);
    state.fail = false;
    await user.click(retry);

    await waitFor(() => expect(values()).toEqual([{ name: 'periodo', value: '@periodo' }]));
  });

  it('quem já saiu do editor não tem nada gravado pela ligação', async () => {
    const { saved, state } = simulate({ 1: [target('periodo', 'period')] });
    let release = () => {};
    state.hold = new Promise<void>((resolve) => (release = resolve));
    const { user, unmount } = renderPanel({ draft: draft([PERIOD], null) });

    await add(user);
    unmount();
    await waitFor(() => expect(saved).toHaveLength(1));
    release();
    await new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS + 500));

    expect(saved).toHaveLength(1);
    expect(saved[0]!.dependencies?.[0]?.parameters).toEqual([]);
  });

  it('com um @periodo de texto, não liga', async () => {
    simulate({ 1: [target('periodo', 'period')] });
    const { user } = renderPanel({ draft: draft([own('periodo', 'text')], null) });

    await add(user);

    expect(await row('periodo')).toBeVisible();
    expect(values()).toEqual([]);
  });
});

describe('Parâmetros da origem: casas e lista', () => {
  const RATE = own('taxa', 'decimal', { scale: 3 });
  const TARGET_RATE = target('taxa', 'decimal', true, { scale: 2 });

  it('um decimal com mais casas que a origem fica fora da lista e da ligação', async () => {
    simulate({ 1: [TARGET_RATE] });
    const { user } = renderPanel({ draft: draft([RATE, own('meta', 'decimal', { scale: 2 })], null) });

    await add(user);
    await row('taxa');
    expect(values()).toEqual([]);
    await user.type(await field('taxa'), '@');

    const list = screen.getByRole('listbox', { name: 'Sugestões de parâmetros (taxa, campanha)' });
    expect(within(list).getAllByRole('option').map((option) => option.textContent)).toEqual(['@metadecimal(2)']);
  });

  it('um decimal digitado com casas a mais não é salvo', async () => {
    simulate({ 1: [TARGET_RATE] });
    const { user } = renderPanel({ draft: draft([]) });

    await user.type(await field('taxa'), '1,234');

    expect(values()).toEqual([{ name: 'taxa', value: '1.23' }]);
    expect(within(await row('taxa')).getByText(/a mudança não é salva/)).toBeVisible();
  });

  it('um parâmetro de lista é uma escolha, só entre as listas', async () => {
    simulate({ 1: [target('lojas', 'text', true, { list: true })] });
    const { user } = renderPanel({ draft: draft([own('lojas', 'text', { list: true }), own('nome', 'text')]) });

    expect(within(await row('lojas')).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(within(await row('lojas')).getByRole('combobox'));

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Sem valor', '@lojas']);
  });

  it('uma lista não serve a um parâmetro que não é lista', async () => {
    simulate({ 1: [target('nome', 'text')] });
    const { user } = renderPanel({ draft: draft([own('nome', 'text', { list: true })], null) });

    await add(user);
    await row('nome');
    expect(values()).toEqual([]);
    await user.type(await field('nome'), '@');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('Parâmetros da origem: ligação só ao adicionar e ao trocar de versão', () => {
  it('abrir uma dependência com o parâmetro vazio não liga o @parâmetro de mesmo nome', async () => {
    simulate({ 1: [target('periodo', 'period')] });
    renderPanel({ draft: draft([PERIOD]) });

    expect(await row('periodo')).toBeVisible();

    expect(values()).toEqual([]);
  });
});

describe('Parâmetros da origem: as linhas', () => {
  it('mostra o nome, o tipo, se é obrigatório e, no opcional vazio, o padrão', async () => {
    simulate({ 1: [target('periodo', 'period'), target('meta', 'integer', false)] });
    renderPanel({ draft: draft([PERIOD]) });

    expect(await row('periodo')).toHaveTextContent('período · obrigatório');
    expect(await row('meta')).toHaveTextContent('inteiro · opcional');
    expect(await row('meta')).toHaveTextContent('Usa o padrão de Campanha de referência.');
    expect(await row('periodo')).not.toHaveTextContent('Usa o padrão');
  });

  it('o opcional sem padrão na origem diz que fica vazio', async () => {
    simulate({ 1: [target('meta', 'integer', false, { has_default: false })] });
    renderPanel({ draft: draft([]) });

    expect(await row('meta')).toHaveTextContent('Sem padrão em Campanha de referência: fica vazio.');
    expect(await row('meta')).not.toHaveTextContent('Usa o padrão');
  });

  it('limpar o periodo mostra o texto da API', async () => {
    simulate({ 1: [target('periodo', 'period')] });
    const { user } = renderPanel({ draft: draft([PERIOD], [{ name: 'periodo', value: '@periodo' }]) });

    await user.click(within(await row('periodo')).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'Sem valor' }));

    expect(values()).toEqual([]);
    expect(await within(item('campanha')).findByText(MISSING)).toBeVisible();
  });

  it('um período só oferece @parâmetros de período, sem campo de texto', async () => {
    simulate({ 1: [target('periodo', 'period')] });
    const { user } = renderPanel({ draft: draft([PERIOD, own('dia', 'date')]) });

    expect(within(await row('periodo')).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(within(await row('periodo')).getByRole('combobox'));

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Sem valor', '@periodo']);
  });

  it('um parâmetro que a versão não tem continua na lista, com o problema e Remover', async () => {
    simulate({ 1: [] });
    const { user } = renderPanel({ draft: draft([], [{ name: 'antigo', value: '"A"' }], true) });

    expect(await within(await row('antigo')).findByText(UNKNOWN)).toBeVisible();
    await user.click(within(await row('antigo')).getByRole('button', { name: 'Remover antigo (campanha)' }));

    expect(values()).toEqual([]);
  });

  it('sem workflows.edit, os campos ficam só para leitura', async () => {
    simulate({ 1: [target('meta', 'integer')] });
    renderPanel({ draft: draft([], [{ name: 'antigo', value: '1' }]), readOnly: true });

    expect(await field('meta')).toBeDisabled();
    expect(within(await row('antigo')).getByRole('button', { name: /^Remover antigo/ })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Parâmetros da origem: valores digitados', () => {
  it('cada tipo vai na forma da C1', async () => {
    const { saved } = simulate({
      1: [
        target('nome', 'text'),
        target('quantidade', 'integer'),
        target('taxa', 'decimal'),
        target('dia', 'date'),
        target('momento', 'datetime'),
        target('ativo', 'boolean'),
      ],
    });
    const { user } = renderPanel({ draft: draft([]) });

    await user.type(await field('nome'), 'A');
    await user.type(await field('quantidade'), '10');
    await user.type(await field('taxa'), '1.500,50');
    await user.type(await field('dia'), '2026-10-01');
    await user.type(await field('momento'), '2026-10-01T08:00:00-03:00');
    await user.click(within(await row('ativo')).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'Verdadeiro' }));

    const expected = [
      { name: 'nome', value: '"A"' },
      { name: 'quantidade', value: '10' },
      { name: 'taxa', value: '1500.50' },
      { name: 'dia', value: 'DATA(2026, 10, 1)' },
      { name: 'momento', value: '2026-10-01T08:00:00-03:00' },
      { name: 'ativo', value: 'verdadeiro' },
    ];
    expect(values()).toEqual(expected);
    await waitFor(() => expect(saved.at(-1)?.dependencies?.[0]?.parameters).toEqual(expected), { timeout: 4000 });
  });

  it('um número mal escrito fica só no campo, com o motivo', async () => {
    simulate({ 1: [target('quantidade', 'integer')] });
    const { user } = renderPanel({ draft: draft([]) });

    await user.type(await field('quantidade'), 'dez');

    expect(values()).toEqual([]);
    expect(within(await row('quantidade')).getByText(/a mudança não é salva/)).toBeVisible();
  });

  it('uma data aceita as partes do período por Usar parâmetro', async () => {
    simulate({ 1: [target('dia', 'date')] });
    const { user } = renderPanel({ draft: draft([PERIOD]) });

    await user.click(within(await row('dia')).getByRole('button', { name: 'Usar parâmetro (dia, campanha)' }));
    await user.click(await screen.findByRole('menuitem', { name: '@periodo.fim' }));

    expect(values()).toEqual([{ name: 'dia', value: '@periodo.fim' }]);
    expect(await field('dia')).toHaveValue('@periodo.fim');
  });
});

describe('Parâmetros da origem: trocar de versão', () => {
  it('mantém o preenchido e liga só o que não tem valor', async () => {
    simulate({
      1: [target('meta', 'integer')],
      2: [target('meta', 'integer'), target('periodo', 'period')],
    });
    const { user } = renderPanel({ draft: draft([PERIOD, own('meta', 'integer')], [{ name: 'meta', value: '7' }]) });
    await row('meta');

    await user.click(await within(item('campanha')).findByRole('combobox', { name: 'Versão (campanha)' }));
    await user.click(screen.getByRole('option', { name: /^v2/ }));

    await waitFor(() =>
      expect(values()).toEqual([
        { name: 'meta', value: '7' },
        { name: 'periodo', value: '@periodo' },
      ]),
    );
    expect(currentDefinition().dependencies[0]).toMatchObject({ version: 2, workflow_id: CAMPAIGN_ID });
  });
});

describe('Parâmetros da origem: teclado na lista de sugestões', () => {
  const setup = async () => {
    simulate({ 1: [target('taxa', 'decimal')] });
    const rendered = renderPanel({ draft: draft([own('quantidade', 'integer'), own('meta', 'decimal', { scale: 2 }), own('nome', 'text')]) });
    await rendered.user.type(await field('taxa'), '@');
    return rendered;
  };

  it('lista só os compatíveis; setas e Enter escolhem', async () => {
    const { user } = await setup();
    const list = screen.getByRole('listbox', { name: 'Sugestões de parâmetros (taxa, campanha)' });
    expect(within(list).getAllByRole('option').map((option) => option.textContent)).toEqual(['@quantidadeinteiro', '@metadecimal(2)']);

    await user.keyboard('{ArrowDown}{Enter}');

    expect(values()).toEqual([{ name: 'taxa', value: '@meta' }]);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(await field('taxa')).toHaveFocus();
  });

  it('Esc fecha a lista e mantém o foco no campo', async () => {
    const { user } = await setup();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(await field('taxa')).toHaveFocus();
  });
});
