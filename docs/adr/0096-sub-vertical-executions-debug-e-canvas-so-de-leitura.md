# 0096. Sub-vertical `executions/debug/` (tela Depurar): canvas só de leitura por `ExternalRunContext`, render prop `renderRecordCanvas` e análise da definição congelada

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-11
- **Quem decidiu:** orquestração (tarefa F195)
- **Relacionadas:** plano E11-22, ADRs 0003, 0058, 0062, 0063, 0066, 0075, 0088 (complementa a 0062 e a 0066)

## Contexto

A F195 cria a tela **Depurar** de um registro: o canvas da definição congelada com os valores do trace daquele registro, o painel do bloco escolhido e a navegação entre os registros do mesmo grupo de erro. O canvas mora no editor (`WorkflowCanvas`), e a 0062 proíbe `executions` de importar o editor. Hoje o canvas só mostra os valores do último "Calcular" (0058). A análise da definição (o que cada bloco lê, quem produz cada nome) vem da rota de análise do rascunho, que passou a aceitar `traces.view` (D67 do back, B313).

## Decisão

- **Sub-vertical `executions/debug/`** (`RecordDebug`, `BlockPanel`, `queries.ts`, `values.ts`). Importa `api` e `records` (pelo `index.ts`) e o design-system. Exporta pelo `index.ts`: `RecordDebug`, `debugAnalysisKey`, `RecordCanvasRenderProps`, `RecordDebugProps`, `RenderRecordCanvas`. `ExecutionPanel` ganha a prop opcional `onDebugRecord`. Ninguém em `records`, `api` ou `detail` importa `debug`.
- **Canvas por render prop** (mesmo padrão da 0066): `RecordDebug` recebe `renderRecordCanvas(RecordCanvasRenderProps)`. O módulo (F198) liga o `RecordCanvas` exportado por `editor/index.ts`. `executions` continua sem importar o editor, e o editor sem importar `executions` neste caso.
- **Modo só de leitura com valores de fora:** `ExternalRunContext` (`editor/canvas/run-values/externalRun.ts`) entrega ao canvas as `views` de um trace que não é o último Calcular. Com o contexto, o canvas mostra esses valores, não esquece o último cálculo do editor e o aviso nomeia o registro em vez de oferecer "Limpar". O `RecordCanvas` monta um `DraftEditorProvider` só de leitura sobre a definição congelada. O `WorkflowCanvas.tsx` não muda. Sem o contexto (`null`), tudo funciona como antes.
- **Chave nova** sob o prefixo da 0063: `['executions', id, 'analysis']` (`debugAnalysisKey`), com `staleTime: Infinity` (a definição congelada não muda). Chama `POST /v1/workflows/{id}/draft/analysis`, que aceita `workflows.edit` ou `traces.view`. Uma recusa ou falha não é repetida (`retry: false`, `retryOnMount: false`): a tela segue sem os vínculos, e só "Tentar de novo" lê de novo. Vale a regra do `exact` da 0066.
- **Formatação de valores repetida:** `executions/debug/values.ts` repete a regra do `formatValue` do editor (cerca de 20 linhas, sobre os formatadores do design-system, 0069), porque `executions` não importa o editor. É dívida assumida, no mesmo molde da 0088.

## Alternativas consideradas

- **`executions` importar o `RecordCanvas` do editor:** cria o ciclo que a 0062 proíbe.
- **Pôr a tela Depurar no `module/` ou no editor:** o editor passaria a conhecer execuções, registros e grupos de erro; `module/` ficaria com lógica de tela.
- **Copiar o `WorkflowCanvas` para a depuração, ou parametrizá-lo por props:** duplica o canvas, ou espalha props por muitos filhos. O contexto deixa o `WorkflowCanvas.tsx` intacto.
- **Guardar o trace no "último cálculo" em memória (0058):** sobrescreveria o cálculo do editor.
- **Mover `formatValue` para o design-system:** ele depende dos tipos do editor; fica como dívida até haver um terceiro uso.

## Consequências

- **Bom:** a depuração reaproveita o canvas sem ciclo e sem tocar no `WorkflowCanvas`; a análise tem um prefixo só e não pede permissão de edição.
- **Ruim:** `formatValue` existe em dois lugares e pode divergir. O nome acessível dos blocos no canvas ainda diz "ok no último cálculo" (texto do `WorkflowCanvas`). O lint de fronteiras não olha dentro de `executions/`, então os sentidos acima dependem de revisão.
- **A fazer:** F198 liga a rota, passa `onDebugRecord`, e acrescenta `traces.view` ao Operador (D173) nos testes e no e2e. Se aparecer um terceiro uso de `formatValue`, mover para uma peça comum e revisar esta ADR.
