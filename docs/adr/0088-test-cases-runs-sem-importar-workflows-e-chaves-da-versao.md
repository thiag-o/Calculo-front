# 0088. `test-cases/runs`: sem importar `workflows`, cópia de `relativeTime` como dívida e chaves de rodada da versão sob `['workflows', …]`

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-04
- **Quem decidiu:** orquestração (tarefa F172)
- **Relacionadas:** ADRs 0003, 0025, 0038, 0069, 0076, 0078; plano.md E10-28; F175; `packages/react/src/test-cases/runs/`

## Contexto

A F172 criou `test-cases/runs/` (rodar testes, grade esperado × obtido, trace). O painel compacto (`TestRunPanel`) vai aparecer na tela da versão, e a F175 faz `workflows/versions` importá-lo. Por isso `test-cases` não pode importar `workflows`: seria ciclo. Três pontos pedem regra:

- O resumo precisa de "rodados há 1 min", e `relativeTime` mora em `workflows` (ADR 0076).
- A rodada de uma versão e os resultados gravados dela precisam de chave de cache, e a decisão da versão (F175) tem de invalidá-los.
- A tela Testes roda o rascunho salvo sem saber a revisão.

## Decisão

- **Sentido `workflows → test-cases`**, só por `test-cases/index.ts` (`TestRunPanel`, `RunSummary`, `useTestRun` e tipos). `test-cases` não importa `workflows`.
- **`relativeTime` copiado como `ranAgo`** em `runs/format.ts`. É dívida declarada: a ADR 0076 pede mover a função para `design-system/format/` (como a 0069 fez com os outros formatadores). Quando isso acontecer, `ranAgo` e `savedAgo` saem.
- **Chaves da rodada da versão ficam sob `['workflows', id, 'versions', n, …]`**: `test-run` (POST, ADR 0025) e `test-results` (GET dos resultados gravados, sem trace). Assim a limpeza por prefixo da 0038 as alcança. A rodada do rascunho fica sob `['test-cases', id, 'run', revision]` (ADR 0078). A F175 invalida as duas chaves da versão ao decidir ou publicar.
- **Alvo `saved-draft`:** a tela Testes lê o rascunho (`GET …/draft`) só ao clicar em **Rodar testes**, não ao montar. É o padrão para rodar o rascunho salvo sem revisão conhecida.
- **Trace por render prop:** `renderTrace({ trace, result })`, como a 0066. `test-cases` não importa o editor nem `executions` para desenhá-lo.

## Alternativas consideradas

- **Importar `relativeTime` de `workflows`:** cria ciclo com a F175.
- **Mover `relativeTime` para o `design-system` já:** fora da posse da F172; fica como manutenção.
- **Chaves da versão sob `['test-cases', …]`:** a invalidação da F175 e a limpeza da 0038 teriam de conhecer dois prefixos.
- **Ler o rascunho ao montar a tela:** consome as respostas em fila de outras leituras do rascunho (simulação, testes) e faz chamada que talvez ninguém use.

## Consequências

- **Bom:** sem ciclo entre `test-cases` e `workflows`; a invalidação da versão é por um prefixo só; a tela Testes não faz leitura à toa.
- **Ruim:** `test-cases` usa um prefixo que é de `workflows` (quem renomear as chaves da versão precisa lembrar); uma cópia a mais de `relativeTime`.
- **A fazer:** mover `relativeTime` para `design-system/format/` e apagar as cópias (manutenção). A F175 invalida `test-run` e `test-results` e liga o painel. Ligar `renderTrace` em `module/`.
