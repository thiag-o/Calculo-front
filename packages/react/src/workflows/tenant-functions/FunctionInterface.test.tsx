import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FunctionInterface } from '.';
import { FUNCTION_ID, INTERFACE, json, pendingResponse, problem, renderScreen, simulateApi, type SimulatedApi } from './tenant-functions.test-support';

const ROUTE = `GET /v1/workflows/${FUNCTION_ID}/versions/1/interface`;
let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Interface da função', () => {
  it('mostra as 5 entradas com os tipos e "busca em fonte" na categoria, e as 2 saídas', async () => {
    api.respond(ROUTE, json(INTERFACE));
    renderScreen(<FunctionInterface workflowId={FUNCTION_ID} publishedVersion={1} />);

    await screen.findByText('categoria');
    const inputs = screen.getByRole('table', { name: 'Entradas do componente' });
    const rows = within(inputs).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(5);
    const categoria = within(rows[0]!);
    expect(categoria.getByText('categoria')).toBeInTheDocument();
    expect(categoria.getByText('text')).toBeInTheDocument();
    expect(categoria.getByText('busca em fonte')).toBeInTheDocument();
    expect(within(inputs).getAllByText('busca em fonte')).toHaveLength(1);
    expect(within(rows[1]!).getByText('integer')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('decimal(2)')).toBeInTheDocument();

    const outputs = screen.getByRole('table', { name: 'Saídas do componente' });
    const outputRows = within(outputs).getAllByRole('row').slice(1);
    expect(outputRows).toHaveLength(2);
    expect(within(outputRows[0]!).getByText('elegivel')).toBeInTheDocument();
    expect(within(outputRows[0]!).getByText('boolean')).toBeInTheDocument();
    expect(within(outputRows[1]!).getByText('decimal(2)')).toBeInTheDocument();
    expect(api.callsTo(ROUTE)).toHaveLength(1);
  });

  it('mostra a entrada em lista com os campos do item', async () => {
    api.respond(
      ROUTE,
      json({
        ...INTERFACE,
        inputs: [
          {
            name: 'itens',
            type: null,
            scale: null,
            cardinality: 'multiple',
            fields: [
              { name: 'sku', type: 'text', scale: null },
              { name: 'preco', type: 'decimal', scale: 2 },
            ],
            feeds_source: false,
          },
        ],
      }),
    );
    renderScreen(<FunctionInterface workflowId={FUNCTION_ID} publishedVersion={1} />);

    await screen.findByText('itens');
    const row = screen.getAllByRole('row')[1]!;
    expect(within(row).getByText('lista')).toBeInTheDocument();
    expect(within(row).getByText('sku: text, preco: decimal(2)')).toBeInTheDocument();
    expect(within(row).getByText('Sim')).toBeInTheDocument();
  });

  it('vazio: sem entradas nem saídas, diz que nenhuma foi declarada', async () => {
    api.respond(ROUTE, json({ ...INTERFACE, inputs: [], outputs: [] }));
    renderScreen(<FunctionInterface workflowId={FUNCTION_ID} publishedVersion={1} />);

    expect(await screen.findByText('Nenhuma entrada declarada')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma saída declarada')).toBeInTheDocument();
  });

  it('sem versão publicada, pede a primeira publicação e não consulta a API', () => {
    renderScreen(<FunctionInterface workflowId={FUNCTION_ID} publishedVersion={null} />);

    expect(screen.getByText('Publique a primeira versão para usar este componente.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(api.callsTo(ROUTE)).toHaveLength(0);
  });

  it('enquanto carrega, mostra o esqueleto das duas tabelas', async () => {
    const pending = pendingResponse(() => json(INTERFACE));
    api.respond(ROUTE, pending.promise);
    renderScreen(<FunctionInterface workflowId={FUNCTION_ID} publishedVersion={1} />);

    const inputs = await screen.findByRole('table', { name: 'Entradas do componente' });
    expect(inputs).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('table', { name: 'Saídas do componente' })).toHaveAttribute('aria-busy', 'true');
    pending.release();
    expect(await screen.findByText('categoria')).toBeInTheDocument();
  });

  it('no erro, mostra o texto da API e "Tentar de novo" lê de novo', async () => {
    api.respond(ROUTE, problem(500, 'internal_error'), json(INTERFACE));
    const { user } = renderScreen(<FunctionInterface workflowId={FUNCTION_ID} publishedVersion={1} />);

    expect(await screen.findByText('Não foi possível carregar a interface')).toBeInTheDocument();
    expect(screen.getByText('Texto do servidor para internal_error.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('categoria')).toBeInTheDocument();
  });

  it('sem permissão, explica e não oferece tentar de novo', async () => {
    api.respond(ROUTE, problem(403, 'no_permission'));
    renderScreen(<FunctionInterface workflowId={FUNCTION_ID} publishedVersion={1} />);

    expect(await screen.findByText(/Você não tem permissão para ver os workflows/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });
});
