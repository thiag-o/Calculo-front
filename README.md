# Fluxo de Cálculo · frontend

Repositório do front: o pacote **`@fluxo/react`**, que é o produto incorporável, e o **app casca**, o app próprio que usa esse pacote (o "hospedeiro zero").
O backend fica num repositório separado (`../backend`). O desenho do produto está em `../docs/design.md`, fora deste repositório.

> **Estado atual: só scaffold.** Ainda não há código de produto nem dependências instaladas; isso começa na fase 1 (Fundação).

Para incorporar o módulo num sistema hospedeiro, veja o [guia de incorporação](docs/incorporacao.md).

**Código em inglês** (ADR [0031](docs/adr/0031-codigo-em-ingles.md)): pastas, arquivos, identificadores, comentários, classes `fc-`, rotas da URL e scripts ficam em inglês; textos para pessoas (rótulos, mensagens, descrições de teste) e a documentação ficam em pt-BR. Os nomes estão no [glossário do front](docs/glossario.md) e, para a API, no `../backend/docs/glossario.md`.

## Estrutura

```
frontend/
├── packages/react/   @fluxo/react: o produto, organizado por verticais (ADR 0003); exporta <FluxoCalculo> e as telas avulsas <Home>, <Catalog>, <Workflows>, <Executions>, <Audit> e <Admin>
├── apps/shell/       app casca (próprio): login + layout, usando o pacote (ADR 0002)
├── docs/
│   ├── ambientes.md  local, homologação, produção e variáveis
│   ├── incorporacao.md  guia para quem incorpora o @fluxo/react
│   ├── glossario.md  nomes do código do front (português → inglês)
│   └── adr/          decisões de arquitetura (índice em docs/adr/README.md)
├── .changeset/       versões do pacote (Changesets)
└── .github/workflows ci.yml · publicar.yml · deploy-casca.yml (desligado)
```

## Telas e rotas do módulo

`<FluxoCalculo>` monta estas telas (menu lateral no casca, abas no modo incorporado); cada item aparece só com a permissão dele. No modo `url`, as rotas internas são:

| Tela | Rotas | Permissão |
|---|---|---|
| Início | `/home` | todos |
| Catálogo | `/catalog`, `/catalog/<aba>/:id` | `connections.view` |
| Workflows | `/workflows`, `/workflows/:id`, `/workflows/:id/versions`, `/workflows/:id/versions/:number`, `/workflows/:id/executions`, `/workflows/:id/executions/schedules`, `/workflows/:id/tests`, `/workflows/:id/description`, `/workflows/:id/editor` | `workflows.view` (a aba Agendamentos e o sino pedem também `executions.view`) |
| Execuções | `/executions`, `/executions/schedules`, `/executions/:id` | `executions.view` |
| Estados | `/states`, `/states/:id`, `/states/:id/cascades/:cascadeId` | `states.view` (Ajustar valor: `states.adjust`; Simular cascata: `states.adjust` ou `simulations.run`) |
| Revisões | `/reviews` | `workflows.view` (Revisar versão: `versions.approve`; Publicar versão: `versions.publish`) |
| Auditoria | `/audit` (Acessos), `/audit/configuration` (Configuração; `?entity=workflow&entity_id=…` filtra por workflow) | `audit.view` |
| Administração | `/admin/<área>` | uma permissão por área |

- **Executar lote** fica no cabeçalho do editor, na Visão geral e na lista de execuções do workflow, só com `executions.trigger`; ao disparar, abre o painel da execução nova (sem `executions.view`, a pessoa fica onde está, com o aviso de que o lote foi criado, e `/workflows/:id/executions` cai na Visão geral). O Aprovador e o Auditor não têm o botão nem o "Cancelar execução".
- O menu do workflow (com um workflow aberto) tem Visão geral, Versões, Execuções (com `executions.view`), Testes e Descrição (as outras com `workflows.view`), nessa ordem.
- **Execuções** tem duas abas, Execuções e Agendamentos, nas duas telas (do cliente e do workflow), cada uma com a rota dela. Agendar (Novo agendamento, o switch Ativo, editar e remover) pede `executions.schedule`; sem ela, a aba só lê. A Visão geral do workflow mostra a "Próxima execução".
- **Testes** (`/workflows/:id/tests`): o arquivo de referência. Enviar e remover pedem `test_cases.edit`; **Simular** pede `simulations.run` e abre o painel da simulação, com a comparação com o arquivo.
- **Sino de alertas**, com `executions.view`: na barra do conteúdo do casca (56 px, à direita) e, no modo incorporado, no fim da linha das abas. Abrir um alerta leva à execução ou à aba Agendamentos do workflow. Sem `executions.view`, não há sino nem barra.
- O trace de um registro, no painel da execução (com `traces.view`), é o mesmo componente do "Calcular" do editor; o módulo o entrega ao painel (as verticais `executions` e `editor` não se importam).
- **Fonte Múltiplo** (épico 8): a barra de ferramentas do editor ganha "Fonte Múltiplo" e o diálogo de fonte nova escolhe o modo (Linear, Múltiplo ou Filtro). O bloco Múltiplo traz uma lista de itens por registro, que a fórmula lê com `[]` e filtra com `onde` (`EXISTE(pontuacoes[] onde campanha_id = 1)`); os filtros aceitam variável do registro e data relativa. A Prévia e o Calcular mostram os itens, e o painel da execução mostra as contagens e, no trace completo, os itens guardados. Tudo respeita os papéis: o Auditor vê o bloco e o trace só para leitura.
- **Estados** (épico 9): o bloco de Estado guarda um valor entre as execuções (um orçamento que se gasta a cada registro, um teto por cliente). A barra do editor ganha "Estado" e as propriedades do bloco trazem o estado, a chave, a regra de atualização (onde `estado` é o valor antes do registro) e as saídas (`estado_antes` e `estado_depois`); a Prévia e o Calcular mostram o antes e o depois, e o painel da execução tem a seção Estado. O item **Estados** do menu (e a aba, no incorporado) abre a lista, a tela de cada estado, com o valor atual, o extrato, **Ajustar valor** e **Simular cascata**; o Auditor lê tudo, sem as ações.
- **Versões, revisão e descrição** (épico 10): o rascunho do editor só vira a versão que roda os lotes e os agendamentos depois de **Enviar para revisão** (com os testes passando), **Aprovar** e **Publicar versão**, na tela da versão (`/workflows/:id/versions/:number`), aberta pela lista Versões, pelas **Revisões**, pelo "Precisa de você" do Início ou pelo sino. **Devolver** pede o motivo. A tela da versão mostra os testes, o diff em texto (**O que muda**) e, com `simulations.run` ou `workflows.edit`, o **Simular**. **Descrição** (`/workflows/:id/description`) é o texto gerado do fluxo, com **Baixar Markdown**. Os **Testes do workflow** (`/workflows/:id/tests`) são linhas escritas no editor de fórmula, do configurador ou do cliente; mudar a saída esperada pede justificativa. **Auditoria › Configuração** lista os eventos de configuração. O módulo avisa o hospedeiro com `onEvent({ type: 'version_published', workflowId, number })` quando alguém publica uma versão nele.
- **Workflow função e componentes** (épico 12): um grupo do editor vira um workflow função com **Componentizar** (no menu ou nas propriedades do grupo): ele ganha nome, a interface (as entradas e as saídas) sai do que o grupo lê e entrega, e no lugar do grupo fica a **instância**, sem versão até a função ser publicada. A instância fixa uma versão publicada (campo **Versão**), liga as entradas às variáveis do workflow e escolhe as saídas; **Inserir componente** (na barra do canvas) cria uma nova a partir da lista de componentes do tenant. O Calcular e o trace mostram o componente com o que rodou dentro (as entradas lidas lá dentro vêm com o nome qualificado, `grp_pontuacao.fator`), e o painel da execução e a gaveta do trace usam a versão congelada. Quando a função ganha uma versão nova, a instância avisa: **Simular com a v2** roda a versão nova só numa simulação, sem salvar o rascunho, e **Atualizar para a v2** a fixa; **Abrir componente** leva à versão fixada. A Visão geral da função mostra a **Interface** e o **Usado em**. O módulo avisa o hospedeiro com `onEvent({ type: 'group_componentized', workflowId, functionWorkflowId })` quando alguém componentiza um grupo nele. O Auditor lê o componente, a interface e o Usado em, sem as ações.
- **Dependências** (épico 13): um workflow de lote pode usar o resultado de outro como fonte. No editor, **Adicionar dependência** declara a origem (versão publicada, apelido e parâmetros), e a fonte do lote e os blocos Fonte escolhem **Dataset** ou **Resultado de workflow**. **Executar lote** e **Simular** mostram o plano das origens; o painel da execução mostra a espera (**Aguardando dependências**), a árvore de execuções e os registros **bloqueados**, cada um com o link para o registro que falhou na origem (`/executions/:id?record=…`). O **Usado em** inclui quem depende do resultado, e um dataset em uso não é removido.
- **Propagação para os dependentes** (épico 14): o painel de uma execução que entregou o período mostra, em **Dependentes**, os workflows que usam aquele resultado, com o estado de cada um (**Pronto**, **Pendente**, **Impedido** ou **Em dia**). **Reprocessar dependentes** cria os reprocessamentos, e nada é entregue sem a confirmação de cada um. O painel do dependente diz de quem veio a propagação, e a Auditoria registra **Reprocessamento propagado**.
- A prop `screen` aceita `'executions'`, `'states'` e `'reviews'`. Avulsas, cada uma funcionando sozinha: `<Reviews>` (as versões esperando decisão e a tela da versão, pede `workflows.view`), `<States>` (lista e tela de cada estado, pede `states.view`), `<Executions>` (lista e painel, pede `executions.view`) e `<Workflows>` (lista, Visão geral, editor e execuções, com "Executar lote" e "Ver execuções" pelas permissões do papel).

