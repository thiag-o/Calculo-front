---
"@fluxo/react": minor
---

Reprocessamento, diff, falhas, ignorados, depuração e busca (F184 a F198, épico 11), ligados no módulo.

- Rota nova `/executions/:id/records/:resultKey/debug`: a tela **Depurar**, em tela cheia, com o canvas da definição congelada e os valores do registro (só com `traces.view`; sem a permissão, volta para o painel da execução). O Auditor e o Operador a veem só para leitura.
- O painel da execução reprocessa, mostra o diff contra as entregas, confirma a entrega, repete as falhas (com o arquivo corrigido) e ignora registros com justificativa.
- `onEvent` ganha `{ type: 'reprocessing_confirmed', executionId, originExecutionId, workflowId }`, que o módulo emite quando alguém confirma a entrega de um reprocessamento nele.
- `<FluxoCalculo>` ganha a prop `commandPalette` (modo incorporado): a busca Ctrl K, desligada por padrão.
- `onOpenState(stateId, { cascadeId?, key? })`: o painel abre a tela do estado na proposta (`?cascade=`) ou na chave que mudou (`?key=`). `stateSearch` e `readStateAddress` saem em `states` (ADR 0097).
- A análise da definição aceita `workflows.edit` ou `traces.view`, e o Operador passa a ter `traces.view`.
