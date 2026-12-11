# 0081. Sub-verticais de `states`: `api` comum, `list`, `detail`, `statement`, `adjustment` e `cascade`, com chaves sob `['states', …]`

- **Status:** aceita, revisar no checkpoint (complementada por [0084](0084-trace-guardado-com-estado-symbols-e-hide-state.md) e [0097](0097-endereco-da-tela-do-estado-e-callback-on-open-state-com-alvo.md))
- **Data:** 2026-12-02
- **Quem decidiu:** orquestração (tarefa F162), pela E9-21 do plano
- **Relacionadas:** plano E9-21, E9-27 a E9-30; ADRs 0003, 0015, 0033, 0063, 0067, 0070, 0075, 0076

## Contexto

A tela Estados (épico 9) tem a lista, a tela de cada estado, os valores por chave, o extrato, o ajuste com motivo (F163) e a simulação de cascata (F164). A E9-21 já divide a vertical `states/` em `api/`, `list/`, `detail/`, `statement/`, `adjustment/` e `cascade/`, mas não diz o sentido entre elas, onde ficam as chaves de cache nem como a tela chega a workflows, execuções e ao catálogo sem ciclo entre verticais.

## Decisão

- **Sub-verticais e sentido único** (dentro de `states/`, sempre pelo `index.ts` de cada uma):
  - `api/` é a peça comum: rotas do contrato, chaves, permissões, a leitura do estado na tela (`scalarText`, `typeText`, `stateKeyText`…) e as mensagens de erro de leitura. Não importa nenhuma sub-vertical;
  - `list -> api`; `statement -> api`; `detail -> api` e `detail -> statement`;
  - `adjustment -> api` (F163) e `cascade -> api`, `cascade -> adjustment` (F164); `detail` passa a importar `adjustment` e `cascade` para ligar os botões;
  - a raiz (`States.tsx` e `routes.ts`) importa `list` e `detail`. Nenhuma sub-vertical importa a raiz.
- **Chaves de cache**, todas sob `['states', …]` (como as 0033 e 0063): lista `['states','list',{workflowId?}]`; estado `['states',id]`; e, sob ele, `['states',id,'values',{search}]`, `['states',id,'statement',{origins?,key?}]` (origens sem repetição e em ordem) e `['states',id,'applications']`. Invalidar `['states',id]` atualiza a tela inteira do estado (o ajuste da F163 usa isso). As consultas da cascata (F164) entram em `api/` com chave sob `['states',id,…]`.
- **Trava:** a lista e o estado são lidos de novo a cada 5 s enquanto há trava (`LOCK_REFRESH_MS`), e param no erro (0067). Quando a trava sai, a tela do estado lê de novo os valores e o extrato.
- **Tipos:** o `State` vem da resposta do cliente (`Awaited<ReturnType<…>>`), não de `Schemas['State']`: o openapi-fetch tira das respostas os campos cujo único tipo é `null` (o `scale` de cada parte da chave), e os dois tipos deixam de ser compatíveis. Continua gerado do contrato (0005).
- **Dependências entre verticais:** `states -> workflows` só por `relativeTime` (como a 0076) e `states -> catalog` só por `useDatasetList` e `useDatasetVariables` (os nomes do valor inicial "De campanha.campanhas, orcamento_total, onde id = 1", lidos só com `connections.view`). `workflows`, `executions`, `editor` e `catalog` **não** importam `states`: os links "usado por …", "Execução 3f2a1c", "Abrir workflows" e "Abrir estado" passam por callbacks que o `module/` liga (como a 0070).
- **Rotas para o `module/`:** `states/index.ts` exporta `<States location onLocationChange …>`, `StatesLocation`, `statesLocation(pathname)`, `statesPath(location)` e `STATES_PATH`, com `/states`, `/states/:id` e `/states/:id/cascades/:cascadeId`. Até a F164, a rota da cascata abre a tela do estado.

## Alternativas consideradas

- **Tudo em `detail/`:** a tela do estado incharia com o extrato e as consultas; o extrato tem filtros e paginação próprios.
- **Consultas por sub-vertical (como `executions/comparison`, 0075):** o estado, os valores e o extrato são lidos pela lista, pela tela, pelo ajuste e pela cascata; um lugar só evita chaves divergentes.
- **`states` importar as telas de `executions` ou `workflows`:** criaria ciclo quando essas telas mostrarem "Abrir estado" (F161).

## Consequências

- **Bom:** sem ciclo entre verticais nem entre sub-verticais; um prefixo só para invalidar; F163 e F164 só acrescentam sub-verticais e ligam os botões em `detail/`.
- **Ruim:** o filtro por nome da lista é feito sobre as páginas já carregadas (a rota não filtra por nome); com mais de 50 estados, o vazio do filtro pede para carregar mais. Os nomes do valor inicial dependem do catálogo: sem `connections.view`, a caixa diz só "De um dataset do catálogo".
- **A fazer:** o lint de fronteiras não verifica o sentido entre sub-verticais; a revisão confere.
