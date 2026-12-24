# 0118. O `module/` põe o `ComponentSimulationProvider` em volta de toda a tela de Workflows, não só do editor

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-24
- **Quem decidiu:** orquestração (tarefa F251)
- **Relacionadas:** ADRs 0062, 0104, 0108, 0115 (complementa 0108); plano E13-47; `packages/react/src/module/executionLinks.tsx`, `module/screens.tsx`

## Contexto

A 0108 manda o `module/` envolver o `<Editor>` com o provider, para o **Simular com a v2** abrir o painel da execução. A 0115 deu ao contexto um segundo leitor, a nota de falta de resultado, que também aparece no **Calcular** da tela da versão. Essa tela fica fora do editor, e ali o **Simular** não tinha como levar ao painel.

## Decisão

- O `module/` envolve **toda a tela `<Workflows>`** (editor e tela da versão incluídos) com o provider, pela peça `SimulationRoute` de `module/executionLinks.tsx`.
- O contexto passa a significar "como abrir o painel de uma simulação iniciada dentro de uma tela de workflow", para **Simular com a v2** e para o **Simular** da falta de resultado. O nome e a forma (`openExecution`, `canOpenExecution`) não mudam.
- Sem rota para o painel no módulo, não há provider. Sem `executions.view`, o provider continua, com `canOpenExecution: false` (0108, D277).
- O `ComponentNavigationProvider` (0104) continua só em volta do editor.
- Tela nova dentro de `<Workflows>` que inicie simulação lê `useComponentSimulation`, sem criar outro provider. Tela própria do módulo fora de `<Workflows>` (como `/workflows/:id/tests`) não está coberta.

## Alternativas consideradas

- **Um segundo provider só na tela da versão:** duas ligações iguais para manter, e `<Workflows>` teria de receber mais uma render prop ou prop.
- **Um contexto novo só para a falta de resultado:** mesma forma e mesma função do que já existe.

## Consequências

- **Bom:** um só ponto de ligação no módulo atende o editor e a tela da versão.
- **Ruim:** o contexto mora em `editor/component-instance/` e já serve a telas fora do editor, e o nome `ComponentSimulation` descreve ainda menos o uso.
- **A fazer:** no checkpoint, avaliar o nome e o lugar junto com a "ligação do editor com o módulo" aberta na 0108 e na 0115.
