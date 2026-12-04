import { describe, expect, it } from 'vitest';
import { submitReason } from './submitReason';

const clean = { problems: 0, failingTests: 0, openVersion: null, saveStatus: 'saved' as const };

describe('Enviar para revisão: o motivo do botão desabilitado', () => {
  it('sem nada a resolver, nenhum motivo', () => {
    expect(submitReason(clean)).toBeUndefined();
  });

  it('conta problemas e testes no singular e no plural', () => {
    expect(submitReason({ ...clean, problems: 1, failingTests: 1 })).toBe('Resolva 1 problema e 1 teste para enviar');
    expect(submitReason({ ...clean, problems: 2 })).toBe('Resolva 2 problemas para enviar');
    expect(submitReason({ ...clean, failingTests: 3 })).toBe('Resolva 3 testes para enviar');
  });

  it('nesta ordem: resolver, a versão aberta, o salvamento', () => {
    const open = { number: 2, status: 'in_review' };
    expect(submitReason({ problems: 1, failingTests: 0, openVersion: open, saveStatus: 'saving' })).toBe('Resolva 1 problema para enviar');
    expect(submitReason({ ...clean, openVersion: open, saveStatus: 'saving' })).toBe('A versão 2 ainda está em revisão.');
    expect(submitReason({ ...clean, saveStatus: 'saving' })).toBe('Salvando…');
    expect(submitReason({ ...clean, saveStatus: 'pending' })).toBe('Salvando…');
  });

  it('a versão aprovada sem publicar também segura o envio', () => {
    expect(submitReason({ ...clean, openVersion: { number: 2, status: 'approved' } })).toBe('A versão 2 foi aprovada e ainda não foi publicada.');
  });

  it('um salvamento que falhou ou em conflito pede para salvar antes', () => {
    expect(submitReason({ ...clean, saveStatus: 'error' })).toBe('Salve o rascunho para enviar.');
    expect(submitReason({ ...clean, saveStatus: 'conflict' })).toBe('Salve o rascunho para enviar.');
  });
});