## Ferramentas

| O quê | Versão |
|---|---|
| Node | 26 (`.nvmrc`; mudança de 24 para 26 vinda da resposta G6 do dono do produto) |
| pnpm | 10 (workspaces: `pnpm-workspace.yaml`) |
| Registro do pacote | GitHub Packages (`.npmrc`) |

## Começar (a partir da fase 1)

1. Crie um token pessoal do GitHub com `read:packages` e exporte como `NODE_AUTH_TOKEN`.
2. Copie `apps/shell/.env.example` para `apps/shell/.env`.
3. Suba o backend (veja `../backend/README.md`).
4. Instale e rode:

```bash
pnpm install
```

```bash
pnpm dev
```

### Dependências previstas (instaladas na fase 1)

- **`@fluxo/react`:** `@xyflow/react`, `@monaco-editor/react`, `@tanstack/react-query`, `@tanstack/react-table`, `zustand`, `react-hook-form`, `zod`, Radix (portais dentro da raiz do módulo).
- **Desenvolvimento:** `typescript`, `vite`, `@vitejs/plugin-react`, `vite-plugin-dts`, `vitest`, `@testing-library/react`, `eslint`, `typescript-eslint`, `eslint-plugin-boundaries`, `@changesets/cli`, gerador de tipos do OpenAPI (ADR 0005).

## Comandos

| Comando | O que faz |
|---|---|
| `pnpm dev` | Roda o app casca em `http://localhost:5173` |
| `pnpm build` | Compila o pacote e o casca |
| `pnpm lint` | Busca de caractere NUL e de controle nos arquivos versionados (`scripts/check-control-chars.mjs`), depois ESLint com as fronteiras entre verticais |
| `pnpm typecheck` | Checagem de tipos |
| `pnpm test` | Testes (Vitest) |
| `pnpm changeset` | Registra uma mudança do pacote para a próxima versão |
| `pnpm generate:api` | Gera os tipos da API a partir do OpenAPI do backend (ADR 0005), em `packages/react/src/api/generated/` |
| `pnpm e2e` | Testes ponta a ponta (Playwright) contra a API **simulada** (no épico 5, com a campanha de referência: catálogo, prévia e Calcular por registro, em `e2e/epic-5/support/`; no épico 6, com os parâmetros e as execuções em lote, em `e2e/epic-6/support/`; no épico 7, com a pré-validação, a sobreposição, os agendamentos, o arquivo de referência e o sino, em `e2e/epic-7/support/`; no épico 8, com a "Campanha de referência — histórico" (a análise, a prévia e o Calcular do Múltiplo, com os exemplos do contrato), em `e2e/support/history-*.ts`; no épico 9, com a "Campanha de referência — orçamento" e a "— teto por cliente": a integração do módulo com os exemplos do contrato, em `e2e/support/states-*.ts`, e os fluxos do épico (o lote com a aplicação do estado, a trava, o ajuste, a cascata e o aborto), em `e2e/epic-9/support/`; no épico 10, com a "Campanha de referência — versões" (a v1 publicada e os cinco testes) e as cópias que cada teste faz dela, em `e2e/support/versions-*.ts`, e os fluxos do épico (a mudança da regra 4, o teste do cliente, o envio, a revisão, a publicação, o lote da versão publicada, a devolução, a Descrição, a importação de testes, o Salvar como teste, a auditoria e os papéis), em `e2e/epic-10/`; no épico 11, com a "— versões" e a "Campanha de referência — falhas" (a categoria repetida no Excel dos fatores), e os fluxos do épico (simular, reprocessar, o desatualizado e o expirado, reprocessar falhas, ignorar com justificativa, a Depurar, os tipos na gaveta, o reprocessamento com Estado, o sino, o "Precisa de você", o Ctrl K e os papéis), em `e2e/epic-11/`; no épico 12, com o workflow função e a instância do componente (Componentizar, a lista de componentes, a interface, o Usado em, o trace aninhado, a simulação com a versão nova), em `e2e/support/versions-simulation-components.ts` e `e2e/support/components-simulation-expand.ts`, e o roteiro de aceite em `e2e/support/components-module.spec.ts`) |
| `pnpm e2e:real` | Os mesmos testes contra o back de verdade (veja abaixo) |
| `pnpm e2e:visual` | Prova visual das telas dos épicos 1 a 11, nos dois temas e em 1440, 1180 e 900 px, contra a API simulada, comparando pixels com os baselines (veja abaixo) |

