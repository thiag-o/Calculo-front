# 0086. A tela observa o `QueryCache` para reagir ao `draft_conflict` de uma consulta de outra vertical

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-03
- **Quem decidiu:** orquestração (tarefa F171)
- **Relacionadas:** ADRs 0003, 0008, 0039, 0078; plano.md E10-25; `packages/react/src/test-cases/cases/queries.ts` (`useDraftRevision`)

## Contexto

A tela de testes (`test-cases/cases/`) usa o `<TestLineEditor>` da `formula/` pelo `formula/index.ts`. O editor analisa a linha do teste contra a revisão do rascunho. Se o rascunho mudou com o editor aberto, a API responde `409 draft_conflict`. O `TestLineEditor` não expõe esse erro, e mudar a interface dele ficava fora da posse da F171. Sem tratar, o editor repetiria a revisão velha.

## Decisão

- `useDraftRevision(workflowId)` assina o `QueryCache` (`queryClient.getQueryCache().subscribe`). Quando uma consulta sob `['test-cases', workflowId, …]` falha com `ApiError.code === 'draft_conflict'`, ele chama `refetch()` da revisão do rascunho e passa a nova ao editor.
- A regra vale para o caso em que **o erro nasce numa consulta que a tela não controla** (componente de outra vertical que não devolve o erro). Se a tela controla a chamada, ela trata o erro na própria chamada (ADR 0008 e 0039), sem observar o cache.
- O filtro é pela chave (`vertical`, `workflowId`) e pelo código do erro, nunca pela mensagem. A assinatura é desfeita no cleanup do `useEffect`.

## Alternativas consideradas

- **Prop `onError` no `TestLineEditor`:** é o caminho mais limpo, mas muda a interface da `formula/`, fora da posse da F171. Fica como evolução (manutenção da `formula`); se for feita, esta ADR é substituída.
- **Só reler a revisão ao abrir e ao voltar o foco:** não cobre o conflito com o editor aberto.
- **Repetir a análise à mão na tela:** duplica a chamada que o editor já faz.

## Consequências

- **Bom:** o editor se recupera do conflito sem mudar a `formula/`, e a fronteira `test-cases → formula` fica só pelo `index.ts`.
- **Ruim:** acoplamento implícito à chave `['test-cases', workflowId, …]` e ao código `draft_conflict`; quem renomear a chave quebra a reação sem erro de tipo. É um padrão pouco comum, mais difícil de achar que uma prop.
- **A fazer:** se outra tela precisar o mesmo, preferir a prop `onError` na `formula/` antes de copiar este padrão.
