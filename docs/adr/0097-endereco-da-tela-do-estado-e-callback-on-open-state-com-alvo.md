# 0097. Endereço da tela do estado (`?cascade` e `?key`) e callback `onOpenState(stateId, target?)` com `StateTarget`

- **Status:** aceita, revisar no checkpoint (atualizada na F249 e na F251)
- **Data:** 2026-12-11
- **Quem decidiu:** orquestração (tarefa F196), pela D68 da global
- **Relacionadas:** plano D68; ADRs 0070, 0081, 0089, 0096 (complementa a 0081); F198 e F200

## Contexto

Depois de confirmar um reprocessamento com Estado, o painel da execução (`executions`) propõe abrir a tela do estado já na simulação de cascata: pela cascata criada (estado global) ou pela chave que mudou (estado por chave). A 0081 manda `executions` sair para `states` só por callback, ligado pelo `module/`, mas o callback `onOpenState(stateId)` não leva nenhum destino. Faltava dizer o que o callback carrega e como a tela do estado recebe esse destino.

## Decisão

- **Callback com alvo opcional.** `onOpenState(stateId, target?: StateTarget)`, com `StateTarget = { cascadeId?, key? }`. É compatível: chamar com um argumento só continua valendo ("Abrir estado"). `executions` não conhece rota nem importa `states` (0081). Quem monta o endereço é o `module/`, com `stateSearch` de `states`.
- **O destino vai no endereço da tela do estado**, não em estado de memória: `/states/:id?cascade=<id>` abre a simulação daquela cascata; `/states/:id?key=<JSON da chave>` abre **Simular cascata** com a chave preenchida, sem disparar nada. `states/detail/address.ts` guarda `readStateAddress` e `stateSearch`, e a sub-vertical os exporta.
- **Regras de leitura:**
  - o `?key` é dado não confiável: JSON malformado, valor que não é objeto, valor que não é texto, parte que o estado não declara, ou estado global fazem o parâmetro ser ignorado, sem quebrar a tela;
  - a rota do módulo (`cascadeId`) vale mais que o `?cascade`;
  - o parâmetro sai do endereço com `replace`, mantendo os outros parâmetros e o `location.state` (o "Voltar para a execução" da 0070 depende dele);
  - o `?key` não é limpo quando a simulação foi criada: a ida para `/states/:id/cascades/:cid` já deixa o parâmetro para trás.
- **Quem precisa repetir:** a F198 liga o `module/` (tipo da prop no `ExecutionPanel`, navegação com `stateSearch` e export de `stateSearch` e `readStateAddress` em `states/index.ts`). Outras telas que abrirem o estado com destino usam o mesmo `StateTarget`.

## Alternativas consideradas

- **Callbacks separados por destino** (`onOpenCascade`, `onSimulateKey`): cresce a prop a cada destino novo, e o `module/` ficaria com um caso por callback.
- **Levar o destino em `location.state`:** some ao abrir o link em outra aba ou ao recarregar, e não dá para compartilhar.
- **Só o `cascadeId` na rota (`/states/:id/cascades/:cid`):** serve para a cascata, mas não para a chave, que ainda não tem simulação criada.
- **Chave em parâmetros separados (`?cliente_id=11`):** colide com outros parâmetros e não distingue tipos; JSON numa chave só é simples e se valida de uma vez.

## Consequências

- **Bom:** o destino é um link que se copia e recarrega; `executions` continua sem importar `states`; o callback cresce sem quebrar quem já o usa.
- **Ruim:** o formato do endereço é contrato entre `executions`, `module/` e `states`, e o lint não o confere; a revisão confere. Uma chave grande deixa o endereço longo.
- **A fazer:** F198 liga o `module/` como descrito acima. O e2e do reprocessamento com Estado (F200) confere o caminho completo.

## Atualização (F249)

Quem decidiu: orquestração (tarefa F249). O mesmo padrão vale para abrir um registro de outra execução (o link do registro bloqueado, E13-18).

- **Callback:** `onOpenExecution?: (id, target?: { resultKey }) => void` no `ExecutionPanel`. Chamar ou receber só o `id` continua valendo, e `executions` segue sem conhecer rota.
- **Prop para abrir:** `openRecordKey?: string` abre a gaveta desse registro (precisa de `traces.view`).
- **A fazer (F251, D377):** o `module/` põe o `resultKey` no endereço do painel e o devolve como `openRecordKey`. Até lá, o `target` é ignorado e o link abre a execução sem abrir o registro. O nome e a leitura do parâmetro são da F251, e o valor vindo do endereço é dado não confiável.
- **Limite:** `openRecordKey` é só o estado inicial da gaveta, e o painel tem `key` pelo id da execução. Trocar só o registro no endereço, na mesma execução, não reabre a gaveta.

## Atualização (F251)

Quem decidiu: orquestração (tarefa F251), pela D377. Faz o "A fazer" da F249.

- **Endereço:** `/executions/:id?record=<result_key>`. O `module/` escreve o parâmetro a partir do `target.resultKey` e o devolve ao painel como `openRecordKey` (`recordSearch` e `readRecordKey`, em `module/executionLinks.tsx`). `executions` continua sem conhecer o endereço.
- **Leitura:** valor fora de `^[0-9a-f]{64}$` é ignorado.
- **O parâmetro fica no endereço**, para recarregar e compartilhar; voltar pelo histórico a ele reabre a gaveta. É diferente do `?cascade` e do `?key`, que abrem uma simulação e por isso saem do endereço com `replace`.
