# 0110. Evento que nasce de uma mutação do editor sai do cache de mutações, assinado pela tela do editor (`watchComponentization`)

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-19
- **Quem decidiu:** orquestração (tarefa F220)
- **Relacionadas:** ADRs 0003, 0062, 0090 (complementa 0090); plano E12-32; `module/events.ts`, `module/screens.tsx`

## Contexto

A 0090 manda os eventos do módulo para o hospedeiro saírem do `QueryCache`, por uma escrita manual numa chave exata, observada em `watchModuleEvents`. O evento `group_componentized` (**Componentizar**, E12-27) não cabe nesse molde: a resposta é de uma mutação do editor, não é gravada em chave nenhuma, e a resposta não diz em qual workflow o grupo estava. O `module/` não pode importar a mutação do editor (0003, 0062).

## Decisão

- **Quando o evento nasce de uma mutação sem escrita em chave**, ele sai do `MutationCache`: `watchComponentization(queryClient, workflowId, emit)` em `module/events.ts` assina o cache de mutações e lê a resposta (`ComponentizationResult`) e as variáveis (`group_id`).
- **Quem assina:** a tela do editor no `module/` (`screens.tsx`), num `useEffect` com `workflowId`, e solta a assinatura ao sair. O `emit` vem de `useModuleEvent()` (`ModuleEventContext`, ligado no `ModuleProvider`), que chama o `onEvent` atual. Quem escreveu a mutação (o editor) não conhece o hospedeiro.
- **Só sucesso conta.** Um `409` não componentizou nada e não emite. O `workflowId` é o que o editor tem aberto, porque a resposta não o traz.
- **Mesma proteção da 0090:** a chamada passa por `announce`, e um `onEvent` que lança é avisado por `reportError` sem quebrar a mutação.
- **Contrato:** `FluxoEvent` ganha `{ type: 'group_componentized'; workflowId; functionWorkflowId }`.
- **Regra para os próximos:** evento de escrita em chave sai por `watchModuleEvents` (0090); evento de mutação sem escrita em chave sai pelo cache de mutações, por uma função `watch…` própria em `events.ts`, assinada pela tela que o contexto exige. Não se cria barramento paralelo.

## Alternativas consideradas

- **O editor gravar a resposta numa chave só para o evento:** cria um dado de cache sem leitor, só para casar com o molde da 0090.
- **O editor receber `onEvent` por prop ou contexto e emitir:** o editor passa a conhecer o contrato do hospedeiro, e a prop atravessaria o editor (mesmo motivo da 0090 contra emitir em `workflows`).
- **Assinar o cache de mutações no `ModuleProvider` para tudo:** o `workflowId` não vem na resposta, e o provedor não sabe qual workflow está aberto.

## Consequências

- **Bom:** `editor/` e `module/` seguem desacoplados; o padrão cobre qualquer evento de mutação futuro.
- **Ruim:** o evento depende da forma da resposta e das variáveis da mutação (`function.kind`, `test_cases_renamed`, `group_id`), lidas sem tipo que as proteja. A assinatura só existe com a tela do editor montada: componentizar por outro caminho não emite.
- **A fazer:** no checkpoint, avaliar se o evento passa a identificar a mutação por `mutationKey` em vez da forma da resposta.
