// The version in the panel and the abort by `catalog_changed` (E10-32).
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  OPERATOR_PERMISSIONS,
  execution,
  json,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const GET = `GET /v1/executions/${ID}`;

type Execution = Schemas['Execution'];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(OPERATOR_PERMISSIONS);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function withId(partial: Partial<Execution> = {}): Execution {
  return execution({ id: ID, ...partial });
}

describe('Painel da execução: a versão', () => {
  it('o lote mostra "v2" em mono ao lado do status, no lugar da revisão do rascunho', async () => {
    api.respond(GET, json(withId({ status: 'completed', workflow_version: 2 })));
    renderScreen(<ExecutionPanel executionId={ID} />);

    const version = await screen.findByText('v2');
    expect(version).toHaveClass('fc-mono-13');
    expect(version.parentElement).toContainElement(screen.getAllByText('Entregue')[0]!);
    expect(screen.queryByText(/do rascunho/)).not.toBeInTheDocument();
  });

  it('o "v2" tem o tooltip "Versão 2"; o "rascunho", nenhum', async () => {
    api.respond(GET, json(withId({ status: 'completed', workflow_version: 2 })));
    const first = renderScreen(<ExecutionPanel executionId={ID} />);
    expect(await screen.findByText('v2')).toHaveAttribute('title', 'Versão 2');
    first.queryClient.clear();

    api.respond(GET, json(withId({ mode: 'simulation', workflow_version: null, status: 'completed' })));
    renderScreen(<ExecutionPanel executionId={ID} />);
    expect(await screen.findAllByText('rascunho')).not.toHaveLength(0);
    expect(screen.getAllByText('rascunho').every((element) => !element.hasAttribute('title'))).toBe(true);
  });

  it('a simulação do rascunho mostra "rascunho" e a revisão', async () => {
    api.respond(GET, json(withId({ mode: 'simulation', workflow_version: null, status: 'completed' })));
    renderScreen(<ExecutionPanel executionId={ID} />);

    expect(await screen.findByText('rascunho')).toHaveClass('fc-mono-13');
    expect(screen.getByText('Revisão 5 do rascunho')).toBeInTheDocument();
  });

  it('a simulação de uma versão mostra o número dela', async () => {
    api.respond(GET, json(withId({ mode: 'simulation', workflow_version: 1, status: 'completed' })));
    renderScreen(<ExecutionPanel executionId={ID} />);

    expect(await screen.findByText('v1')).toBeInTheDocument();
    expect(screen.queryByText('rascunho')).not.toBeInTheDocument();
  });
});

describe('Painel da execução: catalog_changed', () => {
  const MESSAGE =
    'A variável valor_compra do dataset Notas fiscais mudou desde a versão 2 (decimal(2) → decimal(4)). Publique uma versão nova.';

  function aborted() {
    return withId({
      status: 'aborted',
      workflow_version: 2,
      abort_reason: { code: 'catalog_changed', message: MESSAGE },
    });
  }

  it('mostra a mensagem da API, o que fazer e a ação "Abrir catálogo", que chama onOpenCatalog', async () => {
    api.respond(GET, json(aborted()));
    const onOpenCatalog = vi.fn();
    const { user } = renderScreen(<ExecutionPanel executionId={ID} onOpenCatalog={onOpenCatalog} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Execução abortada');
    expect(alert).toHaveTextContent('catalog_changed');
    expect(alert).toHaveTextContent(MESSAGE);
    expect(alert).toHaveTextContent('Publique uma versão nova do workflow, com o catálogo de hoje, e execute o lote de novo.');

    await user.click(screen.getByRole('button', { name: 'Abrir catálogo' }));
    expect(onOpenCatalog).toHaveBeenCalledTimes(1);
  });

  it('sem onOpenCatalog, a mensagem aparece e a ação não', async () => {
    api.respond(GET, json(aborted()));
    renderScreen(<ExecutionPanel executionId={ID} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(MESSAGE);
    expect(screen.queryByRole('button', { name: 'Abrir catálogo' })).not.toBeInTheDocument();
  });

  it('outro motivo de aborto não oferece "Abrir catálogo"', async () => {
    api.respond(
      GET,
      json(withId({ status: 'aborted', abort_reason: { code: 'internal_error', message: 'A execução parou por um erro interno. Nada foi entregue.' } })),
    );
    renderScreen(<ExecutionPanel executionId={ID} onOpenCatalog={vi.fn()} />);

    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Abrir catálogo' })).not.toBeInTheDocument();
  });
});
