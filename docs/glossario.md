# Glossário do código do front: português → inglês

Dicionário dos nomes do front depois da regra do dono de 2026-11-16: **todo o código em inglês; os textos para pessoas continuam em português** (ADR [0031](adr/0031-codigo-em-ingles.md), que segue a [0047 do back](../../backend/docs/adr/0047-codigo-em-ingles.md); decisão E3-20 do `docs/plano.md`).

- **O que está aqui:** os nomes que **não são da API**: verticais e pastas, arquivos, componentes, props e os valores delas, hooks, tipos, classes `fc-`, tokens `--fc-*`, rotas da URL, chaves de cache, scripts e os nomes do e2e.
- **Nomes da API** (caminhos, campos, códigos de erro, permissões, tipos de evento, esquemas, cookie): ficam no [`../backend/docs/glossario.md`](../../backend/docs/glossario.md). Desde a F42, o código do front usa os nomes da API em inglês, como o contrato da B48 (veja [Nomes da API no front](#nomes-da-api-no-front)).
- **Como ler:** cada linha é um conceito. A coluna "Português" traz o nome de antes da F41; a coluna "Inglês", o nome a usar. Código novo usa só a coluna "Inglês".
- **Nome que não está aqui:** componha pelo [vocabulário](#vocabulário-do-front) e pelo vocabulário do glossário do back, seguindo as [regras de forma](#regras-de-forma). Se nenhum dos dois resolver, o nome novo entra aqui na mesma tarefa.
- **Um termo por conceito**, como no back: o mesmo conceito tem o mesmo nome na API e no front (`role`, `user`, `session`, `api key`, `authorized domain`, `access event`).

## Regras de forma

| Regra | Exemplo |
|---|---|
| Componente, tipo e interface em `PascalCase`; as props de um componente em `<Componente>Props` | `NewApiKeyDialog`, `TableColumn`, `ButtonProps` |
| Hook com `use` + verbo ou substantivo em `camelCase` | `useSession`, `useCreateApiKey`, `useApiKeyList` |
| Função, variável e prop em `camelCase`; constante de módulo em `UPPER_SNAKE_CASE` | `groupBySection`, `onSessionExpired`, `NO_PERMISSION_MESSAGE` |
| Callback de prop com `on` + evento; função interna que trata o evento com `handle` | `onClose`, `onTabChange`; `handleKeyDown`, `handleClick` |
| Booleano como adjetivo, particípio ou `has`/`is` | `open`, `loading`, `disabled`, `hasPermission`, `isApiCall` |
| Valor de prop e de união de literais em minúsculas, em inglês | `variant="secondary"`, `theme="dark"`, `side="top"` |
| Arquivo de componente com o nome do componente; os demais em `camelCase` ou `kebab-case`, como já estavam | `ApiKeys.tsx`, `queries.ts`, `access-events.css` |
| Pasta e vertical em `kebab-case`, no singular para área e no plural para coleção | `admin/users`, `session/sign-in`, `test-cases` |
| Apoio de teste em `<nome>.test-support.ts(x)` (não é teste, não vai para o pacote) | `users.test-support.tsx` |
| Classe CSS: `fc-` + inglês em `kebab-case`, com o bloco na frente (`fc-<bloco>-<parte>-<estado>`) | `fc-button-primary`, `fc-sidebar-item-icon` |
| Token CSS: `--fc-` + inglês (os tokens já nasceram em inglês e não mudam) | `--fc-primary`, `--fc-text-secondary` |
| Atributo `data-` próprio: `data-fc-` + inglês | `data-fc-portals`, `data-fc-api-key-actions` |
| Rota da URL e chave de cache em inglês, em `kebab-case` | `/admin/users`, `['admin', 'api-keys']` |
| Script do `package.json` em inglês, `verbo:objeto` | `generate:api`, `e2e:real` |
| Texto para pessoas fica em pt-BR: rótulos, títulos, mensagens, `aria-label`, `placeholder`, descrições de `describe`/`it`/`test`, mensagens de erro lançadas, textos da página de teste | `label="Nome"`, `it('mostra o estado vazio')` |

## Exceções

| Nome | Por quê |
|---|---|
| `@fluxo/react`, `FluxoCalculo`, `FluxoCalculoProps`, prefixo `Fluxo` em tipos públicos (`FluxoScreen`, `FluxoTheme`, `FluxoNavigation`, `FluxoEvent`, `FluxoRoot`, `FluxoModule`, `FluxoBrand`, `useFluxoPortal`) | nome do produto (E3-15) |
| Prefixos `fc-` (classes), `--fc-` (tokens), `data-fc-` (atributos), `fc_` (cookies) | prefixos do produto (E3-15) |
| `VITE_AMBIENTE` e os valores dele (`local`, `homologacao`, `producao`) | variável dos environments do GitHub (`.github/workflows`, fora da F41); muda junto com o deploy |
| Nomes dos papéis iniciais, tenants e contas de demonstração (`Admin`, `Configurador`, `Demonstração`, `Outra Empresa`) usados como chave ou dado nos testes | são dados (texto), não código |

## Verticais e pastas

Fixados pela E3-20 do `docs/plano.md`.

| Português | Inglês |
|---|---|
| `administracao` | `admin` |
| `administracao/integracao` | `admin/integration` |
| `administracao/papeis` | `admin/roles` |
| `administracao/seguranca` | `admin/security` |
| `administracao/usuarios` | `admin/users` |
| `api/cliente` | `api/client` |
| `api/consultas` | `api/queries` |
| `api/gerado` | `api/generated` (arquivo `schema.ts`) |
| `auditoria` | `audit` |
| `auditoria/acessos` | `audit/access` |
| `catalogo` | `catalog` |
| `design-system/exibicao` | `design-system/display` |
| `design-system/formulario` | `design-system/form` |
| `design-system/raiz` | `design-system/root` |
| `design-system/tipografia` | `design-system/typography` |
| `estados` | `states` |
| `execucoes` | `executions` |
| `inicio` | `home` |
| `modulo` | `module` |
| `modulo/avulso` | `module/standalone` |
| `modulo/casca` | `module/shell` |
| `modulo/incorporado` | `module/embedded` |
| `modulo/roteador` | `module/router` |
| `notificacoes` | `notifications` |
| `sessao` | `session` |
| `sessao/entrar` | `session/sign-in` |
| `sessao/redefinir` | `session/reset-password` |
| `testes` | `test-cases` |
| `api`, `design-system`, `design-system/tokens`, `editor`, `formula`, `workflows` | ficam |
| `apps/casca` (pacote `casca`) | `apps/shell` (pacote `shell`) |
| `e2e/apoio` | `e2e/support` |
| `e2e/epico-1`, `e2e/epico-2` | `e2e/epic-1`, `e2e/epic-2` |
| `e2e/epico-2/apoio` | `e2e/epic-2/support` |
| `scripts/gerar-api.mjs` | `scripts/generate-api.mjs` |

## Arquivos

Os componentes ficam no arquivo de mesmo nome (`Admin.tsx`, `ApiKeys.tsx`, `ResetLinkDialog.tsx`…). Os demais:

| Português | Inglês |
|---|---|
| `consultas.ts` | `queries.ts` |
| `mensagens.ts` | `messages.ts` |
| `icones.tsx` | `icons.tsx` |
| `datas.ts` | `dates.ts` |
| `origem.ts` | `origin.ts` |
| `parametros.ts` | `parameters.ts` |
| `periodo.ts` | `period.ts` |
| `tiposEvento.ts` | `eventTypes.ts` |
| `erroApi.ts` | `apiError.ts` |
| `criarClienteApi.ts` | `createApiClient.ts` |
| `criarQueryClient.ts` | `createQueryClient.ts` |
| `estruturaCampo.tsx` | `fieldStructure.tsx` |
| `telas.tsx` | `screens.tsx` |
| `encerramento.ts` | `sessionEnd.ts` |
| `EstadosModulo.tsx` | `ModuleStates.tsx` |
| `TelasAvulsas.tsx` | `StandaloneScreens.tsx` |
| `cacheSessao.ts` | `sessionCache.ts` |
| `mutacoes.ts` | `mutations.ts` |
| `useSessao.ts` | `useSession.ts` |
| `redefinicao.ts` | `passwordReset.ts` |
| `mensagensRedefinicao.ts` | `resetPasswordMessages.ts` |
| `mensagemErroLogin.ts` | `signInErrorMessage.ts` |
| `useLarguraEstreita.ts` | `useNarrowWidth.ts` |
| `*.test.apoio.ts(x)` | `*.test-support.ts(x)` |
| `ambiente.ts` (casca) | `environment.ts` |
| `teste-incorporacao.html`, `teste-incorporacao.tsx` | `embed-test.html`, `embed-test.tsx` |
| `vite.incorporacao.config.ts` | `vite.embed.config.ts` |
| `api-simulada.ts`, `simulacao.ts`, `contrato.ts`, `telas.ts` (e2e) | `simulated-api.ts`, `simulation.ts`, `contract.ts`, `screens.ts` |
| CSS: `botao.css`, `caixa.css`, `caixa-selecao.css`, `campo.css`, `selecao.css`, `aviso.css`, `carregando.css`, `dialogo.css`, `dica.css`, `estado-vazio.css`, `marcadores.css`, `tabela.css`, `raiz.css`, `tipografia.css`, `casca.css`, `incorporado.css`, `modulo.css`, `inicio.css`, `entrar.css`, `redefinir.css`, `administracao.css`, `acessos.css`, `auditoria.css`, `integracao.css`, `papeis.css`, `seguranca.css`, `usuarios.css` | `button.css`, `card.css`, `checkbox.css`, `field.css`, `select.css`, `notice.css`, `loading.css`, `dialog.css`, `tooltip.css`, `empty-state.css`, `markers.css`, `table.css`, `root.css`, `typography.css`, `shell.css`, `embedded.css`, `module.css`, `home.css`, `sign-in.css`, `reset-password.css`, `admin.css`, `access-events.css`, `audit.css`, `integration.css`, `roles.css`, `security.css`, `users.css` |
| testes e2e: `login`, `sair`, `senha-errada-e-bloqueio`, `troca-de-tenant`, `csrf`, `auditoria-de-acessos`, `chave-api-e-incorporacao`, `configuracao-de-seguranca`, `configurador-e-link-de-redefinicao`, `cors-dominio-nao-autorizado`, `papel-personalizado`, `exemplos-contrato` | `login`, `sign-out`, `wrong-password-and-lock`, `tenant-switch`, `csrf`, `access-audit`, `api-key-and-embed`, `security-settings`, `configurator-and-reset-link`, `cors-unauthorized-domain`, `custom-role`, `contract-examples` |

## Interface pública do pacote

Muda na versão maior da F41 (changeset `.changeset/f41-codigo-em-ingles.md`).

| Português | Inglês |
|---|---|
| `<Inicio>`, `InicioProps` | `<Home>`, `HomeProps` |
| `<Administracao>`, `AdministracaoProps` | `<Admin>`, `AdminProps` |
| `<Auditoria>`, `AuditoriaProps` | `<Audit>`, `AuditProps` |
| `TelaAvulsaProps` | `StandaloneScreenProps` |
| `<Entrar>`, `EntrarProps` (prop `onEntrar`) | `<SignIn>`, `SignInProps` (prop `onSignIn`) |
| `<RedefinirSenha>`, `RedefinirSenhaProps` (prop `onSalvar`) | `<ResetPassword>`, `ResetPasswordProps` (prop `onSave`) |
| `Sessao` | `Session` |
| prop `tela` (tipo `TelaFluxo`) | prop `screen` (tipo `FluxoScreen`) |
| valores de `tela`: `inicio`, `auditoria`, `administracao`, `usuarios`, `papeis`, `integracao`, `seguranca` | valores de `screen`: `home`, `audit`, `admin`, `users`, `roles`, `integration`, `security` |
| prop `tema` (tipo `TemaFluxo`): `'claro' \| 'escuro' \| 'sistema'` | prop `theme` (tipo `FluxoTheme`): `'light' \| 'dark' \| 'system'` |
| prop `navegacao` (tipo `NavegacaoFluxo`): `'url' \| 'memoria'` | prop `navigation` (tipo `FluxoNavigation`): `'url' \| 'memory'` |
| prop `onEvento` (tipo `EventoFluxo`) | prop `onEvent` (tipo `FluxoEvent`) |
| prop `onSessaoExpirada` | prop `onSessionExpired` |
| CSS publicado `@fluxo/react/estilos.css` | `@fluxo/react/styles.css` |
| raiz do módulo `.fc-raiz` (onde se sobrescrevem os tokens) | `.fc-root` |
| eventos (`EventoFluxo`): nenhum ainda | `FluxoEvent`: `{ type: 'version_published', workflowId, number }` (épico 10); os do épico 5 em diante nascem em inglês, `<resource>_<participle>` como no back |
| `<Reviews>` (épico 10), `ReviewsProps` | a tela Revisões sozinha; valor de `screen`: `reviews` |

## Rotas da URL

| Português | Inglês |
|---|---|
| `/entrar` (casca) | `/sign-in` |
| `/redefinir?token=…` (casca) | `/reset-password?token=…` (o back monta o link com ela desde a B49; a rota `/redefinir` saiu na F42) |
| `/inicio` | `/home` |
| `/auditoria` | `/audit` |
| `/administracao`, `/administracao/usuarios`, `/administracao/papeis`, `/administracao/integracao`, `/administracao/seguranca` | `/admin`, `/admin/users`, `/admin/roles`, `/admin/integration`, `/admin/security` |
| `/catalogo` (épico 3) | `/catalog` |
| (épico 11) | `/executions/:id/records/:resultKey/debug` (a Depurar, em tela cheia), `/states/:id?cascade=<id>` e `/states/:id?key=<JSON da chave>` (nascidas em inglês; ADR 0097) |
| (épico 10) | `/workflows/:id/versions`, `/workflows/:id/versions/:number`, `/workflows/:id/description`, `/reviews`, `/audit/configuration` (nascidas em inglês) |
| `teste-incorporacao.html` (página de teste) | `embed-test.html` |
| elemento `#raiz` do `index.html` | `#root` |

## Catálogo (épico 3)

Nomes nascidos já em inglês no épico 3 (F29 a F34), pelo vocabulário do back. Não há "português" de antes: a coluna da esquerda é o conceito.

| Conceito | Nome no código |
|---|---|
| tela do Catálogo, com as abas Conexões, Datasets e Arquivos | `<Catalog>`, `CatalogProps`, `CatalogTab` (`connections`, `datasets`, `files`), `CatalogLocation` (`tab`, `id`); `<Catalog>` avulso do pacote com `CatalogProps` de `StandaloneScreenProps` |
| permissões do Catálogo | `CATALOG_PERMISSION`, `CATALOG_TAB_PERMISSIONS` (todas `connections.view`) |
| conexões (aba Conexões) | `Connections`, `ConnectionList`, `ConnectionDetail`, `NewConnectionDialog`, `CredentialDialog`, `RenameConnectionDialog`, `DeleteConnectionDialog` |
| datasets (aba Datasets) | `Datasets`, `DatasetDetail`, `NewDatasetDialog`, `RenameDatasetDialog`, `DeleteDatasetDialog` |
| variáveis do dataset | `DatasetVariables`, `VariableDialog`, `DeleteVariableDialog`, `variableRules.ts` |
| colunas e rótulos de `DataType` | `ColumnsTable`, `DATA_TYPE_LABELS`, `dataTypeLabel`, `columnTypeLabel` (`catalog/columns/`) |
| arquivos Excel (aba Arquivos) | `ExcelFiles`, `ExcelFileList`, `ExcelFileDetail`, `UploadArea`, `NewSheetDatasetDialog`, `DeleteExcelFileDialog` |
| rotas da URL | `/catalog`, `/catalog/connections/:id`, `/catalog/datasets`, `/catalog/datasets/:id`, `/catalog/files`, `/catalog/files/:id` |
| valor de `screen` | `catalog` |
| chaves de cache | `['catalog', 'connections' \| 'datasets' \| 'files', …]` (ADR 0033) |
| pastas | `catalog/connections`, `catalog/datasets`, `catalog/files`, `catalog/columns` |
| ícone do menu | `CatalogIcon` (`module/icons.tsx`) |

## Workflows e editor (épico 4, F57)

Nomes nascidos já em inglês no épico 4, pelo vocabulário do back. A coluna da esquerda é o conceito.

| Conceito | Nome no código |
|---|---|
| tela de Workflows (lista, Visão geral e editor) | `<Workflows>`, `WorkflowsProps`, `WorkflowsLocation` (`view`: `list`, `overview`, `executions` ou `editor`; `id`); `<Workflows>` avulso do pacote com `WorkflowsProps` de `StandaloneScreenProps` |
| editor do workflow | `<Editor>`, `EditorProps` (`workflowId`, `onBack`, `onOpenWorkflows`), vertical `editor` |
| o módulo entrega o editor e o aviso ao `<Workflows>` | `renderEditor` (`WorkflowsEditorProps`), `renderUnsavedNotice` (`WorkflowsUnsavedNoticeProps`) |
| Início com os workflows recentes | `HomeScreenProps` (`onOpenWorkflow`, `onOpenWorkflows`), `RECENT_WORKFLOWS` |
| rotas da URL | `/workflows`, `/workflows/:id`, `/workflows/:id/editor` |
| valor de `screen` | `workflows` |
| rota em tela cheia (irmã do layout) | `ScreenDefinition.fullScreenPath`, `FullScreen` (`module/FullScreen.tsx`) |
| seletor "cliente › workflow" do menu lateral | `WorkflowContext` (`module/shell/WorkflowContext.tsx`) |
| ícones do menu | `WorkflowsIcon`, `OverviewIcon` (`module/icons.tsx`) |

## Fontes, grupos e execução unitária no editor (épico 5, F63 a F69)

Nomes nascidos já em inglês no épico 5, pelo vocabulário do back (`backend/docs/glossario.md`). A coluna da esquerda é o conceito. Tudo fica na vertical `editor`, uma sub-vertical por funcionalidade (E5-16).

| Conceito | Nome no código |
|---|---|
| sub-verticais do épico 5 | `editor/sources` (`batch-source`, `source-block`, `filters`), `editor/groups`, `editor/preview`, `editor/unit-run`, `editor/values` |
| fonte do lote (o dataset cujas linhas são os registros) | `batch_source` (`BatchSource`), `<BatchSourceProperties>`, `<BatchSourceBar>` |
| barra Fonte do lote (toma o lugar da barra Entradas no canvas) | `InputsBarNode` com `data.batchSource`, id `@inputs` (`INPUTS_ID`), item de seleção `{ type: 'inputs' }` |
| entradas declaradas × fonte do lote (origem dos valores) | `RecordsOrigin` (`declared` \| `batch`), em `properties/workflow` |
| chave do registro, filtros e ordenação da fonte do lote | `key`, `filters`, `order_by` (`BatchSourceFilter`, `BatchSourceOrder`); `renderFilters` (`BatchSourceFiltersProps`) |
| bloco Fonte (modo Linear \| Filtro) | `SourceNode` (`LinearSourceNode`, `FilterSourceNode`), `<SourceBlockProperties>`, `findSourceNode` |
| lista de filtros compartilhada | `<FilterList>`, `FilterEntry`, `FilterVariable` |
| botão Fonte da barra de ferramentas (escolhe o dataset antes de incluir) | `onAddSource`, `<NewSourceDialog>`, `newSourceBlock` (`canvas/`) |
| grupo (contêiner com Input derivado e Output) | `GroupNode` (`type: 'group'`, `collapsed`, `outputs`), `GroupInterface` (`groups` da análise), `<GroupProperties>`, `GroupBoxNode` |
| Agrupar, Desagrupar, "Mover para o grupo…", "Tirar do grupo" | `groupNodes`, `ungroup`, `moveToGroup`, `takeOutOfGroup` |
| propriedades do Cálculo, da Tabela, da Fonte, do grupo e da fonte do lote no painel | `PropertiesPanel` (`decisionTable`, `sourceBlock`, `group`, `batchSource`, `renderFilters`), `locateNode` |
| aba Prévia do painel inferior | `<PreviewPanel>`, `PREVIEW_TAB`, `canRunPreview`, `useLastPreview`, `Preview` |
| Calcular por registro (com fonte do lote) | `RecordRunPanel`, `record_key`, `useUnitRun`, `UnitRunTrace` |
| último cálculo em memória e valores no canvas | `useLastUnitRun`, `canvas/run-values` (`useRunValues`, `RunBanner`) |
| formatadores de valor (número e data) | `editor/values` (`formatApiNumber`, `readBrazilianNumber`, `formatDate`, `formatDateTime`) |

## Execução em lote e entrega em CSV (épico 6, F97 a F104)

Nomes nascidos já em inglês no épico 6, pelo vocabulário do back (`backend/docs/glossario.md`). A coluna da esquerda é o conceito. A vertical é `executions`, uma sub-vertical por tela (ADRs 0062 e 0063).

| Conceito | Nome no código |
|---|---|
| sub-verticais do épico 6 | `executions/api`, `executions/parameter-form`, `executions/list`, `executions/trigger`, `executions/detail`, `executions/records`; no editor, `editor/parameters` |
| execução em lote | `Execution` (`ExecutionStatus`, `NewExecution`), `useExecution`, `useExecutionList`, `useTriggerExecution` |
| chaves de cache | `['executions']` (`EXECUTIONS_KEY`), `['executions', 'list', filter]` (`executionListKey`), `['executions', id]` (`executionKey`) e, sob ela, os registros e o trace de cada uma |
| lista de execuções (do tenant e do workflow, o mesmo componente) | `<ExecutionList>` (`workflowId`, `onOpenExecution`, `onOpenProblems`), `<WorkflowExecutions>` (`workflows/overview`) |
| Executar lote (botão e diálogo) | `<TriggerExecution>`, `<TriggerExecutionDialog>`, `EXECUTIONS_TRIGGER_PERMISSION` (`executions.trigger`) |
| painel da execução | `<ExecutionPanel>` (`executionId`, `renderRecordTrace`), `EXECUTIONS_TRACES_PERMISSION` (`traces.view`) |
| o trace de um registro vem do editor pelo módulo | `renderRecordTrace` (`RenderRecordTrace`, `RecordTraceRenderProps`), `UnitRunResult` (exportado por `editor/index.ts`) |
| formulário dos parâmetros de uma execução | `<ParameterForm>`, `useParameterForm`, `readParameters`, `WorkflowParameter` |
| abrir o painel de uma execução, da lista, do disparo, do editor e da Visão geral | `onOpenExecution` (`WorkflowsProps`, `EditorProps`, `WorkflowOverviewProps`, `EditorBarProps`) |
| abrir a lista de execuções de um workflow | `onOpenExecutions` (`WorkflowOverviewProps`), `WorkflowsLocation` com `view: 'executions'` |
| telas do módulo | `RoutedExecutions` (`standalone`), `RoutedWorkflows` (`executions`) (`module/screens.tsx`) |
| permissão de ver as execuções (uma só, em `workflows/overview`) | `EXECUTIONS_VIEW_PERMISSION` (`executions.view`) |
| lista e painel das execuções, avulsos | `<Executions>`, `ExecutionsProps` (`module/standalone`), pedem `executions.view` |
| `<Workflows>` avulso ligado às execuções | `WorkflowsWithExecutions` (`module/screens.tsx`): o painel volta à origem (estado `from` da navegação), e sem `executions.view` não abre |
| rotas da URL | `/executions`, `/executions/:id`, `/workflows/:id/executions` |
| valor de `screen` | `executions` |
| ícone do menu | `ExecutionsIcon` (`module/icons.tsx`) |
| item Execuções do menu do workflow | `allowsExecutions` (`module/shell/ShellLayout.tsx`) |

## Pré-validação, agendamento e arquivo de referência (épico 7, F122 a F131)

Nomes nascidos já em inglês no épico 7, pelo vocabulário do back (`backend/docs/glossario.md`). A coluna da esquerda é o conceito. As verticais novas são `test-cases` e `notifications` (já previstas na tabela de verticais), e as sub-verticais `executions/schedules` e `executions/comparison` (ADRs 0075 e 0077).

| Conceito | Nome no código |
|---|---|
| agendamento (`Schedule`) e recorrência (`Recurrence`: `daily`, `weekly`, `monthly`) | `Schedule`, `Recurrence`, `recurrenceText` (`executions/schedules`) |
| aba Agendamentos (global e do workflow, o mesmo componente) | `<ScheduleList>` (`workflowId`, `onOpenExecution`), `ScheduleListProps` |
| diálogo de Novo agendamento e de Editar agendamento | `<ScheduleDialog>`, `ScheduleDialogProps`, `DeleteScheduleDialog` |
| "Próxima execução: 01/12 às 02:00 · Fechamento mensal" na Visão geral | `<NextScheduledRun>` (`workflowId`), `NextScheduledRunProps` |
| permissão de agendar | `EXECUTIONS_SCHEDULE_PERMISSION` (`executions.schedule`) |
| chaves de cache dos agendamentos | `SCHEDULES_KEY` (`['executions', 'schedules']`), `scheduleListKey` |
| abas Execuções \| Agendamentos da tela de execuções | `ExecutionsTabs` (`module/ExecutionsTabs.tsx`, a do cliente), `WorkflowExecutionsTab` (`workflows/overview`, a do workflow: `executions` ou `schedules`), `WorkflowsLocation` com `view: 'executions'` e `tab` |
| rotas da aba Agendamentos | `/executions/schedules`, `/workflows/:id/executions/schedules` |
| tela Testes do workflow (arquivo de referência) | `<TestCases>` (`workflowId`, `onOpenExecution`), `TestCasesProps`, `test-cases/reference-files` (`ReferenceFiles`, `UploadArea`, `SimulateDialog`, `DeleteReferenceFileDialog`) |
| arquivo de referência | `ReferenceFile`, `referenceFilesKey` (`['test-cases', workflowId, 'reference-files']`), `TEST_CASES_KEY` |
| permissões do arquivo e da simulação | `TEST_CASES_EDIT` (`test_cases.edit`), `SIMULATIONS_RUN` (`simulations.run`) |
| rota da tela Testes | `/workflows/:id/tests` (`workflows.view`) |
| item Testes do menu do workflow | `TestsIcon` (`module/icons.tsx`), `SidebarItem` (`module/shell/ShellLayout.tsx`) |
| comparação com o arquivo de referência no painel | `<ReferenceComparison>`, `executions/comparison` |
| sino de alertas | `<NotificationBell>` (`onOpenExecution`, `onOpenSchedules`), `NotificationBellProps`, `NOTIFICATIONS_KEY`, `NOTIFICATION_LIST_KEY`, `NOTIFICATIONS_REFRESH_MS` |
| onde o módulo põe o sino (só com `executions.view`) | `NotificationBellSlot`, `hasNotificationBell` (`module/NotificationBellSlot.tsx`); classes `fc-content-bar` (casca) e `fc-embedded-bell` (incorporado) |
| destinos dos links do sino | `executionPath`, `schedulesPath` (`module/screens.tsx`): a execução (`/executions/:id`) e a aba Agendamentos |
| barra do conteúdo do casca (56 px, só com o sino neste épico) | `.fc-shell-body`, `.fc-content-bar` (`module/shell/shell.css`) |

## Fonte Múltiplo e agregações (épico 8, F141 a F149)

Nomes nascidos já em inglês no épico 8, pelo vocabulário do back (`backend/docs/glossario.md`). A coluna da esquerda é o conceito. Nenhuma vertical nova: tudo fica em `editor`, `formula` e `executions`, nas sub-verticais do épico 5 (E8-17).

| Conceito | Nome no código |
|---|---|
| Fonte Múltiplo (bloco Fonte que traz vários itens por registro) | `SourceNode` com `mode: 'multiple'`; rótulo "Fonte Múltiplo" (`blockKindLabel`, `MULTIPLE_SOURCE_TOOL_LABEL`), categoria `--fc-cat-multi` (`data-kind="multiple"`) |
| lista (o nome do múltiplo, mostrado com `[]`: `pontuacoes[]`) | `list_name`; os campos da lista têm `cardinality: 'multiple'` e `list` nos `symbols`; `suggestListName` |
| item (uma linha da lista, para um registro) | `items`, `items_count`, `items_hash`, `items_truncated` (`TraceSourceNode`); `item_rows` e `max_items_keys` na prévia; `<RecordItemsTable>` (`editor/unit-run`) |
| quando a lista vem vazia | `no_items`: `empty_list` (Lista vazia), `error` (Gerar erro), `discard` (Descartar o registro) |
| limite de itens por registro (1 a 10.000, padrão 10.000) | `row_limit`; contagem `item_limit_exceeded` |
| registro atual (o próprio registro da fonte do lote, só quando o dataset é o dela) | `current_record`: `exclude` (Excluir, padrão) ou `include` (Incluir) |
| `onde` (filtro dentro de uma agregação) e `e` | palavras-chave da fórmula, em `cat-decision`; bloco `where` do `GET /v1/formula-language`; `where_outside_aggregation` (`formula/`) |
| filtro com variável do registro | valor do filtro igual ao nome de uma variável (`values: ['loja_id']`); problemas `filter_type_mismatch` e `not_visible` |
| data relativa ("Nos últimos 30 dias antes de Hoje") | operador `last_days`, `values: ['30']` (1 a 3.650) |
| âncora da data relativa | `anchor`: `null` (Hoje) ou `@periodo.inicio` / `@periodo.fim` (`FilterEntry`, `editor/sources/filters`) |
| escolha do valor do filtro | seletor "Comparar com": Valor \| Variável \| Data relativa (`SourceFilterList`) |
| diálogo de fonte nova com os três modos | `<NewSourceDialog>` (`initialMode`, `onCreate(chosen, variables, setup)`), `SourceModeChoice`, `NewSourceLinkFields`, `withNewSourceSetup` |
| contagens do múltiplo na prévia | `found`, `no_items`, `item_limit_exceeded`, `items`, `max_items`, `avg_items` (`Preview['sources']`) |
| contagens do múltiplo no painel da execução | seção Fontes (`source_counts`, `<SourceCounts>`), com a cor de aviso quando sem itens ou acima do limite passa de 0 |
| nota dos níveis do trace sem os itens | `ITEMS_ONLY_IN_FULL_NOTE` ("Os itens só ficam guardados no nível de trace completo.") |
| campanha de referência com o histórico | workflow "Campanha de referência — histórico": bloco `Pontuações anteriores` (lista `pontuacoes[]`) no grupo "Pontuação", `EXISTE(pontuacoes[] onde campanha_id = 1)` na Tabela "Recorrência" |
| API simulada do histórico (e2e) | `HistorySimulation`, `historyPreview`, `historyUnitRun`, `analyze` (`e2e/support/history-*.ts`); fixture `history` |
| versão do esquema do rascunho | `schema_version: 5` (constante única do editor; lê de 1 a 5) |

## Bloco de Estado e extrato (épico 9, F156 a F165)

Nomes nascidos já em inglês no épico 9, pelo vocabulário do back (`backend/docs/glossario.md`). A coluna da esquerda é o conceito. A vertical nova é `states` (ADR 0081), com as sub-verticais `api`, `list`, `detail`, `statement`, `adjustment` e `cascade`; o bloco no editor fica em `editor/states` (ADR 0083).

| Conceito | Nome no código |
|---|---|
| estado (valor guardado entre as execuções, global ou por chave) | `State` (a tela, com `current`, `keys_count` e `lock`) e `StateDefinition` (o que o editor lê, sem o valor); `NewState`, `StateUpdate`; vertical `states`; rota `/states` |
| bloco de Estado | `StateNode` (`type: 'state'`: `state_id`, `key`, `update`, `outputs`, `rounding_mode`); categoria `--fc-cat-state` (`data-kind="state"`); rótulo "Estado"; `StateBlockProperties`, `NewStateBlockDialog`, `StateDialog` (`editor/states`) |
| chave do estado (até 3 partes: texto, inteiro ou data) | `State.key` (`StateKeyPart`: `name`, `type`); no bloco, `key: [{ part, variable }]` (`StateKeyLink`) |
| valor inicial (fixo ou de um dataset; só vale enquanto o estado ou a chave não tem valor) | `initial_value`: `kind: 'fixed'` (`value`) ou `kind: 'dataset'` (`dataset_id`, `variable_id`, `key_variable_ids`, `filters`) |
| valor atual (o último valor guardado, com a versão) | `current` (`StateCurrent`: `value`, `version`, `updated_at`); `<CurrentValue>` (`states/detail`) |
| valores por chave | `GET /v1/states/{id}/values` (`StateValue`: `key`, `value`, `version`); `useStateValues`; `<StateValues>` |
| nomes do valor do estado na fórmula | `estado` (regra de atualização), `estado_antes` e `estado_depois` (saídas); `Symbol.origin: 'state_value'` com `scope: 'update' \| 'outputs'`; as saídas do bloco têm `origin: 'state'`; `StateFormulaField` (`stateField`, `formula/`) |
| extrato (o histórico de linhas de um estado, da mais nova para a mais velha) | `StatementLine` (`version`, `origin`, `before`, `after`, `by`, `reason`); `GET /v1/states/{id}/statement`; `useStatement`; `<Statement>` (`states/statement`) |
| origem de uma linha do extrato | `StatementOrigin.kind`: `initial` (Valor inicial), `record` (Execução 3f2a1c), `adjustment` (Ajuste; "Ajuste pela cascata" quando há `cascade_simulation_id`) |
| ajuste (mudar o valor à mão, com motivo) | `NewStateAdjustment` (`key`, `expected_version`, `value`, `reason`, `cascade_simulation_id`); `POST /v1/states/{id}/adjustments`; `<AdjustValueDialog>` (`states/adjustment`); permissão `states.adjust`; rótulo "Ajustar valor" |
| conflito de versão no ajuste | `409 state_version_conflict` (`current`); `409 state_locked`; `409 state_not_initialized` |
| trava (a execução que segura o estado enquanto o aplica) | `lock` (`StateLockRef`: `execution_id`, `acquired_at`) no estado; `state_application.lock` (`StateApplicationLock`) na execução; "● Aplicando" |
| aplicação do estado (a fase da execução que grava os valores) | `state_application` (`StateApplicationSummary`); status `applying_state` e `awaiting_state` (Aguardando estado); `<StateSection>`, `<StateTrace>` (`executions`) |
| simulação de cascata (refaz as execuções seguintes com outro valor de partida) | `CascadeSimulation` (`status`: `pending`, `running`, `completed`, `failed`); `POST /v1/states/{id}/cascade-simulations`; `GET /v1/cascade-simulations/{id}`; `<CascadeDialog>`, `<CascadeSimulationView>` (`states/cascade`); rota `/states/:id/cascades/:cascadeId`; rótulo "Simular cascata" |
| passo da simulação (uma execução ou um ajuste da cadeia) | `CascadeStep` (`index`, `kind`: `execution` \| `adjustment`, `original`, `simulated`, `records`); `<CascadeSteps>`; "Ver registros" (`GET …/steps/{index}/records`, `CascadeRecord`) |
| proposta (o ajuste que a simulação sugere) | `proposed_adjustment` (`value`, `delta`) e `simulated_final`; `stale` quando o estado mudou depois da simulação ("Simular de novo") |
| execução de partida | `from_execution` e `from_execution_id`; `GET /v1/states/{id}/applications` (`StateApplication`) |
| Prévia do bloco de Estado | `Preview.state_blocks` (`PreviewStateBlock`: `keyed`, `start`, `end`, `keys`, `records_applied`, `initial_used`) |
| Calcular com o bloco de Estado | `TraceStateNode` (`state`: `TraceState` com `before`, `after`, `initial`, `applied`); prop `hideState` do `<UnitRunResult>` (a gaveta do trace mostra o Estado uma vez só) |
| ligações do módulo | `onOpenState` (`<ExecutionPanel>` e `<Editor>`); `<RoutedStates>`; `STATES_VIEW_PERMISSION` (`states.view`) |
| API simulada do épico 9 (e2e) | `StatesSimulation`, `analyzeWithStates`, `previewWithStates`, `unitRunWithStates` (`e2e/support/states-*.ts`); fixture `states` |
| versão do esquema do rascunho | `schema_version: 6` (constante única do editor; lê de 1 a 6) |

## Versões, aprovação, testes e descrição (épico 10, F170 a F181)

Nomes nascidos já em inglês no épico 10, pelo vocabulário do back (`backend/docs/glossario.md`). A coluna da esquerda é o conceito. Verticais novas: `reviews` (ADR 0089) e, dentro de `workflows`, `versions` e `description`; dentro de `test-cases`, `cases`, `runs` e `save-as-test`; dentro de `audit`, `configuration`; dentro de `formula`, `test-line`.

| Conceito | Nome no código |
|---|---|
| versão (o rascunho congelado e numerado: v1, v2…) | `WorkflowVersion` (`number`, `message`, `status`, `base_version`, `test_run`); `VersionStatus`: `in_review`, `approved`, `published`, `superseded`, `returned`; `VersionStatusBadge`; `WorkflowVersions` (a lista) e `VersionScreen` (a tela da versão); rota `/workflows/:id/versions/:number` |
| versão em produção (a publicada: a que roda os lotes e os agendamentos) | `Workflow.published_version` (`PublishedVersion`: `number`, `message`, `published_at`, `published_by`); "Versão em produção" na Visão geral; `409 published_version_changed`; `no_published_version` |
| versão aberta (a que ainda espera uma decisão: em revisão ou aprovada; só há uma por workflow) | `Workflow.open_version`; `409 version_open`; "v3 em revisão" |
| enviar para revisão | `POST /v1/workflows/{id}/versions` (`NewWorkflowVersion`: `revision`, `message`); `useSubmitVersion`; `SubmitVersionDialog`; permissão `versions.submit` |
| aprovar, devolver, publicar versão | `…/approval`, `…/return` (`{reason}`) e `…/publication`; `useApproveVersion`, `useReturnVersion`, `usePublishVersion`; permissões `versions.approve` e `versions.publish`; rótulos **Aprovar**, **Devolver**, **Publicar versão** |
| devolver (a versão volta a quem enviou, com o motivo) | `status: 'returned'` e `decision` (`by`, `at`, `reason`); `ReturnVersionDialog`; o sino avisa com `version_returned` |
| teste do workflow (uma linha com as entradas e as saídas esperadas, rodada no workflow inteiro) | `TestCase` (`name`, `line`, `origin`, `expected_revision`); `TestCases` (a tela `/workflows/:id/tests`) e `WorkflowTestCases` (a lista); `GET/POST /v1/workflows/{id}/test-cases`; permissões `test_cases.edit` e `client_test_cases.edit` |
| linha do teste (`valor_item = 10, uf = "PE" => pontos = 16.50`) | `TestCase.line`; a análise `POST …/test-cases/line-analysis` (`TestLineAnalysis`, `names`, `problems`); o editor da linha de `formula/test-line` |
| origem do teste (quem o escreveu) | `TestCaseOrigin`: `client` ("Cliente", do arquivo, com o SHA-256) e `configurator` ("Configurador") |
| justificativa (o motivo de mudar a saída esperada ou de apagar um teste) | `justification` no corpo (`JustificationRequired`, `422`); "Justificativa da mudança"; "saída esperada alterada" no histórico e na versão |
| rodada (a execução dos testes contra o rascunho ou contra uma versão) | `TestRun` (`target`: `DefinitionTarget` `draft` ou `version`, `ran_at`, `summary`, `results`); `TestResult` (`outcome`: `passed`, `failed`, `invalid`; `fields`, `error`, `warnings`, `trace`); `POST …/draft/test-runs`, `POST …/versions/{n}/test-runs`; `TestRunPanel`, `RunSummary`, `useTestRun`; **Rodar testes** |
| trace do teste | `TestResult.trace` (um `UnitRunTrace`); `RenderTestTrace` (`renderTrace`/`renderTestTrace`); no módulo, `renderTestTraceFor` e `TestTraceView` (a definição do rascunho ou da versão) |
| salvar como teste | `NewTestCaseProposal` (`source`: `draft_record` ou `execution_record`) e `TestCaseProposal`; `SaveAsTest`; **Salvar como teste** e **Salvar teste** |
| descrição gerada (o texto do fluxo, escrito pela API) | `Description` (`objective`, `sections`, `items` com `segments` `text`, `code` e `value`); `WorkflowDescription`; rota `/workflows/:id/description`; **Baixar Markdown** |
| diff (o que mudou entre o rascunho ou a versão e a base, em frases) | `DescriptionDiff` (`changes`: `kind` `changed`, `added`, `removed`, `moved`); `WorkflowDiff`, `DiffList`; "O que muda"; "Nenhuma mudança no fluxo." |
| revisões (a lista do tenant) | vertical `reviews`; `Reviews`, `REVIEWS_PATH`, `useReviews`, `reviewsKey`; `GET /v1/versions` (`WorkflowVersion`, alias `TenantVersion`); rota `/reviews`; valor de `screen`: `reviews` |
| evento de configuração (a auditoria do que se configura, ao lado dos eventos de acesso) | `ConfigurationEvent` (`type`, `entity`, `entity_label`, `detail`); `GET /v1/audit/configuration-events`; `ConfigurationEvents`; aba **Configuração** da `Audit` (`AuditTab`: `access` \| `configuration`); `EntityFilter` |
| alertas de versão no sino | tipos `version_submitted`, `version_returned` e `execution_delivery_stalled`; `onOpenVersion` (`NotificationBell`, `Home`) |
| evento do módulo ao hospedeiro | `FluxoEvent`: `{ type: 'version_published', workflowId, number }`; `watchModuleEvents` (`module/events.ts`) |
| ligações do módulo | `versionPath`, `RoutedReviews`, `RoutedAudit`, `ReviewsWithVersion`; `onOpenCatalog` (`<ExecutionPanel>`, o botão **Abrir catálogo** do `catalog_changed`); `onOpenTests`, `onOpenVersion`, `renderTestTrace` (`<Editor>`); `onOpenAudit` (`<Workflows>`) |
| API simulada do épico 10 (e2e) | `VersionsSimulation` (`e2e/support/versions-simulation.ts`); fixture `versions` |

## Reprocessamento, diff, falhas, ignorados, depuração e busca (épico 11, F184 a F198)

Nomes nascidos já em inglês no épico 11, pelo vocabulário do back. Subverticais novas de `executions`: `reprocessing`, `diff`, `failure-retry`, `dismissals` e `debug` (ADR 0095 e 0096); `RecordCanvas` é do `editor`, e a busca é da casca (`module/shell`).

| Conceito | Nome no código |
|---|---|
| reprocessamento (refazer uma execução com a versão publicada; nada é entregue sem confirmação) | `mode: 'reprocessing'`; `POST /v1/executions/{id}/reprocessings` (`ReprocessingRequest`: `version`, `result_keys`); `ReprocessDialog`, `useReprocessExecution`, `isReprocessable`; permissão `executions.reprocess`; **Reprocessar** e **Reprocessar selecionados** |
| execução de origem (a que o reprocessamento ou a repetição de falhas refaz) | `Execution.origin_execution` (`ExecutionOrigin`); `Execution.derived_executions`; `Lineage` |
| aguardando confirmação (o reprocessamento já simulado, com o diff pronto, que espera alguém entregar) | `status: 'awaiting_confirmation'`; `Execution.confirmation` (`expires_at`, `confirmed_by`, `confirmed_at`); `AwaitingConfirmation`; `409 not_awaiting_confirmation` |
| diff contra as entregas (a nova rodada contra o que já foi entregue, chave a chave) | `ExecutionDiff` (`counts`, `against`, `old_values`, `state_notice`); `DiffRecord` (`class`: `changed`, `equal`, `new`, `not_in_result`, `failed`); `GET …/diff` e `GET …/diff/records`; `DeliveryDiff`, `useExecutionDiff`, `useDiffRecords`; `Execution.diff_summary` |
| confirmar entrega (entrega os que mudam e os novos, com a revisão seguinte) | `POST /v1/executions/{id}/confirmation`; `useConfirmDelivery`; **Confirmar entrega**; `409 reprocessing_outdated`; `reprocessing_confirmed` (evento do módulo) |
| reprocessar falhas (refazer só os registros com erro, com o arquivo corrigido se for o caso) | `mode: 'failure_retry'`; `POST …/failure-retries` (JSON ou `multipart` com `files[<dataset_id>]`); `FailureRetryDialog`; **Reprocessar falhas** |
| arquivo corrigido (o Excel que substitui o da execução de origem na repetição das falhas) | `Execution.files_read` (`FileRead`: `file_name`, `sha256`, `corrected`); `FilesRead` |
| ignorado com justificativa (registro com erro que alguém tirou dos erros, sem apagar) | `Dismissal` (`justification`, `dismissed_by`, `dismissed_at`); `POST/GET …/dismissals`; `ExecutionTotals.dismissed`; `DismissDialog`, `DismissedSection`; permissão `errors.ignore`; **Ignorar** |
| depurar (ver o registro com erro sobre a definição congelada, com os valores) | `RecordDebug`, `RecordCanvas` (`renderRecordCanvas`, `renderRecordAction`); `debugPath`, `DEBUG_ROUTE_PATH`; **Depurar**; permissão `traces.view` |
| simulação sem arquivo | `POST /v1/workflows/{id}/simulations` (`SimulationRequest`: `revision` ou `version`, `parameters`); `SimulationDialog`; **Simular** |
| precisa de ação (os alertas que esperam uma pessoa) | `needs_action` em `GET /v1/notifications`; `reprocessing_awaiting_confirmation` |
| busca (Ctrl K) | `CommandPalette`, `SearchButton`; prop `commandPalette` do `<FluxoCalculo>` (só no modo incorporado) |
| endereço da tela do estado e abertura com alvo | `stateSearch`, `readStateAddress` (`states/index.ts`); `onOpenState(stateId, { cascadeId?, key? })`; `StateTarget` |
| API simulada do épico 11 (e2e) | `reprocessing-simulation.ts` (as entregas por chave, o diff e as páginas dele) e as rotas do épico 11 em `VersionsSimulation` |

## Workflow função e componentes (épico 12, F211 a F220)

Nomes nascidos já em inglês no épico 12, pelo vocabulário do back. Subverticais novas do `editor`: `component-instance` (a instância no canvas, as propriedades, **Inserir componente**, **Componentizar** e o aviso de versão nova; ADR 0105 a 0109) e `workflows/tenant-functions` (a lista de componentes, a Interface e o Usado em). Os dois contextos (`ComponentNavigationProvider` e `ComponentSimulationProvider`) ficam em volta do `<Editor>` no módulo (`module/screens.tsx`).

| Conceito | Nome no código |
|---|---|
| workflow função (workflow que não roda sozinho: tem entradas e saídas e vira componente de outros) | `kind: 'function'` (`WorkflowKind`); `POST /v1/workflows` com `kind`; `409 function_not_runnable` |
| componente (a função usada dentro de outro workflow) | `type: 'component'` (`ComponentNode`); `GET /v1/components` (`ComponentSummary`, `useComponents`); `ComponentList` |
| componentizar (o grupo do rascunho vira um workflow função e fica uma instância no lugar) | `POST /v1/workflows/{id}/draft/componentizations` (`ComponentizationRequest`: `revision`, `group_id`, `name`, `objective`); `ComponentizeDialog`, `useComponentizeGroup`; **Componentizar**; `409 group_uses_parameters`; `422 unknown_group`; `test_cases_renamed`; `group_componentized` (evento do módulo) |
| instância (o bloco que usa a função dentro de um workflow) | `ComponentNode` (`ref`, `inputs`, `outputs`); `ComponentBoxNode`, `ComponentProperties`; `InsertComponentDialog`; **Inserir componente** |
| versão fixada (a versão da função que a instância usa até alguém trocar) | `ComponentRef.version` (`null` até escolher: `component_without_version`); campo **Versão** das propriedades |
| interface (as entradas e as saídas de uma versão da função) | `GET …/versions/{n}/interface` (`ComponentInterface`, `ComponentInterfaceInput.feeds_source`); `useComponentInterface`; `FunctionInterface`; `409 not_a_function` |
| versão nova do componente (a função tem versão publicada mais nova que a fixada) | `Analysis.components` (`ComponentUsage`: `version`, `latest_version`, `newer_available`); `NewerVersionNotice`, `NewerVersionBadge`, `NewerVersionDot`; **Atualizar para a v2** |
| simular com a versão nova (o impacto, sem salvar o rascunho) | `SimulationRequest.component_versions` (`ComponentVersionOverride`: `node_id`, `version`); `Execution.component_overrides`; `ComponentSimulationProvider`, `useComponentSimulation`; **Simular com a v2** |
| abrir componente (ir à versão fixada da função) | `ComponentNavigationProvider`, `useComponentNavigation`, `openComponent`; **Abrir componente** |
| nome qualificado (a variável lida dentro do componente, com o nome da instância na frente) | `grp_pontuacao.fator` (entradas do trace e linhas dos testes) |
| usado em (os workflows que fixam esta função) | `GET /v1/workflows/{id}/usages` (`WorkflowUsages`: `latest_version`, `items`); `useWorkflowUsages`; `FunctionUsages` |
| trace do componente (o nó que traz o que rodou dentro) | `TraceComponentNode` (`component`: `workflow_id`, `workflow_name`, `version`; `nodes`); `ExecutionDefinition.components` (as versões congeladas, por id do nó); `FrozenComponents` |
| API simulada do épico 12 (e2e) | `versions-simulation-components.ts` (Componentizar, lista, interface, usages e `publishFunctionVersion`, que faz de conta que alguém publicou a v2) e `components-simulation-expand.ts` (a instância rodada como o grupo da versão fixada) |

## Dependências e execução composta (épico 13, F240 a F251)

Nomes do épico 13 no front; os do contrato são os da B340 no glossário do back. Pastas novas: `editor/dependencies` (painel **Dependências**, **Adicionar dependência**, parâmetros, origem das fontes, resultado em falta e versão nova), `executions/plan` (plano das origens) e `executions/dependency-tree` (seção **Dependências** do painel da execução). O `ComponentSimulationProvider` fica, no módulo, em volta de toda a tela de Workflows (`module/executionLinks.tsx`).

| Conceito | Nome no código |
|---|---|
| dependência (o resultado de um workflow de lote usado como fonte de outro) | `dependencies` da definição (versão 8, `WorkflowDependency`); `dependency` nas fontes; `DependenciesSection`, `DependencyItem`, `AddDependencyDialog`; **Adicionar dependência** |
| apelido | `alias`; `AliasField` |
| resultado intermediário (colunas e parâmetros que a versão da origem entrega) | `ResultInterface`; `GET …/versions/{n}/result-interface`; `useResultInterface`, `useSourceColumns` |
| parâmetros da origem (valor fixo ou ligado a um parâmetro do workflow) | `DependencyParameter`; `DependencyParameters`, `ParameterValueField`, `useAutoLink` |
| origem da fonte (**Dataset** ou **Resultado de workflow**) | `dataset_id` ou `dependency`, nunca os dois; `OriginField`, `BatchSourceOrigin` |
| usos por dependência (análise) | `workflow_dependencies` (`DependencyUsage`); `useNewerDependencyVersion`, `DependencyVersionNotice`, `NewerDependencyDot`, `ResultOriginMark` |
| resultado em falta (no Calcular e na Prévia) | `409 dependency_result_missing`; `MissingResult`, `missingDependency`; **Simular** |
| plano do disparo | `POST /v1/workflows/{id}/execution-plan` (`ExecutionPlan`); `useExecutionPlan`, `ExecutionPlanSection` |
| execução composta (espera das origens) | status `awaiting_dependencies`; modo `dependency`; `dependencies` e `parent_execution` na `Execution` |
| árvore de execuções | `GET /v1/executions/{id}/tree` (`ExecutionTree`); `useExecutionTree`, `DependencySection` |
| registro bloqueado (a origem falhou nele) | status `blocked`, `blocked_by` (`BlockedBy`), `dependency_blocked`, `totals.blocked` |
| link do bloqueado para o registro na origem | `onOpenExecution(id, { resultKey })` e `openRecordKey`; no endereço, `/executions/:id?record=<result_key>` (`readRecordKey`, `recordSearch`) |
| usado em (agora também quem depende do resultado) | `WorkflowUsages`: `relation` (`contains` ou `depends_on`) e `alias` |
| link para outro workflow na descrição | segmento `link` com `workflow_id` e `version` (`Segments`) |
| dataset em uso | `409 dataset_in_use` (`DatasetInUseProblem`, `DatasetUsage`); `DATASET_USAGE_LABELS` |
| API simulada do épico 13 (e2e) | `dependencies-simulation.ts`, `dependencies-fixtures.ts` (`finishOrigin`) |

## Propagação para os dependentes (épico 14, F260 a F264)

Nomes do épico 14 no front; os do contrato são os da B370 no glossário do back. Pasta nova: `executions/propagation` (seção **Dependentes**, o diálogo do pedido e do resultado, as consultas e os textos).

| Conceito | Nome no código |
|---|---|
| dependente (um workflow que usa o resultado, num escopo dele) | `ExecutionDependent` (`Dependent`); `GET /v1/executions/{id}/dependents`; `DependentsSection`, `DependentSummary`; **Dependentes** |
| estado do dependente | `DependentStatus`: `ready` (**Pronto**), `pending` (**Pendente**), `blocked` (**Impedido**), `up_to_date` (**Em dia**); o motivo é o `reason` (`DependentReason`) |
| propagação (criar os reprocessamentos, sem entregar) | `POST /v1/executions/{id}/propagations` (`ExecutionPropagation`); `PropagationDialog`; **Reprocessar dependentes** |
| base do dependente | `base_execution`, e `base_execution_id` no pedido |
| execução mais nova do período | `newest_execution`, no `409 not_propagatable` |
| origem do reprocessamento propagado | `propagated_from` na `Execution`; `PropagatedLine` |
| origem desatualizada | `outdated_origin`, no `409 reprocessing_outdated` (`outdatedOriginExecutionId`) |
| lista cortada no **Calcular** | `inputs_truncated` |
| cascata recusada | `409 cascade_list_unavailable` |
| evento da auditoria | `execution_reprocessing_propagated` (**Reprocessamento propagado**) |
| API simulada do épico 14 (e2e) | `versions-simulation-propagation.ts` (`SimulationPropagation`, `seedPropagation`); `propagation-stub.ts` (lista vazia nas outras simulações) |

## Chaves de cache (TanStack Query)

| Português | Inglês |
|---|---|
| `['sessao']` | `['session']` |
| `['administracao', …]` | `['admin', …]` |
| `['administracao', 'usuarios', 'lista' \| 'papeis']` | `['admin', 'users', 'list' \| 'roles']` |
| `['administracao', 'papeis', 'lista' \| 'permissoes']` | `['admin', 'roles', 'list' \| 'permissions']` |
| `['administracao', 'integracao', 'chaves' \| 'dominios']` | `['admin', 'integration', 'api-keys' \| 'authorized-domains']` |
| `['administracao', 'seguranca']` | `['admin', 'security']` |
| `['auditoria', 'acessos', …]` | `['audit', 'access-events', …]` |
| `['redefinicao', token]` | `['password-reset', token]` |
| `['estados', …]` | `['states', …]`: `['states', 'list', filtro]`, `['states', id]` e, sob ele, `'values'`, `'statement'`, `'applications'` e `'cascades'` |
| (épico 10) | `['workflows', id, 'versions', number]` (a versão; sob ela `'definition'`, `'test-run'` e `'test-results'`), `['workflows', id, 'description', alvo]`, `['test-cases', workflowId, 'list' \| 'run', …]`, `['reviews', filtro]` e `['audit', 'configuration', filtro]` |

## Scripts e projetos

| Português | Inglês |
|---|---|
| `pnpm gerar:api` | `pnpm generate:api` |
| `pnpm --filter casca …` | `pnpm --filter shell …` |
| projeto do Playwright `simulado` (`metadata.modo`) | `simulated` (`metadata.mode`) |
| `metadata.hospedeiroUrl` | `metadata.hostAppUrl` |
| contas do e2e `admin`, `doisTenants` | `admin`, `twoTenants` |

## Props, valores e campos de formulário

| Português | Inglês |
|---|---|
| `rotulo`, `dica`, `erro` (campos e botão) | `label`, `tooltip`, `error` |
| `variante`: `principal`, `secundario`, `fantasma`, `perigo` | `variant`: `primary`, `secondary`, `ghost`, `danger` |
| `tamanho`: `pequeno`, `padrao`, `grande` | `size`: `small`, `default`, `large` |
| `soIcone`, `icone`, `carregando` | `iconOnly`, `icon`, `loading` |
| `motivoDesabilitado`, `exibirMotivo`: `dica` \| `ao-lado` | `disabledReason`, `showReason`: `tooltip` \| `beside` |
| `Texto`: `estilo` (`heading-24`…), `tom` (`principal` \| `secundario` \| `terciario`), `medio`, `como` | `Text`: `variant`, `emphasis` (`primary` \| `secondary` \| `tertiary`), `medium`, `as` |
| `Caixa`: `como`, `espaco` (`padrao` \| `nenhum`) | `Card`: `as`, `padding` (`default` \| `none`) |
| `Status`: `cor` (`cinza`, `ambar`, `verde`, `vermelho`, `decisao`, `multiplo`), `pulsando` | `Status`: `tone` (`gray`, `amber`, `green`, `red`, `decision`, `multi`), `pulsing` |
| `Selo`: `cor` (`cinza`, `azul`, `verde`, `ambar`, `vermelho`) | `Badge`: `tone` (`gray`, `blue`, `green`, `amber`, `red`) |
| `Aviso`: `tipo` (`erro`, `atencao`, `sucesso`, `info`), `titulo`, `acoes` | `Notice`: `type` (`error`, `warning`, `success`, `info`), `title`, `actions` |
| `MensagemCampo`: `tipo` (`dica` \| `erro`) | `FieldMessage`: `type` (`tooltip` \| `error`) |
| `Dica`: `conteudo`, `lado` (`cima`, `baixo`, `esquerda`, `direita`) | `Tooltip`: `content`, `side` (`top`, `bottom`, `left`, `right`) |
| `Tabela`: `legenda`, `colunas` (`chave`, `titulo`, `celula`, `alinhamento`: `inicio` \| `fim`, `largura`, `tituloOculto`, `larguraEsqueleto`), `linhas`, `chaveLinha`, `carregando`, `erro`, `vazio` | `Table`: `caption`, `columns` (`key`, `title`, `cell`, `align`: `start` \| `end`, `width`, `hiddenTitle`, `skeletonWidth`), `rows`, `rowKey`, `loading`, `error`, `empty` |
| `Menu`: `itens` (`rotulo`, `icone`, `perigo`, `aoSelecionar`, `motivoDesabilitado`; separador `tipo: 'separador'`), `gatilho`, `alinhamento` | `Menu`: `items` (`label`, `icon`, `danger`, `onSelect`, `disabledReason`; separator `type: 'separator'`), `trigger`, `align` |
| `Dialogo`: `titulo`, `descricao`, `acoes`, `aberto`, `abertoInicial`, `aoMudarAberto`, `gatilho`, `focoAoFechar` | `Dialog`: `title`, `description`, `actions`, `open`, `initialOpen`, `onOpenChange`, `trigger`, `focusOnClose` |
| `EstadoVazio`: `titulo`, `descricao`, `acao`, `icone` | `EmptyState`: `title`, `description`, `action`, `icon` |
| `Carregando`: `rotulo`, `linhas`; `Esqueleto`: `largura` | `Loading`: `label`, `rows`; `Skeleton`: `width` |
| telas de abas: `aba`, `aoTrocarAba` | `tab`, `onTabChange` |
| diálogos das telas: `aoFechar`, `focoAoFechar`, `aoConfirmar` | `onClose`, `focusOnClose`, `onConfirm` |
| estado `DialogoAberto` das telas: `tipo` (`nova`, `novo`, `editar`, `remover`, `revogar`, `link`) | `OpenDialog`: `type` (`new`, `edit`, `delete`, `revoke`, `link`) |
| campos dos formulários (`nome`, `papeis`, `ativo`, `senha`, `origem`, `permissoes`, `confirmacao`, `nova_senha`) | `name`, `roles`, `active`, `password`, `origin`, `permissions`, `confirmation`, `newPassword`. Desde a F42, o corpo enviado à API e os `fields` do erro usam os nomes da API em inglês (`name`, `roles`, `active`, `password`, `origin`, `permissions`, `new_password`); o mapa campo da API → campo do formulário continua nos `messages.ts` de cada tela |
| `ErroApi`: `codigo`, `mensagem`, `campos`, `corpo` | `ApiError`: `code`, `message` (o de `Error`), `fields`, `body` |
| códigos que nascem no cliente: `sem_conexao`, `resposta_inesperada` | `no_connection`, `unexpected_response` (F42) |

## Classes CSS

Montadas pelo vocabulário abaixo (`fc-` + bloco + parte + estado). Os nomes compostos e os que não seguem a palavra a palavra:

| Português | Inglês |
|---|---|
| `fc-raiz` | `fc-root` |
| `fc-caixa`, `fc-caixa-sem-espaco` | `fc-card`, `fc-card-no-padding` |
| `fc-caixa-selecao-*` | `fc-checkbox-*` |
| `fc-menu-lateral-*` | `fc-sidebar-*` |
| `fc-seletor-cliente-*` | `fc-tenant-selector-*` |
| `fc-estado-vazio-*` | `fc-empty-state-*` |
| `fc-mensagem-campo-*` | `fc-field-message-*` |
| `fc-campo-senha-*` | `fc-password-field-*` |
| `fc-dica-botao-*` | `fc-button-tooltip-*` |
| `fc-botao-so-icone` | `fc-button-icon-only` |
| `fc-oculto-visualmente` | `fc-visually-hidden` |
| `fc-layout-casca` | `fc-shell-layout` |
| `fc-modulo-marca` | `fc-module-brand` |
| `fc-redefinir-*` | `fc-reset-password-*` |
| `fc-entrar-*` | `fc-sign-in-*` |
| `fc-texto-{principal,secundario,terciario,medio}` | `fc-text-{primary,secondary,tertiary,medium}` |
| `fc-status-{cinza,ambar,verde,vermelho,decisao,multiplo,pulsando}` | `fc-status-{gray,amber,green,red,decision,multi,pulsing}` |
| animações `fc-*-surgir`, `fc-botao-girar`, `fc-status-pulsar`, `fc-esqueleto-brilho` | `fc-*-appear`, `fc-button-spin`, `fc-status-pulse`, `fc-skeleton-shimmer` |
| atributos `data-fc-portais`, `data-fc-acoes-chave`, `data-fc-acoes-dominio`, `data-fc-acoes-usuario` | `data-fc-portals`, `data-fc-api-key-actions`, `data-fc-authorized-domain-actions`, `data-fc-user-actions` |
| as classes de tipografia (`fc-heading-24`, `fc-label-12`, `fc-copy-14`, `fc-mono-13`…) | ficam |

Os tokens `--fc-*` já eram em inglês (`--fc-primary`, `--fc-gray-100`, `--fc-text-secondary`, `--fc-cat-decision`…) e não mudaram. O `estilos.md` da orquestração continua com os nomes visuais em português (a referência é visual, não de código).

## Vocabulário do front

Palavra a palavra, para compor nomes de componentes, props, classes e variáveis. Completa o vocabulário do glossário do back; em caso de conflito, vale o do back.

| Português | Inglês | Observação |
|---|---|---|
| `aba`, `abas` | `tab`, `tabs` | aba da tela (a aba do Excel, na API, é `sheet`) |
| `tela`, `telas` | `screen`, `screens` | nos testes, a variável de `render(...)` é `view` (o `screen` do Testing Library já existe) |
| `secao` | `section` | |
| `rotulo` | `label` | |
| `dica` | `tooltip` | |
| `aviso` | `notice` | nota inline (componente `Notice`) |
| `caixa` | `card` (componente) ou `box` (parte de um controle) | `Card`; `fc-checkbox-box` |
| `caixa de seleção` | `checkbox` | |
| `selecao` | `select` | |
| `campo` | `field` | |
| `botao` | `button` | |
| `selo` | `badge` | |
| `esqueleto` | `skeleton` | |
| `carregando` | `loading` | |
| `menu lateral` | `sidebar` | |
| `seletor de cliente` | `tenant selector` | "cliente" na tela é o tenant |
| `casca` | `shell` | o app casca |
| `incorporado` | `embedded` | modo incorporado |
| `avulso`, `avulsa` | `standalone` | tela avulsa |
| `hospedeiro` | `host app` (`hostApp`) | como no back; `host` é nome de máquina |
| `raiz` | `root` | raiz do módulo |
| `roteador` | `router` (`ModuleRouter`) | |
| `navegacao` | `navigation` | |
| `memoria` | `memory` | |
| `tema`, `claro`, `escuro`, `sistema` | `theme`, `light`, `dark`, `system` | |
| `encerramento` (da sessão) | `session end` (`sessionEnd`) | |
| `entrar`, `sair` | `sign in`, `sign out` | |
| `redefinir senha` | `reset password` | |
| `chave` (de API) | `apiKey` | a chave de uma lista ou de cache é `key` |
| `dominio` (autorizado) | `authorizedDomain` | nunca `domain` sozinho |
| `acessos` | `access events` | auditoria de acessos |
| `periodo`, `de`, `ate` | `period`, `from`/`since`, `until` | `since`/`until` como na API |
| `motivo` | `reason` | |
| `foco` | `focus` | |
| `gatilho` | `trigger` | |
| `alinhamento`, `inicio`, `fim` | `align`, `start`, `end` | alinhamento de coluna |
| `variante`, `principal`, `secundario`, `terciario`, `fantasma`, `perigo` | `variant`, `primary`, `secondary`, `tertiary`, `ghost`, `danger` | |
| `tamanho`, `pequeno`, `padrao`, `grande`, `medio` | `size`, `small`, `default`, `large`, `medium` | |
| `tom` | `tone` (Status, Badge, Avatar) ou `emphasis` (Text) | o `tone` de `Text` colidia com o atributo HTML |
| `cinza`, `azul`, `verde`, `ambar`, `vermelho` | `gray`, `blue`, `green`, `amber`, `red` | os nomes dos tokens |
| `cima`, `baixo`, `esquerda`, `direita` | `top`, `bottom`, `left`, `right` | |
| `largura`, `altura`, `estreito`, `compacto`, `recolhido` | `width`, `height`, `narrow`, `compact`, `collapsed` | |
| `legenda` | `caption` | |
| `celula`, `linha`, `coluna` | `cell`, `row`, `column` | |
| `vazio` | `empty` | |
| `esquema` (zod) | `schema` | |
| `folha` (de estilo) | `stylesheet` | |
| `simulado`, `simular`, `fila` | `simulated`, `simulate`, `queue` | apoio de teste |
| `apoio` | `support` | |
| `epico` | `epic` | |
| `aoX` (callback) | `onX` | `aoFechar` → `onClose` |
| `ehX` | `isX` | `ehJson` → `isJson` |
| `temX` | `hasX` | `temPermissao` → `hasPermission` |
| `semX` | `noX`/`withoutX` | `SemTelas` → `NoScreens` |
| `MENSAGEM_X`, `MOTIVO_X`, `ROTA_X`, `CHAVE_X` | `X_MESSAGE`, `X_REASON`, `X_ROUTE`, `X_KEY` | o qualificador vai para o fim |

## Nomes da API no front

Desde a F42, o front usa os nomes da API do contrato da B48 (`../backend/contracts/openapi.yaml`), pelo [`../backend/docs/glossario.md`](../../backend/docs/glossario.md):

- caminhos `/v1/...` (`/v1/session`, `/v1/users/{id}/password-reset`, `/v1/audit/access-events`…), campos do JSON (`items`, `next_cursor`, `name`, `roles`, `code`, `fields`…), códigos de erro (`no_session`, `invalid_data`…), permissões (`audit.view`…), tipos de evento (`login_succeeded`…), parâmetros de consulta (`type`, `since`, `until`, `limit`), o esquema `Authorization: ApiKey <key>` da troca de chave e o cookie `fc_session`;
- as chaves dos esquemas gerados (`Schemas['User']`, `Schemas['Session']`…) e os nomes dos exemplos do contrato no `e2e/support/contract.ts` (`InvalidData`, `NoSession`…), que são `components.examples` do contrato;
- no e2e, as propriedades do estado simulado que espelham o JSON da API (`name`, `roles`, `active`, `permissions`…);
- os códigos que nascem no cliente (`no_connection`, `unexpected_response`) e os códigos só da simulação de teste (`unavailable` e `route_not_simulated`, rota fora da API simulada).

Variáveis do e2e no modo real (eram `E2E_ADMIN_SENHA`, `E2E_DOIS_TENANTS_EMAIL`, `E2E_DOIS_TENANTS_SENHA` e `E2E_CASCA_URL`): `E2E_ADMIN_PASSWORD`, `E2E_TWO_TENANTS_EMAIL`, `E2E_TWO_TENANTS_PASSWORD` e `E2E_SHELL_URL`; as do banco de exemplo do épico 3 usam o prefixo `E2E_SAMPLE_` (no lugar de `E2E_EXEMPLO_`). A lista está no README, seção do modo real.

## Componentes e tipos

Tabela completa dos nomes renomeados na F41 (inclui os tipos e componentes internos e os de teste).

| Português | Inglês |
|---|---|
| `AbaAdministracao` | `AdminTab` |
| `AcaoMenu` | `MenuAction` |
| `Acessos` | `AccessEvents` |
| `Administracao` | `Admin` |
| `AdministracaoNaRota` | `RoutedAdmin` |
| `AdministracaoProps` | `AdminProps` |
| `AlteracaoConfiguracaoSeguranca` | `SecuritySettingsUpdate` |
| `AlteracaoUsuario` | `UserUpdate` |
| `ApiE2E` | `E2EApi` |
| `ApiSimulada` | `SimulatedApi` |
| `Auditoria` | `Audit` |
| `AuditoriaProps` | `AuditProps` |
| `Autenticacao` | `Auth` |
| `Aviso` | `Notice` |
| `AvisoProps` | `NoticeProps` |
| `Botao` | `Button` |
| `BotaoBaseProps` | `ButtonBaseProps` |
| `BotaoComTextoProps` | `TextButtonProps` |
| `BotaoNativo` | `NativeButton` |
| `BotaoNativoProps` | `NativeButtonProps` |
| `BotaoProps` | `ButtonProps` |
| `BotaoSoIconeProps` | `IconButtonProps` |
| `Caixa` | `Card` |
| `CaixaPapel` | `RoleCheckbox` |
| `CaixaPermissao` | `PermissionCheckbox` |
| `CaixaProps` | `CardProps` |
| `CaixaSelecao` | `Checkbox` |
| `CaixaSelecaoProps` | `CheckboxProps` |
| `CampoLogin` | `SignInField` |
| `CampoPapel` | `RoleField` |
| `CampoSeguranca` | `SecurityField` |
| `CampoSenha` | `PasswordField` |
| `CampoSenhaProps` | `PasswordFieldProps` |
| `CampoTexto` | `TextField` |
| `CampoTextoProps` | `TextFieldProps` |
| `CampoUsuario` | `UserField` |
| `Carregando` | `Loading` |
| `CarregandoFormulario` | `FormLoading` |
| `CarregandoModulo` | `ModuleLoading` |
| `CarregandoProps` | `LoadingProps` |
| `Casca` | `Shell` |
| `Chave` | `ApiKey` |
| `ChaveApi` | `ApiKey` |
| `ChaveApiCriada` | `CreatedApiKey` |
| `ChavesApi` | `ApiKeys` |
| `ClienteApi` | `ApiClient` |
| `CodigoPermissao` | `PermissionCode` |
| `ColunaTabela` | `TableColumn` |
| `ConfiguracaoSeguranca` | `SecuritySettings` |
| `Confirmacao` | `Confirmation` |
| `ConsultaAcessos` | `AccessEventsQuery` |
| `ContaInicial` | `InitialAccount` |
| `ContaSimulada` | `SimulatedAccount` |
| `ConteudoAvulso` | `StandaloneContent` |
| `ConteudoModulo` | `ModuleContent` |
| `ConteudoModuloProps` | `ModuleContentProps` |
| `ContextoApi` | `ApiContext` |
| `ContextoEncerrarSessao` | `EndSessionContext` |
| `ContextoPortal` | `PortalContext` |
| `Controlada` | `Controlled` |
| `Controlado` | `Controlled` |
| `CorpoErro` | `ErrorBody` |
| `CorpoProblema` | `ProblemBody` |
| `CorSelo` | `BadgeTone` |
| `CorStatus` | `StatusTone` |
| `Credenciais` | `LoginCredentials` |
| `DadosFormulario` | `FormFields` |
| `DadosLogin` | `SignInData` |
| `DadosNovaChave` | `NewApiKeyData` |
| `DadosNovoDominio` | `NewAuthorizedDomainData` |
| `DadosPapel` | `RoleData` |
| `DadosSenha` | `PasswordData` |
| `DadosUsuario` | `UserData` |
| `Declaracao` | `Declaration` |
| `DefinicaoAba` | `TabDefinition` |
| `DefinicaoAvulsa` | `StandaloneDefinition` |
| `DefinicaoTela` | `ScreenDefinition` |
| `DescricaoParametro` | `ParameterDescription` |
| `Dialogo` | `Dialog` |
| `DialogoAberto` | `OpenDialog` |
| `DialogoComFocoInformado` | `DialogWithGivenFocus` |
| `DialogoDeAjuste` | `AdjustDialog` |
| `DialogoLinkRedefinicao` | `ResetLinkDialog` |
| `DialogoLinkRedefinicaoProps` | `ResetLinkDialogProps` |
| `DialogoNovaChave` | `NewApiKeyDialog` |
| `DialogoNovaChaveProps` | `NewApiKeyDialogProps` |
| `DialogoNovoDominio` | `NewAuthorizedDomainDialog` |
| `DialogoNovoDominioProps` | `NewAuthorizedDomainDialogProps` |
| `DialogoPapel` | `RoleDialog` |
| `DialogoPapelProps` | `RoleDialogProps` |
| `DialogoProps` | `DialogProps` |
| `DialogoRemoverDominio` | `DeleteAuthorizedDomainDialog` |
| `DialogoRemoverDominioProps` | `DeleteAuthorizedDomainDialogProps` |
| `DialogoRemoverPapel` | `DeleteRoleDialog` |
| `DialogoRemoverPapelProps` | `DeleteRoleDialogProps` |
| `DialogoRevogarChave` | `RevokeApiKeyDialog` |
| `DialogoRevogarChaveProps` | `RevokeApiKeyDialogProps` |
| `DialogoSalvarSeguranca` | `SaveSecurityDialog` |
| `DialogoSalvarSegurancaProps` | `SaveSecurityDialogProps` |
| `DialogoUsuario` | `UserDialog` |
| `DialogoUsuarioProps` | `UserDialogProps` |
| `Dica` | `Tooltip` |
| `DicaBotao` | `ButtonTooltip` |
| `DicaBotaoProps` | `ButtonTooltipProps` |
| `DicaProps` | `TooltipProps` |
| `Dominio` | `AuthorizedDomain` |
| `DominioAutorizado` | `AuthorizedDomain` |
| `DominiosAutorizados` | `AuthorizedDomains` |
| `Elemento` | `Tag` |
| `ElementoTexto` | `TextElement` |
| `Encerramento` | `SessionEnd` |
| `Entrar` | `SignIn` |
| `EntrarProps` | `SignInProps` |
| `Epico2` | `Epic2` |
| `ErroApi` | `ApiError` |
| `ErroEnvio` | `SubmitError` |
| `ErroFormulario` | `FormError` |
| `ErroLogin` | `SignInError` |
| `ErroModulo` | `ModuleError` |
| `ErroModuloProps` | `ModuleErrorProps` |
| `ErroTela` | `ScreenError` |
| `EspacoCaixa` | `CardPadding` |
| `Esqueleto` | `Skeleton` |
| `EsqueletoProps` | `SkeletonProps` |
| `EsqueletoSeguranca` | `SecuritySkeleton` |
| `Esquemas` | `Schemas` |
| `Estado` | `State` |
| `EstadoVazio` | `EmptyState` |
| `EstadoVazioProps` | `EmptyStateProps` |
| `EstiloTexto` | `TextStyle` |
| `Evento` | `StoredAccessEvent` |
| `EventoAcesso` | `AccessEvent` |
| `EventoFluxo` | `FluxoEvent` |
| `Execucao` | `Execution` |
| `ExibicaoMotivo` | `ReasonDisplay` |
| `FecharDialogo` | `DialogClose` |
| `FecharDialogoProps` | `DialogCloseProps` |
| `FetchSimulado` | `SimulatedFetch` |
| `FiltrosAcessos` | `AccessEventFilters` |
| `Formulario` | `Form` |
| `FormularioSeguranca` | `SecurityForm` |
| `FormularioSenha` | `PasswordForm` |
| `FormularioSenhaProps` | `PasswordFormProps` |
| `GrupoMenu` | `MenuGroup` |
| `GrupoParametros` | `ParameterGroup` |
| `GrupoPermissoes` | `PermissionGroup` |
| `IconeAlerta` | `AlertIcon` |
| `IconeAtencao` | `WarningIcon` |
| `IconeAuditoria` | `AuditIcon` |
| `IconeCadeado` | `LockIcon` |
| `IconeCarregando` | `LoadingIcon` |
| `IconeChave` | `KeyIcon` |
| `IconeCopiar` | `CopyIcon` |
| `IconeEscudo` | `ShieldIcon` |
| `IconeExpandirMenu` | `ExpandMenuIcon` |
| `IconeFechar` | `CloseIcon` |
| `IconeFiltroVazio` | `EmptyFilterIcon` |
| `IconeGlobo` | `GlobeIcon` |
| `IconeHistorico` | `HistoryIcon` |
| `IconeInfo` | `InfoIcon` |
| `IconeInicio` | `HomeIcon` |
| `IconeIntegracao` | `IntegrationIcon` |
| `IconeMaisAcoes` | `MoreActionsIcon` |
| `IconeMarca` | `BrandIcon` |
| `IconeMenos` | `MinusIcon` |
| `IconeOlho` | `EyeIcon` |
| `IconeOlhoRiscado` | `EyeOffIcon` |
| `IconePapeis` | `RolesIcon` |
| `IconeProps` | `IconProps` |
| `IconeRecolherMenu` | `CollapseMenuIcon` |
| `IconeSair` | `SignOutIcon` |
| `IconeSeguranca` | `SecurityIcon` |
| `IconeSetaBaixo` | `ChevronDownIcon` |
| `IconeSucesso` | `SuccessIcon` |
| `IconeTeste` | `TestIcon` |
| `IconeTrocar` | `SwitchIcon` |
| `IconeUsuarios` | `UsersIcon` |
| `IconeVazio` | `EmptyIcon` |
| `IconeVoltarPadrao` | `ResetDefaultIcon` |
| `IdsCampo` | `FieldIds` |
| `Inicio` | `Home` |
| `InicioProps` | `HomeProps` |
| `Integracao` | `Integration` |
| `IsolamentoDoHospedeiro` | `HostAppIsolation` |
| `ItemAcao` | `ActionItem` |
| `ItemMenu` | `MenuItem` |
| `ItemMenuLateral` | `SidebarItem` |
| `LadoDica` | `TooltipSide` |
| `LayoutCasca` | `ShellLayout` |
| `LayoutCascaProps` | `ShellLayoutProps` |
| `LayoutIncorporado` | `EmbeddedLayout` |
| `LayoutIncorporadoProps` | `EmbeddedLayoutProps` |
| `LinkRedefinicao` | `ResetLink` |
| `LinkVerificado` | `VerifiedLink` |
| `MarcaFluxo` | `FluxoBrand` |
| `Membro` | `Member` |
| `MensagemCampo` | `FieldMessage` |
| `MensagemCampoProps` | `FieldMessageProps` |
| `MensagensCampo` | `FieldMessages` |
| `MenuUsuario` | `UserMenu` |
| `MenuUsuarioProps` | `UserMenuProps` |
| `ModoAutenticacao` | `AuthMode` |
| `ModoE2E` | `E2EMode` |
| `ModuloFluxo` | `FluxoModule` |
| `ModuloFluxoProps` | `FluxoModuleProps` |
| `Montagem` | `Mount` |
| `NavegacaoFluxo` | `FluxoNavigation` |
| `NomeConta` | `AccountName` |
| `NomeDaSessao` | `SessionName` |
| `NomeExemplo` | `ExampleName` |
| `NovaChaveApi` | `NewApiKey` |
| `NovaSenha` | `NewPassword` |
| `NovoDominioAutorizado` | `NewAuthorizedDomain` |
| `NovoUsuario` | `NewUser` |
| `OndeEstaOHospedeiro` | `HostAppLocation` |
| `OpcaoSelecao` | `SelectOption` |
| `OpcoesClienteApi` | `ApiClientOptions` |
| `OpcoesTexto` | `TextOptions` |
| `Pagina` | `EmbedTestPage` |
| `Papeis` | `Roles` |
| `Papel` | `Role` |
| `ParametroSeguranca` | `SecurityParameter` |
| `Permissao` | `Permission` |
| `PortalSimples` | `SimplePortal` |
| `Problema` | `Problem` |
| `PropsCampo` | `FieldProps` |
| `PropsCheckbox` | `RadixCheckboxProps` |
| `PropsIcone` | `IconProps` |
| `PropsProvedorApi` | `ApiProviderProps` |
| `ProvedorApi` | `ApiProvider` |
| `Provedores` | `Providers` |
| `ProvedorModulo` | `ModuleProvider` |
| `ProvedorModuloProps` | `ModuleProviderProps` |
| `RaizFluxo` | `FluxoRoot` |
| `RaizFluxoProps` | `FluxoRootProps` |
| `RedefinirSenha` | `ResetPassword` |
| `RedefinirSenhaProps` | `ResetPasswordProps` |
| `RequisicaoRecebida` | `ReceivedRequest` |
| `ResizeObserverSimulado` | `SimulatedResizeObserver` |
| `Resposta` | `RouteResponse` |
| `Resultado` | `Result` |
| `ResultadoChamada` | `CallResult` |
| `ResultadoSessao` | `SessionResult` |
| `Rotas` | `RouteTable` |
| `RotasDoModulo` | `ModuleRoutes` |
| `RotasDoModuloProps` | `ModuleRoutesProps` |
| `Roteador` | `ModuleRouter` |
| `RoteadorProps` | `ModuleRouterProps` |
| `Rotulo` | `Label` |
| `RotuloAmbiente` | `EnvironmentLabel` |
| `RotuloProps` | `LabelProps` |
| `SecaoMenu` | `MenuSection` |
| `SecaoMenuLateral` | `SidebarSection` |
| `Seguranca` | `Security` |
| `Selecao` | `Select` |
| `SelecaoProps` | `SelectProps` |
| `SeletorCliente` | `TenantSelector` |
| `SeletorClienteProps` | `TenantSelectorProps` |
| `Selo` | `Badge` |
| `SeloProps` | `BadgeProps` |
| `SemAcesso` | `NoAccess` |
| `SemRaiz` | `NoRoot` |
| `SemTelas` | `NoScreens` |
| `SeparadorMenu` | `MenuSeparator` |
| `Sessao` | `Session` |
| `SessaoAberta` | `OpenSession` |
| `SessaoCookie` | `CookieSession` |
| `SessaoEncerrada` | `EndedSession` |
| `SimulacaoEpico2` | `Epic2Simulation` |
| `Tabela` | `Table` |
| `TabelaProps` | `TableProps` |
| `TamanhoBotao` | `ButtonSize` |
| `TelaAcessos` | `AccessEventsScreen` |
| `TelaAdministracao` | `AdminScreen` |
| `TelaAuditoria` | `AuditScreen` |
| `TelaAvulsa` | `StandaloneScreen` |
| `TelaAvulsaProps` | `StandaloneScreenProps` |
| `TelaEntrar` | `SignInScreen` |
| `TelaEntrarProps` | `SignInScreenProps` |
| `TelaFluxo` | `FluxoScreen` |
| `TelaInicio` | `HomeScreen` |
| `TelaIntegracao` | `IntegrationScreen` |
| `TelaPapeis` | `RolesScreen` |
| `TelaRedefinirSenha` | `ResetPasswordScreen` |
| `TelaRedefinirSenhaProps` | `ResetPasswordScreenProps` |
| `TelaSeguranca` | `SecurityScreen` |
| `TemaFluxo` | `FluxoTheme` |
| `TenantResumo` | `TenantSummary` |
| `Texto` | `Text` |
| `TextoProps` | `TextProps` |
| `TipoAviso` | `NoticeType` |
| `TipoCampoTexto` | `TextFieldType` |
| `TipoEvento` | `EventType` |
| `TipoMensagemCampo` | `FieldMessageType` |
| `TokenIncorporacao` | `EmbedToken` |
| `TomTexto` | `TextEmphasis` |
| `Usuario` | `User` |
| `Usuarios` | `Users` |
| `ValoresFormulario` | `FormValues` |
| `VarianteBotao` | `ButtonVariant` |

## Hooks

| Português | Inglês |
|---|---|
| `useAlterarConfiguracaoSeguranca` | `useUpdateSecuritySettings` |
| `useAlterarPapel` | `useUpdateRole` |
| `useAlterarUsuario` | `useUpdateUser` |
| `useCatalogoPermissoes` | `usePermissionCatalog` |
| `useClienteApi` | `useApiClient` |
| `useConfiguracaoSeguranca` | `useSecuritySettings` |
| `useCriarChave` | `useCreateApiKey` |
| `useCriarDominio` | `useCreateAuthorizedDomain` |
| `useCriarPapel` | `useCreateRole` |
| `useCriarUsuario` | `useCreateUser` |
| `useDadosDaPessoa` | `usePersonData` |
| `useDadosDoTenant` | `useTenantData` |
| `useEncerrarSessao` | `useEndSession` |
| `useEntrar` | `useSignIn` |
| `useGerarLinkRedefinicao` | `useGenerateResetLink` |
| `useIdsCampo` | `useFieldIds` |
| `useLarguraEstreita` | `useNarrowWidth` |
| `useListaAcessos` | `useAccessEventList` |
| `useListaChaves` | `useApiKeyList` |
| `useListaDominios` | `useAuthorizedDomainList` |
| `useListaPapeis` | `useRoleList` |
| `useListaUsuarios` | `useUserList` |
| `usePapeisDisponiveis` | `useAvailableRoles` |
| `usePortalFluxo` | `useFluxoPortal` |
| `useRedefinirSenha` | `useResetPassword` |
| `useRemoverDominio` | `useDeleteAuthorizedDomain` |
| `useRemoverPapel` | `useDeleteRole` |
| `useRevogarChave` | `useRevokeApiKey` |
| `useSair` | `useSignOut` |
| `useSessao` | `useSession` |
| `useTrocarTenant` | `useSwitchTenant` |
| `useVerificarLink` | `useVerifyLink` |
