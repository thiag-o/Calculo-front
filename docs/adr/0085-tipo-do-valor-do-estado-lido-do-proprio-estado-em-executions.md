# 0085. Ler o tipo do valor do estado do próprio estado em `executions` (`useStateValueTypes`)

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-02
- **Quem decidiu:** orquestração (tarefa F167)
- **Relacionadas:** ADRs 0066, 0081, 0084; plano E9 (F161, F167)

## Contexto

A 0084 decidiu que a gaveta do trace de uma execução tira o tipo do valor do estado da saída do bloco `estado_depois` na definição congelada, e, sem ela, da forma do valor. Na revisão da F161 isso se mostrou frágil: quando o bloco não tem `estado_depois`, um estado de texto com "1.5" era mostrado como número. O tipo certo está em `GET /v1/states/{id}`. A 0081 proíbe `executions` de importar `states`.

## Decisão

- `executions/api/state.ts` ganha `useStateValueTypes`, com leitura própria de `GET /v1/states/{id}` e chave `['executions', 'state-value-type', id]` (sob `['executions', …]`, como manda a 0066). Não importa a vertical `states`.
- Ordem para o tipo: `estado_depois` da definição congelada (0084), depois o tipo lido do estado, e só por último a forma do valor (sem `states.view` ou com o estado removido). Vale nos dois ramos do `RecordTraceDrawer`.
- O contrato não muda: é só leitura de um endpoint que já existe.
- Regras vizinhas da mesma tarefa: `RoutedWorkflows` só passa `onOpenState` ao editor com `states.view`; `<States>` aceita a prop `origin` (de onde o usuário veio) para o Voltar.

## Alternativas consideradas

- **`executions` importar `states` (ou o hook dele):** quebra a 0081 e cria ciclo com "Abrir estado".
- **Pedir o tipo no `state_application` ou no trace (contrato):** mudança de contrato entre back e front; fica como pendência para a global.
- **Manter só a forma do valor:** erra para texto que parece número.

## Consequências

- **Bom:** o tipo do valor fica correto sem acoplar `executions` a `states`.
- **Ruim:** duas leituras separadas do mesmo estado (chaves diferentes, sem cache compartilhado); sem `states.view` ainda se adivinha pela forma.
- **A fazer:** a global pode levar o tipo para o contrato do trace; então este hook sai.
