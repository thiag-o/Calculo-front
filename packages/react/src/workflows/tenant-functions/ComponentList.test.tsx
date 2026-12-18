import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentList } from '.';
import { COMPONENTS, json, pendingResponse, problem, renderScreen, simulateApi, type SimulatedApi } from './tenant-functions.test-support';

const ROUTE = 'GET /v1/components';
let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Lista de componentes', () => {
  it('mostra o nome, o objetivo, a versão e "5 entradas · 2 saídas", e escolher devolve o componente', async () => {
    api.respond(ROUTE, json(COMPONENTS));
    const onSelect = vi.fn();
    const { user } = renderScreen(<ComponentList onSelect={onSelect} />);

    const item = await screen.findByRole('button', { name: /Pontuação da campanha/ });
    expect(item).toHaveTextContent('v2');
    expect(item).toHaveTextContent('Pontos de um item da nota');
    expect(item).toHaveTextContent('5 entradas · 2 saídas');
    await user.click(item);
    expect(onSelect).toHaveBeenCalledWith(COMPONENTS.items[0]);
  });

  it('chega ao item pelo teclado: Tab e Enter', async () => {
    api.respond(ROUTE, json(COMPONENTS));
    const onSelect = vi.fn();
    const { user } = renderScreen(<ComponentList onSelect={onSelect} />);

    await screen.findByRole('button', { name: /Pontuação da campanha/ });
    await user.tab();
    expect(screen.getByRole('button', { name: /Pontuação da campanha/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('envia a busca em ?name, sem espaços nas pontas', async () => {
    api.respond(ROUTE, json(COMPONENTS));
    renderScreen(<ComponentList name="  pontuacao " onSelect={vi.fn()} />);

    await screen.findByRole('button', { name: /Pontuação da campanha/ });
    expect(new URL(api.callsTo(ROUTE)[0]!.url).searchParams.get('name')).toBe('pontuacao');
  });

  it('vazio sem busca e vazio com busca dizem coisas diferentes', async () => {
    api.respond(ROUTE, json({ items: [], next_cursor: null }));
    const first = renderScreen(<ComponentList onSelect={vi.fn()} />);
    expect(await screen.findByText('Nenhum componente publicado ainda')).toBeInTheDocument();
    first.queryClient.clear();
    cleanup();

    renderScreen(<ComponentList name="xyz" onSelect={vi.fn()} />);
    expect(await screen.findByText('Nenhum componente com “xyz”')).toBeInTheDocument();
  });

  it('carregando: avisa o leitor de tela', async () => {
    const pending = pendingResponse(() => json(COMPONENTS));
    api.respond(ROUTE, pending.promise);
    renderScreen(<ComponentList onSelect={vi.fn()} />);

    expect(await screen.findByRole('status', { name: 'Carregando os componentes' })).toBeInTheDocument();
    pending.release();
    expect(await screen.findByRole('button', { name: /Pontuação da campanha/ })).toBeInTheDocument();
  });

  it('erro: mostra o texto da API e "Tentar de novo" lê de novo', async () => {
    api.respond(ROUTE, problem(500, 'internal_error'), json(COMPONENTS));
    const { user } = renderScreen(<ComponentList onSelect={vi.fn()} />);

    expect(await screen.findByText('Não foi possível carregar os componentes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('button', { name: /Pontuação da campanha/ })).toBeInTheDocument();
  });

  it('com outra página, "Mostrar mais" traz o resto', async () => {
    const second = { ...COMPONENTS.items[0]!, workflow_id: 'aaaaaaaa-2f3a-4b5c-9d6e-7f8a9b0c1d21', name: 'Bônus de metas' };
    api.respond(
      ROUTE,
      (request) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        return cursor ? json({ items: [second], next_cursor: null }) : json({ ...COMPONENTS, next_cursor: 'p2' });
      },
    );
    const { user } = renderScreen(<ComponentList onSelect={vi.fn()} />);

    await user.click(await screen.findByRole('button', { name: 'Mostrar mais' }));
    expect(await screen.findByRole('button', { name: /Bônus de metas/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pontuação da campanha/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mostrar mais' })).not.toBeInTheDocument();
  });
});