## Testes em paralelo (worktrees)

Várias worktrees podem rodar o `pnpm e2e` (simulado) ao mesmo tempo. Defina `FLUXO_TEST_ISOLATION_ID` com um id próprio da worktree (por exemplo, o da tarefa):

```bash
FLUXO_TEST_ISOLATION_ID=F62 pnpm e2e
```

No PowerShell: `$env:FLUXO_TEST_ISOLATION_ID='F62'; pnpm e2e`.

- Numa worktree (`worktrees/frontend/<T>`), o `../backend` não existe. Defina também `FLUXO_BACKEND_DIR=C:/dev/fluxo-calculo/backend`: o `pnpm generate:api` e o `e2e/support/contract-examples.spec.ts` leem o contrato de `$FLUXO_BACKEND_DIR/contracts/openapi.yaml`. Com a variável definida e o contrato ausente, os dois falham com mensagem clara. Sem a variável, vale o `../backend`; se ele não existir (o CI do front), o teste é pulado com o motivo na saída e o `generate:api` falha.

- Com a variável, o casca e a página de incorporação sobem em portas próprias, derivadas do id de forma determinística (hash do id), numa faixa fixa de 6100 a 6999: o casca na porta par e a página de incorporação na ímpar seguinte. As portas 5000 e 5001 nunca entram (regra do dono). A conta está em `scripts/e2e-ports.mjs` e é conferida por `e2e/support/e2e-ports.spec.ts`.
- Com a variável, também a pasta de artefatos do Playwright (`test-results/<id>`) e o build do casca para o e2e (`node_modules/.cache/e2e-shell-<id>`) levam o id, então duas execuções no mesmo checkout não dividem nem apagam os arquivos uma da outra.
- Sem a variável, ficam as portas de sempre: 5173 (casca) e 5274 (página de incorporação).
- Dois ids diferentes podem, raramente, cair no mesmo par (são 450 pares); se isso acontecer, o Vite recusa subir (`strictPort`) e basta trocar o id.
- O `pnpm e2e:real` também usa o id: o `playwright.config.ts` deriva dele as portas do casca e da página de incorporação nos dois modos (sem `E2E_SHELL_URL`). Sem o id, ficam 5173 e 5274. Ele roda só na integração do checkpoint, não em paralelo.
- Com o id no `e2e:real`, a origem do casca passa a ser `http://localhost:<porta derivada do id>` (a porta par da faixa 6100 a 6999; `node -e "import('./scripts/e2e-ports.mjs').then(m=>console.log(m.e2ePorts()))"` com o id exportado mostra o par). Essa origem precisa estar na lista de origens permitidas do CORS da API, senão todo login dá preflight 400. Ponha-a na variável de ambiente `FLUXO_CORS_ORIGINS` (origens separadas por vírgula; `cors_origins` em `backend/src/fluxo/bootstrap/settings.py`) **do próprio processo da API**, ao subir (por exemplo `FLUXO_CORS_ORIGINS=http://localhost:5173,http://localhost:6102 uv run python -m fluxo.bootstrap api`), sem editar o `backend/.env`. Se a API já estiver no ar com outro valor, suba outra, ou use o id vazio.

## Prova visual das telas

O `pnpm e2e:visual` roda o projeto `visual` do Playwright (`e2e/visual/`), **fora do `pnpm e2e`**, e entra no portão de cada épico. Ele usa a API simulada (a mesma do `pnpm e2e`, com a conta Admin, o catálogo e a "Pontuação de exemplo") e, para cada tema (`colorScheme` claro e escuro) e cada largura (1440, 1180 e 900 px), abre: entrar, Início, Administração, Catálogo (Conexões, Datasets e Arquivos), lista de workflows, Visão geral e o editor (canvas, propriedades, grade da Tabela de Decisão e Calcular com o resultado). Do épico 5, a campanha de referência no editor (`epic-5-screens.spec.ts`); do épico 6 (`epic-6-screens.spec.ts`), as seções Parâmetros e Execução do painel do workflow, o diálogo "Executar lote", o painel da execução calculando e terminado com erros, a gaveta do trace e a lista de execuções do tenant (com o menu lateral); do épico 7 (`epic-7-screens.spec.ts`), a tela Testes com o arquivo de referência, o painel da simulação com a comparação, o diálogo "Executar lote" com a nota de sobreposição, o painel aguardando a decisão da pré-validação, o diálogo "Novo agendamento", a aba Agendamentos e o sino aberto sobre a barra do conteúdo; do épico 8 (`epic-8-screens.spec.ts`), as propriedades do bloco Fonte Múltiplo, o filtro com data relativa (a lista de âncoras aberta), a fórmula com o `onde`, a Prévia com as contagens do Múltiplo, o Calcular com os itens e a gaveta do trace de uma execução com o trace completo; do épico 9 (`epic-9-screens.spec.ts`), as propriedades do bloco de Estado, o diálogo do estado novo, a Prévia e o Calcular com o estado, o painel aguardando o estado e o painel com a seção Estado, a lista de Estados, a tela do estado com o extrato, o modal "Ajustar valor" e a tela da simulação de cascata (a tela do estado e o modal só salvam a captura: a largura das colunas do extrato segue o id e a hora de cada linha). Do épico 10 (`epic-10-screens.spec.ts`), a barra do editor com o envio desabilitado e a aba Testes com o teste falhando, a tela Testes com a grade de esperado e obtido, o editor da linha do teste com o autocomplete aberto, a importação recusada com a linha, o histórico do teste, o "Precisa de você" do Início, as Revisões, a tela da versão no diff com o teste em destaque, o Calcular na versão, as Versões, a Descrição e a Auditoria › Configuração com o detalhe da mudança do teste. Do épico 11 (`epic-11-screens.spec.ts`), o diálogo "Reprocessar", o painel do reprocessamento com a faixa de confirmação e o diff, o "Precisa de você" com "Confirmar entrega", o "Reprocessar falhas" com o arquivo corrigido escolhido, o modal da justificativa, a tela "Depurar" e a busca do Ctrl K. O autocomplete do `onde` ainda não tem captura: o campo de fórmula carrega só o `editor.api` do Monaco, sem a lista de sugestões (defeito registrado pela F150).

