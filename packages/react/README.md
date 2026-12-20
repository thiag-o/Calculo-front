# @fluxo/react

O Fluxo de Cálculo inteiro como pacote React, para ser usado dentro de outras aplicações sem iframe ([ADR 0002](../../docs/adr/0002-pacote-react-sem-iframe.md)).
O app casca (`apps/shell`) é o primeiro hospedeiro e usa este mesmo pacote.

O código fica em inglês (ADR [0031](../../docs/adr/0031-codigo-em-ingles.md)); os nomes estão no [glossário do front](../../docs/glossario.md). O CSS publicado é `@fluxo/react/styles.css`.

## Organização por verticais ([ADR 0003](../../docs/adr/0003-codigo-por-verticais.md))

O código fica agrupado **pelo que faz**, e não pelo tipo técnico. Em `src/` não há `components/`, `hooks/`, `types/` nem `utils/`: cada pasta é uma **vertical**.

- **O que muda junto fica junto.** Cada vertical guarda os próprios componentes, hooks, queries, tipos e testes.
- **Interface pública.** O `index.ts` da vertical é a única porta de entrada. Outra vertical só importa por ele; o resto da pasta é privado.
- **Código compartilhado.** Vira uma vertical própria, como `design-system` e `api`, que não depende de nenhuma outra.
- **Verificação automática.** O `eslint-plugin-boundaries` confere essas regras (veja `eslint.config.js` na raiz do repositório).
- **Organização interna livre.** Dentro de uma vertical, as pastas ficam a critério de quem constrói. Se a vertical crescer demais, ela se divide em sub-verticais, nunca em pastas por tipo.
- **Pastas por tipo proibidas em qualquer nível:** `components`, `hooks`, `types`, `utils`, `helpers`, `lib`, `shared`, `common`. O lint recusa.
- **Achar a vertical certa:** comece pela rota ou tela que usa o código. Usado por mais de uma rota, ou grande demais, vira vertical própria. Compartilhado com regra de negócio vira vertical; sem regra de negócio vai para o `design-system`.
- **Precisa de algo privado de outra vertical?** A dona expõe no `index.ts`, ou o código vira vertical nova (tarefa própria e ADR). Nunca copiar, nunca importar o interior.

| Vertical | O que guarda |
|---|---|
| `design-system` | Tokens `--fc-*` (claro e escuro), tipografia Geist e componentes base. Referência: `docs/estilos.md` do projeto |
| `api` | Cliente HTTP (token ou cookie), tipos gerados do OpenAPI do back e configuração do TanStack Query |
| `module` | `<FluxoCalculo>`, rotas internas e navegação (menu lateral no app, abas quando incorporado) |
| `session` | Login do app casca, token de incorporação e permissões do usuário atual |
| `home` | Tela Início ("Precisa de você", recentes) |
| `workflows` | Lista, Visão geral, versões, revisão e aprovação, descrição gerada |
| `editor` | Editor de workflow (React Flow): canvas, camadas, propriedades, blocos, grupos e Tabela de Decisão |
| `formula` | Editor de fórmula (Monaco, carregado sob demanda) e a linguagem |
| `test-cases` | Testes do workflow e arquivo de referência |
| `executions` | Lista, painel por execução, árvore de execuções compostas e debug com trace |
| `states` | Estados, extrato, ajuste com motivo e simulação de cascata |
| `catalog` | Conexões, datasets, variáveis e relacionamentos |
| `audit` | Logs de configuração e de acesso |
| `admin` | Usuários, papéis, chaves de API e domínios autorizados |
| `notifications` | Sino |

A lista é o ponto de partida. Cada vertical nova entra com uma linha nesta tabela.

## Erro ao desenhar uma tela

O módulo tem dois limites de erro do React (vertical `module`, pasta `error-boundary/`). Um fica em volta do conteúdo de cada tela: se ela falha ao desenhar, o menu (ou as abas) continua, e no lugar da tela aparece "Não foi possível mostrar esta tela." com **Tentar de novo**; mudar de tela também sai do erro. O outro fica em volta do módulo inteiro: um erro fora da área de conteúdo nunca chega à página do sistema que hospeda. O erro vai uma vez para o `console.error` (é o próprio React que registra); nada dele aparece na tela.

As telas avulsas (`<Home>`, `<Admin>`, `<Audit>`, `<Catalog>`, `<Workflows>`, `<Executions>`, `<States>` e `<Reviews>`) têm a mesma proteção. **Tentar de novo** descarta as respostas do servidor guardadas para as telas já fechadas e busca de novo (a sessão, o cliente escolhido e o que outra tela aberta lê ficam). Numa tela que ocupa o módulo inteiro (o editor e a Depurar) a mensagem também tem **Voltar**, que leva ao mesmo lugar da seta da barra da tela.
