import '@testing-library/jest-dom/vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiProvider, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { API, DRAFT, RUN_OK, testQueryClient } from './unit-run.test-support';
import { UnitRunResult } from './UnitRunResult';

afterEach(cleanup);

type Node = Schemas['UnitRunTrace']['nodes'][number];
type Values = Record<string, Schemas['Value']>;
type Truncated = Record<string, number>;

const COMPONENT = { workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d22', workflow_name: 'Bônus', version: 1 };

function group(id: string, inputs: Values, truncated: Truncated = {}, nodes: Schemas['TraceGroupNode']['nodes'] = [], outputs: Values = {}): Schemas['TraceGroupNode'] {
  return { type: 'group', node_id: id, status: 'ok', inputs, inputs_truncated: truncated, outputs, nodes };
}

function component(id: string, inputs: Values, truncated: Truncated): Schemas['TraceComponentNode'] {
  return { type: 'component', node_id: id, status: 'ok', component: COMPONENT, inputs, inputs_truncated: truncated, outputs: {}, nodes: [] };
}

function renderNodes(...nodes: Node[]) {
  return render(
    <FluxoRoot>
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={testQueryClient()}>
          <UnitRunResult run={{ ...RUN_OK, nodes }} definition={DRAFT.definition} />
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
}

/** A declared list of objects, as the API sends it. */
const objects = (count: number) => Array.from({ length: count }, (_, index) => ({ pontos: `${index + 1}.00` }));
/** A list field: the JSON text of its values. */
const jsonText = (count: number) => JSON.stringify(Array.from({ length: count }, (_, index) => `${index + 1}.00`));

/** The value (`dd`) of the name in the list `label`. */
function valueOf(label: string, name: string): HTMLElement {
  const term = within(screen.getByLabelText(label)).getByText(name);
  return term.nextElementSibling as HTMLElement;
}

describe('Resultado do Calcular: lista cortada no Input', () => {
  it.each([
    ['grupo', () => group('grp', { itens: objects(100) }, { itens: 1250 }), 'Input de grp'],
    ['instância de componente', () => component('inst', { itens: objects(100) }, { itens: 1250 }), 'Entradas de inst'],
  ])('%s: a lista declarada ganha a nota junto com o valor', (_, node, label) => {
    renderNodes(node());

    const value = valueOf(label, 'itens');
    expect(value).toHaveTextContent('lista com 100 itens');
    expect(within(value).getByText('Mostrando 100 de 1.250 itens.')).toBeInTheDocument();
  });

  it.each([
    ['grupo', () => group('grp', { 'pontos_item[]': jsonText(100) }, { 'pontos_item[]': 1250 }), 'Input de grp'],
    ['instância de componente', () => component('inst', { 'pontos_item[]': jsonText(100) }, { 'pontos_item[]': 1250 }), 'Entradas de inst'],
  ])('%s: o campo [] conta os valores do texto JSON', (_, node, label) => {
    renderNodes(node());

    expect(within(valueOf(label, 'pontos_item[]')).getByText('Mostrando 100 de 1.250 itens.')).toBeInTheDocument();
  });

  it('dois nomes cortados no mesmo bloco têm cada um a sua nota; o que não foi cortado não tem', () => {
    renderNodes(group('grp', { itens: objects(100), 'pontos_item[]': jsonText(100), categoria: 'A' }, { itens: 1250, 'pontos_item[]': 300 }));

    expect(within(valueOf('Input de grp', 'itens')).getByText('Mostrando 100 de 1.250 itens.')).toBeInTheDocument();
    expect(within(valueOf('Input de grp', 'pontos_item[]')).getByText('Mostrando 100 de 300 itens.')).toBeInTheDocument();
    expect(valueOf('Input de grp', 'categoria')).toHaveTextContent(/^A$/);
  });

  it('um dentro do outro: cada bloco mostra o seu total', () => {
    renderNodes(group('fora', { itens: objects(100) }, { itens: 1250 }, [group('dentro', { itens: objects(100) }, { itens: 101 }), component('inst', { itens: objects(100) }, { itens: 200 })]));

    expect(valueOf('Input de fora', 'itens')).toHaveTextContent('Mostrando 100 de 1.250 itens.');
    expect(valueOf('Input de dentro', 'itens')).toHaveTextContent('Mostrando 100 de 101 itens.');
    expect(valueOf('Entradas de inst', 'itens')).toHaveTextContent('Mostrando 100 de 200 itens.');
  });

  it('o texto que não abre diz só o total', () => {
    renderNodes(group('grp', { 'pontos_item[]': '["1.00",' }, { 'pontos_item[]': 1250 }));

    expect(within(valueOf('Input de grp', 'pontos_item[]')).getByText('Lista cortada. O total é de 1.250 itens.')).toBeInTheDocument();
  });

  it.each([0, 1, 100])('com %i itens e nada cortado, não há nota', (count) => {
    renderNodes(group('grp', { itens: objects(count), 'pontos_item[]': jsonText(count) }), component('inst', { itens: objects(count) }, {}));

    expect(screen.queryByText(/Mostrando|Lista cortada/)).not.toBeInTheDocument();
  });

  it('o Output não ganha nota, mesmo com o mesmo nome cortado no Input', () => {
    renderNodes(group('grp', { itens: objects(100) }, { itens: 1250 }, [], { itens: objects(100) }));

    expect(screen.getAllByText('Mostrando 100 de 1.250 itens.')).toHaveLength(1);
    expect(valueOf('Output de grp', 'itens')).toHaveTextContent(/^lista com 100 itens$/);
  });
});