- **Comparação de pixels (F134, ADR 0071).** Cada captura é comparada com o seu baseline em `e2e/visual/__screenshots__/<tela>-<tema>-<largura>.png` (`toHaveScreenshot`), com a tolerância do projeto `visual` do `playwright.config.ts`: uma mudança de tela feita de propósito reprova. As áreas que mudam de uma rodada para outra (data, hora, duração e id da execução) levam máscara, pintadas por cima na comparação; cada spec lista no cabeçalho as suas máscaras e as telas que só salvam a captura, com o motivo. Uma mudança de tela que se quer manter é regravada com `pnpm e2e:visual --update-snapshots` e conferida a olho contra o estilos §12 a §16 antes de entrar.
- As telas do épico 13 (um workflow que usa o resultado de outro) estão em `e2e/visual/dependencies-screens.spec.ts`, sobre a API simulada das dependências.
- Três checagens automáticas, em cada captura: nenhuma barra de rolagem horizontal; contraste de texto de pelo menos 4,5:1 (estilos §11) nas cores calculadas; e o menu lateral com nomes e 240 px a partir de 1180 px, só com ícones (64 px) abaixo disso (o menu só é conferido nas telas do casca).
- O texto na cor terciária (`--fc-text-tertiary`, gray-700, 3,23:1 no claro) não reprova: o estilos §11 o permite só para informação não essencial, o que uma máquina não julga. Ele aparece como anotação `terciário · <tela>` do teste (no relatório do Playwright), para quem verifica conferir.
- Não precisa rodar `pnpm build` antes: o comando recompila o `dist` sozinho quando ele está velho (como no `pnpm e2e`). Use `FLUXO_TEST_ISOLATION_ID` numa worktree. O projeto sobe o mesmo casca do `pnpm e2e`; não rode os dois ao mesmo tempo com o mesmo id.

## Testes ponta a ponta no modo real

O `pnpm e2e:real` roda os testes de `e2e/` no casca contra o back de verdade, com **2 workers**, fixados no próprio script do `package.json`. Nesta máquina, 6 navegadores em paralelo, o Vite dev e a API juntos saturavam CPU e memória, e os logins estouravam o tempo limite (medido na F39, quando o casca ainda subia pelo Vite dev). Rode o comando como está, sem mudar os workers na mão. No modo real, cada teste e cada `expect` têm 60 s de tempo limite, porque o fluxo da auditoria chegou a 33 s sozinho, com a máquina carregada. O `pnpm e2e` (simulado) roda com 4 workers por padrão; a variável `E2E_WORKERS` muda o número (o padrão de metade dos núcleos saturava a CPU no primeiro carregamento do casca, com duas worktrees rodando juntas). Os tempos limite do simulado são os padrão; o login espera a tela aparecer (até 30 s) em vez de contar com o tempo padrão do `expect`.

O Playwright sobe dois servidores, nos dois modos:
- o casca em `http://localhost:5173`, **compilado** (`vite build` em `node_modules/.cache/e2e-shell` e `vite preview`), e não pelo Vite dev. Pelo Vite dev, cada teste começa num navegador sem cache e baixa 41 módulos sem empacotar (só o `zod` tem 2,3 MB). Com 6 workers, abrir o `/sign-in` levava de 11 a 18 s dos 30 s do teste; compilado, menos de 1 s. A compilação roda uma vez, antes dos testes, com o `VITE_API_URL` da rodada. Antes dos testes, o `e2e/support/global-setup.ts` abre o casca uma vez e espera a tela de login, sem chamar a API, nos dois modos;
- a página de teste de incorporação em `http://localhost:5274/embed-test.html` (`apps/shell/vite.embed.config.ts`). Ela é o "hospedeiro" dos testes de incorporação, numa origem diferente da do casca. É a origem que o `prepare-local` do back cadastra como domínio autorizado.

1. Suba o back (veja `../backend/README.md` e `../backend/docs/ambientes.md`): copie o `.env.example` do back para `.env`, rode `docker compose up -d` e depois os comandos abaixo, na pasta `backend`.

