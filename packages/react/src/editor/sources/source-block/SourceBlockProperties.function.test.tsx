import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exampleDraft, renderPanel, simulateApi as simulateEditorApi } from '../../properties/properties.test-support';
import { SourceModeChoice } from './NewSourceFields';
import { renderSource, scoped, simulateApi, sourceDraft } from './source-block.test-support';

vi.mock('../../../formula', () => ({ FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SLOW = { timeout: 4000 };

describe('modos do bloco Fonte num workflow função', () => {
  it('na criação, o seletor de modo oferece Linear e Múltiplo, sem Filtro', () => {
    simulateEditorApi();
    const draft = exampleDraft();
    draft.definition.kind = 'function';
    renderPanel({ draft, extra: <SourceModeChoice value="linear" onChange={vi.fn()} /> });

    const group = screen.getByRole('radiogroup', { name: 'Modo' });
    expect(within(group).getByRole('radio', { name: 'Linear' })).toBeInTheDocument();
    expect(within(group).getByRole('radio', { name: 'Múltiplo' })).toBeInTheDocument();
    expect(within(group).queryByRole('radio', { name: 'Filtro' })).not.toBeInTheDocument();
  });

  it('na criação de um workflow de lote, o Filtro continua lá', () => {
    simulateEditorApi();
    renderPanel({ extra: <SourceModeChoice value="linear" onChange={vi.fn()} /> });

    const group = screen.getByRole('radiogroup', { name: 'Modo' });
    expect(within(group).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Linear', 'Múltiplo', 'Filtro']);
  });

  it('nas propriedades de um bloco Linear da função, o Modo não tem Filtro', async () => {
    simulateApi();
    const draft = sourceDraft();
    draft.definition.kind = 'function';
    renderSource({ draft });

    const group = await screen.findByRole('radiogroup', { name: scoped('Modo') }, SLOW);
    expect(within(group).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Linear', 'Múltiplo']);
  });

  it('um bloco que já está no Filtro (problema filter_in_function) mantém a opção, para poder trocar', async () => {
    simulateApi();
    const draft = sourceDraft();
    draft.definition.kind = 'function';
    renderSource({ draft, id: 'campanha' });

    const group = await screen.findByRole('radiogroup', { name: scoped('Modo') }, SLOW);
    expect(within(group).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Linear', 'Múltiplo', 'Filtro']);
    expect(within(group).getByRole('radio', { name: 'Filtro' })).toBeChecked();
  });

  it('nas propriedades de um bloco de um workflow de lote, os três modos', async () => {
    simulateApi();
    renderSource();

    const group = await screen.findByRole('radiogroup', { name: scoped('Modo') }, SLOW);
    expect(within(group).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Linear', 'Múltiplo', 'Filtro']);
  });
});

