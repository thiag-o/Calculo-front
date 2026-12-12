# 0101. Simulação e2e das versões como cadeia de classes, um assunto por arquivo

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-12
- **Quem decidiu:** orquestração (tarefa F229)
- **Relacionadas:** ADRs 0029, 0030, 0060; `e2e/support/versions-simulation.ts` e `e2e/support/versions-simulation-*.ts`

## Contexto

`e2e/support/versions-simulation.ts` chegou a 2.068 linhas, numa classe só com estado compartilhado (`workflows`, `events`, `alerts`, `executions`, `deliveries`, `catalog`, `now`). Todo épico mexe nele (a 0029 manda acrescentar rotas à simulação). Dividir em funções soltas obrigaria a trocar `this.` por um objeto de estado em todos os métodos, o que impede provar que a lógica não mudou.

## Decisão

- A simulação é uma **cadeia de classes**: cada assunto é um arquivo `versions-simulation-<assunto>.ts` com uma classe que **estende a do assunto anterior**; `VersionsSimulation`, em `versions-simulation.ts`, fecha a cadeia e é a única entrada (os imports de fora não mudam).
- A ordem segue as dependências: quem chama vem depois de quem é chamado (estado, auditoria, workflows, testes, versões, ciclo de vida, sino, execuções, arquivos de referência, diff, reprocessamento, confirmação, reprocessar falhas, dispensas). Sem importação circular e sem método abstrato. O cabeçalho de cada arquivo diz o assunto e o elo.
- Métodos de rota são `protected` (não `private`), para os elos seguintes alcançarem. Tipos guardados, leitores HTTP, CSV e adaptadores do motor ficam em módulos de funções (`-model`, `-http`, `-csv`, `-engine`), fora da cadeia.
- **Rota nova:** a tabela de rotas (`handle`) fica inteira na entrada, e o método vai para o módulo do assunto. Assunto novo vira um elo novo, no ponto que respeita as dependências.

## Alternativas consideradas

- **Funções com um objeto de estado:** mais comum, mas reescreve todo método e perde a prova linha a linha de que nada mudou.
- **Composição (uma classe por assunto, referenciando um estado comum):** mesma reescrita de `this.`, mais indireção.
- **Manter o arquivo único:** passa de 2.000 linhas e dá conflito em toda tarefa de e2e.

## Consequências

- **Bom:** o maior módulo tem 315 linhas; o corpo dos métodos ficou idêntico (a prova foi comparar as linhas não vazias, sem ordem); `handle` e a ordem de casamento das rotas não mudaram.
- **Ruim:** ordem de herança fixa e acoplada (um método só enxerga o que os elos anteriores definem); `protected` em tudo; a tabela de rotas ainda é um arquivo central.
- **A fazer:** ao crescer a tabela de rotas na entrada, avaliar dividi-la por assunto também. (O `ProblemExample` com índice aberto em `versions-simulation-http.ts` foi resolvido na F230.)