```bash
uv run python -m fluxo.bootstrap migrate
uv run python -m fluxo.bootstrap prepare-local
uv run python -m fluxo.bootstrap api
```

   Variáveis do back que o modo real exige (os nomes estão em inglês desde a B49; os antigos estão no `../backend/docs/glossario.md`):

   | Variável do back | Valor no modo real | Por quê |
   |---|---|---|
   | `FLUXO_SHELL_URL` | `http://localhost:5173` | Base do link de redefinição de senha: `<FLUXO_SHELL_URL>/reset-password?token=...`. |
   | `FLUXO_CORS_ORIGINS` | `http://localhost:5173` | A origem do casca; sem ela, todo login dá preflight 400. |
   | `FLUXO_SESSION_SECRET` | qualquer texto longo | Assina o token de incorporação; sem ela, a `api` não sobe. |
   | `FLUXO_LOGIN_IP_LIMIT_PER_MIN` | `1000` | Veja "Limite de logins por IP", abaixo. |
   | `FLUXO_CONNECTIONS_ALLOW_LOOPBACK` | `true` | O `postgres-sample` está em `127.0.0.1`; sem ela, a conexão de exemplo é recusada como destino bloqueado (`connection_target_not_allowed`). |
   | `FLUXO_CONNECTIONS_REQUIRE_TLS` | `false` | O Postgres do Compose não tem TLS; com a exigência ligada, a conexão de exemplo dá `connection_without_tls`. |
   | `AWS_ENDPOINT_URL`, `FLUXO_S3_BUCKET` e as chaves AWS | os do `.env.example` (Moto) | A credencial da conexão é cifrada com a chave KMS do tenant e o Excel vai para o S3; os dois ficam no Moto. Se o Moto reiniciar, as conexões salvas antes deixam de abrir. |

   O `docker compose up -d` do back já sobe o `postgres-sample` (o "banco do cliente" dos testes do Catálogo, na porta `5434`) e o Moto.

   Desde o épico 4, o `migrate` aplica a migration dos workflows e o `prepare-local` cria no tenant **Demonstração** o workflow "Pontuação de exemplo", com o rascunho do exemplo de Contratos do back. Os testes de `e2e/epic-4/` o usam. Rode-os num banco recém-preparado, como nos épicos anteriores.

   Desde o épico 5, o `prepare-local` também carrega a campanha de referência (B98 e B100: as tabelas da campanha no `postgres-sample` e no SQL Server, a planilha de fatores, as conexões, os datasets e as variáveis) e cria o workflow "Campanha de referência". Os testes de `e2e/epic-5/` o usam:
   - `preview-and-calculate.spec.ts` roda a prévia e confere as contagens; escolhe o primeiro registro da amostra em "Escolher registro" e confere o trace, o valor esperado e os valores no canvas; e digita a chave de cada caso de borda da campanha. Nada é salvo: o rascunho é só lido;
   - `build-campaign.spec.ts` monta a campanha pela tela e só roda no simulado (no modo real, ele é pulado com o motivo);
   - `group-visibility-and-run-values.spec.ts` e `accept-first-row.spec.ts` trabalham numa cópia da campanha, criada pela API a partir do rascunho dela (o workflow do `prepare-local` fica como está; as cópias ficam no banco): uma variável de dentro do grupo usada fora vira "não é visível aqui" e é corrigida pelo Output; os valores do canvas somem ao editar; e "Aceitar a primeira linha" pede a confirmação e vai para o rascunho;
   - `roles.spec.ts` entra como o Aprovador (prévia e Calcular, nada salvo) e como o Auditor (só leitura), com as contas `aprovador@demo.local` e `auditor@demo.local` do `prepare-local`.

   Desde o épico 6, o `prepare-local` acrescenta à "Campanha de referência" o parâmetro `periodo` (Período, padrão "Mês anterior", no filtro da data de emissão da fonte do lote) e cria a "Campanha de referência — defeitos" (B143 e B144). Os testes de `e2e/epic-6/` precisam de **um worker no ar** ao lado da API, com as mesmas variáveis dela (`uv run fluxo worker`, veja o `../backend/README.md`):
   - `preview-and-calculate.spec.ts` confere o `periodo` e o filtro com `@periodo` no painel do workflow e roda a prévia e o Calcular com o padrão e com um período fixo (nada é salvo);
   - `declare-parameter.spec.ts` declara o `periodo` e um parâmetro de fórmula numa cópia da campanha sem parâmetros, criada pela API;
   - `trigger-and-download.spec.ts`, `errors-and-trace.spec.ts` e `defects-and-abort.spec.ts` disparam lotes (os dois últimos em cópias), esperam o worker chegar ao estado final e baixam o CSV;
   - `roles.spec.ts` entra como o Operador (`operador@demo.local`), o Aprovador e o Auditor; os lotes que o Aprovador e o Auditor olham são disparados antes pelo Admin, pela API;
   - `cancel.spec.ts` e `awaiting-source.spec.ts` só rodam no simulado, onde o teste move o worker passo a passo: o lote da campanha termina rápido demais para ser cancelado no meio, e derrubar uma fonte não cabe no ambiente compartilhado. A queda do worker no meio de um lote também fica fora do e2e: é do roteiro manual e do teste do back (B144).

   No simulado, ninguém roda o worker sozinho: o teste avança cada execução (`epic6.worker` em `e2e/epic-6/support/fixtures.ts`), um passo por vez (carga, contagem, um chunk de 25 registros por passo, entrega), e o painel vê cada passo na atualização seguinte (a cada 2 s), sem tempo fixo. Os dados da campanha são de fevereiro de 2026 e não mudam (B98 e B100): todo teste que confere totais, erros, trace ou CSV dispara com o período fixo `DATA_MONTH` (`2026-02-01` a `2026-02-28`, em `e2e/epic-6/support/campaign.ts`), no simulado e no real, em qualquer dia do ano; o padrão "Mês anterior" tem um teste próprio, que confere só o período que a API resolve, sem totais. A simulação data as notas nesse mês; os totais esperados estão em `e2e/epic-6/support/expected.ts`. No modo real, os totais e as linhas do CSV vêm dos dados da B143 e do aceite da B144 (`../backend/tests/reference_campaign/`).

   Desde o épico 7, o `prepare-local` também cria a "Campanha de referência — vazios" (B184, sobre o `campanha.itens_nf_vazios`), e os testes de `e2e/epic-7/` precisam, além do worker, **do agendador no ar** (`uv run fluxo scheduler`, com as mesmas variáveis da API e `FLUXO_SCHEDULER_INTERVAL_SECONDS=5`, para o agendamento do teste disparar em segundos). Rode o `migrate` e o comando de dados da campanha do `../backend/docs/campanha-de-referencia.md` (que carrega o `itens_nf_vazios`) antes do `prepare-local`, num banco recém-preparado. Exporte também:
   - `FLUXO_BACKEND_DIR`, a pasta do back: o arquivo de referência da campanha é o `tests/fixtures/reference_campaign/expected.csv` dele (sem a variável, vale o `../backend`);
   - `E2E_BUSINESS_TIMEZONE`, com o mesmo valor do `FLUXO_BUSINESS_TIMEZONE` do back (padrão `America/Sao_Paulo`): o teste marca o agendamento para o minuto seguinte nesse fuso e espera até 3 minutos pelo disparo;
   - `E2E_CONFIGURATOR_PASSWORD` (e, se mudar, `E2E_CONFIGURATOR_EMAIL`), a conta do Configurador de demonstração.

   O que os testes do épico 7 fazem no modo real:
   - cada fluxo trabalha numa cópia própria do workflow do `prepare-local` (campanha, defeitos ou vazios), criada pela API com " e2e " no nome, para que os escopos não cruzem a sobreposição com os testes do épico 6 nem entre si. No fim, o teste apaga os agendamentos que criou (senão eles disparariam todo dia) e as cópias; a cópia que foi executada fica, como no épico 6;
   - `reference-file.spec.ts` envia o `expected.csv`, simula com fevereiro de 2026 e espera "100% iguais"; depois envia uma cópia com um `pontos` mudado e uma linha a menos, e uma com uma coluna desconhecida e um número com vírgula;
   - `schedules.spec.ts` cria agendamentos diários para o minuto seguinte (fixo em fevereiro de 2026, relativo "Mês anterior" e um segundo sobre o período já entregue, que não executa e avisa no sino) e espera o agendador;
   - `pre-validation.spec.ts`, `overlap.spec.ts`, `allowed-values.spec.ts`, `bell.spec.ts` e `roles.spec.ts` disparam pela tela ou pela API e esperam o worker. Os papéis usam o Operador, o Configurador, o Aprovador e o Auditor do `prepare-local`; o Admin prepara o que cada um olha numa janela própria do navegador.
   - No épico 6, o `defects-and-abort.spec.ts` passa a esperar, no modo real, o bloqueio da pré-validação pela chave repetida (`duplicate_record_key`, E7-2), e prova o limite de erro de 0% numa cópia da campanha; um disparo que repete um período já entregue no mesmo workflow confirma a sobreposição.

   No simulado, `e2e/epic-7/support/simulation.ts` responde o que o épico 7 acrescenta (pré-validação com a decisão, contagens por bloco Fonte, sobreposição, agendamentos, arquivos de referência com a simulação e a comparação, valores permitidos por consulta e o sino). Ninguém roda o agendador sozinho: o teste dispara cada agendamento no horário marcado (`epic7.scheduler`), como o `fluxo scheduler --once`, e move as execuções com `epic7.worker`, como no épico 6. O `expected.csv` simulado tem as mesmas colunas do back (a chave, `pontos`, `elegivel` e `status`), com um registro por item de fevereiro de 2026, calculado pela simulação da campanha (`e2e/epic-7/support/reference-file.ts`).

   Desde o épico 8, o comando de dados da campanha também carrega a tabela `campanha.pontuacoes`, e o `prepare-local` cria a "Campanha de referência — histórico" (B206), com o bloco Fonte Múltiplo "Pontuações anteriores" e as regras que o leem. Os testes de `e2e/epic-8/` precisam do worker no ar e do `FLUXO_BACKEND_DIR` (o arquivo de referência do histórico é o `tests/fixtures/reference_campaign/expected_history.csv` do back, B206 e B207):
   - `history-editor-and-preview.spec.ts` e `calculate-by-record.spec.ts` só leem o workflow do `prepare-local`: o bloco Múltiplo (ligação, filtro "Nos últimos 30 dias antes de @periodo.inicio", ordenação e saídas com `[]`), as fórmulas com `onde`, a Prévia de fevereiro de 2026 (29 com itens, 19 sem itens, média de 0,98, máximo de 2) e o Calcular de (1, 1), (2, 2), (5, 1) e (17, 2), com os itens e os valores da conta à mão de Contratos do back (`e2e/epic-8/support/expected.ts`);
   - `batch-and-download.spec.ts` executa o lote de fevereiro no workflow do `prepare-local` (confirmando a sobreposição, se houver) e confere os totais, as Fontes e o CSV;
   - `reference-file.spec.ts`, `item-limit-and-no-items.spec.ts`, `where-problems.spec.ts`, `source-filters.spec.ts`, `trace-levels.spec.ts` e `roles.spec.ts` trabalham em cópias do histórico criadas pela API (com " e2e " no nome), para mudar o limite, o Sem itens, o nível do trace, as fórmulas e os filtros sem cruzar a sobreposição (E7-6) nem mudar a campanha dos outros specs; `reference-file.spec.ts` também confere que a "Campanha de referência" original continua a 100% com o `expected.csv`;
   - `build-history.spec.ts` (da F149) monta o Múltiplo pela tela e só roda no simulado.

   No simulado, a fixture do épico 8 (`e2e/epic-8/support/fixtures.ts`) usa a simulação do épico 7 com o motor do histórico injetado (`e2e/epic-8/support/engine.ts`, D53): a campanha de base roda no motor do épico 7, e o Múltiplo, o `onde` e o `last_days` rodam por cima, sobre as 12 linhas de `campanha.pontuacoes` de Contratos. O `history-engine.spec.ts` confere esse motor, registro a registro, contra a tabela calculada à mão; o `expected_history.csv` simulado sai dessa tabela.

   Desde o épico 9, o `prepare-local` cria o dataset `campanha.campanhas`, a "Campanha de referência — orçamento" (o estado global "Orçamento da campanha", de `orcamento_total` onde `id = 1`) e a "— teto por cliente" (o estado "Teto por cliente", por `cliente_id`, fixo em 200,00) (B232). Os testes de `e2e/epic-9/` precisam do worker no ar, das migrations `0023` a `0025` e do `FLUXO_BACKEND_DIR` (os arquivos de referência são o `tests/fixtures/reference_campaign/expected_budget.csv` e o `expected_cap.csv` do back, B232). A API e o Playwright rodam com `FLUXO_CONNECTION_TEST_LIMIT_PER_MIN=60`. Esses specs entram no teste de integração do CK9, depois do portão B235:
   - `budget-in-editor.spec.ts` só lê o workflow do `prepare-local` (o bloco "Orçamento", a regra, as saídas, o estado global com o valor inicial de `campanha.campanhas`, a Prévia e o Calcular de (1, 1) e (10, 2)): nenhum outro spec executa esse workflow, e o estado dele continua sem valor;
   - os outros trabalham em cópias criadas pela API (com " e2e " no nome), **cada uma com um estado novo** (`POST /v1/workflows/{id}/states`, com o tipo, a chave e o valor inicial do estado do workflow copiado), para o resultado não depender da ordem dos specs nem do que outra execução já consumiu, e para não cruzar a sobreposição (E7-6): o lote, o ajuste, a segunda execução e as cascatas (`budget-flow.spec.ts`), o conflito de versão do ajuste (`adjustment-conflict.spec.ts`), as duas execuções em paralelo, a partir de 2.500,00 (`parallel.spec.ts`), o teto por cliente (`cap-per-client.spec.ts`), o aborto com o limite de erro de 0% (`abort.spec.ts`), os arquivos de referência (`reference-file.spec.ts`), o bloco novo com um estado por chave (`new-state-block.spec.ts`) e os papéis (`roles.spec.ts`). Uma cópia com estado não é apagada no fim (`409 workflow_has_states`);
   - no paralelo, o modo real não garante a espera (o worker decide quem chega primeiro à aplicação): o teste confere a ordem pelos valores que cada execução aplicou, e a nota "Aguardando estado" só no simulado.

   No simulado, a fixture do épico 9 (`e2e/epic-9/support/fixtures.ts`) usa a simulação do épico 7 com o motor do bloco de Estado injetado (`e2e/epic-9/support/engine.ts`, D53) e o estoque de estados como `stateApplier` (`e2e/epic-9/support/states.ts`, D61): a campanha roda sem o bloco no motor do épico 8, e a aplicação do estado (a trava entre execuções, `awaiting_state` e `applying_state`, o extrato pendente e a transação final), o ajuste e a cascata rodam sobre os registros de cada execução. O `expected_budget.csv` e o `expected_cap.csv` simulados saem da tabela calculada à mão de Contratos do back (`e2e/epic-9/support/expected.ts`), que a simulação reproduz registro a registro.

   O modo real precisa do SQL Server no ar (`docker compose --profile sqlserver up -d`), porque o bloco "Produto" lê dele. Os valores esperados estão em `e2e/epic-5/support/expected.ts`, calculados à mão a partir das regras (`../backend/docs/campanha-de-referencia.md`) e dos dados da B98; os mesmos registros estão no aceite da B100 (`../backend/tests/reference_campaign/`). Os nomes dos blocos que os testes procuram ("Nota", "Loja", "Produto na campanha", "Produto", "Parâmetros", "Pontuação", "Fator da categoria", "Multiplicador", "Pontos base" e "Pontos") são os títulos das regras do documento da campanha. Das contagens da prévia, o modo real confere só as que não dependem de como um registro já ignorado, filtrado ou com erro conta nos blocos seguintes (o contrato não fixa isso); as outras ficam para o simulado.

   Desde o épico 10, o lote e os agendamentos rodam só a versão publicada. Por isso, toda cópia que os testes dos épicos 6 a 9 fazem pela API tem a v1 enviada, aprovada e publicada pelo Admin logo depois de criada (`e2e/support/published-version.ts`), e uma cópia com versão não é apagada no fim (`409 workflow_has_versions`): fica, com " e2e " no nome. O `prepare-local` cria a "Campanha de referência — versões", com a v1 publicada e os cinco testes (B258). Os testes de `e2e/epic-10/` trabalham em cópias dela criadas pela API, **cada uma com os testes importados e a v1 publicada** (`prepareVersionsCopy`, em `e2e/epic-10/support/screens.ts`): os testes do cliente vêm do `tests/fixtures/reference_campaign/test_cases_versions.txt` do back, e o arquivo de referência é o `expected.csv`; os dois são lidos do `FLUXO_BACKEND_DIR`. Precisam do worker no ar e das contas do Configurador, do Aprovador, do Operador e do Auditor. Os passos do roteiro de que um fluxo precisa antes de começar (o multiplicador de PE 1,25, o T1 alterado com a justificativa, o envio, a aprovação, a publicação e a devolução) são feitos pela API, cada um com a sessão de quem tem o papel.

   No épico 11, o simulado das versões também responde a simulação sem arquivo, o reprocessamento, o diff contra as entregas, a confirmação (que entrega só o que mudou, com a revisão seguinte, e refaz o CSV do escopo), a repetição de falhas e os ignorados (`e2e/support/reprocessing-simulation.ts` e as rotas de `VersionsSimulation`); o roteiro de aceite está em `e2e/support/reprocessing-module.spec.ts` (reprocessar a execução da v1 com a v2, ver o diff, confirmar a entrega e baixar o CSV; depurar um registro com erro; o Auditor só lê).

   Os fluxos do épico 11 estão em `e2e/epic-11/`, nos dois modos, cada um numa cópia feita pela API (`e2e/epic-11/support/screens.ts`):
   - o reprocessamento (`reprocess.spec.ts`, `outdated-and-expired.spec.ts`, `needs-you-and-search.spec.ts`, `roles.spec.ts`) e a simulação (`simulate.spec.ts`) trabalham em cópias da "— versões" com a v1 publicada, um lote de fevereiro de 2026 nela e, quando o fluxo pede, a v2 (multiplicador de PE 1,25) enviada, aprovada e publicada pela API (`publishV2`). No modo real, o CSV depois da confirmação é conferido com o `tests/fixtures/reference_campaign/expected_reprocessing.csv` do back. O expirado só roda no simulado: o relógio da API simulada anda 8 dias (`advanceClock`);
   - reprocessar falhas, ignorar com justificativa, a Depurar e os tipos na gaveta (`failures.spec.ts`, `debug.spec.ts`) trabalham em cópias da "Campanha de referência — falhas" do `prepare-local` (a definição dela, com o Excel da categoria repetida e o limite de erro de 50%), para não mudar a dele. O arquivo corrigido é o próprio `tests/fixtures/reference_campaign/fatores.xlsx` do back, lido do `FLUXO_BACKEND_DIR`; no simulado, um arquivo com esse nome;
   - o reprocessamento com Estado (`state-reprocessing.spec.ts`): no modo real, uma cópia do "— orçamento" com um estado novo fixo em 2.500,00, como no épico 9, com o lote na v1 e a v2 publicada; no simulado, o orçamento da simulação dos estados (`e2e/support/states-simulation.ts`), que também responde o reprocessamento, a confirmação e a cascata aberta a partir dele.

   No simulado, a fixture do épico 11 (`e2e/epic-11/support/fixtures.ts`) escolhe a API pelo `world` do spec: `versions` (o padrão) é a simulação das versões com a "— falhas" (`e2e/support/failures-campaign.ts`: o dataset com a linha repetida, os erros `multiple_rows` no bloco "Fator da categoria" e a leitura corrigida quando o `fatores.xlsx` é enviado), mais a sobreposição do **Executar lote**, a expiração e os alertas do reprocessamento; `states` é a simulação dos estados.

   No simulado, a fixture do épico 10 (`e2e/epic-10/support/fixtures.ts`) usa a simulação das versões (`e2e/support/versions-simulation.ts`): os workflows, os testes, as versões e as decisões, a descrição, os arquivos de referência, a simulação e o lote, que terminam na hora, calculados pelo motor do épico 7 sobre a definição congelada de cada versão, com o `workflow_version` no CSV. O que o motor não diz (o resultado de um teste e o texto da descrição) vem dos exemplos do contrato (`e2e/support/versions-campaign.ts`).

   Os fluxos do épico 13 (um workflow que usa o resultado de outro) estão em `e2e/epic-13/`, nos dois modos. No modo real, cada teste cria pela API o seu par de cópias da "Campanha de referência — origem" e da "— fechamento por nota" do `prepare-local` (com " e2e " no nome, as ligações e as colunas do resultado apontando para a cópia da origem, e a v1 das duas publicada; `e2e/epic-13/support/pair.ts`) e precisa do worker no ar; com o `FLUXO_BACKEND_DIR`, o CSV é conferido com o `tests/fixtures/reference_campaign/expected_dependency.csv` do back. A espera é conferida pelo estado da API e pela seção **Dependências**, não por ver "Aguardando dependências"; o cancelamento durante a espera só roda no simulado, e o dataset em uso é só a recusa.

   No simulado, a API do épico 13 (`e2e/support/dependencies-simulation.ts`, com as execuções em `dependencies-simulation-runs.ts` e as versões em `dependencies-simulation-versions.ts`) responde com os exemplos do contrato e guarda o rascunho, as execuções e as versões de cada workflow: a origem só termina quando o teste manda (`finishOrigin`, `abortOrigin`), e `publishOriginV2` faz as vezes de quem publica a v2 dela. O roteiro curto, com a mesma API, está em `e2e/support/dependencies-module.spec.ts`.

   No simulado, o ciclo da propagação (épico 14) é de `e2e/support/versions-simulation-propagation.ts`, dentro da API das versões: `seedPropagation()` cria a origem, o fechamento, o fechamento da rede e o resumo, e a lista dos dependentes segue as origens de cada execução e o relógio da simulação.

