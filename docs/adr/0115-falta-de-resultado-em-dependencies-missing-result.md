# 0115. A falta de resultado mora em `editor/dependencies/missing-result/`, importada direto por `unit-run` e `preview`

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-24
- **Quem decidiu:** orquestração (tarefa F246)
- **Relacionadas:** ADRs 0003, 0062, 0108, 0112, 0114 (complementa 0108 e 0112); plano E13-47 e E13-48; `packages/react/src/editor/dependencies/missing-result/`

## Contexto

O **Calcular** (do rascunho e da versão) e a **Prévia** podem receber `409 dependency_result_missing`. As duas telas mostram a mesma nota, com a origem, a versão, os parâmetros e o botão **Simular**. A 0112 só trata de `properties/workflow` importando `dependencies`.

## Decisão

- A nota (`MissingResult`) e a leitura do erro (`missingDependency`) ficam em `editor/dependencies/missing-result/`.
- `unit-run` e `preview` importam só de `dependencies/missing-result/index.ts`, sem passar por `dependencies/index.ts`, como `sources` e `canvas` fazem com `dependencies/origin` (0114).
- `missing-result` usa `SimulationDialog`, de `executions/index.ts` (0062), e `useComponentSimulation`, de `component-instance/index.ts` (0108). Não importa `unit-run` nem `preview`.
- O contexto da 0108 passa a ter um segundo leitor. Sem o provider, ou sem `executions.view`, a nota mantém **Simular** e avisa que a simulação foi criada. A regra da 0108 que esconde o botão sem provider vale só para **Simular com a v2**.

## Alternativas consideradas

- **Exportar por `dependencies/index.ts`:** quem só quer a nota carregaria também a seção **Dependências**, que importa `properties/index.ts`, com risco de ciclo entre arquivos (0114).
- **Copiar a nota em `unit-run` e em `preview`:** duas regras de permissão e de navegação para o mesmo erro.
- **Pôr a nota em `unit-run/`:** `preview` passaria a depender de `unit-run`, o sentido contrário ao que já existe.

## Consequências

- **Bom:** um só tratamento do erro nas três telas, sem ciclo entre arquivos (`editor/imports.test.ts`).
- **Ruim:** `dependencies` depende de `component-instance` só por um contexto de navegação, e o nome `ComponentSimulation` já não diz todo o uso.
- **A fazer:** no checkpoint, avaliar junto com a "ligação do editor com o módulo" aberta na 0108.
