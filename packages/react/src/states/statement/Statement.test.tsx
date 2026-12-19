import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUDGET_ID,
  CAP_ID,
  FIRST_EXECUTION_ID,
  adjustmentLine,
  budget,
  cap,
  firstExecutionStatement,
  page,
  problem,
  renderScreen,
  simulateApi,
  statementLine,
  type SimulatedApi,
} from '../api/states.test-support';
import { Statement } from '.';

const BUDGET_STATEMENT = `GET /v1/states/${BUDGET_ID}/statement`;
const CAP_STATEMENT = `GET /v1/states/${CAP_ID}/statement`;

/** The text of every status region on screen (the empty state and loading are some too). */
const statusTexts = () => screen.getAllByRole('status').map((region) => region.textContent);

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const table = () => within(screen.getByRole('region', { name: 'Tabela do extrato' })).getByRole('table');
const rows = () => within(table()).getAllByRole('row').slice(1);
/** The row of a version: the first cell has the version number. */
const versionRow = (version: number) => rows().find((row) => within(row).getAllByRole('cell')[0]!.textContent === String(version))!;
/**
 * The wait of the table with its 49 rows: the answer, the render of 49 x 8 cells and the query of each row by role (the slow one
 * of Testing Library) all happen inside one poll, and under a saturated machine (D12: 0,7 to 1,7 s alone, 4,9 s with the CPUs
 * full) that passes the 1 s of `waitFor`. Only this call waits longer, as the `SLOW` of `catalog/Catalog.test.tsx`; the
 * general limit stays. Not reproduced in isolation (3 rounds with 12 and 4 with 36 busy loops passed).
 */
const TABLE_WAIT = { timeout: 4000 };
const queriesTo = (route: string) => api.callsTo(route).map((request) => new URL(request.url).searchParams);