2. Exporte o endereço da API (sem o `/v1`) e as contas que o `prepare-local` imprime (também em `../backend/docs/ambientes.md`):

```bash
export E2E_API_URL=http://localhost:8000
export E2E_ADMIN_EMAIL=admin@demo.local
export E2E_ADMIN_PASSWORD=demo-admin-local
export E2E_TWO_TENANTS_EMAIL=dois.tenants@demo.local
export E2E_TWO_TENANTS_PASSWORD=demo-dois-tenants-local
export E2E_AUDITOR_EMAIL=auditor@demo.local
export E2E_AUDITOR_PASSWORD=demo-auditor-local
export E2E_APPROVER_PASSWORD=demo-aprovador-local
export E2E_OPERATOR_PASSWORD=demo-operador-local
export E2E_CONFIGURATOR_PASSWORD=demo-configurador-local
export E2E_BUSINESS_TIMEZONE=America/Sao_Paulo
export FLUXO_BACKEND_DIR=../backend
export E2E_SAMPLE_READ_PASSWORD=exemplo_leitura_local
export E2E_SAMPLE_WRITE_PASSWORD=exemplo_escrita_local
```

No PowerShell: `$env:E2E_API_URL='http://localhost:8000'`, e assim por diante.

| Variável do e2e | Obrigatória | O que é |
|---|---|---|
| `E2E_API_URL` | sim | Endereço da API, sem o `/v1`. |
| `E2E_ADMIN_EMAIL` | não (padrão `admin@demo.local`) | E-mail do Admin de demonstração. |
| `E2E_ADMIN_PASSWORD` | sim | Senha do Admin de demonstração. |
| `E2E_TWO_TENANTS_EMAIL`, `E2E_TWO_TENANTS_PASSWORD` | sim | Conta com acesso aos dois tenants de demonstração (troca de tenant). |
| `E2E_AUDITOR_EMAIL` | não (padrão `auditor@demo.local`) | E-mail do Auditor de demonstração (o editor só para leitura, épico 4). |
| `E2E_AUDITOR_PASSWORD` | sim | Senha do Auditor de demonstração (`demo-auditor-local` no ambiente local). |
| `E2E_APPROVER_EMAIL` | não (padrão `aprovador@demo.local`) | E-mail do Aprovador de demonstração (prévia e Calcular sem editar, épico 5). |
| `E2E_APPROVER_PASSWORD` | sim | Senha do Aprovador de demonstração (`demo-aprovador-local` no ambiente local). |
| `E2E_OPERATOR_EMAIL` | não (padrão `operador@demo.local`) | E-mail do Operador de demonstração (dispara e acompanha execuções, épico 6). |
| `E2E_OPERATOR_PASSWORD` | sim | Senha do Operador de demonstração (`demo-operador-local` no ambiente local). |
| `E2E_CONFIGURATOR_EMAIL` | não (padrão `configurador@demo.local`) | E-mail do Configurador de demonstração (envia o arquivo de referência e simula, épico 7). |
| `E2E_CONFIGURATOR_PASSWORD` | sim, no épico 7 | Senha do Configurador de demonstração (`demo-configurador-local` no ambiente local). |
| `E2E_BUSINESS_TIMEZONE` | não (padrão `America/Sao_Paulo`) | O fuso dos agendamentos, igual ao `FLUXO_BUSINESS_TIMEZONE` do back: o teste marca o agendamento para o minuto seguinte nele. |
| `FLUXO_BACKEND_DIR` | não (padrão `../backend`) | A pasta do back: o contrato, o `tests/fixtures/reference_campaign/expected.csv` (épicos 7 e 10), o `test_cases_versions.txt` (os testes do cliente, épico 10), o `fatores.xlsx` (o arquivo corrigido) e o `expected_reprocessing.csv` (épico 11). |
| `E2E_SHELL_URL` | não (padrão `http://localhost:5173`) | Endereço do casca que o Playwright abre. |
| `E2E_SAMPLE_HOST` | não (padrão `127.0.0.1`) | Host do banco de exemplo (`postgres-sample`), visto pela **API** (é ela que conecta, não o navegador). |
| `E2E_SAMPLE_PORT` | não (padrão `5434`) | Porta do banco de exemplo (`FLUXO_SAMPLE_POSTGRES_PORT` do back). |
| `E2E_SAMPLE_DATABASE` | não (padrão `exemplo`) | Nome do banco de exemplo. |
| `E2E_SAMPLE_READ_USER` | não (padrão `exemplo_leitura`) | Usuário só de leitura: a conexão com ele é salva. |
| `E2E_SAMPLE_READ_PASSWORD` | sim | Senha do usuário só de leitura (`exemplo_leitura_local` no ambiente local). |
| `E2E_SAMPLE_WRITE_USER` | não (padrão `exemplo_escrita`) | Usuário que pode gravar: a conexão com ele precisa ser recusada (`connection_not_read_only`). |
| `E2E_SAMPLE_WRITE_PASSWORD` | sim | Senha do usuário que pode gravar (`exemplo_escrita_local` no ambiente local). |

