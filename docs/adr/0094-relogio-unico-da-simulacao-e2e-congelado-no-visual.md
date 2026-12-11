# 0094. Relógio único da simulação e2e, congelado por teste no e2e:visual

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-11
- **Quem decidiu:** orquestração (tarefa F225)
- **Relacionadas:** ADR 0071 (e2e:visual compara pixels), que esta complementa; ADR 0029 e 0030

## Contexto

As capturas do `e2e:visual` guardam textos que dependem do relógio, como "Salvo há 1 h". As specs dos épicos 5 a 9 usavam a fixture do próprio épico, que não passava pelo relógio fixo. O navegador e o servidor simulado liam a hora da máquina. Com a data local diferente (por exemplo depois da meia-noite), "Salvo há 1 h" virava "Salvo ontem 23:xx" e 24 de 42 capturas falhavam. A ADR 0071 tratava só da máscara e descartou fixar o relógio.

## Decisão

- Toda simulação do e2e lê a hora de `simulationNow` (`e2e/support/simulation-clock.ts`), nunca de `Date.now` ou `new Date()` direto. O relógio do servidor simulado é um só, compartilhado.
- `simulationNow` congelado devolve o instante fixo na primeira leitura e soma 1 ms a cada leitura seguinte.
- `FIXED_CLOCK_FIXTURES` (`e2e/visual/support.ts`) fixa o fuso, o relógio do navegador e o do servidor simulado em `FIXED_NOW`, a cada teste, reescrevendo a fixture `page`. Assim o congelamento vem antes de construir a simulação e não depende de `beforeAll` nem do número de testes por worker.
- Toda spec visual nova faz `test.extend(FIXED_CLOCK_FIXTURES)`.
- As specs não visuais (`pnpm e2e`) seguem com o relógio da máquina.
- A máscara da ADR 0071 continua valendo para o que varia por outro motivo (durações, id curto).

## Alternativas consideradas

- **Só mascarar os textos de hora (ADR 0071):** a diferença entre os relógios muda o texto e o reflow da barra, e a máscara não cobre isso.
- **`beforeAll` por spec (solução da F224):** depende da ordem e do worker, e as specs dos épicos 5 a 9 ficaram de fora.
- **Fixar o relógio também nas specs não visuais:** muda testes que hoje passam e não ganha nada, pois elas não comparam pixels.

## Consequências

- **Bom:** as capturas dão o mesmo resultado em qualquer data e hora. Foi verificado com a data do Node deslocada em -3 h, +12 h e +36 h: 42 de 42.
- **Ruim:** quem escrever uma simulação nova e usar `Date.now` direto quebra a regra sem aviso. Spec visual que esquecer `FIXED_CLOCK_FIXTURES` volta a depender da máquina.
- **A fazer:** considerar uma regra de lint que proíba `Date.now` e `new Date()` em `e2e/**/support`.
