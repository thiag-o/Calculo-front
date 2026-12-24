# 0116. A tolerância de cor do e2e:visual passa a 0.1

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-24
- **Quem decidiu:** global (D400, D407 e D413), tarefa F259
- **Relacionadas:** ADR 0071, que esta complementa e cujo `threshold` muda

## Contexto

O `threshold` do `toHaveScreenshot` é a diferença de cor, em YIQ, que um pixel precisa passar para contar. Com 0.2, o padrão do Playwright, o limite é 1408,6 (35215 × 0,2²); com 0.1, 352,15.

Com 0.2 passavam mudanças reais. Na F244, o quadrado de categoria do ícone de "Rótulo" foi de laranja `rgb(87,58,4)` para roxo `rgb(60,50,87)`: maior diferença 613,9. Desde a F190, "Simular" é um menu na tela da versão e o botão vizinho andou cerca de 270 px, mas as capturas `epic10-version-diff` de 1440px continuavam passando. A primeira medição com 0.1 achou a do tema escuro (129 pixels contados), e as duas foram regravadas.

## Decisão

Usamos `threshold: 0.1` e `maxDiffPixels: 2`.

Depois da regravação, três rodadas completas com 0.1, sem regravar:

| Rodada | Passaram | Falhas |
|---|---|---|
| 1 | 114 de 115 | tempo: no épico 9 (escuro, 900px), o título da Visão geral não apareceu em 5 s |
| 2 | 115 de 115 | nenhuma |
| 3 | 113 de 115 | tempo: em `editor-scroll`, um campo não apareceu em 5 s; pixel: `epic10-test-line-editor` (claro, 1440px), a barra de rolagem das sugestões do Monaco |

Nenhuma dessas falhas vem do 0.1. As de tempo são carga da máquina. A barra do Monaco depende do instante da captura e tem diferença máxima 1942,4, acima também do limite do 0.2. A captura do Monaco vai ser acertada na F257.

## Alternativas consideradas

- **Ficar com 0.2:** deixa passar trocas de cor e botões deslocados como os do contexto.
- **0.1 só em algumas capturas:** duas regras de tolerância para manter, sem lista clara de quais telas precisam.

## Consequências

- **Bom:** trocas de cor e deslocamentos de pouco contraste que o 0.2 ignorava passam a falhar.
- **Ruim:** o 0.1 ainda não pega tudo. No tema claro, o mesmo botão deslocado tem diferença máxima 113,7: nenhum pixel conta, e `maxDiffPixels` não ajuda, porque só soma os pixels que passaram do `threshold`. Aquela captura passou nas duas rodadas em que estava velha.
- **A fazer:** quem muda uma tela confere as capturas dela, mesmo com o `e2e:visual` verde.
- **A fazer:** quem muda o layout confere a captura escura da mesma tela, porque o limite do tema claro foi aceito (D414).