As variáveis do e2e estão em inglês desde a F42 (eram `E2E_ADMIN_SENHA`, `E2E_DOIS_TENANTS_EMAIL`, `E2E_DOIS_TENANTS_SENHA` e `E2E_CASCA_URL`). As credenciais do banco de exemplo estão no `../backend/docs/ambientes.md` ("Banco de exemplo e SQL Server"); só os testes do Catálogo (`e2e/epic-3/`) as pedem, e as senhas não têm padrão, como as das contas.

3. Rode:

```bash
pnpm e2e:real
```

- **Só `E2E_API_URL` basta para o endereço.** O `playwright.config.ts` compila o casca e sobe a página de teste com `VITE_API_URL` igual a `E2E_API_URL`. Se já houver um casca aberto em `localhost:5173` (até um `pnpm dev`), ou uma página de teste em `localhost:5274`, o Playwright os reaproveita com o `VITE_API_URL` que tiverem. Se o casca chamar outra API, os testes reprovam e dizem isso. Nesse caso, feche esse servidor. Um `pnpm dev` reaproveitado também deixa os testes bem mais lentos (veja acima).
- **O casca usa o pacote compilado.** O `apps/shell` importa o `@fluxo/react` do `dist/`; o `pnpm e2e`, o `pnpm e2e:real` e o `pnpm e2e:visual` recompilam o `dist` sozinhos quando ele está mais velho que o código do pacote, sem `pnpm build` antes.
- **Limite de logins por IP.** A suíte faz cerca de 27 logins por minuto do mesmo IP, e o back aceita 20 por padrão. Suba a `api` com `FLUXO_LOGIN_IP_LIMIT_PER_MIN=1000`: nenhum fluxo testa esse limite. Com o limite padrão, parte dos logins recebe `429 too_many_attempts`. As tentativas ficam gravadas no banco, então reiniciar a API não zera a contagem.
- **O teste de bloqueio não atinge as contas acima.** Ele erra a senha de um e-mail novo a cada rodada.
- **Os testes do Catálogo deixam dados no tenant de demonstração.** Cada rodada cria conexões, datasets, variáveis e arquivos Excel com um sufixo novo no nome (`Exemplo e2e 1a2b3c4d`), sem apagar os das rodadas anteriores. A planilha enviada é escrita pelo próprio teste (`e2e/epic-3/support/workbook.ts`), com os tipos que o back deve inferir em cada coluna.
- **Os testes dos workflows (`e2e/epic-4/`) usam a "Pontuação de exemplo" do `prepare-local` só para ler.** "Calcular" com `valor_item` 1.500,00, categoria A e meta verdadeira tem de mostrar `pontos` 225,00 e "Regra 2" (o motor do back). O Auditor abre o mesmo workflow só para leitura. Os fluxos que mudam o rascunho (erro de tipo, política "Única", duas abas, recarregar) criam, pela API, uma cópia com sufixo novo no nome (`Pontuação única e2e 1a2b3c4d`), sem apagar as das rodadas anteriores.
- **A senha da conexão nunca volta.** O teste `e2e/epic-3/credential-never-returned.spec.ts` lê o corpo de todas as respostas da API depois do login (salvar, abrir a conexão de novo, testar, recarregar a página) e reprova se alguma trouxer a senha; confere também que a tela, os campos e o armazenamento do navegador não a guardam.

No modo simulado (`pnpm e2e`), o Catálogo é simulado por `e2e/epic-3/support/simulation.ts`, com as mesmas tabelas, view e colunas do `postgres-sample` (o `docker/postgres-sample/init.sql` do back). A planilha não é lida de verdade: a simulação devolve os tipos que o teste declarou para aquele arquivo. Quem prova a inferência é o modo real.

Os workflows são simulados por `e2e/epic-4/support/simulation.ts`, que começa com a "Pontuação de exemplo" do `prepare-local` (o rascunho do exemplo do contrato) e guarda a revisão do rascunho como o back (`409 draft_conflict` na aba atrasada). A análise e o "Calcular" passam por uma leitura pequena da linguagem de fórmula, só para os testes (`e2e/epic-4/support/formula.ts` e `engine.ts`): cobre o que os fluxos do épico 4 usam (contas exatas, `ARRED`, `MÍN`, `SOMA`, `EXISTE`, as células da Tabela de Decisão e o erro de tipo de texto em conta). Quem prova o motor de verdade é o modo real.