describe('extrato do orçamento', () => {
  it('a primeira execução: 49 linhas, da v49 à v1, com a v27 "(10, 2) · 29,95 → 0,00" e a v1 "Valor inicial"', async () => {
    api.respond(BUDGET_STATEMENT, page(firstExecutionStatement()));
    renderScreen(<Statement state={budget()} onOpenExecution={() => {}} />);

    await waitFor(() => expect(rows()).toHaveLength(49), TABLE_WAIT);
    const headers = within(table()).getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Versão', 'Origem', 'Registro', 'Antes', 'Depois', 'Quando', 'Quem', 'Motivo']);
    // Newest first.
    expect(within(rows()[0]!).getAllByRole('cell')[0]).toHaveTextContent('49');
    expect(within(rows()[48]!).getAllByRole('cell')[0]).toHaveTextContent('1');

    const v27 = within(versionRow(27)).getAllByRole('cell').map((cell) => cell.textContent);
    expect(v27.slice(0, 5)).toEqual(['27', 'Execução 6a7b8c', '(10, 2)', '29,95', '0,00']);
    expect(v27[6]).toBe('Ana Souza');
    expect(v27[7]).toBe('—');

    const v1 = within(versionRow(1)).getAllByRole('cell').map((cell) => cell.textContent);
    expect(v1.slice(0, 5)).toEqual(['1', 'Valor inicial', '—', '—', '1.000,00']);
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('a origem "Execução 6a7b8c" abre a execução', async () => {
    api.respond(BUDGET_STATEMENT, page([statementLine(27)]));
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(<Statement state={budget()} onOpenExecution={onOpenExecution} />);

    await user.click(await screen.findByRole('button', { name: 'Execução 6a7b8c' }));
    expect(onOpenExecution).toHaveBeenCalledWith(FIRST_EXECUTION_ID);
  });

  it('sem onOpenExecution, a origem é texto', async () => {
    api.respond(BUDGET_STATEMENT, page([statementLine(27)]));
    renderScreen(<Statement state={budget()} />);

    expect(await screen.findByText('Execução 6a7b8c')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Execução 6a7b8c' })).not.toBeInTheDocument();
  });

  it('o filtro Ajustes pede só os ajustes: no exemplo do ajuste, só a v50, com o motivo', async () => {
    api.respond(BUDGET_STATEMENT, (request) =>
      new URL(request.url).searchParams.getAll('origin').join() === 'adjustment'
        ? page([adjustmentLine()])
        : page([adjustmentLine(), ...firstExecutionStatement()]),
    );
    const { user } = renderScreen(<Statement state={budget()} />);

    await waitFor(() => expect(rows()).toHaveLength(50));
    expect(screen.getByRole('radio', { name: 'Tudo' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Ajustes' }));

    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.getByRole('radio', { name: 'Ajustes' })).toBeChecked();
    const v50 = within(rows()[0]!).getAllByRole('cell').map((cell) => cell.textContent);
    expect(v50).toEqual(['50', 'Ajuste', '—', '0,00', '500,00', expect.stringMatching(/^27\/11 às \d{2}:\d{2}$/), 'Ana Souza', 'Aporte extra aprovado pela diretoria']);
    expect(queriesTo(BUDGET_STATEMENT).at(-1)!.getAll('origin')).toEqual(['adjustment']);
  });

  it('o filtro Execuções pede as linhas das execuções (o valor inicial e os registros)', async () => {
    api.respond(BUDGET_STATEMENT, page(firstExecutionStatement()));
    const { user } = renderScreen(<Statement state={budget()} />);

    await waitFor(() => expect(rows()).toHaveLength(49));
    await user.click(screen.getByRole('radio', { name: 'Execuções' }));
    await waitFor(() => expect(queriesTo(BUDGET_STATEMENT).at(-1)!.getAll('origin')).toEqual(['initial', 'record']));
  });

  it('o ajuste pela cascata aparece como "Ajuste pela cascata"', async () => {
    api.respond(BUDGET_STATEMENT, page([adjustmentLine({ version: 99, origin: { ...adjustmentLine().origin, cascade_simulation_id: '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b01' } })]));
    renderScreen(<Statement state={budget()} />);

    expect(await screen.findByText('Ajuste pela cascata')).toBeInTheDocument();
  });

  it('"Carregar mais" pede a página seguinte pelo cursor', async () => {
    const lines = firstExecutionStatement();
    api.respond(BUDGET_STATEMENT, page(lines.slice(22, 25), 'eyJ2IjoyNX0'), page(lines.slice(25, 28)));
    const { user } = renderScreen(<Statement state={budget()} />);

    await waitFor(() => expect(rows()).toHaveLength(3));
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));

    await waitFor(() => expect(rows()).toHaveLength(6));
    expect(queriesTo(BUDGET_STATEMENT)[1]!.get('cursor')).toBe('eyJ2IjoyNX0');
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('o cursor que venceu pede para recarregar o extrato desde o começo', async () => {
    api.respond(BUDGET_STATEMENT, page([statementLine(27)], 'eyJ2IjoyNX0'), problem(422, 'invalid_cursor'), page([statementLine(27)]));
    const { user } = renderScreen(<Statement state={budget()} />);

    await user.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Não foi possível carregar mais linhas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Recarregar extrato' }));
    await waitFor(() => expect(screen.queryByText('Não foi possível carregar mais linhas')).not.toBeInTheDocument());
    expect(queriesTo(BUDGET_STATEMENT).at(-1)!.get('cursor')).toBeNull();
  });

  it('vazio: "Nenhuma linha no extrato", com quando ele começa', async () => {
    api.respond(BUDGET_STATEMENT, page([]));
    renderScreen(<Statement state={budget({ current: null })} />);

    expect(await screen.findByText('Nenhuma linha no extrato')).toBeInTheDocument();
    expect(screen.getByText('O extrato começa na primeira execução que aplicar o estado.')).toBeInTheDocument();
  });

  it('vazio com filtro: "Ver tudo" volta a todas as linhas', async () => {
    api.respond(BUDGET_STATEMENT, (request) =>
      new URL(request.url).searchParams.has('origin') ? page([]) : page([statementLine(27)]),
    );
    const { user } = renderScreen(<Statement state={budget()} />);

    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(screen.getByRole('radio', { name: 'Ajustes' }));
    expect(await screen.findByText('Nenhuma linha no extrato com esse filtro')).toBeInTheDocument();
    expect(statusTexts()).toContain('Nenhuma linha');
    await user.click(screen.getByRole('button', { name: 'Ver tudo' }));
    // The button goes away with the filter: the focus goes to the first filter, not to the page.
    expect(screen.getByRole('radio', { name: 'Tudo' })).toHaveFocus();
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.getByRole('radio', { name: 'Tudo' })).toBeChecked();
    expect(statusTexts()).toContain('1 linha');
  });

  it('as colunas têm largura própria, e a última (Motivo) leva o que sobra: a tabela não muda com o conteúdo', async () => {
    api.respond(BUDGET_STATEMENT, page([statementLine(27)]));
    renderScreen(<Statement state={budget()} />);

    await waitFor(() => expect(rows()).toHaveLength(1));
    const widths = within(table()).getAllByRole('columnheader').map((header) => [header.textContent, header.style.width]);
    expect(widths).toEqual([
      ['Versão', '88px'],
      ['Origem', '160px'],
      ['Registro', '152px'],
      ['Antes', '120px'],
      ['Depois', '120px'],
      ['Quando', '136px'],
      ['Quem', '232px'],
      ['Motivo', ''],
    ]);
  });

  it('o filtro pela chave com só uma parte preenchida diz que falta o resto, em vez de ser ignorado', async () => {
    const twoParts = cap({
      key: [
        { name: 'cliente_id', type: 'integer', scale: null },
        { name: 'produto', type: 'text', scale: null },
      ],
    });
    api.respond(CAP_STATEMENT, page([]));
    const { user } = renderScreen(<Statement state={twoParts} />);
    const group = await screen.findByRole('group', { name: 'Filtrar o extrato pela chave' });

    expect(within(group).queryByText('Preencha todas as partes da chave para filtrar.')).not.toBeInTheDocument();
    await user.type(within(group).getByRole('searchbox', { name: 'cliente_id' }), '1');
    expect(within(group).getByText('Preencha todas as partes da chave para filtrar.')).toBeInTheDocument();
    expect(group).toHaveAccessibleDescription('Preencha todas as partes da chave para filtrar.');

    await user.type(within(group).getByRole('searchbox', { name: 'produto' }), 'P05');
    expect(within(group).queryByText('Preencha todas as partes da chave para filtrar.')).not.toBeInTheDocument();
  });

  it('carregando e erro, com "Tentar de novo"', async () => {
    let answer: (response: Response) => void = () => {};
    api.respond(BUDGET_STATEMENT, new Promise<Response>((resolve) => (answer = resolve)), page([statementLine(27)]));
    const { user } = renderScreen(<Statement state={budget()} />);

    expect(table()).toHaveAttribute('aria-busy', 'true');
    answer(problem(500, 'unexpected_response'));
    expect(await screen.findByText('Não foi possível carregar o extrato')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
  });
});

describe('extrato do teto por cliente', () => {
  function capLine(version: number, cliente: string) {
    return statementLine(version, { state_id: CAP_ID, key: { cliente_id: cliente } });
  }

  it('mostra a coluna Chave e filtra pela chave, com o JSON da chave', async () => {
    api.respond(CAP_STATEMENT, (request) =>
      new URL(request.url).searchParams.get('key') === '{"cliente_id":"1"}' ? page([capLine(10, '1')]) : page([capLine(7, '2'), capLine(10, '1')]),
    );
    const { user } = renderScreen(<Statement state={cap()} />);

    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(within(table()).getAllByRole('columnheader').map((header) => header.textContent)).toContain('Chave');
    expect(within(rows()[0]!).getAllByRole('cell')[1]).toHaveTextContent('2');

    await user.type(within(screen.getByRole('group', { name: 'Filtrar o extrato pela chave' })).getByRole('searchbox', { name: 'cliente_id' }), '1{Enter}');
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(queriesTo(CAP_STATEMENT).at(-1)!.get('key')).toBe('{"cliente_id":"1"}');
    expect(within(rows()[0]!).getAllByRole('cell')[1]).toHaveTextContent('1');
  });
});

describe('extrato pelo teclado', () => {
  it('Tab entra no filtro, as setas trocam a origem, e o Tab segue para a tabela e as origens', async () => {
    api.respond(BUDGET_STATEMENT, page([statementLine(27), statementLine(26)]));
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(<Statement state={budget()} onOpenExecution={onOpenExecution} />);

    await waitFor(() => expect(rows()).toHaveLength(2));
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Tudo' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Execuções' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Execuções' })).toBeChecked();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('radio', { name: 'Tudo' })).toBeChecked();

    await user.tab();
    // The table region takes the focus: the arrows scroll it sideways.
    expect(screen.getByRole('region', { name: 'Tabela do extrato' })).toHaveFocus();
    await user.tab();
    const links = screen.getAllByRole('button', { name: 'Execução 6a7b8c' });
    expect(links[0]).toHaveFocus();
    await user.tab();
    expect(links[1]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onOpenExecution).toHaveBeenCalledWith(FIRST_EXECUTION_ID);
  });
});

describe('extrato com valores e chaves longos', () => {
  it('as células mono quebram dentro da própria coluna, com o valor e a chave inteiros', async () => {
    const longKey = '9'.repeat(48);
    api.respond(
      CAP_STATEMENT,
      page([statementLine(2, { state_id: CAP_ID, key: { cliente_id: longKey }, before: '1000000.00', after: '1000000000000.00' })]),
    );
    renderScreen(<Statement state={cap()} />);

    await waitFor(() => expect(rows()).toHaveLength(1));
    const cells = within(rows()[0]!).getAllByRole('cell');
    // Chave and Registro keep the whole text and may break (overflow-wrap in the CSS); the numbers stay whole (nowrap).
    expect(cells[1]).toHaveTextContent(longKey);
    expect(cells[1]!.querySelector('.fc-statement-mono')).not.toBeNull();
    expect(cells[4]!.querySelector('.fc-statement-number')).toHaveTextContent('1.000.000,00');
    expect(cells[5]!.querySelector('.fc-statement-number')).toHaveTextContent('1.000.000.000.000,00');
    expect(cells[3]!.querySelector('.fc-statement-mono')).not.toBeNull();
  });
});
