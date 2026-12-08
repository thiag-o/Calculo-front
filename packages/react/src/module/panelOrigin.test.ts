import { describe, expect, it } from 'vitest';
import { openedFrom, stateOrigin, workflowsLocation } from './screens';

const PANEL = '/executions/6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c21';

describe('de onde a tela do estado volta para o painel da execução', () => {
  it('o painel aberto pelos agendamentos guarda essa origem, e a volta do estado a devolve ao painel', () => {
    const toState = openedFrom(PANEL, { from: '/executions/schedules' });
    expect(toState).toEqual({ from: PANEL, panelFrom: '/executions/schedules' });

    expect(stateOrigin(toState)).toEqual({ path: PANEL, label: 'Voltar para a execução', state: { from: '/executions/schedules' } });
  });

  it('sem origem no painel, a volta não leva estado', () => {
    expect(openedFrom(PANEL, undefined)).toEqual({ from: PANEL });
    expect(stateOrigin({ from: PANEL })).toEqual({ path: PANEL, label: 'Voltar para a execução' });
  });

  it('só um endereço do módulo vale como origem do painel', () => {
    expect(openedFrom(PANEL, { from: '//outro.site' })).toEqual({ from: PANEL });
    expect(stateOrigin({ from: PANEL, panelFrom: 'https://outro.site' })).toEqual({ path: PANEL, label: 'Voltar para a execução' });
  });

  it('o editor continua voltando ao editor', () => {
    expect(stateOrigin({ from: '/workflows/4d0e/editor' })).toEqual({ path: '/workflows/4d0e/editor', label: 'Voltar para o editor' });
  });
});

describe('o número da versão no endereço', () => {
  it('abre a versão com um número inteiro positivo', () => {
    expect(workflowsLocation('/workflows/4d0e/versions/3')).toEqual({ view: 'version', id: '4d0e', number: 3 });
  });

  it('um número maior que o inteiro seguro, que o Number arredonda, abre a lista de versões', () => {
    expect(workflowsLocation('/workflows/4d0e/versions/9007199254740993')).toEqual({ view: 'versions', id: '4d0e' });
    expect(workflowsLocation('/workflows/4d0e/versions/0')).toEqual({ view: 'versions', id: '4d0e' });
    expect(workflowsLocation('/workflows/4d0e/versions/1.5')).toEqual({ view: 'versions', id: '4d0e' });
  });
});
