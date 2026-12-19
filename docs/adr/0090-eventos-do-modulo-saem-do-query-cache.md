# 0090. Eventos do módulo para o hospedeiro saem do `QueryCache`, e `version_published` é o primeiro

- **Status:** aceita, revisar no checkpoint (complementada por [0110](0110-evento-de-mutacao-do-editor-pelo-cache-de-mutacoes.md))
- **Data:** 2026-12-06
- **Quem decidiu:** orquestração (tarefa F181)
- **Relacionadas:** design.md §3; ADRs 0015, 0049, 0062, 0088; `packages/react/src/module/events.ts`, `packages/react/src/module/ModuleProvider.tsx`, `packages/react/src/workflows/versions/queries.ts`

## Contexto

O `FluxoCalculo` e as telas avulsas já tinham a prop `onEvent`, mas o tipo `FluxoEvent` era `never`: nenhum evento existia. A F181 criou o primeiro, `version_published`, para o hospedeiro saber que alguém publicou uma versão neste módulo. O módulo (`module/`) não pode importar a mutação de `workflows/versions` para ouvi-la (ADR 0003, ADR 0062). Já o cache é compartilhado, e a publicação grava a resposta nele. O formato do evento é contrato público com o hospedeiro, então os próximos eventos vão repetir o padrão.

## Decisão

- **Contrato:** `FluxoEvent = { type: 'version_published'; workflowId: string; number: number }`. Cada evento novo entra nessa união, com a tarefa registrada no relatório.
- **Origem:** `watchModuleEvents` (`module/events.ts`) assina o `QueryCache` e é ligado no `ModuleProvider` (linha 54), que chama o `onEvent` atual por uma ref.
- **Quando dispara:** só numa escrita manual (`setQueryData`, `action.manual`) com `status: 'published'` na chave exata da versão, `['workflows', id, 'versions', n]`. Não dispara por refetch (leitura da API), nem por chaves filhas (`definition`, `unit-run`, `test-run`), nem para versão publicada por outra pessoa. Dispara uma vez por versão (um `Set` por provedor).
- **Quem escreve:** só `workflows/versions/queries.ts` (`useDecision`), depois de conferir a marca da sessão (ADR 0015, 0049). Resposta que chega depois da troca de sessão não grava, logo não emite.
- **Próximos eventos** seguem o mesmo mecanismo: uma escrita manual identificável no cache, observada em `events.ts`. Não se cria um barramento de eventos paralelo.
- **Dependência assumida:** `events.ts` lê a forma das chaves de `workflows` (ADR 0088: chaves da versão sob `['workflows', id, 'versions', n, …]`). Quem mudar essa forma precisa mudar o `events.ts`.
- **Chave compartilhada:** `[...workflowVersionKey, 'definition']` é lida por `TestTraceView` (em `module/`) e por `VersionUnitRun`. O `TestTraceView` em `module/` não é decisão nova: cumpre o "A fazer" da 0088 (ligar `renderTrace`) no padrão da 0062 (verticais não importam o editor).

## Alternativas consideradas

- **Emitir `onEvent` dentro da mutação, em `workflows`:** `workflows` passaria a conhecer o contrato do hospedeiro e precisaria receber o `onEvent` por props em cada tela e em cada tela avulsa.
- **Ouvir o evento por um callback `onPublished` na tela da versão:** só funciona onde essa tela está montada; a publicação por outro caminho passaria em branco.
- **Disparar em qualquer chave com `status: 'published'`, inclusive por refetch:** repetiria o evento a cada recarga e anunciaria publicações de outras pessoas, que o módulo não fez.
- **Barramento próprio (`EventTarget`, contexto):** mais uma peça para manter, sem ganho enquanto o cache já é o ponto comum.

## Consequências

- **Bom:** `workflows` e `module/` ficam desacoplados; a regra "evento só de escrita do próprio módulo" cabe num arquivo; o mecanismo é o mesmo para os eventos seguintes.
- **Ruim:** o evento depende de uma convenção implícita (escrita manual em chave exata), sem tipo que a proteja. As chaves estão escritas à mão em `events.ts`, em vez de vir das funções de chave de `workflows`. Um `onEvent` do hospedeiro que lança erro hoje quebra a mutação, porque o `emit` roda dentro do `setQueryData`, dentro do `onSuccess`.
- **A fazer:** ambos os pontos seguem para a F183: proteger a chamada do `onEvent` (`try/catch`, com o erro avisado fora da mutação) e tirar as chaves escritas à mão (usar as funções de chave de `workflows` por `workflows/index.ts` ou testar a forma da chave).
