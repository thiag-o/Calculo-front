# Plano frontend — Fluxo de Cálculo (MVP)

Executado pela skill `orquestrar-frente` (frente `frontend`), sob a orquestração global (`../docs/plano-global.md`).

## Contexto
- **Repositório:** `C:\dev\fluxo-calculo\frontend` (git, branch `main`).
  - pnpm workspaces com `packages/react` (`@fluxo/react`, o produto) e `apps/casca` (o hospedeiro zero);
  - especificação do produto em `../docs/design.md`;
  - **estilo visual em `../docs/estilos.md`**, a fonte da verdade de toda tela.
- **Ferramentas:** Node (versão do `.nvmrc`), pnpm 10, Vite, Vitest com Testing Library, Playwright, ESLint com `eslint-plugin-boundaries`.
- **Arquitetura** (ADRs 0002 e 0003):
  - verticais em `packages/react/src/<vertical>/`, com interface pública só pelo `index.ts`;
  - regras do "The Vertical Codebase" (atualização da ADR 0003): a vertical nasce da rota ou tela; pastas por tipo (`components`, `hooks`, `types`, `utils`, `helpers`, `lib`, `shared`, `common`) são proibidas em qualquer nível; algo privado de outra vertical só por exposição no `index.ts` dela ou por vertical nova (tarefa própria e ADR);
  - `design-system` e `api` não importam ninguém;
  - sem iframe: classes com o prefixo `fc-`, nenhum reset global, portais Radix dentro da raiz do módulo, nada que dependa da janela inteira;
  - tipos da API sempre gerados do contrato (ADR 0005), nunca escritos à mão.
- **Qualidade** (o verificador reprova se faltar):
  - `pnpm lint` (com as fronteiras), `pnpm typecheck`, `pnpm test` e `pnpm build`;
  - testes junto com o código, verificando o comportamento visível;
  - toda tela com os estados completos (vazio, carregando, erro, desabilitado com motivo) e acessível (rótulos, foco visível, teclado);
  - textos em pt-BR.
- **Idioma (regra do dono de 2026-11-16; decisões E3-15 a E3-20):**
  - **todo o código em inglês:** pastas, arquivos, componentes, hooks, funções, variáveis, tipos, props, comentários, nomes de token e de classe CSS, rotas da URL, scripts do `package.json` e nomes de arquivo de teste;
  - **em pt-BR ficam só os textos para pessoas:** rótulos, títulos, mensagens, `aria-label`, as descrições de `describe` e `it`, e a documentação (`docs/`, ADRs, README e este plano);
  - dicionários: `../backend/docs/glossario.md` (API) e `docs/glossario.md` (front, tarefa F41). Até a F42 terminar, o código ainda tem nomes em português; código novo usa os nomes dos glossários;
  - os nomes desta seção e da seção "Contratos" (`apps/casca`, `api/gerado`, `pnpm gerar:api`, `<FluxoCalculo tela tema navegacao onEvento …>`, `<Inicio>`, `<Catalogo>` etc.) valem, depois da F41 e da F42, pela tradução do glossário (lista no começo do épico 3).
- **Nunca agir com dúvida** (skill orquestrar-frente §3).
- **Modo worktree (regra do dono, 2026-11-19):** Modo worktree: ativo (desde 2026-11-20, depois da F61). No máximo **dois `pnpm e2e` ao mesmo tempo** (com três, faltou CPU na verificação da F61); as outras checagens não têm esse limite. Ativo, cada tarefa roda numa worktree própria (`../worktrees/frontend/<T>`, branch `task/<T>`), com as portas do e2e escolhidas por `FLUXO_TEST_ISOLATION_ID`, sem trava de build e com até 3 ou 4 tarefas ao mesmo tempo (skill `orquestrar-frente` §2.0).
- **Portas proibidas (regra do dono, 2026-11-19):** nunca use as portas 5000 nem 5001 no host, como padrão, em teste, na integração ou em release. Isso vale para Compose, `.env`, servidores de desenvolvimento, Playwright e scripts. A porta interna de um container (o Moto escuta na 5000 dentro dele) pode ficar; só a porta publicada no host muda.

## Contratos
Valem para todas as tarefas. Mudar um contrato exige tarefa de contrato própria.

**Contrato com o backend**
- **Fonte:** `../backend/contratos/openapi.yaml`, escrito pelo back **antes** da implementação.
- **Tipos:** `pnpm gerar:api` gera os tipos em `packages/react/src/api/gerado/` com **openapi-typescript**; as chamadas usam **openapi-fetch**. Os arquivos gerados ficam versionados.
- **Formato:** `/v1`, JSON em `snake_case`. Erros em problem+json com um `codigo` estável: a tela decide pelo `codigo`, nunca pelo texto.
- **Autenticação:**
  - **app casca:** cookie de sessão (`credentials: 'include'`), mais o cabeçalho `X-CSRF-Token` com o valor do cookie `fc_csrf` em POST, PUT, PATCH e DELETE;
  - **incorporado:** `Authorization: Bearer <token>` recebido do hospedeiro, sem CSRF.

**Interface pública do pacote** (`packages/react/src/index.ts`)
- **Módulo inteiro:**
  `<FluxoCalculo apiUrl token? tela? tema? navegacao? onEvento? onSessaoExpirada? />`
  - `apiUrl`: endereço da API.
  - `token`: modo incorporado; sem ele, o módulo usa o cookie.
  - `tela`: tela inicial.
  - `tema`: `'claro' | 'escuro' | 'sistema'` (padrão `'sistema'`).
  - `navegacao`:
    - `'url'`, no casca: as rotas internas sincronizadas com a URL, com `basename` fixo em `/` e sem prop (ADR 0017; decisão da sessão global no CK1: só vira prop quando um hospedeiro precisar montar o módulo fora da raiz);
    - `'memoria'`, padrão quando incorporado: não toca a URL do hospedeiro.
- **Componentes por tela**, para quem quer só uma parte: épico 1 `<Inicio>`; épico 2 `<Administracao>` e `<Auditoria>`; épico 3 `<Catalogo>`; épico 4 `<Workflows>` (lista, Visão geral e editor; a prop `screen` aceita `workflows`). Cada um funciona sozinho: recebe as mesmas props do `<FluxoCalculo>` (`apiUrl`, `token?`, `tema?`, `onEvento?`, `onSessaoExpirada?`), monta internamente a raiz, a API e o cache, e navega sempre em memória (decisão da sessão global no épico 2, tarefa F38).
- **Tela de login e de redefinição de senha:** exportadas para o casca (`<Entrar>`, `<RedefinirSenha>`).
- **Roteamento:** `react-router` (modo memória quando incorporado).
- **Estado do servidor:** TanStack Query.
- **Formulários:** react-hook-form com zod.

**Layout** (design.md §15 e `estilos.md`)
- **App casca:** menu lateral único, que pode ser escondido (só ícones abaixo de 1180 px), com o seletor de contexto no topo (tenant); os itens sem permissão não aparecem.
- **Incorporado:** sem menu lateral e sem topo próprios; abas internas; tema herdado pelas variáveis `--fc-*`.

**Testes ponta a ponta** (`e2e/`, Playwright, na raiz do repositório)
- `pnpm e2e`: contra a API **simulada**. As respostas vêm de exemplos do contrato (`page.route`) e o comando roda no portão do front.
- `pnpm e2e:real`: contra o back de verdade (`E2E_API_URL`) e o casca, usando as credenciais do `preparar-local` do back. Roda no teste de integração do checkpoint.
- Os mesmos arquivos de teste servem aos dois modos; a simulação é ligada por fixture.

**Contrato do épico 4: workflows, rascunho e linguagem de fórmula**
- **Rotas e esquemas:** os da B56 (`../backend/docs/plano.md`, épico 4). A especificação da linguagem (sintaxe, tipos, arredondamento, nulos, Tabela de Decisão, códigos de problema e de falha) está em Contratos do back, "Linguagem de fórmula e motor". O front nunca reimplementa as regras: tipos e problemas vêm sempre da API (`problems`, `symbols`, `GET /v1/formula-language`).
- **Posições dos problemas:** `start` e `end` contam pontos de código; o front converte para as posições do Monaco (UTF-16) antes de marcar.
- **Valores:**
  - na API, números são texto com ponto (`"1500.00"`);
  - na tela, o formulário de "Calcular" e o resultado usam o padrão brasileiro (`1.500,00`, E4-24);
  - as fórmulas e as células da Tabela de Decisão são texto da linguagem, com ponto decimal (E4-3), e aparecem como foram digitadas.
- **Rótulos fixos** (estilos §13), com uma frase por ação:
  - **Novo workflow** e **Abrir editor**;
  - **Calcular** (execução unitária com valores digitados, nome novo desta tabela);
  - "Primeira" e "Única" (política de acerto);
  - "Gerar erro", "Deixar vazio com aviso" e "Usar valor padrão" (política de erro);
  - "Meio para cima", "Meio para o par" e "Cortar" (modo de arredondamento);
  - "Herdar do workflow" (nó sem sobrescrita).
- **Chaves de cache** (ADR 0033 e 0034): `['workflows', 'list', filtro]`, `['workflows', id]` e, sob ele, `['workflows', id, 'draft']`. Também `['formula-language']`. A análise e a execução unitária são POST sem efeito, tratados como consulta (ADR 0025), e não ficam no cache.

## Tarefas

### Épico 1 — Base técnica, login e tenants

**F1 · Dependências, ferramentas e configuração**
- dep: —
- modelo: sonnet
- arquivos: `package.json`, `pnpm-lock.yaml`, `packages/react/package.json`, `apps/casca/package.json`, `eslint.config.js`, `tsconfig.base.json`, `packages/react/tsconfig.json`, `apps/casca/tsconfig.json`, `packages/react/vite.config.ts`, `apps/casca/vite.config.ts`, `playwright.config.ts`, `.nvmrc`, `README.md`, `docs/adr/0004-monorepo-pnpm-vite-changesets.md`, `.github/workflows/ci.yml`
- Fazer:
  - instalar `react` e `react-dom` (dev e peer), `react-router`, `@tanstack/react-query`, `react-hook-form`, `zod`, `@hookform/resolvers`, as primitivas Radix usadas nos épicos 1–2 (dialog, dropdown-menu, select, checkbox, tooltip, tabs), `openapi-fetch` e as fontes Geist e Geist Mono empacotadas localmente (sem CDN);
  - instalar para desenvolvimento: `typescript`, `vite`, `@vitejs/plugin-react`, `vite-plugin-dts`, `vitest`, `@testing-library/react`, `@testing-library/user-event`, `jsdom`, `eslint`, `typescript-eslint`, `eslint-plugin-boundaries`, `openapi-typescript`, `@playwright/test` (com o navegador Chromium);
  - validar o `eslint.config.js`;
  - scripts `lint`, `typecheck`, `test`, `build`, `e2e`, `e2e:real` e `gerar:api`;
  - **Node 26** (resposta G6): `.nvmrc` = `26`, `engines.node` = `>=26`, o CI usa o `.nvmrc`. Atualize o README e a ADR 0004 (onde diz Node 24), registrando que a mudança veio da resposta G6.
- Aceite:
  - `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (um teste de fumaça) e `pnpm build` passam;
  - um import proibido entre verticais, criado e apagado durante a tarefa, é recusado pelo `pnpm lint` (evidência no relatório);
  - uma pasta por tipo (por exemplo `packages/react/src/sessao/utils/x.ts`), criada e apagada durante a tarefa, é recusada pelo `pnpm lint` via `eslint-plugin-boundaries` (evidência no relatório).

**F2 · Tipos da API do épico 1**
- tipo: contrato
- dep: F1, B2
- modelo: sonnet
- arquivos: `packages/react/src/api/gerado/`, `scripts/gerar-api.mjs`
- Fazer:
  - `pnpm gerar:api` lê `../backend/contratos/openapi.yaml` e gera `packages/react/src/api/gerado/esquema.ts`;
  - o script falha com uma mensagem clara se o contrato não existir.
- Aceite: os tipos gerados compilam; rodar duas vezes não muda nada.

**F3 · Design system: tokens, raiz do módulo e tipografia**
- dep: F1
- modelo: opus
- arquivos: `packages/react/src/design-system/index.ts`, `packages/react/src/design-system/tokens/`, `packages/react/src/design-system/raiz/`, `packages/react/src/design-system/tipografia/`
- Fazer:
  - todos os tokens `--fc-*` do `estilos.md` §2, claro e escuro, declarados na **raiz do módulo** (nunca em `:root`);
  - `<RaizFluxo tema>` aplica `data-theme` e o prefixo `fc-`, e oferece o contêiner de portais para o Radix;
  - a escala tipográfica do `estilos.md` com Geist e Geist Mono.
- Aceite:
  - teste: dentro da raiz, as variáveis resolvem nos dois temas; fora dela, nada muda;
  - nenhum seletor global (`*`, `html`, `body`, `:root`) no CSS gerado.

**F4 · Design system: controles de formulário**
- dep: F3
- modelo: opus
- arquivos: `packages/react/src/design-system/formulario/`, `packages/react/src/design-system/index.ts`
- Fazer, conforme o `estilos.md` (estados, tamanhos, raio, foco), e reexportar `formulario` no `design-system/index.ts`:
  - `Botao` (principal, secundário, perigo, só ícone, carregando, desabilitado com motivo em tooltip);
  - `CampoTexto`, `CampoSenha` (mostrar e ocultar), `Rotulo`, `MensagemCampo` (dica e erro);
  - `Caixa de seleção` e `Selecao` (Radix);
  - um `index.ts` próprio.
- Aceite:
  - testes de comportamento: teclado, foco, `aria-*`, estado desabilitado com motivo;
  - todas as cores e medidas vêm dos tokens.

**F5 · Design system: exibição e diálogos**
- dep: F3
- modelo: opus
- arquivos: `packages/react/src/design-system/exibicao/`, `packages/react/src/design-system/index.ts`
- Fazer, conforme o `estilos.md`, e reexportar `exibicao` no `design-system/index.ts`:
  - `Caixa`, `Status` (ponto + palavra), `Selo`, `Tabela` simples (cabeçalho, linhas, vazio, carregando);
  - `EstadoVazio`, `Carregando` (esqueleto), `Aviso` (sucesso, erro, atenção);
  - `Dialogo` (Radix, portal na raiz do módulo, foco preso, Esc fecha), `Menu` (dropdown), `Dica` (tooltip);
  - um `index.ts` próprio.
- Aceite: testes de comportamento e acessibilidade; o portal do diálogo fica dentro da raiz do módulo, não no `body`.

**F6 · API: cliente e consultas**
- dep: F2
- modelo: opus
- arquivos: `packages/react/src/api/index.ts`, `packages/react/src/api/cliente/`, `packages/react/src/api/consultas/`
- Fazer:
  - `criarClienteApi({apiUrl, token?})` com openapi-fetch. Modo cookie: `credentials: 'include'` e `X-CSRF-Token` lido do cookie nas mutações. Modo token: `Authorization: Bearer`;
  - conversão de problem+json em `ErroApi {status, codigo, mensagem, campos}`;
  - evento de sessão expirada (401 `sem_sessao`);
  - `QueryClient` com os padrões do produto;
  - provedor React do cliente.
- Aceite: testes com `fetch` simulado nos dois modos, cobrindo o CSRF nas mutações e a conversão de erro.

**F7 · Sessão: login, sessão atual e troca de tenant**
- dep: F4, F5, F6
- modelo: opus
- arquivos: `packages/react/src/sessao/`
- Fazer:
  - `useSessao()` (`GET /v1/sessao`), `useEntrar`, `useSair` e `useTrocarTenant`, com `temPermissao(codigo)`;
  - tela `<Entrar>` conforme o `estilos.md`. Mensagens por `codigo`:
    - `credenciais_invalidas`: mensagem genérica;
    - `login_bloqueado`: "tente de novo às HH:MM";
    - `muitas_tentativas`: espere um pouco.
- Aceite: testes da tela (sucesso, cada erro, campos obrigatórios, envio pelo Enter) e dos hooks.

**F8 · Módulo: `<FluxoCalculo>`, rotas e navegação**
- dep: F7, F9
- modelo: opus
- arquivos: `packages/react/src/modulo/`
- Fazer:
  - `<FluxoCalculo>` com as propriedades da seção Contratos: monta `RaizFluxo`, o provedor da API, o QueryClient e o roteador (`url` ou `memoria`);
  - **layout do casca:** menu lateral recolhível, só com ícones abaixo de 1180 px, e seletor de contexto do tenant (troca pelo `useTrocarTenant`);
  - **layout incorporado:** abas;
  - itens por permissão;
  - sem sessão: `onSessaoExpirada`.
- Aceite:
  - testes: menu e seletor de tenant; no modo `memoria`, a URL da página não muda;
  - item sem permissão não aparece;
  - o layout incorporado não renderiza o menu lateral.

**F9 · Início (estados vazios)**
- dep: F5
- modelo: sonnet
- arquivos: `packages/react/src/inicio/`
- Fazer: tela Início com as seções "Precisa de você", "Workflows recentes" e "Execuções recentes", ainda com os estados vazios do `estilos.md` (sem dados até os épicos seguintes).
- Aceite: testes dos estados vazios.

**F10 · Integração do épico 1: interface pública e app casca**
- dep: F7, F8, F9, F25
- modelo: sonnet
- arquivos: `packages/react/src/index.ts`, `apps/casca/src/`, `apps/casca/index.html`, `apps/casca/.env.example`
- Fazer:
  - o `index.ts` do pacote exporta `<FluxoCalculo>`, `<Inicio>`, `<Entrar>` e os tipos públicos;
  - **casca:** a rota `/entrar` usa `<Entrar>`; com sessão, `<FluxoCalculo apiUrl={VITE_API_URL} navegacao="url">`; o rótulo `VITE_AMBIENTE` aparece fora de produção.
- Aceite: `pnpm build` gera o pacote (ESM e `.d.ts`) e o casca; o casca em `pnpm dev` abre o login.

**F11 · Testes ponta a ponta do épico 1**
- dep: F10
- modelo: opus
- arquivos: `e2e/epico-1/`, `e2e/apoio/`
- Fazer:
  - a infraestrutura dos dois modos (fixture de API simulada a partir de exemplos do contrato; modo real por `E2E_API_URL`);
  - testes dos fluxos do épico 1 no plano global: login, senha errada e bloqueio, sair, troca de tenant.
  - O fluxo "requisição sem CSRF é recusada" só roda no modo real.
- Aceite: `pnpm e2e` passa. O modo real é exercitado no teste de integração do checkpoint.

**F24 · Lint: entrada em outra vertical só pelo `index.ts` da raiz**
- dep: F1
- modelo: opus
- arquivos: `eslint.config.js`
- Fazer: corrigir a brecha achada na F3. Hoje um arquivo em `src/sessao/` importando `../design-system/tipografia` (o `index.ts` de uma **subpasta** de outra vertical) passa no lint. A ADR 0003 só permite entrar em outra vertical pelo `index.ts` da **raiz** dela. Dentro da própria vertical, os imports entre subpastas continuam livres.
- Aceite (com evidência executada no relatório, arquivos de teste criados e apagados durante a tarefa):
  - importar o `index.ts` de subpasta de outra vertical é recusado pelo `pnpm lint`;
  - importar o `index.ts` da raiz de outra vertical continua aceito;
  - import entre subpastas da mesma vertical continua aceito;
  - as regras que já existiam (import profundo, pasta por tipo, arquivo solto em `src/`, `design-system` e `api` sem dependências) continuam recusando;
  - `pnpm lint` passa no código atual.

**F25 · Build do pacote: CSS publicado como `estilos.css`**
- dep: F1
- modelo: sonnet
- arquivos: `packages/react/vite.config.ts`
- Fazer: corrigir o nome do CSS gerado no build (achado na F7/F8). Hoje o build emite `dist/index.css`, mas o `packages/react/package.json` exporta `./estilos.css` → `./dist/estilos.css` (ADR 0010 do front, item "a fazer"). Quem importa `@fluxo/react/estilos.css` não acha o arquivo. Use `build.lib.cssFileName: 'estilos'`.
- Aceite:
  - `pnpm build` gera `packages/react/dist/estilos.css`, e não `index.css`;
  - o CSS gerado continua sem seletor global (`*`, `html`, `body`, `:root`);
  - o export `./estilos.css` do `package.json` resolve para um arquivo existente (evidência no relatório);
  - `pnpm lint`, `pnpm typecheck` e `pnpm test` continuam verdes.

**F26 · Correção da integração do épico 1: modo real estável em paralelo**
- dep: F11
- modelo: opus
- arquivos: `e2e/epico-1/`, `e2e/apoio/`, `playwright.config.ts`, `README.md`
- Fazer: corrigir a falha do teste de integração do checkpoint 1. Relatório: `../backend/.claude/orquestracao/backend/relatorios/integracao-epico-1.md`.
  - **A falha:** com o paralelismo padrão (`fullyParallel: true`), `pnpm e2e:real` falhou de forma intermitente. Quatro testes estouraram o tempo de 30 s: csrf, "sessão sobrevive a recarregar", "senha errada" e "cinco erros". Com `--workers=1`, os 8 passaram. No log da API houve 401, 423 e 200, sem 429.
  - **Comece reproduzindo:** suba o back como em "Ambiente do teste de integração" no `../docs/plano-global.md` e rode `pnpm e2e:real` sem `--workers=1` até ver a falha. Guarde o trace do Playwright e o log da API. Ache a causa antes de mudar qualquer coisa.
  - **Se a causa estiver nos testes** (contas, estado ou limite de login compartilhado entre testes paralelos): isole os testes. Por exemplo, dê uma conta própria a cada teste que muda estado, ou rode em série só os que dividem estado. Não troque o projeto inteiro para um worker só, e não aumente o tempo limite para esconder a falha.
  - **Se a causa estiver no back** (a API falha ou demora com logins ao mesmo tempo): não contorne no front. Devolva `DUVIDA` com a evidência (trace, log, tempos), e a sessão global cria a correção no backend.
  - **Também:**
    - o `playwright.config.ts` repassa `E2E_API_URL` ao casca como `VITE_API_URL`, para não exigir as duas variáveis iguais à mão;
    - o `README.md` documenta como rodar o modo real: back de pé, `E2E_API_URL`, e as contas `E2E_ADMIN_EMAIL`, `E2E_ADMIN_SENHA`, `E2E_DOIS_TENANTS_EMAIL` e `E2E_DOIS_TENANTS_SENHA` (tiradas do `preparar-local`), e a espera de 60 s entre rodadas por causa do limite de 20 logins por minuto por IP.
- Aceite (evidência executada no relatório):
  - a causa da falha descrita com a evidência que a confirma;
  - `pnpm e2e:real` com o paralelismo padrão passa em 3 rodadas seguidas, com 60 s de espera entre elas;
  - `pnpm e2e` (modo simulado) continua passando;
  - com só `E2E_API_URL` definida, o casca fala com a mesma API;
  - `pnpm lint` e `pnpm typecheck` verdes.

**F12 · Portão do épico 1**
- tipo: portao
- dep: F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11, F24, F25, F26
- modelo: sonnet
- Aceite:
  - `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` e `pnpm e2e` verdes;
  - `pnpm gerar:api` não muda nada (tipos em dia com o contrato);
  - revisão de interface das telas do épico pelo `estilos.md`.

### Épico 2 — Usuários, papéis e incorporação

**F13 · Tipos da API do épico 2**
- tipo: contrato
- dep: F12, B13
- modelo: sonnet
- arquivos: `packages/react/src/api/gerado/`
- Aceite: `pnpm gerar:api` atualizado e compilando.

**F14 · Administração: usuários**
- dep: F13
- modelo: opus
- arquivos: `packages/react/src/administracao/usuarios/`
- Fazer:
  - lista de usuários (nome, e-mail, papéis, ativo);
  - criar e editar (nome, papéis, ativo);
  - "Gerar link de redefinição", num diálogo que mostra o link uma única vez, com "Copiar";
  - erros por `codigo` (`ultimo_admin`, ...).
- Aceite: testes de cada ação e de cada erro; estados vazio, carregando e erro.

**F15 · Administração: papéis e permissões**
- dep: F13
- modelo: opus
- arquivos: `packages/react/src/administracao/papeis/`
- Fazer:
  - lista de papéis; criar e editar com o catálogo de permissões agrupado, com as sensíveis destacadas;
  - o Admin aparece travado, com o motivo;
  - remover, com confirmação (`papel_em_uso`).
- Aceite: testes; o Admin não oferece editar nem remover.

**F16 · Administração: integração (chaves de API e domínios)**
- dep: F13
- modelo: opus
- arquivos: `packages/react/src/administracao/integracao/`
- Fazer:
  - **chaves:** criar (a chave aparece uma vez, com "Copiar" e o aviso de que não será mostrada de novo), listar (prefixo, criada, último uso, revogada) e revogar com confirmação;
  - **domínios autorizados:** adicionar (com validação da origem) e remover.
- Aceite: testes; depois de fechar o diálogo, a chave não fica em lugar nenhum do estado.

**F23 · Administração: segurança**
- dep: F13
- modelo: opus
- arquivos: `packages/react/src/administracao/seguranca/`
- Fazer:
  - tela com os cinco parâmetros do tenant (inatividade e duração máxima da sessão, senha mínima, validade do link de redefinição e do token de incorporação);
  - mostra o padrão e os limites de cada um;
  - salvar com confirmação; "Voltar ao padrão" por campo;
  - erros `valor_fora_do_limite` no campo;
  - aviso de que o bloqueio de login e o limite por IP são do sistema, não do tenant.
- Aceite: testes de edição, validação nos limites (no cliente e pela resposta da API) e estados.

**F17 · Sessão: redefinição de senha e modo token**
- dep: F13, B40
- modelo: opus
- arquivos: `packages/react/src/sessao/`, `packages/react/src/api/gerado/`
- Resposta D4 (sessão global): a tela consulta `POST /v1/redefinicao/verificacao` (B40) ao abrir e mostra a senha mínima exata e o prazo do link. `410 link_invalido` mostra a mensagem de link inválido e não mostra o formulário. Regenere os tipos (`pnpm gerar:api`) com o contrato da B40. O envio do formulário é "Salvar" (§13).
- Fazer:
  - tela `<RedefinirSenha token>` (nova senha e confirmação; regras da senha mostradas; `link_invalido`);
  - no modo token, a sessão vem de `GET /v1/sessao` com Bearer, e o token vencido chama `onSessaoExpirada`.
- Aceite: testes da tela e do modo token.

**F18 · Auditoria: acessos**
- dep: F13
- modelo: opus
- arquivos: `packages/react/src/auditoria/`, `packages/react/src/design-system/formulario/CampoTexto.tsx`, `packages/react/src/design-system/formulario/CampoTexto.test.tsx`
- Resposta D3 (sessão global):
  - período com "De" e "Até" no calendário do navegador: `date` entra em `TipoCampoTexto`, com o teste. "Até" inclui o dia inteiro: envie `ate` como o início do dia seguinte, no fuso do navegador, porque o `ate` da API é exclusivo;
  - ponto de status: `login_ok` verde, `login_falhou` âmbar, `login_bloqueado` vermelho e os demais cinza, com a tabela de rótulos do relatório da F18;
  - um tipo por vez, num `Selecao`.
- Fazer: tela de acessos com filtro por tipo e por período, paginação por cursor, e status por ponto + palavra para os tipos de evento.
- Aceite: testes dos filtros, da paginação e dos estados.

**F19 · Módulo: menu por permissão, rotas e abas**
- dep: F14, F15, F16, F18, F23
- modelo: opus
- arquivos: `packages/react/src/modulo/`, `packages/react/src/administracao/index.ts`, `packages/react/src/administracao/Administracao.tsx`, `packages/react/src/administracao/administracao.css`, `packages/react/src/administracao/Administracao.test.tsx`
- Resposta D6 (sessão global): no modo incorporado, as abas de topo são os mesmos itens do menu lateral (Início, Auditoria, Administração e, nos próximos épicos, Catálogo e os demais). A aba "Administração" mostra o `<Administracao>`, com sub-abas Usuários, Papéis, Integração e Segurança, cada uma com a sua permissão. Ela some quando o usuário não tem nenhuma delas. O mesmo `<Administracao>` é usado no casca e no incorporado.
- Fazer:
  - o `administracao/index.ts` reexporta `usuarios`, `papeis`, `integracao` e `seguranca`, e a tela `<Administracao>` com as abas internas;
  - rotas e itens de Administração (Usuários, Papéis, Integração, Segurança) e de Auditoria, cada um com a sua permissão;
  - a propriedade `tela` abre direto uma tela;
  - no modo incorporado, as abas seguem as mesmas permissões.
- Aceite: testes por papel (o Configurador não vê Administração; o Auditor vê Auditoria).

**F20 · Integração do épico 2: interface pública, casca e página de teste de incorporação**
- dep: F17, F19
- modelo: sonnet
- arquivos: `packages/react/src/index.ts`, `apps/casca/src/`, `apps/casca/teste-incorporacao.html`, `apps/casca/vite.incorporacao.config.ts`
- Fazer:
  - o pacote exporta `<Administracao>`, `<Auditoria>` e `<RedefinirSenha>`;
  - **casca:** a rota pública `/redefinir?token=...`;
  - **página de teste de incorporação** em `http://localhost:5274`, servida por uma configuração própria do Vite, **fora do build de produção**:
    - um campo "chave de API" troca a chave por um token em `POST /v1/incorporacao/sessoes`;
    - monta `<FluxoCalculo token navegacao="memoria">`;
    - a página avisa que é só para teste local.
- Aceite: `pnpm build` não inclui a página de teste; a página monta o módulo incorporado contra o back local.

**F21 · Testes ponta a ponta do épico 2**
- dep: F20
- modelo: opus
- arquivos: `e2e/epico-2/`, `e2e/apoio/` (o `e2e/apoio/` pela resposta D7)
- Fazer: os fluxos do épico 2 do plano global (usuário Configurador sem Administração, papel personalizado, link de redefinição de uso único, chave de API e incorporação, chave revogada, configuração de segurança, auditoria de acessos). O CORS de domínio não autorizado só roda no modo real.
- Aceite: `pnpm e2e` passa.

**F27 · Design system: contraste dos hovers, tokens num lugar só e react-router fixo**
- dep: F12
- modelo: sonnet
- arquivos: `packages/react/src/design-system/`, `packages/react/package.json`, `pnpm-lock.yaml`
- Fazer (pendências adiáveis do épico 1, decididas pela sessão global no CK1):
  - **Contraste:** os dois hovers abaixo de 4,5:1 (principal no tema claro, cerca de 4,1; perigo no escuro, cerca de 2,9) passam a ter no mínimo 4,5:1 contra o texto deles, mantendo o tom do `estilos.md`. Ponha no relatório os valores antigos, os novos e o contraste medido; a sessão global atualiza o `estilos.md` §7.1 com eles.
  - **Tokens num lugar só:** `--fc-primary-hover`, `--fc-on-danger`, `--fc-shadow-menu`, `--fc-overlay` (preto 32% no claro e 64% no escuro, valor aceito) e `--fc-shadow-modal` vão para o `tokens.css` do design system. Nenhum token `--fc-*` fica declarado fora dele.
  - **`DicaBotao`** reaproveita a `Dica` em vez de repetir a lógica.
  - **react-router** fixo na versão exata instalada (sem `^`). O módulo usa contextos `UNSAFE_*` (ADR 0016), e até uma versão menor pode quebrá-los. Atualizar exige rodar o teste do hospedeiro com roteador próprio.
  - Os ícones SVG repetidos ficam como estão, até haver demanda por uma biblioteca de ícones.
- Aceite: contraste medido e registrado; `grep` sem `--fc-` declarado fora do `tokens.css`; `pnpm lint`, `typecheck`, `test`, `build` e `e2e` verdes; nenhuma mudança visual além dos dois hovers.

**F28 · Guia de incorporação**
- dep: F20
- modelo: sonnet
- arquivos: `docs/incorporacao.md`, `README.md`
- Fazer: guia para quem incorpora o `@fluxo/react` num sistema hospedeiro, com link no `README.md`:
  - instalação e o CSS `@fluxo/react/estilos.css`;
  - as props do `<FluxoCalculo>` e os componentes por tela;
  - modo token: troca da chave de API por token no back do hospedeiro (nunca no navegador), `onSessaoExpirada` e domínios autorizados (CORS);
  - tema e sobrescrita de tokens `.fc-raiz { --fc-…: … }`;
  - **convivência com a página** (ADR 0014): com diálogo ou menu aberto, o Radix trava a rolagem do `body` e põe `aria-hidden` no resto da página. Explique também o risco de `z-index` do hospedeiro e como evitá-lo;
  - `navegacao="memoria"` e o `basename` fixo em `/` no modo `url`.
- Aceite: cada prop e cada código de erro citado existe no código ou no contrato; os exemplos de código compilam (trecho testado ou copiado de um teste).

**F37 · Design system: diálogo devolve o foco a um elemento informado**
- dep: F14, F16, F27
- modelo: sonnet
- arquivos: `packages/react/src/design-system/exibicao/`, `packages/react/src/administracao/usuarios/`, `packages/react/src/administracao/integracao/`
- Fazer (decisão da sessão global; gatilho de repetição da ADR 0022):
  - o `Dialogo` ganha uma prop opcional com a referência do elemento que recebe o foco ao fechar (para diálogos abertos por um item de `Menu`, cujo gatilho some ao fechar o menu). Sem a prop, mantém o comportamento atual do Radix;
  - a F14 (pelo `data-*` do gatilho) e a F16 (pelo hook `useFocoDeVolta`) passam a usar a prop; o código repetido sai;
  - a ADR 0022 recebe uma atualização apontando a prop nova. As telas seguintes (épicos 2 e 3) usam só a prop.
- Aceite:
  - teste do `Dialogo`: com a prop, o foco volta ao elemento informado ao fechar por Esc, pelo botão de fechar e por "Cancelar";
  - os testes da F14 e da F16 continuam verdes sem o código antigo;
  - `pnpm lint`, `typecheck`, `test` e `build` verdes.

**F38 · Componentes por tela funcionando sozinhos**
- dep: F20, F28
- modelo: opus
- arquivos: `packages/react/src/modulo/`, `packages/react/src/index.ts`, `docs/incorporacao.md`, `apps/casca/teste-incorporacao.html`, `apps/casca/src/teste-incorporacao.tsx`
- Fazer: decisão da sessão global (opção A do problema relatado na F28). `<Inicio>`, `<Administracao>` e `<Auditoria>`, exportados pelo pacote, passam a funcionar fora do `<FluxoCalculo>`:
  - a montagem de raiz, API e cache (`RaizFluxo`, `ProvedorApi`, `QueryClient`) sai do `ModuloFluxo` para um provedor interno do `modulo/`, usado pelo `<FluxoCalculo>` e pelas versões avulsas das telas;
  - as versões avulsas ficam no `modulo/` e recebem `apiUrl`, `token?`, `tema?`, `onEvento?` e `onSessaoExpirada?`. A navegação é sempre em memória. Sem permissão para a tela, aparece o estado de "sem acesso" do `estilos.md`;
  - o `src/index.ts` exporta as versões avulsas no lugar das telas cruas; os provedores continuam internos;
  - o guia `docs/incorporacao.md` explica o uso avulso;
  - a página de teste de incorporação ganha um exemplo com `<Administracao>` avulso;
  - ADR registrando a decisão.
- Aceite: testes que montam cada tela avulsa só com `apiUrl` (cookie) e com `token`, com tema e portais (diálogo) funcionando; `pnpm build` gera os exports; o `<FluxoCalculo>` continua passando nos testes atuais.

**F39 · Correção da integração do épico 2: hospedeiro em 5274 e modo real com 2 workers**
- dep: F21
- modelo: opus
- arquivos: `playwright.config.ts`, `package.json`, `e2e/epico-2/`, `e2e/apoio/`, `README.md`
- Resposta D8 (sessão global):
  - (1) o CORS da troca com `Authorization: Chave` é corrigido no back, na B44;
  - (2) só no projeto `real`, o timeout de teste e de `expect` sobe para 60 s. No simulado, investigue por que a auditoria leva de 11 a 15 s sozinha: se houver espera fixa, debounce ou paginação desnecessária no teste, corrija. Nada de `test.slow()` genérico;
  - o `README.md` passa a citar a porta 5274 e os 2 workers do modo real, no lugar de "paralelismo padrão".
- Fazer: corrigir as falhas do teste de integração do CK2 (relatório em `../backend/.claude/orquestracao/backend/relatorios/integracao-epico-2.md`).
  - **Hospedeiro errado:** o teste de chave de API e incorporação usa a origem do casca (5173) como se fosse o hospedeiro. Para o back, 5173 é o casca, cujo CORS não aceita `Authorization`, e por isso o preflight dá 400. Comece reproduzindo a falha no modo real. Depois:
    - o `playwright.config.ts` passa a subir também a página de teste de incorporação em `http://localhost:5274` (`vite.incorporacao.config.ts`), como um segundo `webServer`, nos dois modos;
    - o hospedeiro do teste passa a ser 5274, a origem que o `preparar-local` cadastra; no simulado, a fixture faz o mesmo.
  - **Instabilidade, decisão da sessão global:** sozinha, a API atende 6 logins paralelos em menos de 1,5 s. Os timeouts vêm da máquina saturada (6 Chromes, o Vite dev e a API na mesma máquina). O `e2e:real` passa a rodar com `--workers=2` no próprio script do `package.json`, com um comentário do motivo. O simulado continua com o paralelismo padrão.
- Aceite:
  - evidência da falha antes da correção (preflight 400 com `Origin` 5173) e do sucesso depois;
  - o `pnpm e2e:real` completo (comando oficial, já com 2 workers) fica para o teste de integração do CK2, que só roda depois da B44 do back. Na F39, basta rodar o modo real dos testes que não dependem da troca de chave;
  - `pnpm e2e` continua passando;
  - `pnpm lint` e `pnpm typecheck` verdes.

**F22 · Portão do épico 2**
- tipo: portao
- dep: F13, F14, F15, F16, F17, F18, F19, F20, F21, F23, F27, F28, F37, F38, F39
- modelo: sonnet
- Aceite: o mesmo do F12, com as telas do épico 2.

### Épico 3 — Conexões e catálogo

As decisões E3-1 a E3-19 e as permissões de cada rota estão no plano do back (`../backend/docs/plano.md`, épico 3). O contrato é o da B26. Telas, decididas pela sessão global:
- rota `/catalog`, com as abas Conexões, Datasets e Arquivos (os rótulos ficam em português; o caminho é código);
- detalhe do dataset em `/catalog/datasets/:id`, com colunas e variáveis;
- vertical `catalog/`, com as sub-verticais `connections/`, `datasets/` (as variáveis ficam dentro, porque são editadas na tela do dataset) e `files/`.

**Código em inglês (regra do dono de 2026-11-16; decisões E3-15 a E3-19 do back, e esta, E3-20, do front).** Todo o código vai para o inglês; os textos para pessoas continuam em pt-BR (veja "Idioma" no Contexto). Os nomes de código citados nas tarefas F29 a F35 (por exemplo `<Catalogo>`, a prop `tela`, os `codigo` de erro, as permissões e `E2E_EXEMPLO_*`) foram escritos antes da regra e valem pelo conceito: o nome a usar é o do glossário (`../backend/docs/glossario.md` para a API e `docs/glossario.md` para o front). Exemplos: `<Catalogo>` → `<Catalog>`; `tela` → `screen`; `conexao_em_uso` → `connection_in_use`; `conexoes.ver` → `connections.view`. Os rótulos da tela ("Nova conexão", "Salvar", "Testar") não mudam. Nomes estruturais fixados agora, por causa da posse de arquivos:
- verticais: `administracao` → `admin`, `auditoria` → `audit`, `catalogo` → `catalog`, `estados` → `states`, `execucoes` → `executions`, `inicio` → `home`, `modulo` → `module`, `notificacoes` → `notifications`, `sessao` → `session`, `testes` → `test-cases`; `api`, `design-system`, `editor`, `formula` e `workflows` ficam;
- subpastas: `api/gerado` → `api/generated`, `api/cliente` → `api/client`, `api/consultas` → `api/queries`; `design-system/{exibicao,formulario,raiz,tipografia}` → `{display,form,root,typography}`; `modulo/{avulso,casca,incorporado,roteador}` → `module/{standalone,shell,embedded,router}`; `sessao/{entrar,redefinir}` → `session/{sign-in,reset-password}`; `administracao/{integracao,papeis,seguranca,usuarios}` → `admin/{integration,roles,security,users}`; `auditoria/acessos` → `audit/access`;
- app: `apps/casca` → `apps/shell` (pacote `shell`);
- ponta a ponta: `e2e/epico-<n>` → `e2e/epic-<n>`, `e2e/apoio` → `e2e/support`;
- comandos: `pnpm gerar:api` → `pnpm generate:api`;
- exceções: o nome do produto (`@fluxo/react`, `<FluxoCalculo>`) e os prefixos `fc-` das classes e `--fc-` dos tokens (o resto do nome do token vai para o inglês).

**F41 · Código TypeScript em inglês**
- dep: F22, B46
- modelo: opus
- arquivos: `packages/`, `apps/`, `e2e/`, `scripts/`, `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `eslint.config.js`, `playwright.config.ts`, `tsconfig.base.json`, `.changeset/`, `README.md`, `docs/`, `.claude/rules/`
- Fazer:
  - `docs/glossario.md` do front: os termos que não são da API (verticais, componentes, props, hooks, tokens `--fc-*`, classes `fc-`, rotas da URL, scripts), sem contrariar a lista acima nem o glossário do back;
  - renomear para o glossário: pastas, arquivos, componentes, hooks, funções, variáveis, tipos, props, comentários, nomes de token e de classe, rotas da URL e scripts do `package.json`;
  - **a interface pública muda de nome** (`<Inicio>` → `<Home>`, `<Administracao>` → `<Admin>`, `<Auditoria>` → `<Audit>`, `<Entrar>` → `<SignIn>`, `<RedefinirSenha>` → `<ResetPassword>`, props `tela`, `tema` (`'claro' | 'escuro' | 'sistema'`), `navegacao` (`'url' | 'memoria'`), `onEvento`, `onSessaoExpirada`, o CSS publicado `estilos.css` → `styles.css`, e os nomes de eventos): atualizar o `docs/incorporacao.md`, o README e a página de teste de incorporação, e criar um changeset `major` com a lista;
  - **sem mudar a API:** os tipos gerados só mudam de pasta (`api/generated/`); campos, caminhos e códigos da API continuam os de hoje até a F42;
  - textos que a pessoa lê (rótulos, títulos, mensagens, `aria-label`) e as descrições de `describe` e `it` ficam em português;
  - **nesta tarefa, o implementador usa `git mv`**, só nos arquivos da tarefa, para manter o histórico. Nada de `git add -A` nem `git add .`;
  - a ADR "código em inglês" do front, apontando a do back.
- Aceite:
  - `pnpm lint` (com as fronteiras atualizadas), `typecheck`, `test`, `build` e `e2e` verdes, com o mesmo número de testes de antes;
  - um `git grep` com a lista de termos em português dos dois glossários em `packages/`, `apps/` e `e2e/` só acha textos para pessoas, nomes da API (que a F42 troca) e as exceções. O comando e o resultado vão no relatório.

**F42 · Tipos e chamadas da API em inglês**
- tipo: contrato
- dep: F41, B48, B49
- modelo: opus
- arquivos: `packages/react/src/`, `e2e/`, `scripts/`, `package.json`, `README.md`, `docs/incorporacao.md`, `apps/shell/src/`, `playwright.config.ts`, `docs/glossario.md`
- Fazer:
  - `pnpm generate:api` a partir de `../backend/contracts/openapi.yaml`;
  - chamadas, campos, códigos de erro, permissões, nomes de evento e cookie (`fc_session`) no código, nos testes e nos exemplos do modo simulado;
  - no modo real: os comandos do back (`prepare-local`), as variáveis de ambiente novas do back e as do e2e em inglês (`E2E_SAMPLE_*` no lugar de `E2E_EXEMPLO_*`), documentadas no README;
  - sai a rota legada `/redefinir` do shell (a B49 passa a gerar o link com `/reset-password`), e o estado simulado do e2e vai para o inglês (exceções da F41 no `docs/glossario.md`).
- Aceite:
  - `pnpm lint`, `typecheck`, `test`, `build` e `e2e` verdes;
  - decisão D9 (sessão global, 2026-11-17): o teste de exemplos do contrato é conferido contra o contrato commitado da B48 (`git show <commit>:contracts/openapi.yaml` num arquivo temporário), porque o do disco tem a B26 em andamento; o `pnpm e2e:real` fica para o teste de integração do CK3;
  - nenhum campo, caminho ou código da API em português no código (`git grep` com a lista do glossário do back).

**Posse no catálogo (D11, sessão global, 2026-11-17):** a F30 a F33 usam o design system como ele está. Peça visual nova que só o catálogo usa (área de soltar arquivo, campo de SQL monoespaçado) nasce dentro da sub-vertical que a usa, e só vai para o `design-system/` quando houver um segundo uso, numa tarefa própria. Consultas e testes ficam dentro da sub-vertical, como em `admin/`. A F34 é dona da raiz de `catalog/` (o `<Catalog>`, as abas e o `index.ts`) depois que a F30 a F33 terminam.

**F29 · Tipos da API do épico 3**
- tipo: contrato
- dep: F42, B26
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts` (D11)
- Aceite: `pnpm generate:api` atualizado e compilando; o teste de exemplos do contrato (`contract-examples`) verde contra o contrato da B26, com os exemplos do épico 3 (D9).

**F30 · Catálogo: conexões**
- dep: F29
- modelo: opus
- arquivos: `packages/react/src/catalog/connections/`
- Fazer:
  - **lista:** nome, tipo e último teste (ponto + palavra: "ok", "falhou", "não testada", com a data);
  - **nova conexão** (só com `conexoes.gerenciar` e `credenciais.gerenciar`):
    - campos tipo, nome, host, porta (padrão 5432 ou 1433 conforme o tipo), banco, usuário e senha (`type="password"`);
    - "Testar" antes de "Salvar", mostrando versão, TLS, somente leitura e tempo. O "Salvar" fica habilitado sem teste prévio: a API testa ao salvar e não grava se falhar (decisão da sessão global na F30);
    - erros por `codigo`: `conexao_nao_somente_leitura` com a lista de privilégios, `conexao_sem_tls`, `conexao_falhou` e `conexao_existente`;
  - **detalhe:** renomear; testar a conexão salva; remover com confirmação (`conexao_em_uso`);
  - **trocar credencial** (só `credenciais.gerenciar`): o `destino` aparece preenchido e a senha vazia, e salvar exige os cinco campos;
  - **sem `credenciais.gerenciar`:** não aparecem nem o destino nem as ações de credencial.
  - **D34 do back (segurança do teste de conexão):** o erro `connection_target_not_allowed` (destino bloqueado) aparece como os outros, com a mensagem da API; as mensagens de erro do teste são textos fixos da API, mostrados como vêm; sem `credentials.manage`, o `last_test` traz só `ok`, `tested_at` e `error`, e a tela mostra só o ponto, a palavra e a data (versão, TLS, somente leitura e tempo aparecem só no resultado do botão "Testar").
  - **Campo só de escrita (design §4):** a credencial nunca vai para o cache do TanStack Query, para o `localStorage` nem para a URL. O estado do formulário é apagado ao salvar, cancelar ou fechar.
- Aceite:
  - testes de cada ação e de cada erro;
  - estados vazio, carregando e erro;
  - um teste prova que, depois de salvar ou cancelar, a senha digitada não está no cache de consultas nem no DOM.

**F31 · Catálogo: datasets de tabela e de SQL**
- dep: F29
- modelo: opus
- arquivos: `packages/react/src/catalog/datasets/`, `packages/react/src/catalog/columns/`
- Fazer:
  - **colunas compartilhadas (D11):** a tabela de colunas com tipos e os rótulos de `DataType` ficam em `catalog/columns/`, usados também pela F32 e pela F33;
  - **lista de datasets:** nome, tipo, origem e data das colunas;
  - **novo de tabela:**
    - escolher a conexão;
    - navegar pelos objetos, com busca e "Carregar mais" (cursor);
    - ver as colunas antes de criar;
    - dar o nome;
  - **novo de SQL** (só `sql_livre.usar`): área de texto monoespaçada (o Monaco entra no épico 4); `sql_invalido` mostra o motivo no campo;
  - **detalhe do dataset:**
    - colunas com nome, tipo de origem, tipo e anulável; coluna com `tipo: null` aparece como "sem suporte";
    - "Atualizar colunas";
    - renomear;
    - remover com confirmação, que avisa que as variáveis também saem.
- Aceite: testes de cada fluxo e de cada erro (`objeto_inexistente`, `dataset_existente`, `sql_invalido`); estados vazio, carregando e erro.

**F32 · Catálogo: arquivos Excel**
- dep: F29, F31
- modelo: opus
- arquivos: `packages/react/src/catalog/files/`, `packages/react/src/api/client/` (só se o envio multipart pedir ajuste no cliente)
- Fazer:
  - **envio:** arrastar e soltar, ou botão; só `.xlsx`; o limite de 20 MB é conferido também no cliente; progresso do envio;
  - **erros:** `arquivo_grande`, `arquivo_invalido` e `cabecalho_invalido`, este com as colunas apontadas;
  - **lista de arquivos;**
  - **detalhe do arquivo:** abas com colunas e tipos inferidos, e "Criar dataset desta aba" (`POST /v1/datasets` com `tipo: excel`);
  - **remover** com confirmação (`arquivo_em_uso`).
- Aceite: testes do envio (sucesso, cada erro e limite no cliente), das abas e da criação do dataset; estados vazio, carregando e erro.

**F33 · Catálogo: variáveis no detalhe do dataset**
- dep: F31
- modelo: opus
- arquivos: `packages/react/src/catalog/datasets/`
- Fazer:
  - no detalhe do dataset, cada coluna com tipo suportado pode virar variável: nome de negócio, tipo (só as conversões aceitas pela E3-10) e casas para `decimal`;
  - editar e remover variáveis;
  - erros por `codigo`: `variavel_existente`, `tipo_incompativel` e `nome_variavel_invalido`; a regra do nome também é conferida no cliente;
  - sem `variaveis.gerenciar`, as variáveis aparecem só para leitura.
  - achado da revisão da F31 (sessão global): uma falha ao recarregar a lista de conexões em segundo plano não esconde o seletor nem trava o "Salvar" do "Novo dataset"; os dados já carregados continuam valendo, com um aviso discreto de que não foi possível atualizar.
- Aceite: testes de criar, editar e remover; cada erro; o seletor de tipo oferece só as conversões aceitas.

**F34 · Integração do épico 3: menu Catálogo, rotas e interface pública**
- dep: F30, F32, F33, F40
- modelo: sonnet
- arquivos: `packages/react/src/catalog/`, `packages/react/src/module/`, `packages/react/src/index.ts`, `apps/shell/src/`, `docs/incorporacao.md`, `README.md`, `.changeset/`, `docs/glossario.md` (os nomes novos do catálogo, como `Connections`, `ConnectionList` e `ConnectionDetail`)
- Fazer:
  - `catalogo/index.ts` exporta `<Catalogo>`, com as abas (cada uma com a sua permissão), e o detalhe do dataset;
  - item "Catálogo" no menu, com `conexoes.ver`;
  - rotas `/catalogo`, `/catalogo/conexoes/:id`, `/catalogo/datasets/:id` e `/catalogo/arquivos/:id`;
  - a prop `tela` aceita `catalogo`;
  - o pacote exporta `<Catalogo>` (Contratos: componentes por tela).
- Achados da revisão da F32 (sessão global), na tela de arquivos:
  - remover um arquivo tira também o detalhe dele do cache;
  - o envio em andamento pode ser cancelado ("Cancelar"), sem deixar arquivo pela metade na lista;
  - um 413, venha da API ou de um proxy, mostra a mensagem de tamanho máximo, sem "Tentar de novo".
- Achados da revisão da F33 (sessão global), na tela do dataset:
  - quando a lista de variáveis falha, a coluna "Variáveis" mostra o estado de erro com "Tentar de novo", em vez de ficar vazia;
  - o diálogo da variável fecha assim que a API confirma; o recarregamento do catálogo segue em segundo plano;
  - ao editar uma variável cujo tipo não está mais entre as conversões aceitas (a coluna mudou), o tipo atual aparece marcado como "não aceito mais", e salvar exige escolher um tipo válido.
- Aceite: testes por papel (o Integrador vê e edita tudo; o Configurador vê o catálogo só para leitura, sem credenciais; o Auditor também só lê); `pnpm build` gera o pacote com o export novo.

**F35 · Testes ponta a ponta do épico 3**
- dep: F34
- modelo: opus
- arquivos: `e2e/epic-3/`, `e2e/support/`, `playwright.config.ts`, `README.md`
- Fazer:
  - os fluxos do épico 3 do plano global: conexão Postgres de exemplo (testar, objetos e colunas com tipos), dataset com nome de negócio nas colunas (variáveis), envio de Excel com aba e tipos inferidos, e a credencial que nunca volta para o front;
  - no modo real:
    - usar o `postgres-exemplo` do back, com as credenciais por variáveis `E2E_EXEMPLO_*`, documentadas no README;
    - provar que nenhuma resposta da API depois de salvar contém a senha (interceptando as respostas no Playwright);
    - provar que a conexão com o `exemplo_escrita` é recusada.
- Aceite: `pnpm e2e` passa.

**F40 · Manutenção: abas no design system, títulos e estilos crus**
- dep: F42
- modelo: opus
- arquivos: `packages/react/src/design-system/`, `packages/react/src/admin/`, `packages/react/src/module/`, `packages/react/src/audit/`, `packages/react/src/home/`, `packages/react/src/session/`, `apps/shell/src/`, `docs/adr/`, `e2e/epic-2/` (D10: a ADR 0027 e os fluxos do épico 2 que mudam com a navegação nova)
- Fazer (pendências adiáveis do CK2, decididas pela sessão global):
  - **componente `Abas` no design system** (Radix Tabs, estilo do `estilos.md`), no lugar das abas repetidas em `administracao/` e `modulo/`. O `<Catalogo>` do épico 3 vai usá-lo;
  - **Administração uma vez só no casca:** o menu lateral mostra um item "Administração", e as áreas (Usuários, Papéis, Integração, Segurança) ficam só nas abas internas, como no incorporado. A ADR 0027 recebe uma atualização;
  - **h1 em toda tela**, com a hierarquia de títulos coerente (o h2 da F19 vira subtítulo onde couber);
  - **sem valores crus:** os px de layout de `acessos.css` e as cores e estilos inline de `apps/casca/src/teste-incorporacao.tsx` passam a usar tokens `--fc-*`;
  - **confirmado como está:** o Admin sem menu de ações e o selo "Sensível" em âmbar (F15); datas absolutas e o "…" desabilitado com motivo na chave revogada (F16); rótulos e cores dos 13 tipos de evento (F18).
- Aceite: testes do `Abas` (teclado, foco, permissões); as telas de Administração e Auditoria continuam passando; `pnpm lint`, `typecheck`, `test`, `build` e `e2e` verdes; nenhum `--fc-` declarado fora do `tokens.css` e nenhum px de layout cru nos arquivos citados.

**F44 · Manutenção: catálogo robusto (achados da revisão da F34)**
- dep: F34
- modelo: sonnet
- arquivos: `packages/react/src/catalog/`, `packages/react/src/api/index.ts` (só para expor o detector de cancelamento de `api/client/apiError.ts`, se ainda não estiver exposto)
- Fazer (decidido pela sessão global):
  - um endereço mal formado em `/catalog/...` (id inválido, parte faltando) mostra o estado "não encontrado" com o caminho de volta, sem derrubar a tela;
  - o "Tentar de novo" das variáveis aparece no lugar certo da tabela quando a lista falha, não só numa linha;
  - o detector de cancelamento duplicado vira um só: fica o de `api/client/apiError.ts`, exposto pelo `api/index.ts`, e o catálogo apaga a cópia dele e passa a usar esse (decisão da sessão global na verificação da F44);
  - o envio de arquivo que continua ao trocar de aba fica como está, mas o resultado (sucesso ou erro) aparece na aba Arquivos quando a pessoa voltar.
- Aceite: testes de cada caso; lint, typecheck, test e build verdes.

**F45 · Manutenção: erros e cancelamento do catálogo num lugar só**
- dep: F44
- modelo: sonnet
- arquivos: `packages/react/src/catalog/`, `packages/react/src/api/index.ts`
- Fazer (observações da revisão da F44, decididas pela sessão global):
  - **erros:** uma função única do catálogo traduz o erro de consulta em mensagem; `not_found` vira "não encontrado" em todas as telas (conexões, datasets, arquivos e variáveis); `invalid_data` só vira "não encontrado" nas consultas de detalhe por id (id mal formado no endereço); nas listas, um 422 mostra a mensagem de erro da consulta com "Tentar de novo" (correção da sessão global na verificação da F45). Sai a lista repetida em 4 telas e a mensagem crua da API;
  - **cancelamento:** o `api/index.ts` passa a exportar o detector de cancelamento de `api/client/apiError.ts`; o catálogo apaga a cópia de `catalog/files/queries.ts` e usa o exportado.
- Aceite: teste da função de erros com cada código; nenhuma cópia do detector no catálogo; lint (com as fronteiras), typecheck, test e build verdes.

**F43 · Manutenção: testes estáveis sob carga**
- dep: F35
- modelo: sonnet
- arquivos: `packages/react/src/`, `packages/react/vite.config.ts` (D13: em `packages/react/src/`, só arquivos de teste `*.test.ts(x)` e de apoio aos testes; fora de `admin/` e `catalog/datasets/`, nenhum componente muda)
- Fazer (achado da verificação da F31, decidido pela sessão global):
  - no `pnpm test` completo sob carga, testes da Administração (como `admin/users/UserDialog.test.tsx`) e o "Carregar mais" de `catalog/datasets/` estouram o tempo e passam sozinhos;
  - achar a causa em cada um (espera fixa, `waitFor` sem consulta assíncrona, `userEvent` com atraso, renderização pesada) e corrigir no teste ou no componente;
  - aumentar o tempo limite global só se a causa for comprovadamente a máquina, e com o motivo num comentário.
  - **D13 (sessão global, 2026-11-18):** a causa do tempo (a pausa do `userEvent` a cada ação) vale para todos os testes do pacote. A correção (`delay: null` e colar o texto no lugar de digitar, onde isso não enfraquece a asserção) se aplica a todos os testes de `packages/react/src/` que usam `userEvent`, de uma vez, e não pasta por pasta. Fora de `admin/` e `catalog/datasets/`, mudam só os arquivos de teste e de apoio aos testes.
  - **D12 (sessão global, 2026-11-18):** a causa medida é saturação de CPU. Fica o `maxWorkers: 4` e entra `testTimeout: 15000` no `vite.config.ts`, os dois com a medição no comentário. No `module/catalogByRole.test.tsx`, as consultas `findByRole` que passaram de 1 s sob carga recebem `{ timeout: 4000 }` na própria chamada, com o motivo comentado. Não se cria arquivo de setup novo (`vitest.setup.ts`): a criação foi negada pelo controle de permissões, e o ajuste por chamada resolve sem ela.
- Aceite: `pnpm test` completo três vezes seguidas, sem nenhuma falha por tempo, com a máquina ocupada pelo e2e simulado rodando em paralelo numa das vezes; lint, typecheck e build verdes.

**F60 · Catálogo — credencial ilegível (D44) e conflito de versão**
- dep: F45, B73
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `packages/react/src/catalog/connections/`, `packages/react/src/catalog/datasets/`, `packages/react/src/catalog/Catalog.tsx`, `e2e/support/contract.ts` (ampliada na dúvida da F60, como a D11 da F29)
- Fazer (D44 do back, decidida pela sessão global em 2026-11-18):
  - `pnpm generate:api` com o contrato da B73;
  - quando testar a conexão, abrir os objetos ou ver as colunas responder `409 connection_credential_unreadable`, mostrar a mensagem da API e oferecer a ação que já existe de trocar a credencial, para quem tem `credentials.manage`. Quem não tem essa permissão vê só a mensagem;
  - a B73 também declara o `409 connection_credential_unreadable` nas rotas de dataset que abrem o banco do cliente (criar dataset, atualizar colunas e prévia, conforme o contrato): nas telas de `catalog/datasets/`, mostrar a mesma mensagem, com um link para a conexão do dataset em vez da ação de trocar a credencial;
  - `409 connection_changed` (conflito de versão, B73) ao renomear, trocar a credencial ou testar a conexão salva: mostrar a mensagem da API com **Recarregar**, que busca a conexão de novo, sem reenviar nada sozinho;
  - a lista e o detalhe continuam mostrando a conexão quando o `target` vem `null`. Esse caso já existe para quem não tem `credentials.manage`; confira que ele também cobre quem tem a permissão.
- Aceite: testes do componente com o 409 `connection_credential_unreadable` nas três ações, com e sem `credentials.manage`, com o 409 `connection_changed` nas três ações que gravam, e com o `target` nulo para quem tem a permissão; tipos, lint, testes e build verdes.

**F36 · Portão do épico 3**
- tipo: portao
- dep: F29, F30, F31, F32, F33, F34, F35, F40, F41, F42, F43, F44, F45, F60
- modelo: sonnet
- Aceite: o mesmo do F12, com as telas do épico 3.

### Épico 4 — Linguagem de fórmula, Cálculo e Tabela de Decisão

As decisões E4-1 a E4-18, a linguagem e as permissões estão no plano do back (`../backend/docs/plano.md`, épico 4, e Contratos, "Linguagem de fórmula e motor"). O contrato é o da B56. Decisões do front, tomadas pela sessão global em 2026-11-18:
- **E4-19, telas e verticais:**
  - rotas `/workflows` (lista), `/workflows/:id` (Visão geral) e `/workflows/:id/editor` (editor);
  - vertical `workflows/` (lista, novo workflow, Visão geral e as consultas do workflow), vertical `editor/` (tela cheia, rascunho, canvas, camadas, propriedades, grade da Tabela de Decisão, problemas e "Calcular") e vertical `formula/` (Monaco e a linguagem);
  - o editor usa o `formula/` e o `workflows/` só pelo `index.ts` deles.
  - Motivo: as verticais já existem vazias com esses papéis (ADR 0003).
- **E4-20, editor:**
  - **no casca:** tela cheia, sem o menu do app; barra de 48px com ←, caminho, selo "Rascunho", "● N problemas" clicável e "Salvo há…";
  - **incorporado:** ocupa a área do módulo e esconde as abas, com ← para voltar;
  - **painéis:** Camadas, canvas, Propriedades e o painel inferior com as abas **Problemas** e **Calcular**. Testes e Prévia entram nos épicos 10 e 5; Rodar testes, Simular e Enviar para revisão também ficam fora;
  - **sem `workflows.edit`:** o editor abre só para leitura, e a aba Calcular aparece com `workflows.edit` ou `simulations.run`.
  - Motivo: design §15 e estilos §9 e §16, mostrando só o que já funciona neste épico.
- **E4-21, Monaco:**
  - o pacote `monaco-editor` vem do npm, carregado por `import()` só quando um campo de fórmula aparece, sem CDN e sem os serviços de linguagem do Monaco (TypeScript, JSON, CSS): a linguagem `fluxo-formula` é nossa;
  - o Monaco só serve à fórmula do Cálculo; as células e os cabeçalhos da Tabela de Decisão são campos de texto simples, monoespaçados;
  - se o Monaco não carregar, o campo vira um campo de texto simples, com o aviso, e os problemas aparecem embaixo.
  - Motivo: design §3 (Monaco sob demanda); um Monaco por célula pesaria demais numa grade de 500 regras.
- **E4-22, grade da Tabela de Decisão:**
  - "Abrir tabela", nas propriedades, abre a grade no lugar do canvas (Esc ou "Voltar ao canvas" fecha);
  - nas propriedades ficam a política de acerto e as colunas;
  - a grade tem teclado de planilha (setas, Enter, Tab, F2, digitar substitui) e aceita colar um bloco copiado do Excel (texto separado por tabulação).
  - Motivo: o painel de 340px não comporta uma tabela, e o contador vem do Excel.
- **E4-23, salvar e analisar:**
  - o rascunho é salvo sozinho 2 s depois da última mudança, ao sair do editor e antes de "Calcular";
  - enquanto se digita, a análise (`POST …/draft/analysis`) roda 400 ms depois da última tecla, só para os problemas e os símbolos, sem salvar;
  - um `409 draft_conflict` para o salvamento e mostra "Este rascunho mudou em outra aba ou por outra pessoa", com **Recarregar rascunho**. Nada é mesclado.
  - Motivo: a pessoa não perde o que digitou, e a auditoria não recebe um evento por tecla.
- **E4-24, números na tela:**
  - no "Calcular", os campos de número aceitam o padrão brasileiro (vírgula decimal, pontos de milhar opcionais: `1500,00` ou `1.500,00`) e mandam à API o texto com ponto;
  - o resultado mostra `1.500,00`;
  - um valor com mais casas que a entrada é recusado no próprio campo, sem arredondar.
  - Motivo: estilos §3; a regra de nunca arredondar a entrada (E4-14).
- **E4-25, navegação:**
  - dentro de um workflow, o seletor de contexto mostra tenant › workflow, e o menu do nível do workflow tem só **Visão geral** neste épico. Versões, Execuções, Testes, Descrição e Configurações entram com os épicos deles;
  - o Início passa a mostrar os workflows recentes (até 6, pelo `updated_at`), com **Novo workflow**.
  - Motivo: estilos §12 (nada de item que não leva a lugar nenhum) e §16 (Início).

**F46 · Tipos da API do épico 4**
- tipo: contrato
- dep: B56
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`
- Aceite: `pnpm generate:api` atualizado e compilando; o teste de exemplos do contrato (`contract-examples`) verde contra o contrato da B56, com os exemplos do épico 4 (rascunho do exemplo, análise com problema, execução unitária `ok`, `ok_with_warnings` e `error`) e o 429 do teste de conexão.

**F47 · Dependências do editor**
- dep: —
- modelo: sonnet
- arquivos: `package.json`, `pnpm-lock.yaml`, `packages/react/package.json`, `packages/react/vite.config.ts`, `docs/adr/`
- Fazer:
  - instalar `@xyflow/react` e `monaco-editor` como dependências do pacote, com versão fixada;
  - configurar o build para o Monaco sair num pedaço próprio, carregado sob demanda (E4-21), com o worker do editor empacotado localmente. Sem worker, o Monaco roda na página, e isso fica registrado;
  - a ADR "Monaco e React Flow no pacote": o carregamento sob demanda, o CSS de cada um (classes próprias, sem reset global, ADR 0002) e o tamanho medido.
- Aceite (evidência no relatório):
  - `pnpm build` gera o pacote com o Monaco num pedaço separado; a entrada principal (`dist/index.js`) não contém o código do Monaco;
  - o build não tem URL de CDN (busca por `cdn` e `jsdelivr` no `dist/`);
  - o CSS gerado continua sem seletor global (`*`, `html`, `body`, `:root`);
  - `pnpm lint`, `typecheck` e `test` verdes.

**F48 · Workflows: lista e novo workflow**
- dep: F46
- modelo: opus
- arquivos: `packages/react/src/workflows/index.ts`, `packages/react/src/workflows/queries.ts`, `packages/react/src/workflows/list/`
- Fazer:
  - as consultas e mutações dos workflows (`queries.ts`: listar com filtro e cursor, ler, criar, alterar e remover), com as chaves de Contratos, expostas no `workflows/index.ts` para o editor e o Início;
  - **lista** (`/workflows`):
    - cards de workflow (estilos §7.6): ícone em contorno, nome, "Rascunho · N blocos", "editado por X há Y" e o selo âmbar de problemas quando houver;
    - "Filtrar por nome" e "Carregar mais" (cursor);
    - 3 colunas a partir de 1440px e 2 abaixo de 1180px (estilos §15);
  - **Novo workflow** (só com `workflows.edit`): diálogo com nome e objetivo; `workflow_exists` aparece no campo do nome; ao salvar, abre a Visão geral do workflow novo;
  - estados vazio ("Nenhum workflow ainda" · "Crie o primeiro workflow para montar o cálculo." · **Novo workflow**), carregando e erro.
- Aceite: testes da lista, do filtro, do "Carregar mais", da criação (sucesso e `workflow_exists`), sem o botão para quem não tem `workflows.edit`; os quatro estados.

**F49 · Workflows: Visão geral**
- dep: F48
- modelo: opus
- arquivos: `packages/react/src/workflows/overview/`
- Fazer (estilos §16, só o que existe no épico 4):
  - título e objetivo, com **Abrir editor** como ação principal;
  - **Versão em produção:** estado vazio "Nenhuma versão publicada" (versões são do épico 10);
  - **Rascunho** em uma linha: revisão, quem editou e quando, número de blocos e o selo de problemas;
  - **Execuções:** estado vazio;
  - menu "…" com **Renomear** (nome e objetivo, `workflow_exists` no campo) e **Remover workflow** (confirmação com o nome; depois volta para a lista e tira o detalhe do cache);
  - sem `workflows.edit`: sem o menu, e o botão continua **Abrir editor** (o editor abre só para leitura);
  - `not_found` e id mal formado mostram "não encontrado", com o caminho de volta (como a F44).
- Aceite: testes de cada parte, de renomear, de remover e dos erros; os quatro estados.

**F50 · Editor: tela cheia, rascunho e problemas**
- dep: F47, F48
- modelo: opus
- arquivos: `packages/react/src/editor/draft/`, `packages/react/src/editor/layout/`, `packages/react/src/editor/problems/`
- Fazer:
  - **rascunho:**
    - as consultas do rascunho (`GET` e `PUT …/draft`, a análise);
    - o estado da edição local (definição, item selecionado e "desfazer" de até 50 passos, com Ctrl Z e Ctrl Shift Z);
    - o salvamento sozinho e a análise ao digitar (E4-23), com o "Salvo há…" e o "Salvando…";
    - o conflito `draft_conflict` (E4-23);
    - o modo só leitura (E4-20);
  - **layout** (estilos §9 e §15):
    - barra de 48px e painéis Camadas 260px, canvas, Propriedades 340px e inferior 220px recolhível (220px e 300px de 1180px a 1280px);
    - os painéis recebem o conteúdo por propriedades, para a F57 montar;
  - **problemas:**
    - o contador "● N problemas" na barra, que abre a aba Problemas;
    - a lista agrupada por bloco, com código e mensagem, e com o clique selecionando o bloco e o campo;
    - a contagem por bloco, exposta para o canvas e as camadas.
- Aceite (testes com a API simulada):
  - salva 2 s depois da última mudança e não antes; salva ao sair;
  - a análise roda 400 ms depois da última tecla e não salva;
  - `409` mostra o aviso e **Recarregar rascunho** traz a versão nova;
  - desfazer e refazer;
  - só leitura sem `workflows.edit`;
  - o contador e a lista de problemas, com o clique levando ao bloco;
  - os quatro estados da tela.

**F51 · Editor: canvas e camadas**
- dep: F50, F74, F75
- modelo: opus
- arquivos: `packages/react/src/editor/canvas/`, `packages/react/src/editor/layers/`
- Fazer (React Flow; estilos §8 e §11):
  - **blocos** Cálculo e Tabela de Decisão: quadrado da categoria (`--fc-cat-calc`, `--fc-cat-decision`), nome em `mono-13`, tipo em 11px;
    - portas de entrada à esquerda (as variáveis que o bloco lê) e de saída à direita (as que ele produz), com o tipo em `mono-12`;
    - ícone vermelho e número de problemas no cabeçalho;
  - **entradas e saída:** uma barra **Entradas** à esquerda (as entradas declaradas, com a múltipla mostrando os campos) e uma barra **Saída** à direita (os campos de saída), como as barras de Input e Output do grupo;
  - **ligações:** vêm dos `symbols` e das `dependencies` da análise (E4-9, D15: B106 e F75), nunca são desenhadas à mão. As portas de entrada são os `reads` de cada nó, e a contagem do Delete é o número de nós que leem a saída do bloco. As do bloco selecionado em `gray-1000`; as outras em `gray-500`;
  - **barra de ferramentas** flutuante, embaixo e no centro, com Cálculo e Tabela de Decisão. Um bloco novo nasce com id e nome de saída livres (`calc_1`, `resultado_1`…), perto do centro da tela;
  - mover o bloco grava a `position`; Delete remove o bloco selecionado, com a confirmação que diz quantos blocos usam a saída dele;
  - **minimapa e zoom** no canto superior direito (o minimapa some abaixo de 1280px);
  - **teclado:** Tab passa pelos blocos, as setas movem, Enter abre as propriedades, Esc tira a seleção;
  - **camadas:** a árvore Entradas › blocos (na ordem de `root.nodes`) › Saída, em `mono-13`, com o ícone de problema e a seleção ligada ao canvas;
  - só leitura: sem a barra de ferramentas, sem mover e sem remover.
- Aceite: testes de cada item (incluir, mover, remover com confirmação, seleção ligada entre canvas e camadas, teclado, ícone de problema); ligações derivadas de um rascunho de exemplo; nada de ligação desenhada à mão.

**F52 · Fórmula: editor Monaco e linguagem**
- dep: F46, F47
- modelo: opus
- arquivos: `packages/react/src/formula/`
- Fazer (E4-21; estilos §8, "Editor de fórmula"):
  - `<FormulaEditor value onChange problems symbols context readOnly aria-label />`, exposto no `formula/index.ts`;
  - a consulta `GET /v1/formula-language` e a linguagem `fluxo-formula` no Monaco: funções (com os sinônimos sem acento) em `--fc-cat-source`, números em `--fc-cat-calc`, palavras-chave em `--fc-cat-decision`; `mono-13`, fundo `background-200`, raio 6px; tema claro e escuro pelos tokens;
  - **autocomplete:**
    - os símbolos com nome, tipo e o quadrado da categoria da origem (entrada linear `--fc-cat-source`, múltipla `--fc-cat-multi`, Cálculo `--fc-cat-calc`, Tabela `--fc-cat-decision`);
    - as funções do contexto, com a assinatura e a descrição;
    - depois de um campo múltiplo, completa com `[]`;
  - **problemas:** sublinhado ondulado `red-700` nas posições do problema (convertidas de pontos de código), a mensagem ao passar o mouse e uma nota vermelha embaixo. Com `suggestion`, a correção rápida "Trocar por X";
  - **acessibilidade:** Tab sai do editor (o modo de foco por Tab do Monaco ligado), `aria-label` do campo e `aria-describedby` para a nota de problema;
  - carregando: o esqueleto do campo; falha ao carregar: campo de texto simples com o aviso (E4-21).
- Aceite (com o Monaco simulado nos testes de unidade, e um teste que carrega o de verdade):
  - realce de cada classe de símbolo;
  - autocomplete com símbolos e funções;
  - marcação na posição certa com acento antes do trecho;
  - a correção rápida troca o nome;
  - Tab sai do editor;
  - o Monaco não é pedido antes de o campo aparecer (o `import()` só roda ao montar);
  - a falha ao carregar mostra o campo simples.

**F53 · Editor: propriedades do Cálculo, das entradas, da saída e do workflow**
- dep: F50, F52, F74, F75
- modelo: opus
- arquivos: `packages/react/src/editor/properties/`, `packages/react/src/catalog/index.ts`
- Fazer:
  - **Cálculo:**
    - nome do bloco, descrição curta e a fórmula no `<FormulaEditor>`, passando em `analyzedValue` o texto que foi enviado à análise (sem isso, uma análise que devolve os mesmos problemas não repõe os marcadores; achado da F52);
    - a saída: nome da variável, tipo `integer` ou `decimal` e casas (padrão: as casas do workflow);
    - modo de arredondamento e política de erro, cada um com "Herdar do workflow"; o valor padrão aparece só com "Usar valor padrão";
  - **Entradas:**
    - lista das entradas declaradas: nome, Linear ou Múltiplo (segmented control), tipo e casas;
    - a múltipla tem os campos (nome, tipo, casas);
    - incluir, remover (com aviso de quantos blocos usam a entrada, contados pelas `dependencies` da análise; D15 e D16) e reordenar;
  - **Saída:** os campos (nome e variável escolhida entre os símbolos lineares);
  - **Workflow** (nada selecionado): política de erro e arredondamento padrão (casas e modo);
  - os problemas de cada campo aparecem junto do campo, pelo `path`;
  - só leitura: tudo desabilitado, com o motivo "Você não tem permissão para editar este workflow".
- Aceite: testes de cada formulário (mudança vai para o rascunho; o problema aparece no campo certo pelo `path`; o valor padrão só com a política certa; segmented control por teclado); só leitura.

**F54 · Editor: grade da Tabela de Decisão**
- dep: F50
- modelo: opus
- arquivos: `packages/react/src/editor/decision-table/`
- Fazer (E4-22):
  - **propriedades da Tabela:** nome, descrição, política de acerto ("Primeira" ou "Única"), modo de arredondamento e política de erro (com "Herdar do workflow"); colunas de condição (fórmula do cabeçalho) e de resultado (nome, tipo, casas e valor padrão); **Abrir tabela**;
  - **grade:**
    - cabeçalho com as condições e os resultados separados por uma divisória;
    - linhas numeradas a partir de 1;
    - células monoespaçadas: vazia mostra `-` em terciário;
    - incluir, remover e mover regras (botões e Alt + seta);
    - incluir e remover colunas;
    - teclado de planilha e colar do Excel, que acrescenta linhas quando o bloco colado passa do fim;
    - cada célula com problema tem borda `red-700`, e a mensagem aparece ao focar (`aria-describedby`) e na aba Problemas;
  - **acessibilidade:** `role="grid"`, cabeçalhos ligados às células e o foco visível na célula;
  - **até 500 regras** sem travar a digitação (lista virtualizada se precisar).
- Aceite: testes de edição pelo teclado, colar um bloco 3 × 2 do Excel (inclusive passando do fim), incluir, remover e mover regras e colunas, a política de acerto, problema numa célula pelo `path`, só leitura; uma grade de 500 regras abre e responde à digitação sem atraso perceptível (teste com tempo limite).

**F55 · Editor: calcular com valores digitados**
- dep: F50
- modelo: opus
- arquivos: `packages/react/src/editor/unit-run/`
- Fazer (E4-14, E4-24):
  - aba **Calcular** no painel inferior, com o formulário gerado das entradas declaradas:
    - texto: campo de texto;
    - número: campo de número no padrão brasileiro;
    - data e data e hora: campos próprios;
    - booleano: seleção "vazio", "verdadeiro" e "falso";
    - múltipla: uma tabela pequena de itens, com incluir e remover;
  - campo vazio vai como nulo (múltipla vazia, como lista vazia);
  - **Calcular:**
    - salva o rascunho pendente antes de rodar;
    - fica desabilitado com o motivo "Resolva N problemas para calcular" enquanto houver problema;
    - `draft_conflict` mostra o aviso da E4-23;
    - `invalid_inputs` marca o campo pelo `fields`;
  - **resultado:**
    - status com ponto e palavra (ok, com avisos, erro; estilos §7.5);
    - as saídas;
    - por bloco: os valores, "Regra N" na Tabela de Decisão, avisos e erro;
    - o nome do bloco seleciona-o no canvas;
    - os blocos não rodados em cinza;
  - os últimos valores digitados ficam só na memória da tela, por workflow, enquanto o módulo estiver aberto (nada de `localStorage`, design §1, princípio 3).
- Aceite:
  - conversão de `1.500,00` e `1500,5` para `"1500.00"` e `"1500.5"`; recusa de `1500,005` numa entrada de 2 casas;
  - o envio e cada estado do resultado (`ok`, `ok_with_warnings`, `error` com `not_run`);
  - o botão desabilitado com motivo;
  - `invalid_inputs` no campo certo;
  - salva antes de rodar;
  - nada em `localStorage` nem `sessionStorage` (teste que espia os dois).

**F56 · Manutenção: pendências do CK3 no front**
- dep: F46
- modelo: sonnet
- arquivos: `packages/react/src/design-system/`, `packages/react/src/catalog/connections/`, `packages/react/src/catalog/datasets/`, `packages/react/src/catalog/errors/`, `packages/react/src/catalog/files/`, `packages/react/src/catalog/Catalog.tsx`, `packages/react/src/admin/integration/queries.ts`, `packages/react/src/admin/roles/queries.ts`, `packages/react/src/admin/security/queries.ts`, `packages/react/src/admin/users/queries.ts`, `packages/react/src/api/client/apiError.ts`, `packages/react/src/module/FluxoCalculo.tsx`, `packages/react/src/module/FluxoCalculo.test.tsx`, `packages/react/src/session/reset-password/passwordReset.ts`, `e2e/epic-1/csrf.spec.ts`, `e2e/epic-2/support/screens.ts`, `e2e/epic-3/credential-never-returned.spec.ts`
- Fazer (pendências adiáveis do CK3, decididas pela sessão global):
  - **px crus no design system:** os espaços em px dos CSS de `design-system/` (por exemplo, `tabs.css`, `menu.css`, `card.css`) passam a usar os tokens `--fc-space-*`; medidas que não são espaço (borda de 1px, alturas de controle, tamanhos de fonte) ficam como estão, se já forem tokens ou exceções listadas no `estilos.md`;
  - **achados médios da revisão da F60** (sessão global, 2026-11-19), para a pessoa não perder o que digitou:
    - o "Recarregar" do `409 connection_changed` trata a falha da própria recarga, com a mensagem e a opção de tentar de novo;
    - o diálogo não fecha quando a recarga falha, e o texto digitado fica;
    - o link "Abrir conexão" dentro do "Novo dataset" pede confirmação, ou abre a conexão sem descartar o formulário, antes de trocar de aba;
    - quando a API não manda mensagem, o aviso de conflito no detalhe da conexão usa um texto padrão em pt-BR, nunca vazio;
    - o `isCredentialUnreadable` duplicado em `connections/messages.ts` e `datasets/messages.ts` vira uma função só, no lugar comum do catálogo;
    - o PUT de renomear dataset também pode responder `409 connection_credential_unreadable`: a tela de renomear mostra a mesma mensagem das outras telas de dataset;
    - os `409 dataset_changed` e `variable_changed` (B77, back) nas telas de dataset e de variável mostram a mensagem da API com **Recarregar**, como o conflito da conexão; o erro de validação do upload chega em `fields.file`;
  - **resíduos da F41:** `screen: screen` e `{ body: body }` viram a forma curta; as descrições de teste que ainda citam `navegacao` e `memoria` passam a citar `navigation` e `memory`. Os arquivos acima são os que a busca achou; confira de novo no começo da tarefa;
  - **429 do teste de conexão (E4-16):** em `catalog/connections/`, o `too_many_connection_tests` mostra "Muitos testes de conexão seguidos. Tente de novo em N s.", com o `retry_after_seconds`, e desabilita **Testar** com esse motivo até o tempo passar.
- Aceite:
  - nenhum espaço em px cru nos CSS do `design-system/` (busca com o padrão, com a lista de exceções no relatório);
  - nenhum `screen: screen`, `body: body`, `navegacao` nem `memoria` em `packages/`, `apps/` e `e2e/` (busca no relatório);
  - teste do 429 com o tempo e o botão desabilitado com motivo;
  - as telas continuam iguais na revisão de interface;
  - `pnpm lint`, `typecheck`, `test`, `build` e `e2e` verdes.

**F57 · Integração do épico 4: rotas, menu, Início e interface pública**
- dep: F49, F51, F53, F54, F55, F56
- modelo: sonnet
- arquivos: `packages/react/src/editor/index.ts`, `packages/react/src/editor/Editor.tsx`, `packages/react/src/editor/editor.css`, `packages/react/src/workflows/index.ts`, `packages/react/src/workflows/Workflows.tsx`, `packages/react/src/module/`, `packages/react/vite.config.ts`, `e2e/support/simulated-api.ts`, `e2e/epic-2/support/simulation.ts`, `e2e/epic-3/support/simulation.ts`, `packages/react/src/home/`, `packages/react/src/index.ts`, `apps/shell/src/`, `docs/incorporacao.md`, `docs/glossario.md`, `README.md`, `.changeset/`
- Fazer:
  - **editor:** `<Editor>` monta o layout da F50 com o canvas e as camadas (F51), as propriedades por tipo de item (F53 e as da Tabela, da F54), a grade da F54 no lugar do canvas e as abas Problemas e Calcular (F50, F55);
    - peças prontas: `<WorkflowCanvas onOpenProperties>` e `<Layers>` (F51), o painel de Propriedades (F53), a grade (F54, aberta pelo `isGridPath`), a aba Calcular (F55) e o `<UnsavedChangesNotice>` (F74), este nas telas seguintes ao editor;
    - o selo "React Flow" do canto do canvas **fica** (decisão da global, 2026-11-20: o pacote é MIT, e os autores pedem a atribuição a quem não assina o plano Pro);
  - **rotas e menu:**
    - `<Workflows>` com as rotas `/workflows`, `/workflows/:id` e `/workflows/:id/editor`;
    - item "Workflows" no menu, com `workflows.view`;
    - seletor de contexto tenant › workflow e o menu do nível do workflow (E4-25);
    - o editor em tela cheia no casca e na área do módulo no incorporado (E4-20);
  - a prop `screen` aceita `workflows`; o pacote exporta `<Workflows>` (Contratos: componentes por tela);
  - **Início:** "Workflows recentes" com os dados reais e **Novo workflow** (E4-25);
  - os nomes novos no `docs/glossario.md`; o guia de incorporação e um changeset `minor`.
- Aceite: testes por papel (o Configurador cria e edita; o Operador e o Auditor veem a lista, a Visão geral e o editor só para leitura, sem "Calcular"; o Aprovador vê "Calcular" e não edita; o Integrador não vê "Workflows"); o editor sem o menu do casca; o Início com os recentes; `pnpm build` gera o pacote com o export novo.

**F58 · Testes ponta a ponta do épico 4**
- dep: F57
- modelo: opus
- arquivos: `e2e/epic-4/`, `e2e/support/`, `playwright.config.ts`, `README.md`
- Fazer:
  - os fluxos do épico 4 do plano global:
    - criar um workflow e abrir o editor;
    - declarar as entradas e montar a Tabela de Decisão e os Cálculos do exemplo;
    - ver e corrigir o erro de tipo no bloco;
    - calcular com valores digitados (`ok`, com a regra que casou, e com "Única" e duas regras casando);
    - o rascunho salvo depois de recarregar;
    - o aviso de conflito com duas abas;
    - o editor só para leitura do Auditor;
  - no modo real:
    - usar o workflow "Pontuação de exemplo" do `prepare-local` e as contas por papel do épico 2;
    - provar que `Calcular` com `valor_item` 1500,00, categoria A e meta verdadeiro mostra `pontos` 225,00 e "Regra 2".
- Aceite: `pnpm e2e` passa. O modo real é exercitado no teste de integração do CK4.

**F61 · e2e isolado por worktree**
- dep: —
- modelo: sonnet
- revisão: não
- arquivos: `playwright.config.ts`, `e2e/support/`, `apps/shell/vite.config.ts`, `apps/shell/vite.embed.config.ts`, `scripts/e2e-ports.mjs`, `README.md`
- Fazer (regra do dono de 2026-11-19, modo worktree no Contexto):
  - com `FLUXO_TEST_ISOLATION_ID=<id>` definida, o e2e simulado usa portas próprias para o shell e para a página de incorporação, derivadas do id de forma determinística, numa faixa fixa (por exemplo, 6100 a 6999), sem nunca cair em 5000 ou 5001;
  - sem a variável, as portas de hoje (5173 e 5274) continuam;
  - o modo real (`e2e:real`) não muda: ele roda só na integração do checkpoint;
  - a seção "Testes em paralelo (worktrees)" no README.
- Aceite: dois `pnpm e2e` simulados rodando ao mesmo tempo com ids diferentes passam sem disputar porta; sem a variável, o comportamento é o de antes; um teste das portas derivadas confere a faixa e a ausência de 5000 e 5001.

**F72 · Manutenção: caminho do back por variável (modo worktree)**
- dep: —
- modelo: sonnet
- revisão: não
- arquivos: `scripts/generate-api.mjs`, `e2e/support/contract-examples.spec.ts`, `README.md`
- Fazer (proposta da frente, decidida pela sessão global em 2026-11-20):
  - o `generate:api` e o `contract-examples.spec.ts` leem o repositório do back de `FLUXO_BACKEND_DIR`, quando a variável está definida; sem ela, o caminho de hoje (`../backend`) continua;
  - com a variável definida e o contrato ausente, o comando e o teste **falham** com a mensagem clara, nunca pulam em silêncio;
  - sem a variável e sem o back (o CI do front), o teste continua pulado, com o motivo visível na saída;
  - o README, em "Testes em paralelo (worktrees)", manda definir `FLUXO_BACKEND_DIR=C:/dev/fluxo-calculo/backend` na worktree.
- Aceite: numa worktree em `worktrees/frontend/<T>` com a variável, o `pnpm generate:api` e o `contract-examples` rodam de verdade; com a variável apontando para uma pasta sem contrato, os dois falham com a mensagem; sem a variável, o comportamento é o de antes.

**F73 · Manutenção: achados médios da revisão da F56**
- dep: F56
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/catalog/connections/`, `packages/react/src/catalog/datasets/`, `packages/react/src/catalog/errors/`
- Fazer (cinco MÉDIOS da revisão da F56, decididos pela sessão global em 2026-11-20):
  - o `useTestCooldown` deriva o estado sem `setState` dentro do efeito, e o **Testar** nunca fica habilitado nem por um quadro depois do 429;
  - o 429 do salvar nos diálogos de conexão mostra a contagem regressiva, como o Testar;
  - a contagem ao lado do botão não é anunciada a cada segundo por leitor de tela: anuncia uma vez ao começar e uma vez ao liberar;
  - fica uma função só para a regra do conflito (`isChangedConflict` ou `isConnectionChanged`), no `catalog/errors/`, sem a duplicata sem uso;
  - "Continuar editando" no `NewDatasetDialog` devolve o foco ao campo de onde a pessoa saiu.
- Aceite: um teste para cada item (inclusive o botão nunca habilitado entre o 429 e a contagem, e o `aria-live` anunciando só no começo e no fim); `pnpm lint`, `typecheck` e `test` verdes.

**F74 · Manutenção: achados médios da revisão da F50**
- dep: F50
- modelo: opus
- revisão: não
- arquivos: `packages/react/src/editor/draft/`, `packages/react/src/editor/layout/`, `packages/react/src/editor/problems/`
- Fazer (MÉDIOS da revisão da tentativa 2 da F50, decididos pela sessão global em 2026-11-20):
  - **salvamento ao sair (o mais sério):** se o salvamento feito ao sair do editor falhar, a mudança fica guardada na memória da tela, por workflow, e a tela seguinte mostra "Não deu para salvar a última mudança de {workflow}.", com **Voltar ao editor**. Ao voltar, o editor abre com a mudança e tenta salvar de novo. Nada é perdido em silêncio, e nada vai para o `localStorage`;
  - o aviso "a análise falhou" nunca aparece sobre uma versão já trocada;
  - com a análise falhando, o contador da barra mostra que pode estar desatualizado ("● N problemas · desatualizado");
  - o prefetch em voo nunca abre uma revisão mais velha que a do cache;
  - na lista de problemas, os títulos seguem a ordem (h2 antes de h3);
  - o botão de recolher tem um rótulo fixo, e só o `aria-expanded` muda;
  - **D17:** o `DraftEditorProvider` guarda e o `useDraftEditor()` expõe também as `dependencies` e a `order` da análise, do salvamento e do Recarregar (complemento da ADR 0042), e o `editor/draft/` exporta o tipo `Dependency`. A F51 e a F53 leem daí, sem um segundo POST de análise;
  - **Desfazer e Refazer:** sem botões visíveis neste épico (decisão da global: o estilos.md não os desenha, e a barra fica mínima). A região do canvas declara `aria-keyshortcuts="Control+Z Control+Shift+Z"`.
- Aceite: um teste para cada item, inclusive a falha do salvamento ao sair com a volta ao editor e a mudança intacta, e nada em `localStorage` nem `sessionStorage`.

**F75 · Tipos da API: dependências e ordem na análise**
- tipo: contrato
- dep: B106
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`
- Fazer (D15, decidida pela sessão global em 2026-11-20): regenerar os tipos do contrato da B106 (`Dependency`, `dependencies` e `order` em `Draft` e `Analysis`) e pôr os campos nos exemplos do contrato simulado.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes, com os tipos novos no gerado.

**F76 · Manutenção: limpar os dados da sessão no logout e na troca de tenant**
- dep: F74
- modelo: opus
- revisão: sim
- arquivos: `packages/react/src/session/`, `packages/react/src/module/`, `packages/react/src/editor/draft/unsavedChanges.ts`, `packages/react/src/editor/draft/unsavedChanges.test.ts`, `packages/react/src/editor/draft/queries.ts`, `packages/react/src/editor/draft/queries.test.ts`, `packages/react/src/editor/unit-run/memory.ts`, `packages/react/src/editor/unit-run/memory.test.ts`
- Fazer (proposta da frente, decidida pela sessão global em 2026-11-20): no logout, na troca de tenant e quando a sessão expira (401), o módulo limpa o cache inteiro do React Query (`queryClient.clear()`) e a memória de mudanças não salvas da F74, antes de mostrar a tela seguinte. Nada de um usuário ou de um tenant fica visível ao próximo, no mesmo navegador. Confira no relatório o que o back já invalida (cookie e CSRF), sem depender disso.
- Também (achados da tentativa 1, decididos pela sessão global em 2026-11-20): uma resposta de salvamento ou de consulta que chega depois da limpeza, de outra pessoa ou de outro tenant, nunca grava no cache novo (confere a sessão antes de gravar); o logout limpa uma vez só, depois de a tela sair; a memória do Calcular também é limpa.
- Também (três MÉDIOS da revisão da tentativa 2 da F74, decididos pela sessão global em 2026-11-20):
  - um teste prova que a mudança é guardada na memória **antes** de a promise do salvamento assentar;
  - quem perde a permissão de editar não perde a mudança: ela fica na memória até o logout ou a troca de tenant, e o aviso diz "Você não tem mais permissão para editar este workflow. A mudança fica guardada até você sair.";
  - um salvamento que dá certo limpa a memória daquele workflow e daquele dono, e nenhuma tela mostra "Não deu para salvar" sobre algo já salvo.
- Aceite: testes do logout, da troca de tenant e do 401: depois de cada um, nenhuma consulta antiga está no cache, a memória de mudanças está vazia e a tela seguinte busca de novo; um teste com dois usuários seguidos no mesmo módulo não mostra dado do primeiro.

**F77 · Manutenção: regras de hooks do React no lint**
- dep: F57
- modelo: sonnet
- revisão: não
- arquivos: `package.json`, `pnpm-lock.yaml`, `eslint.config.js`, `packages/react/src/`, `apps/shell/src/`
- Fazer (proposta da frente, decidida pela sessão global em 2026-11-20): acrescentar o `eslint-plugin-react-hooks` e ligar `rules-of-hooks` (erro) e `exhaustive-deps` (erro), e corrigir o que aparecer. Uma dependência deixada de fora de propósito leva o comentário do motivo, nunca um desligamento em massa. Ela roda depois da integração do épico (F57), porque mexe em muitos arquivos.
- Aceite: `pnpm lint` verde com as duas regras ligadas; o relatório lista cada correção e cada exceção comentada; `pnpm typecheck`, `test` e `build` verdes.

**F78 · Manutenção: médios da revisão da F54 e da F55**
- dep: F54, F55
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/editor/decision-table/`, `packages/react/src/editor/unit-run/`
- Fazer (decidido pela sessão global em 2026-11-20):
  - na grade, o `aria-busy` vai na região viva certa, e a tecla digitada no modo de substituir passa pelo `cleanCell`;
  - no Calcular, os nomes do resultado vêm do estado já atualizado depois do `flush`, nunca de um render atrás;
  - testes do `badInput` em data, em data e hora e num item da lista múltipla.
- Aceite: um teste para cada item; os testes da F54 e da F55 seguem verdes.

**F79 · Manutenção: desempenho e teclado do canvas (revisão da F51)**
- dep: F51
- modelo: opus
- revisão: não
- arquivos: `packages/react/src/editor/canvas/`, `packages/react/src/editor/layers/`, `packages/react/src/editor/decision-table/`, `packages/react/src/editor/draft/names.ts`, `docs/adr/0037-*.md`
- Fazer (achados da revisão da tentativa 2 da F51, decididos pela sessão global em 2026-11-20):
  - **desempenho (ALTO):** o `canvasGraph` devolve nós e arestas estáveis. Um bloco que não mudou mantém a mesma referência, e o `memo(BlockNode)` passa a valer. O cache apaga os ids removidos;
  - o Delete usa a contagem só com a análise em dia (`problemsOutdated`); com ela atrasada, diz "Conferindo quem usa este bloco…" e espera;
  - Delete e Esc funcionam pelas camadas, e o Tab das camadas segue a seleção do canvas;
  - incluir e remover são anunciados ao leitor de tela, e depois de remover o foco vai para o bloco vizinho, ou para o canvas;
  - o `newBlock` é calculado dentro do atualizador do estado;
  - a regra do nome livre (`calc_N`, `resultado_N`) fica num lugar só (`editor/draft/names.ts`), usada pelo canvas e pela grade;
  - a ADR 0037 passa a citar o `base.css` do React Flow.
- Aceite: um teste que edita um bloco e confere que os outros nós mantêm a mesma referência (sem novo render); um teste para cada item de teclado e de leitor de tela; os testes da F51 e da F54 seguem verdes.

**F80 · Manutenção: marca da sessão nas mutações que gravam no cache (pendência da F76)**
- dep: F76
- modelo: sonnet
- revisão: sim
- arquivos: `packages/react/src/admin/security/queries.ts`, `packages/react/src/catalog/connections/queries.ts`, `packages/react/src/catalog/datasets/queries.ts`, `packages/react/src/catalog/files/queries.ts`, `packages/react/src/workflows/queries.ts`, e os testes ao lado de cada um (`*.test.ts`)
- Fazer (decidido pela sessão global em 2026-11-20): cada mutação que grava no cache no `onSuccess` guarda a marca no `onMutate` (`sessionDataMark`) e só grava se `sameSessionData` ainda for verdadeiro, como o `useSwitchTenant` e o salvamento do rascunho da F76. A lista do relatório da F76 é o ponto de partida; uma busca por `setQueryData` e `setQueriesData` fora dos testes confirma que não falta nenhuma.
- Aceite: para cada arquivo, um teste em que a resposta chega depois da limpeza e nada é gravado; a busca no relatório mostra que todos os `setQueryData` depois de requisição usam a marca.

**F81 · Manutenção: médios das revisões da F79, da F76 e da F53**
- dep: F53, F76, F79
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/editor/canvas/`, `packages/react/src/editor/properties/`, `packages/react/src/session/`
- Fazer (decidido pela sessão global em 2026-11-20):
  - **canvas (F79):**
    - o diálogo de remover não reabre sozinho quando o bloco some com Ctrl Z e volta com o mesmo id;
    - o anúncio "removido" não sai com o editor só para leitura;
    - a troca de "Conferindo…" para o número é anunciada;
    - um anúncio igual ao anterior é lido de novo;
    - a poda do cache sai de dentro do `useMemo`;
  - **sessão (F76):** um teste da troca de tenant que responde depois de um logout, sem gravar nada. O caso das telas avulsas em modo cookie fica documentado na ADR 0048, sem código;
  - **propriedades (F53):**
    - o `mergeKey` do Cálculo é pelo id do bloco, não pela posição;
    - o desfazer devolve o texto inválido digitado;
    - os testes de foco esperam o evento, sem tempo fixo;
    - campos de mesmo nome têm `aria-label` distinto (com o nome do bloco ou da entrada).
- Aceite: um teste para cada item; os testes da F51, da F53, da F76 e da F79 seguem verdes.

**F82 · Manutenção: lint recusa caractere NUL e de controle no código**
- dep: —
- modelo: sonnet
- revisão: não
- arquivos: `scripts/check-control-chars.mjs`, `package.json`, `README.md`
- Fazer (decidido pela sessão global em 2026-11-20; o NUL apareceu no código da F52 e da F57): um script que procura NUL (`\u0000`) e outros caracteres de controle (exceto tab, LF e CR) nos arquivos versionados de texto (`git ls-files`, ignorando binários) e falha apontando arquivo e linha. Ele entra no `pnpm lint`.
- Aceite: um arquivo de teste temporário com NUL faz o `pnpm lint` falhar com o caminho e a linha; sem ele, o lint passa; a busca roda em menos de 5 s no repositório.

**F83 · Manutenção: troca de tenant dentro do workflow e anúncios das camadas (revisão da F57)**
- dep: F57
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/module/`, `packages/react/src/editor/layers/`
- Fazer (decidido pela sessão global em 2026-11-20):
  - ao trocar de tenant com um workflow aberto (qualquer rota `/workflows/:id…`), o módulo vai para `/workflows` do tenant novo, e a barra nunca mostra o workflow do tenant antigo;
  - **menu no nível do workflow (E4-25, estilos §12):** o menu do workflow **substitui** o do tenant, como no Vercel. A volta ao nível do tenant é pelo seletor de contexto, em que o nome do tenant é clicável e leva ao Início. Confira que isso existe e funciona pelo teclado;
  - as camadas usam o `useAnnouncement` para os anúncios de incluir e remover, e um anúncio igual ao anterior é lido de novo.
- Aceite: um teste para cada item; os testes da F57 e da F79 seguem verdes.

**F84 · Manutenção: marca da sessão também nas invalidações (revisão da F80)**
- dep: F80
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/session/`, `packages/react/src/admin/security/queries.ts`, `packages/react/src/catalog/connections/queries.ts`, `packages/react/src/catalog/datasets/queries.ts`, `packages/react/src/catalog/files/queries.ts`, `packages/react/src/workflows/queries.ts`, e os testes ao lado de cada um (`*.test.ts`)
- Fazer (MÉDIOS da revisão da F80, decididos pela sessão global em 2026-11-20):
  - `useDeleteConnection`, `useCreateSheetDataset`, `useDeleteExcelFile` e `useDeleteWorkflow` também conferem a marca antes de invalidar ou remover;
  - os `onError` que invalidam usam a marca;
  - um helper único `isSameSessionData`, exportado por `session`, no lugar das cópias de `isCurrent` e das condições escritas na hora;
  - testes mais fortes: o caso do `useDeleteDataset`, a asserção de `invalidated` nos casos negativos, um controle positivo por hook, a chave específica conferida (em vez de `getAll().toHaveLength(0)`) e fixtures tipadas (sem `as never`).
- Aceite: os itens acima com teste; nenhuma condição de sessão escrita à mão fora do helper (busca no relatório).

**F85 · Manutenção: marca da sessão no rascunho e na administração (revisão da F84)**
- dep: F84
- modelo: sonnet
- revisão: sim
- arquivos: `packages/react/src/editor/draft/queries.ts`, `packages/react/src/editor/draft/queries.test.ts`, `packages/react/src/session/`, `packages/react/src/admin/users/`, `packages/react/src/admin/roles/`, `packages/react/src/admin/integration/`, `docs/adr/0049-*.md`
- Fazer (decidido pela sessão global em 2026-11-20):
  - `editor/draft/queries.ts` usa o `isSameSessionData`, e o `sameSessionData` deixa de ser exportado pelo `session`;
  - as mutações de `admin/users`, `admin/roles` e `admin/integration` que gravam ou invalidam o cache usam a marca, inclusive nos `onError`, como as outras (ADR 0049 complementada).
  - a ADR 0049 passa a citar o `isSameSessionData` como o contrato (marca ausente conta como diferente, e vale para o `onError`), no lugar do `sameSessionData`.
- Aceite: um teste de resposta atrasada depois da limpeza por hook tocado; a busca no relatório mostra que nenhum `setQueryData`, `invalidateQueries` ou `removeQueries` depois de requisição fica sem a marca, em todo `packages/react/src/`.

**F86 · Manutenção: médios da revisão da F83 (menu compacto e troca de tenant)**
- dep: F83
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/module/`
- Fazer (decidido pela sessão global em 2026-11-20):
  - o teste do menu compacto afirma a classe dentro de `.fc-shell-compact` e o foco pelo Tab no link e no botão de troca (o jsdom não aplica `display:none`);
  - o teste da troca de tenant afirma que nenhum `alert` nem erro do workflow aparece;
  - no menu compacto, o link "Início de {tenant}" e o botão "Trocar cliente" ganham `Tooltip` com o nome do tenant, como o comentário do `shell.css` promete.
- Aceite: os três itens com teste; os testes da F57 e da F83 seguem verdes.

**F87 · Manutenção: marca da sessão antes do cancelamento (revisão da F85)**
- dep: F85
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/session/useSession.ts`, `packages/react/src/session/session.test.tsx`
- Fazer (MÉDIOS da revisão da F85, decididos pela sessão global em 2026-11-20):
  - no `useSession.ts`, a marca é pega **antes** do `getQueryData` e conferida de novo depois do `await cancelQueries`, e uma limpeza nesse intervalo nunca passa;
  - os testes que provam a ausência de gravação esperam de forma determinística (a promise da requisição resolvida e o `queryClient` sem tarefas pendentes), sem `setTimeout` com tempo fixo.
- Aceite: um teste que limpa a sessão durante o `cancelQueries` e confere que nada é gravado; nenhum `setTimeout` com tempo fixo no `session.test.tsx`.

**F89 · Correção da integração do épico 4: texto real do erro de tipo**
- dep: —
- modelo: sonnet
- revisão: não
- arquivos: `e2e/support/contract.ts`, `e2e/epic-4/support/formula.ts`, `e2e/epic-4/type-error.spec.ts`, `packages/react/src/editor/canvas/canvas.test-support.tsx`, `packages/react/src/editor/draft/editor.test-support.tsx`, `packages/react/src/editor/Editor.test.tsx`, `packages/react/src/editor/properties/CalculationProperties.test.tsx`, `packages/react/src/editor/unit-run/unit-run.test-support.tsx`
- Fazer: a integração do CK4 reprovou no `type-error.spec.ts`: o front copiou do exemplo do contrato o texto "categoria é texto e não entra em conta.", e a API real devolve "Esperava um número, mas categoria é um texto." (D53; a B123 corrige o contrato). Troque o texto antigo pelo real em todos os arquivos acima (motor simulado, dados do contrato e testes). A tela mostra o `message` que vier da API, nunca um texto próprio. O `e2e/support/contract.ts` também acompanha as mudanças que a B121 fez no `openapi.yaml` do back: o `title` dos exemplos 413 e 422 passou a ser o título da categoria ("Dados inválidos", "Arquivo grande demais") e o `detail` do `DefinitionTooLarge` ficou neutro; vale o `openapi.yaml` da `main` do back.
- Aceite: o `e2e/contract-examples.spec.ts` passa contra o `openapi.yaml` da `main` do back (depois da B123); nenhum "não entra em conta" sobra no front (fora de relatórios); `pnpm e2e:real e2e/epic-4/type-error.spec.ts` passa com o back real; os testes unitários do editor passam.

**F90 · Correção da integração do épico 4: teste ponta a ponta do limite de "Testar" (roteiro 10)**
- dep: —
- modelo: sonnet
- revisão: não
- arquivos: `e2e/epic-4/connection-test-limit.spec.ts` (novo)
- Fazer: o roteiro 10 do épico 4 ficou sem teste na integração. Em Catálogo › Conexões, o teste clica em "Testar" na conexão de exemplo além do limite da release (`FLUXO_CONNECTION_TEST_LIMIT_PER_MIN`) e confere o aviso de espera (o `CooldownNotice`) com o tempo do `Retry-After`, e que o botão volta depois do tempo. Roda no simulado e no `e2e:real`.
- Aceite: o teste passa no simulado e com o back real; com o limite não atingido, nenhum aviso aparece.

**F59 · Portão do épico 4**
- tipo: portao
- dep: F46, F47, F48, F49, F50, F51, F52, F53, F54, F55, F56, F57, F58, F61, F72, F73, F74, F75, F76, F77, F78, F79, F80, F81, F82, F83, F84, F85, F86, F87, F89, F90
- modelo: sonnet
- Aceite: o mesmo do F12, com as telas do épico 4 (lista, Visão geral, editor com canvas, propriedades, grade e Calcular, nos dois temas e nas faixas de largura do estilos §15); a entrada principal do pacote sem o Monaco (como na F47).

### Épico 5 — Fontes, grupos e execução unitária com trace

As decisões E5-1 a E5-15, o esquema na versão 2, a prévia e o trace estão no plano do back (`../backend/docs/plano.md`, épico 5, e Contratos, "Fontes, grupos e execução unitária com trace"). O contrato é o da B90. Decisões do front, tomadas pela sessão global em 2026-11-20:
- **E5-16, onde fica cada coisa:** tudo dentro da vertical `editor/`, numa pasta por funcionalidade:
  - `editor/sources/`: propriedades da fonte do lote e do bloco Fonte;
  - `editor/groups/`: grupo no canvas e nas camadas;
  - `editor/preview/`: aba Prévia;
  - `editor/unit-run/`: Calcular com registro real e trace;
  - `editor/canvas/`: valores nos nós.
  - O catálogo (datasets e variáveis) é lido pelo `catalog/index.ts`.
  - Motivo: ADR 0003; o que muda junto fica junto.
- **E5-17, fonte do lote no canvas:** a barra **Entradas** da esquerda vira **Fonte do lote** quando ela existe, com o dataset, a chave (ícone de chave) e as variáveis.
  - O workflow escolhe uma vez, no painel do workflow: **Entradas declaradas** (valores digitados) ou **Fonte do lote**.
  - Trocar de uma para a outra pede confirmação, que diz o que se perde.
  - Motivo: E5-2; uma só barra de Input, como no design §6.
- **E5-18, bloco Fonte:** quadrado `--fc-cat-source` no canvas.
  - **Modo:** controle segmentado Linear | Filtro (o Múltiplo entra no épico 8).
  - **Ligações:** uma lista "variável visível → variável do dataset", com o tipo das duas e o aviso de tipo.
  - **Filtros:** linhas com variável, operador e valor.
  - **Ordenação:** obrigatória no Linear, com variável e direção, reordenável.
  - **Sem correspondência e mais de uma linha:** seleções com o texto do design. Trocar para "Aceitar a primeira linha" abre a confirmação "Você assume que vale a primeira linha pela ordenação. Isso fica registrado na auditoria.".
  - **Saída:** caixas por variável, com o nome no workflow editável.
- **E5-19, grupos:**
  - o grupo é um contêiner no canvas, com uma barra de Input (derivado, só leitura) à esquerda e uma de Output à direita;
  - **recolher e expandir:** pelo cabeçalho, gravados em `collapsed`;
  - **criar:** "Agrupar" na barra de ferramentas e no menu do bloco, com a seleção de vários blocos; "Desagrupar" devolve os blocos ao pai;
  - **camadas:** árvore aninhada;
  - **sem arrastar para dentro:** mover um bloco para dentro de um grupo é pelo menu "Mover para o grupo…". Isso evita que um arrasto distraído mude a visibilidade.
  - Motivo: a visibilidade muda o sentido das fórmulas, então a mudança tem de ser deliberada.
- **E5-20, prévia e Calcular:** o painel inferior ganha a aba **Prévia**, entre Problemas e Calcular. Com fonte do lote, o Calcular troca o formulário por "Escolher registro".
  - **Escolher registro:** pela amostra da prévia ou digitando a chave.
  - **Resultado:** o trace, com Entradas (valor e origem), Blocos (aninhados por grupo) e Saída.
  - Motivo: design §6 (prévia por bloco e por grupo) e §10 (unitário com trace).
- **E5-21, valores no canvas:** depois de um Calcular, cada nó mostra o valor da saída em `mono-12` embaixo do nome.
  - **Cores:** verde (`--fc-green-700`) para executado, vermelho para o que falhou, cinza para o que não rodou; na Tabela de Decisão, "Regra N" em destaque.
  - **Grupos:** recolhidos mostram o Output; expandidos mostram os nós de dentro.
  - **Limpeza:** os valores somem ao editar qualquer coisa ("Os valores são do último cálculo" + **Limpar**).
  - Motivo: design §12 (tela de debug), antecipado para a execução unitária.

**F62 · Tipos da API do épico 5**
- tipo: contrato
- dep: B90
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, e (D20, 2026-11-21) `packages/react/src/editor/canvas/`, `packages/react/src/editor/decision-table/`, `packages/react/src/editor/draft/`, `packages/react/src/editor/layers/`, `packages/react/src/editor/properties/`, `packages/react/src/editor/unit-run/` e os testes de `packages/react/src/formula/`, só para o ajuste mínimo de tipo (`group_id: null`, `groups: []` e campos novos obrigatórios), sem comportamento novo; a F62 entra com typecheck, build e e2e verdes; e (ratificado pela global em 2026-11-21) `e2e/epic-4/support/engine.ts` e `e2e/epic-4/support/simulation.ts`, só para a API simulada devolver o `UnitRunTrace` do contrato da B90
- Fazer: gerar os tipos do contrato da B90 (`pnpm generate:api`) e acrescentar os exemplos do épico 5 ao contrato simulado do e2e. A regeneração também traz o cabeçalho `Retry-After` do 429 (B108), que ficou fora dos tipos no portão F59.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; os tipos do rascunho na versão 2, da prévia e do trace aparecem no gerado.

**F63 · Editor: fonte do lote e entradas declaradas**
- dep: F62
- modelo: opus
- arquivos: `packages/react/src/editor/sources/batch-source/`, `packages/react/src/editor/properties/workflow/`, e (D21, ratificado) uma linha em `packages/react/src/editor/properties/PropertiesPanel.tsx` e uma em `packages/react/src/editor/properties/index.ts` (o `WorkflowProperties` mudou de pasta) e as exportações novas em `packages/react/src/catalog/index.ts` (`useDatasetList`, `useDatasetVariables`, `Dataset`, `Variable`, `DATASET_TYPE_LABELS`); quem entrar depois resolve o conflito no rebase
- Fazer (E5-17):
  - no painel do workflow, a escolha Entradas declaradas | Fonte do lote, com a confirmação;
  - **propriedades da fonte do lote:**
    - o dataset, numa busca nos datasets do catálogo, com o tipo (tabela, SQL, Excel);
    - as variáveis de saída (caixas, com o nome no workflow editável, cujo padrão é o nome no catálogo);
    - a chave (uma ou mais variáveis da saída);
    - os filtros (componente da F64);
    - a ordenação (variável e direção, com setas para reordenar, e a nota "A chave entra como último critério");
  - na barra **Fonte do lote** do canvas, o dataset, a chave e as variáveis;
  - os problemas de cada campo aparecem pelo `path`;
  - só leitura: tudo desabilitado, com o motivo.
- Aceite: testes de escolher o dataset, marcar as variáveis e a chave, trocar o nome, reordenar a ordenação, a confirmação ao trocar de modo, o problema `missing_batch_source_key` no campo e o modo só leitura.

**F64 · Editor: bloco Fonte**
- dep: F62
- modelo: opus
- arquivos: `packages/react/src/editor/sources/source-block/`, `packages/react/src/editor/sources/filters/`, `packages/react/src/editor/sources/index.ts`, e (D22, ratificado) uma linha de export em `packages/react/src/catalog/index.ts` e uma em `packages/react/src/catalog/datasets/index.ts` (`useDatasetList` e `useDatasetVariables`)
- Fazer (E5-18):
  - **propriedades do bloco Fonte:** dataset, modo, ligações, filtros, ordenação, sem correspondência, mais de uma linha (com a confirmação do aceite) e saída;
  - o componente de filtros, também usado pela F63: operador pelo tipo da variável (texto só `=`, `<>`, `em` e nulo); valor no padrão brasileiro para número (E4-24); `entre` com dois campos; `em` com uma lista; `@` mostra o aviso "Parâmetros chegam no épico 6";
  - no modo Filtro, só dataset, ligações, filtros e EXISTE / NÃO EXISTE;
  - "Tabela de parâmetros" quando não há ligação, com a nota "O dataset precisa ter exatamente uma linha depois dos filtros".
- Aceite: testes de cada campo, do aceite com confirmação, do modo Filtro (campos escondidos), do operador pelo tipo, do `entre`, do `em`, dos problemas `link_to_calculated`, `link_type_mismatch` e `not_visible` no campo certo, e do modo só leitura.

**F65 · Editor: grupos no canvas e nas camadas**
- dep: F62
- modelo: opus
- arquivos: `packages/react/src/editor/groups/`, `packages/react/src/editor/canvas/`, `packages/react/src/editor/layers/`, e (D23, ratificado) `packages/react/src/editor/draft/` (`DraftEditor.tsx`, `queries.ts`, `index.ts`), só para o `useDraftEditor()` expor `groups`, com o complemento da ADR 0042 escrito pelo registrador
- Fazer (E5-19):
  - **o nó de grupo no React Flow:**
    - contêiner com borda `gray-400` e cabeçalho com nome e contagem de blocos;
    - barras de Input (derivado da análise, com o ícone de "derivado") e de Output;
    - recolher e expandir;
  - **o bloco Fonte no canvas:** quadrado `--fc-cat-source`, portas de ligação e de saída;
  - **ações:** Agrupar (com a seleção múltipla por Shift + clique e por laço), Desagrupar, "Mover para o grupo…" e "Tirar do grupo";
  - **Output do grupo:** nas propriedades do grupo, escolhido entre as variáveis lineares produzidas dentro dele;
  - **camadas:** a árvore aninhada, com expandir e recolher pelo teclado (setas);
  - as ligações entram e saem do grupo pelas barras.
- Aceite: testes de agrupar e desagrupar (as posições se mantêm), mover para dentro e para fora pelo menu, recolher e expandir (gravado no rascunho), o Input derivado vindo da análise, a árvore das camadas pelo teclado e um rascunho com grupo dentro de grupo desenhado certo.

**F66 · Editor: aba Prévia**
- dep: F62
- modelo: opus
- arquivos: `packages/react/src/editor/preview/`
- Fazer (E5-11, E5-20):
  - **a aba Prévia:** **Rodar prévia** salva o rascunho pendente e chama a rota. Fica desabilitado com o motivo enquanto houver problema ou faltar a fonte do lote;
  - **por bloco Fonte:**
    - as contagens com ponto e palavra ("480 encontrados", "12 sem correspondência", "8 com mais de uma linha (máx. 3)");
    - as chaves de exemplo;
    - a amostra das linhas, numa tabela `mono-13` com rolagem horizontal;
  - **por grupo:** os registros de exemplo com Input e Output lado a lado;
  - a nota "Contagens sobre os primeiros 500 registros.";
  - o nome do bloco seleciona-o no canvas;
  - **erros:** `schema_drift`, `source_read_denied` e `parameter_table_rows`, com a mensagem da API e o nome do bloco.
- Aceite: testes de cada estado (vazio, carregando com esqueleto, erro, resultado), do botão desabilitado com motivo, da seleção ligada ao canvas e de cada erro de leitura.

**F67 · Editor: Calcular com registro real e trace**
- dep: F62
- modelo: opus
- arquivos: `packages/react/src/editor/unit-run/`
- Fazer (E5-12, E5-20):
  - **com fonte do lote**, o Calcular mostra "Escolher registro": a lista da amostra da última prévia (se houver) ou os campos da chave para digitar;
  - **o resultado é o trace:**
    - status com ponto e palavra (os cinco status, `ignored` como "ignorado" e `filtered` como "filtrado");
    - Entradas, com valor e origem (conexão › dataset › coluna, chave da linha), copiáveis;
    - Blocos, aninhados por grupo, com valores, "Regra N", linhas encontradas, avisos e erro;
    - Saída e os hashes (encurtados, com cópia);
  - **sem fonte do lote**, o formulário do épico 4 continua igual;
  - `record_not_found` mostra "Nenhum registro com essa chave." no campo.
- Aceite: testes de escolher pela amostra e pela chave digitada, de cada status, do trace aninhado, de `record_not_found` e do formulário do épico 4 intacto (os testes da F55 seguem verdes).

**F68 · Editor: valores no canvas**
- dep: F65, F67, F94
- modelo: opus
- arquivos: `packages/react/src/editor/canvas/run-values/`, e (D27) `packages/react/src/editor/canvas/nodes.tsx`, `packages/react/src/editor/canvas/WorkflowCanvas.tsx`, `packages/react/src/editor/groups/GroupBoxNode.tsx`, e no `packages/react/src/editor/unit-run/` só o store em memória do último trace com o `useLastUnitRun` exportado pelo `index.ts` (padrão das ADRs 0045 e 0056; o canvas depende do unit-run, nunca o contrário)
- Fazer (E5-21): depois de um Calcular, os valores do trace no canvas:
  - as cores por status;
  - a "Regra N" na Tabela;
  - o Output no grupo recolhido;
  - a faixa "Os valores são do último cálculo", com **Limpar**;
  - qualquer edição limpa os valores.
  - Acessibilidade: o status de cada nó vai também em texto (`aria-label`), não só na cor.
- Aceite: testes das cores por status, do grupo recolhido e expandido, da limpeza ao editar e do texto acessível.

**F69 · Integração do épico 5: editor e interface pública**
- dep: F63, F64, F65, F66, F67, F68
- modelo: sonnet
- arquivos: `packages/react/src/editor/index.ts`, `packages/react/src/editor/Editor.tsx`, `packages/react/src/editor/editor.css`, `packages/react/src/editor/properties/`, `packages/react/src/editor/layout/`, `packages/react/src/editor/canvas/` (D21: só a ligação da `BatchSourceBar` da F63 no canvas, a seleção dela abrindo o `BatchSourceProperties` e os filtros da F64 pela prop `renderFilters`, sem mudar o resto do canvas da F65), `docs/glossario.md`, `README.md`, `.changeset/`; e (D29) `packages/react/src/editor/decision-table/tableModel.ts` e o teste dela, e no `packages/react/src/editor/draft/DraftEditor.tsx` só o `itemExists`, para a busca da Tabela de Decisão descer nos grupos; e `packages/react/src/editor/layers/Layers.tsx` (ratificado: "Entradas" vira "Fonte do lote" quando há fonte do lote)
- Fazer:
  - o `<Editor>` mostra as propriedades da fonte do lote, do bloco Fonte e do grupo;
  - a barra de ferramentas ganha Fonte e Agrupar;
  - o painel inferior ganha a aba Prévia;
  - o Calcular troca de modo pela fonte do lote;
  - os valores aparecem no canvas;
  - os nomes novos vão para o glossário, com um changeset `minor`.
- Aceite: testes por papel (o Configurador monta fontes e grupos; o Aprovador roda a prévia e o Calcular e não edita; o Auditor vê tudo só para leitura, sem Prévia e sem Calcular); `pnpm build` verde.

**F70 · Testes ponta a ponta do épico 5**
- dep: F69
- modelo: opus
- arquivos: `e2e/epic-5/`, `e2e/support/`, `README.md`
- Fazer:
  - (sugestão do verificador da F67) o caminho Prévia → amostra guardada → Calcular com "Escolher registro" pela amostra real, ponta a ponta;
  - os fluxos do épico 5 do plano global, no modo simulado:
    - montar o workflow da campanha de referência com fonte do lote, fontes lineares, filtro e grupo;
    - rodar a prévia e conferir as contagens;
    - calcular um registro e conferir o trace e o valor esperado;
    - ver os valores no canvas;
  - **no modo real**, usar o workflow "Campanha de referência" do `prepare-local` e os registros e valores esperados do `backend/tests/reference_campaign/`.
- Aceite: `pnpm e2e` passa. O modo real é exercitado no teste de integração do CK5.
- D31 (2026-11-21): a tela Auditoria › Configuração não existe; o fluxo do aceite da primeira linha vai até salvar o aceite no rascunho, e o evento fica provado pelos testes do back (B96). A tela entra no épico 10.

**F88 · Prova visual das telas nos dois temas e nas três larguras**
- dep: —
- modelo: sonnet
- revisão: não
- arquivos: `e2e/visual/`, `playwright.config.ts`, `README.md`, e (D18) `package.json` da raiz (só o script `e2e:visual`), `packages/react/src/editor/canvas/WorkflowCanvas.tsx` (só a cor da atribuição "React Flow") e `packages/react/src/editor/decision-table/decision-table.css` (só a cor do número da regra), com cores do `estilos.md` que passem 4,5:1 nos dois temas
- Fazer (ressalva do portão F59, decidida pela sessão global em 2026-11-20): um projeto do Playwright, `visual`, que abre as telas dos épicos 1 a 4 (login, Início, Administração, Catálogo, lista de workflows, Visão geral e editor com canvas, propriedades, grade e Calcular) no modo simulado, nos temas claro e escuro (`colorScheme`) e nas larguras de 1440, 1180 e 900 px. Ele guarda as capturas em `e2e/visual/__screenshots__/` e confere:
  - nenhuma barra de rolagem horizontal na página;
  - o contraste de texto mínimo do estilos.md nas cores calculadas;
  - o menu só com ícones abaixo de 1180 px.
  Ele roda com `pnpm e2e:visual`, fora do `pnpm e2e`.
- Aceite: as capturas geradas e conferidas a olho pelo verificador contra o estilos §12 a §16; as três checagens automáticas verdes; o portão de cada épico passa a rodar o `pnpm e2e:visual`.

**F91 · Manutenção: texto essencial nunca no terciário (achado da F88)**
- dep: F88
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/design-system/form/button.css` e `packages/react/src/design-system/form/Button.tsx` (D19: só o `.fc-button-reason` no `--fc-text-secondary`; o override do `unit-run.css` sai), `packages/react/src/module/shell/shell.css`, `packages/react/src/design-system/display/menu.css`, `packages/react/src/session/sign-in/SignInScreen.tsx`, `packages/react/src/editor/unit-run/unit-run.css`, `packages/react/src/editor/layout/editor-layout.css`, `e2e/visual/`
- Fazer (D18, decidida pela sessão global em 2026-11-21): o `--fc-text-tertiary` (3,23:1 no tema claro) só vale para informação não essencial (estilos §11). Os textos que a F88 anotou como essenciais passam a usar o `--fc-text-secondary`: o e-mail no menu da conta, o aviso da tela de login e o motivo de um botão ou item desabilitado (no menu e no Calcular). O resto do terciário (legendas, tipos das portas, ajuda abaixo do campo) fica como está.
- Aceite: o `pnpm e2e:visual` não anota mais nenhum texto essencial no terciário, nos dois temas; os testes unitários e o build passam.

**F92 · Contrato: tipos do bloco Fonte com os dois modos (B126)**
- tipo: contrato
- dep: B126, F64
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `packages/react/src/editor/sources/source-block/`, e (D24) `packages/react/src/editor/canvas/graph.ts` e `packages/react/src/editor/groups/tree.ts`, só para ler `outputs` estreitando por `mode` (o Filtro não produz variáveis); e (D26) `packages/react/src/editor/preview/PreviewResult.tsx` e `packages/react/src/editor/preview/preview.test-support.tsx`, só para ler `no_match` e `multiple_rows` estreitando por `mode` (no Filtro, o ponto das contagens fica na cor neutra), com um teste do Filtro
- Fazer: regenerar os tipos com o `SourceNode` em `oneOf` (B126) e trocar o `Reflect.deleteProperty` da F64 pelo tipo do modo Filtro, que não tem `no_match` nem `multiple_rows`. Sem cast, sem `any`.
- Aceite: nenhum `Reflect.deleteProperty` sobra no bloco Fonte; typecheck, testes e `pnpm e2e` verdes.

**F93 · Manutenção: data e hora inexistente recusada no filtro (revisão da F64)**
- dep: F64
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/editor/sources/filters/`
- Fazer: o `isIsoDateTime` (`filterRules.ts`) aceita um dia que não existe, como `2026-02-30T08:00-03:00`, porque o `Date.parse` passa para o mês seguinte. A conferência passa a montar a data pelos números do texto e a comparar de volta (ano, mês, dia, hora e minuto iguais), sem depender do `Date.parse`; o aviso no campo é o mesmo da data inválida.
- Aceite: `2026-02-30T08:00-03:00`, `2026-13-01T00:00Z` e `2026-04-31T10:00+00:00` são recusados; `2028-02-29T08:00-03:00` passa.

**F94 · Manutenção: formatadores de valores num nível comum do editor (D25)**
- dep: F66, F67
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/editor/values/` (novo), `packages/react/src/editor/preview/`, `packages/react/src/editor/unit-run/values.ts`, `packages/react/src/editor/unit-run/`
- Fazer: os formatadores de número da API e de data e hora descem para `editor/values/`, usados pelo `preview` e pelo `unit-run`; saem as cópias locais da F66. O sentido de dependência fica: `unit-run` → `preview` (amostra da última prévia, F67), e os dois → `values`; nunca `preview` → `unit-run`.
- Aceite: nenhum formatador duplicado; nenhum import de `../unit-run` no `preview`; os testes dos dois e o `pnpm e2e` passam sem mudar o que aparece na tela.

**F95 · Manutenção: achados da revisão da F68 (valores no canvas)**
- dep: F68
- modelo: sonnet
- arquivos: `packages/react/src/editor/canvas/run-values/`, `packages/react/src/editor/unit-run/values.ts`, `packages/react/src/editor/unit-run/index.ts`, `packages/react/src/editor/values/`, `packages/react/src/editor/sources/filters/filterRules.ts`
- Fazer:
  - o `useRunValues` só esquece um cálculo quando a `definition` ou a `revision` divergem; o estado `saved` serve só para mostrar. Um canvas que remonta durante um save em andamento não perde o cálculo válido;
  - o despacho de formatação por tipo, hoje duplicado em `canvas/run-values/views.ts` e `unit-run/values.ts`, vai para `editor/values/`, e as duas cópias saem (o "A fazer" da ADR 0058);
  - o `filterRules.ts` passa a importar `formatApiNumber` e `readBrazilianNumber` de `../../values`, e o reexport sai do `unit-run/index.ts` (pendência da ADR 0057).
- Aceite: um teste do canvas remontando durante o save; nenhum formatador duplicado; nenhum import do `unit-run` em `sources/filters/`.

**F96 · Manutenção: achados da revisão da F69 (integração do épico 5)**
- dep: F69, F95
- modelo: sonnet
- arquivos: `packages/react/src/editor/decision-table/tableProblems.ts`, `packages/react/src/editor/sources/batch-source/`, `packages/react/src/editor/sources/filters/`, `packages/react/src/editor/sources/source-block/`, `packages/react/src/editor/properties/definition.ts`, `packages/react/src/editor/properties/workflow/`
- Fazer:
  - numa Tabela dentro de grupo, em qualquer nível, o problema de célula cai na célula certa, e não na tabela inteira;
  - a fonte do lote tem um fieldset "Filtros" só, sem aninhar dois;
  - o problema da fonte do lote sem `path` (casado pelo `code`, D21) aparece no item da fonte do lote, e não no do workflow;
  - o `producedNames` e o `allNodes` de `properties/definition.ts` e os padrões do `newSourceBlock` deixam de ser duplicados (o "A fazer" da ADR 0059).
- Aceite: um teste por item; `pnpm e2e` verde.

**F71 · Portão do épico 5**
- tipo: portao
- dep: F62, F63, F64, F65, F66, F67, F68, F69, F70, F88, F91, F92, F93, F94, F95, F96, F107, F108, F112, F113
- modelo: sonnet
- Aceite: o mesmo da F59, com as telas do épico 5 (propriedades das fontes, grupos no canvas, Prévia, trace e valores no canvas, nos dois temas e nas faixas de largura do estilos §15), provadas pelo `pnpm e2e:visual` da F88, com as telas do épico 5 incluídas nele.

**F107 · Manutenção: barra da fonte do lote sem permissão para ver o dataset (D31)**
- dep: F69
- modelo: sonnet
- arquivos: `packages/react/src/editor/sources/batch-source/`
- Fazer: quem não tem `connections.view` (o Aprovador) não lê o catálogo. Hoje a `BatchSourceBar` fica em "Carregando dataset" para sempre. Ela passa a tratar o erro como as propriedades já tratam: mostra "Sem permissão para ver o dataset" (e o motivo de outros erros), nunca um carregando sem fim; a chave e as variáveis do workflow continuam aparecendo pelo nome no workflow.
- Aceite: testes da barra com 403, com outro erro e com sucesso; o e2e do Aprovador (F70) passa a conferir o texto da barra.

**F108 · Manutenção: texto da barra no e2e do Aprovador e formatação de valores num lugar só**
- dep: F96, F107
- modelo: sonnet
- arquivos: `e2e/epic-5/roles.spec.ts`, `packages/react/src/editor/unit-run/values.ts`, `packages/react/src/editor/unit-run/UnitRunResult.tsx`, `packages/react/src/editor/preview/`, `packages/react/src/editor/values/`, e (D32) `packages/react/src/editor/problems/problemGroups.ts` e o teste dele
- Fazer:
  - o e2e do Aprovador confere o texto "Sem permissão para ver o dataset" na barra da fonte do lote (aceite da F107);
  - (D32, item 1 da F96) o problema da fonte do lote sem `path` de nó cai no item da fonte do lote, não no do workflow; o `problemItem` reconhece blocos dentro de grupos (`root.nodes[i].nodes[k]...`, em qualquer nível), e o problema sem `node_id` de um bloco dentro de um grupo cai no bloco, não no grupo;
  - a formatação de valores fica só em `editor/values/`: o `unit-run/values.ts` deixa de reexportar o `formatValue` (o `UnitRunResult.tsx` importa direto), e o `preview/values.ts` perde a sua `formatValue` e o `variableTypes` duplicados.
- Aceite: o e2e do Aprovador confere o texto; `git grep` acha uma definição só de `formatValue` e de `variableTypes` no editor; testes e e2e verdes.

**F112 · Correção da integração do épico 5: Calcular quebra com o trace real**
- dep: F69
- modelo: opus
- arquivos: `packages/react/src/editor/unit-run/`, `packages/react/src/editor/values/`, `packages/react/src/editor/canvas/`, `e2e/epic-4/support/engine.ts`, `e2e/epic-4/support/simulation.ts`, `e2e/support/`
- Fazer: no modo real, o painel do Calcular quebra com "TypeError: Cannot convert undefined or null to object" num `Object.keys`, logo depois do `POST /draft/unit-runs` 200, e fica como esqueleto de carregamento (relatório `.orquestracao/integracao/epico-5.md`). A resposta real segue o contrato: o nó `group` (`TraceGroupNode`) tem `inputs`, `outputs` e `nodes`, mas não tem `values`. O painel e os valores no canvas tratam cada tipo de nó pelo esquema do contrato, sem supor campos que ele não tem. A API simulada do e2e passa a devolver o trace exatamente como o contrato (conferido contra o esquema em `contract-examples`), para o modo simulado não esconder mais esse tipo de divergência.
- Aceite: começa por um teste que reproduz a falha, renderizando o `UnitRunResult` e os valores no canvas com o trace real da campanha (grupo sem `values`), que falha antes e passa depois; a API simulada valida as respostas de `unit-runs` e `previews` contra o esquema; `pnpm e2e:real e2e/epic-5/preview-and-calculate.spec.ts` passa.

**F113 · Correção da integração do épico 5: "Gerar erro" em "Mais de uma linha" não salva**
- dep: F69
- modelo: sonnet
- arquivos: `packages/react/src/editor/sources/source-block/`, `e2e/epic-5/accept-first-row.spec.ts`, `e2e/epic-5/support/`, `e2e/support/`
- Fazer: no modo real, ao escolher "Gerar erro" na lista "Mais de uma linha" de um bloco Fonte que estava em "Aceitar a primeira linha", a lista continua aberta e nenhum `PUT /draft` sai (relatório `.orquestracao/integracao/epico-5.md`). Descobrir se a causa é o componente de seleção, o localizador do teste (opção cortada no painel de propriedades) ou o autosave, e corrigir a causa no lugar certo. Os workflows criados pelos testes do modo real ("Campanha aceite e2e ...", "Campanha valores e2e ...") são apagados no fim de cada teste.
- Aceite: começa por um teste que reproduz a falha e passa depois; `pnpm e2e:real e2e/epic-5/accept-first-row.spec.ts` passa duas vezes seguidas; depois do e2e real, nenhum workflow de teste fica no banco.

### Épico 6 — Execução em lote e entrega em CSV

As decisões E6-1 a E6-15, o esquema na versão 3, os parâmetros, os estados da execução, o CSV e o trace guardado estão no plano do back (`../backend/docs/plano.md`, épico 6, e Contratos, "Execução em lote e entrega em CSV"). O contrato é o da B132. Decisões do front, tomadas pela sessão global em 2026-11-21:
- **E6-16, onde fica cada coisa:**
  - `executions/`: a lista, o disparo, o painel da execução, os registros e o formulário de parâmetros (`executions/parameter-form/`, exportado pelo `executions/index.ts`, porque o editor também o usa);
  - `editor/parameters/`: a declaração dos parâmetros e as configurações de execução do workflow;
  - `formula/`: o `@nome` no Monaco;
  - o trace de um registro usa o componente do trace da execução unitária, exportado pelo `editor/index.ts`.
  - Motivo: ADR 0003; a execução é uma vertical própria, como no design §15 (tela Execuções).
- **E6-17, parâmetros no editor:** o painel do workflow ganha a seção **Parâmetros**, com a lista, "Adicionar parâmetro" e, em cada parâmetro:
  - **nome e tipo:** o tipo aparece com o rótulo em pt-BR, e `Período` está entre eles;
  - **Lista:** caixa de marcar, escondida no Período e no Booleano;
  - **Obrigatório;**
  - **Padrão:** Nenhum, Fixo ou Relativo. Os rótulos dos relativos são "Hoje", "Ontem", "Primeiro dia do mês atual", "Primeiro dia do mês anterior", "Último dia do mês anterior", "Agora", "Mês atual", "Mês anterior", "Últimos 7 dias" e "Últimos 30 dias", só os que servem ao tipo;
  - **Valores permitidos:** lista opcional;
  - **Descrição.**
  - A seção **Execução** do painel do workflow ganha o limite de erro (%) e o nível do trace (Mínimo, Padrão ou Completo), cada um com uma linha de explicação.
  - Motivo: design §10 e §12.
- **E6-18, `@` na fórmula e nos filtros:**
  - no Monaco, `@` abre o autocomplete dos parâmetros e, depois do ponto, de `inicio` e `fim` no Período; o `@nome` tem realce próprio;
  - nos filtros, o valor aceita `@` com a mesma lista, e o aviso "Parâmetros chegam no épico 6" sai.
- **E6-19, disparo:** o botão **Executar lote** (estilos.md §13, D37) fica no cabeçalho do editor, na Visão geral do workflow e na lista de execuções do workflow (com `executions.trigger`). Ele abre um diálogo com:
  - o formulário de parâmetros, já com os padrões (o relativo aparece pelo rótulo, "Mês anterior");
  - a nota "Executa o rascunho salvo (revisão N). Mudanças feitas depois não entram nesta execução.";
  - com problemas no rascunho, o botão desabilitado com o motivo e o link para a aba Problemas.
  - Ao confirmar, o diálogo abre o painel da execução nova.
- **E6-20, lista de execuções:**
  - **onde:** o menu principal ganha **Execuções** (com `executions.view`), e o menu do workflow ganha **Execuções**, ao lado de Visão geral;
  - **tabela:** workflow, status (selo com a cor do estilos.md), disparado por, início, duração, registros (ok, com erro) e parâmetros resumidos;
  - **filtros:** status e workflow; paginação por cursor;
  - **atualização:** a cada 5 s enquanto houver execução em andamento na página.
- **E6-21, painel da execução:**
  - **cabeçalho:** status e motivo do aborto; as fases Carga → Cálculo → Entrega, com a barra de progresso (registros feitos sobre o total) e "Aguardando a fonte (nova tentativa às 14:32)" no `awaiting_source`;
  - **resumo:** parâmetros resolvidos ("Período: 01/10/2026 a 31/10/2026"), o "agora", o nível do trace, o limite de erro e quem disparou;
  - **totais:** lidos, ok, com avisos, com erro, ignorados e filtrados;
  - **erros agrupados:** por bloco e código; clicar num grupo filtra os registros;
  - **registros:** tabela com status, chave e erro (com `traces.view`). Clicar num registro abre o trace numa gaveta lateral; no nível Mínimo, a gaveta mostra só os hashes, com "Esta execução guardou o trace mínimo.";
  - **ações:** **Baixar CSV**, desabilitado com o motivo (rodando, abortada, cancelada ou expirada), e **Cancelar**, com confirmação, enquanto não termina;
  - **atualização:** a cada 2 s até um estado final.
  - Motivo: design §15 ("painel por execução (totais, alertas, erros agrupados)"); a tela de debug com o canvas é do épico 11.
- **E6-22, Prévia e Calcular com parâmetros:** com parâmetros declarados, a Prévia e o Calcular mostram o formulário de parâmetros entre o cabeçalho (título e botão) e o resultado (D42), com os padrões e lembrando os últimos valores usados na sessão.

**F109 · Manutenção: nomes e padrões do editor num lugar só (D32, itens 2 e 3 da F96)**
- dep: —
- modelo: sonnet
- arquivos: `packages/react/src/editor/properties/index.ts`, `packages/react/src/editor/groups/tree.ts`, `packages/react/src/editor/unit-run/values.ts`, `packages/react/src/editor/sources/index.ts`, `packages/react/src/editor/canvas/blocks.ts`, `packages/react/src/editor/shared/` (nova), `docs/adr/`
- Fazer:
  - uma pasta comum do editor (`editor/shared/`), com uma ADR nova que diz o que pode entrar nela, para `producedNames`, `allNodes`, `variableNameCounts` e `locateNode`, usados pelo `groups/tree.ts` e pelo `unit-run/values.ts` sem cópia;
  - os padrões do bloco Fonte novo (`defaultOutputs`, `defaultOrder`, `toLinearMode`) exportados pelo `sources/index.ts` e usados pelo `canvas/blocks.ts`, com a ADR 0059 ampliada para permitir `canvas` → `sources/source-block` por essa entrada.
- Aceite: `git grep` acha uma definição só de cada função; lint das fronteiras verde; testes e build verdes.

**F110 · Manutenção: canvas a 900 px abre com o grafo cortado (portão F71)**
- dep: —
- modelo: sonnet
- arquivos: `packages/react/src/editor/canvas/`
- Fazer: na abertura do editor e depois de redimensionar a janela, o canvas enquadra o grafo inteiro (o ajuste de vista roda depois que a área tem o tamanho final), em todas as faixas de largura do estilos §15.
- Aceite: teste do ajuste de vista com a área mudando de tamanho; o `pnpm e2e:visual` a 900 px mostra o grafo inteiro.

**F111 · Manutenção: e2e estável sob carga (portão F71)**
- dep: —
- modelo: sonnet
- arquivos: `playwright.config.ts`, `e2e/support/`, `README.md`
- Fazer: o modo simulado do e2e roda com menos workers (o número sai de uma variável, com um padrão que não sature a CPU no primeiro carregamento do shell), e os testes que estouraram o tempo sob carga (`configurator-and-reset-link.spec.ts:24`, `sign-out.spec.ts:6`, `draft-autosave.spec.ts:54`) esperam pelo estado da tela, nunca por tempo fixo.
- Aceite: três rodadas seguidas do `pnpm e2e` com duas worktrees rodando ao mesmo tempo, sem estouro de tempo.

**F114 · Manutenção: lista do Select acompanha o campo quando o painel cresce (F113)**
- dep: —
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/design-system/form/Select.tsx`, `packages/react/src/design-system/form/Select.test.tsx`
- Fazer: o `Select` usa `position="popper"` sem `updatePositionStrategy="always"`. Quando o painel cresce embaixo de uma lista aberta, a lista fica para trás e sai da janela. A lista passa a se reposicionar sempre que o campo se move, sem mudar mais nada no componente.
- Aceite: um teste que move o campo com a lista aberta e confere a lista acompanhando; os testes do design system e o `pnpm e2e:visual` verdes.

**F97 · Tipos da API do épico 6**
- tipo: contrato
- dep: B132
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, e os pontos do editor que quebrarem com a versão 3 (`packages/react/src/editor/draft/`), só para o ajuste mínimo de tipo (`schema_version: 3`, `parameters: []` e os dois campos novos de `settings`), sem comportamento novo
- Fazer: gerar os tipos do contrato da B132 (`pnpm generate:api`) e acrescentar os exemplos do épico 6 ao contrato simulado do e2e.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; os tipos da execução, dos registros e dos parâmetros aparecem no gerado.

**F98 · Editor: parâmetros e configurações de execução do workflow**
- dep: F97, F116
- modelo: opus
- arquivos: `packages/react/src/editor/parameters/` (nova), `packages/react/src/editor/properties/workflow/`
- Fazer (E6-17): a seção Parâmetros e a seção Execução do painel do workflow, com os problemas de cada campo pelo `path` e o modo só leitura.
- Aceite: testes de criar um parâmetro de cada tipo, do padrão fixo e do relativo (só os rótulos que servem ao tipo), da lista escondida no Período, dos valores permitidos, do limite e do nível do trace, dos problemas `invalid_parameter_default` e `invalid_allowed_value` no campo certo e do modo só leitura.

**F99 · Fórmula e filtros: `@parametro`**
- dep: F97
- modelo: opus
- arquivos: `packages/react/src/formula/`, `packages/react/src/editor/sources/filters/`
- Fazer (E6-18): o autocomplete e o realce do `@` no Monaco e no campo de texto simples de reserva (E4-21), a partir dos parâmetros do rascunho e da sintaxe do `GET /v1/formula-language`; o `@` nos valores dos filtros, com o tipo conferido no front só como dica (quem decide é a análise do back).
- Aceite: testes de `@` abrir a lista, de `@periodo.` oferecer `inicio` e `fim`, do realce, do filtro aceitar `@lojas` no `em`, e dos problemas `unknown_parameter`, `period_without_part` e `list_outside_in` sublinhados na posição do back.

**F100 · Formulário de parâmetros**
- dep: F97
- modelo: sonnet
- arquivos: `packages/react/src/executions/parameter-form/` (nova), `packages/react/src/executions/index.ts`
- Fazer: o formulário gerado a partir da declaração:
  - um campo por tipo, com número e data no padrão brasileiro (E4-24) e o valor enviado no formato da API;
  - o Período com duas datas;
  - a lista com a seleção múltipla (de `allowed_values`) ou com etiquetas;
  - o relativo mostrado pelo rótulo, com "Trocar por um valor fixo";
  - os erros `missing_parameter` e `invalid_parameter` do back no campo certo.
- Aceite: testes de cada tipo, do Período com início depois do fim (aviso no front e o 422 do back no campo), da lista, do relativo e do envio no formato da API.

**F101 · Execuções: lista e disparo**
- dep: F100
- modelo: opus
- arquivos: `packages/react/src/executions/list/`, `packages/react/src/executions/trigger/`, `packages/react/src/executions/api/`, `packages/react/src/executions/index.ts`
- Fazer (E6-19, E6-20): a lista global e a do workflow (o mesmo componente, com o filtro do workflow fixo), a atualização a cada 5 s e o diálogo de disparo com os erros `draft_conflict`, `draft_has_problems` e `no_batch_source` explicados.
- Aceite: testes da lista com cada status, dos filtros, da paginação, da atualização (com relógio falso), do disparo com sucesso abrindo o painel, de cada erro do disparo e do botão escondido sem `executions.trigger`.

**F102 · Execuções: painel, registros e trace**
- dep: F97
- modelo: opus
- arquivos: `packages/react/src/executions/detail/`, `packages/react/src/executions/records/`, `packages/react/src/executions/api/`, `packages/react/src/executions/index.ts`, e uma linha de export em `packages/react/src/editor/index.ts` (o componente do trace da `editor/unit-run/`)
- Fazer (E6-21): o painel, os erros agrupados, a tabela de registros com filtro, a gaveta do trace, Baixar CSV (download pelo navegador, com o nome do arquivo do back) e Cancelar.
- Aceite: testes de cada estado (inclusive `awaiting_source` e cada `abort_reason`), do progresso, de clicar num grupo de erro e filtrar os registros, da gaveta no nível Padrão e no Mínimo, do download desabilitado em cada motivo, do cancelamento com confirmação, da atualização parando no estado final e da tabela de registros escondida sem `traces.view`.

**F103 · Editor: Prévia e Calcular com parâmetros**
- dep: F100, F116
- modelo: sonnet
- arquivos: `packages/react/src/editor/preview/`, `packages/react/src/editor/unit-run/`
- Fazer (E6-22): o formulário de parâmetros na Prévia e no Calcular, enviado em `parameters`, lembrando os últimos valores na sessão.
- D42 (2026-11-22): o aviso de resultado desatualizado também considera a mudança só nos parâmetros (o resultado é do cálculo com os valores usados).
- Aceite: testes da Prévia e do Calcular com e sem parâmetros, do 422 no campo e dos valores lembrados ao trocar de aba.

**F104 · Integração do épico 6: módulo, editor e interface pública**
- dep: F98, F99, F101, F102, F103, F117
- modelo: sonnet
- arquivos: `packages/react/src/module/`, `packages/react/src/workflows/overview/`, `packages/react/src/editor/Editor.tsx`, `packages/react/src/editor/layout/`, `packages/react/src/editor/properties/PropertiesPanel.tsx`, `packages/react/src/editor/index.ts`, `docs/glossario.md`, `README.md`, `.changeset/`
- Fazer:
  - as rotas `/executions` e `/executions/:id` e a rota da lista do workflow (`/workflows/:id/executions`);
  - o item Execuções no menu principal (por permissão) e no menu do workflow;
  - o botão Executar no cabeçalho do editor e na Visão geral;
  - a seção Parâmetros no painel do workflow;
  - os nomes novos no glossário, com um changeset `minor`.
- Aceite: testes por papel (o Operador dispara e acompanha; o Aprovador vê a lista e o painel e não dispara; o Auditor vê o painel e o trace, sem Executar nem Cancelar); `pnpm build` verde.

**F105 · Testes ponta a ponta do épico 6**
- dep: F104
- modelo: opus
- arquivos: `e2e/epic-6/`, `e2e/support/`, `e2e/visual/`, `README.md`
- Fazer: **todos** os fluxos do épico 6 do plano global ("Fluxos ponta a ponta" e "Roteiro de teste"), no modo simulado. A lista abaixo é o mínimo; se o plano global tiver mais, eles também entram (D30):
  - declarar o parâmetro `periodo` no workflow da campanha e usá-lo no filtro da fonte do lote e numa fórmula;
  - rodar a Prévia e o Calcular com o parâmetro;
  - disparar a execução com o padrão "Mês anterior" e com um período fixo, acompanhar as fases até `completed` e baixar o CSV;
  - ver uma execução com erros dentro do limite (`completed_with_errors`), abrir um grupo de erro e o trace de um registro;
  - ver uma execução `aborted` pelo limite de erro, sem CSV;
  - cancelar uma execução em andamento;
  - ver uma execução em `awaiting_source` voltar a andar;
  - o Aprovador vê e não dispara; o Auditor vê o trace e não cancela;
  - as telas do épico 6 (lista, painel, gaveta do trace, diálogo de disparo, seção Parâmetros) entram no `pnpm e2e:visual`, nos dois temas e nas faixas de largura do estilos §15.
  - **No modo real**, usar o workflow "Campanha de referência" do `prepare-local` com um worker no ar, os valores esperados de `backend/tests/reference_campaign/` e o workflow de defeitos. A queda do worker no meio é do roteiro manual e do teste do back (B144), não do e2e.
- Aceite: `pnpm e2e` e `pnpm e2e:visual` passam. O modo real é exercitado no teste de integração do CK6.

**F115 · Manutenção: formatadores num lugar só e tokens no formulário de parâmetros (revisão da F100)**
- dep: F98, F100
- modelo: sonnet
- arquivos: `packages/react/src/design-system/format/` (nova), `packages/react/src/design-system/index.ts`, `packages/react/src/executions/parameter-form/`, `packages/react/src/executions/index.ts`, `packages/react/src/editor/values/`, `packages/react/src/editor/parameters/`, `docs/adr/`
- Fazer:
  - a leitura e a formatação de número e data no padrão brasileiro (`readBrazilianNumber`, `formatApiNumber`, `formatDate`) ficam só em `design-system/format/`, que qualquer vertical pode usar (uma ADR curta); o `editor/values/` e o `executions/parameter-form/` passam a importar de lá, sem cópia;
  - os rótulos dos padrões relativos (`RELATIVE_LABELS`) ficam só em `executions/`, exportados pelo `executions/index.ts`, e a seção Parâmetros do editor (F98) os importa por ali (sentido editor → executions, E6-16);
  - o `parameter-form.css` troca os px crus (fontes de 12 e 13 px, margem de 26 px, altura mínima de 32 px, raio de 6 px) pelos tokens do `estilos.md`.
  - (revisão da F98) o `fromLiteral` de `date` em `parameterRules.ts` confere o calendário (`isCalendarDate`) e devolve nulo para `DATA(2026, 2, 30)` ou `DATA(2026, 13, 1)`, com o campo caindo no modo texto e na dica, com teste;
  - (revisão da F98) o `LiteralList.tsx` limpa a marca `focusAfterRemove` também quando a mudança não altera a lista, para nenhum render depois roubar o foco, com teste.
- Aceite: `git grep` acha uma definição só de cada formatador e de `RELATIVE_LABELS`; nenhum px cru no `parameter-form.css`; lint das fronteiras, testes e `pnpm e2e:visual` verdes.

**F116 · Manutenção: todo o simulado do e2e no contrato v3 (D38, reprovação da F98)**
- dep: F97
- modelo: sonnet
- revisão: não
- arquivos: `e2e/support/contract.ts` (só os exemplos de rascunho e de definição), `e2e/epic-4/support/`, `e2e/epic-5/support/`
- Fazer: todas as definições servidas pela API simulada passam à versão 3 do contrato (`schema_version: 3`, `parameters: []` e os campos novos de `settings`): o `EXAMPLES.DraftEmpty` e os outros rascunhos do `contract.ts`, o `isDefinition` e as definições do `e2e/epic-4/support/simulation.ts` e o `e2e/epic-5/support/` (já com o que a F99 fez). Validadas contra o esquema (ADR 0060). Nada de mascarar no componente com `?? []`.
- Aceite: `pnpm e2e` de `e2e/epic-4` e `e2e/epic-5` verde no modo simulado, com as respostas validadas contra o contrato; a F98 (tentativa 2) passa no e2e em cima dela.

**F117 · Correção: o editor grava a definição sempre na versão 3 (achado da F116)**
- dep: F97, F116
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/editor/sources/batch-source/batchSource.ts`, `packages/react/src/editor/sources/batch-source/batchSource.test.ts`, `packages/react/src/editor/draft/`
- Fazer: o `BATCH_SOURCE_SCHEMA_VERSION = 2` some. O editor lê rascunhos nas versões 1, 2 e 3 e grava sempre `schema_version: 3`, com `parameters` (vazio se não houver) e os campos novos de `settings` com os padrões do contrato. Uma constante só para a versão gravada, no lugar onde o rascunho é salvo. No back real, uma definição v2 com `parameters` é recusada, então nada pode sair na v2.
- Aceite: começa por um teste que salva um rascunho aberto na v2 e falha antes (grava 2) e passa depois (grava 3, com `parameters: []`); `git grep` não acha outra versão gravada fixa no editor.

**F118 · Execuções: gaveta do trace com a definição congelada (D40)**
- dep: B154, F102, F103
- modelo: sonnet
- arquivos: `packages/react/src/executions/detail/`, `packages/react/src/executions/records/`, `packages/react/src/executions/api/`, `packages/react/src/editor/unit-run/` (só para deixar opcionais as props que só o editor usa, como a seleção no canvas), `packages/react/src/api/generated/`, `e2e/support/contract.ts`
- Fazer: a gaveta do trace do painel da execução lê a definição congelada (`GET /v1/executions/{id}/definition`, B154) e mostra o trace com o nome dos blocos e os números no padrão brasileiro, como o Calcular do editor. A ligação continua pela render prop da F102, ligada no `module/` pela F104 (ADR 0062). Os erros sem nó filtram com `without_node=true`, e o nome do CSV vem do `Content-Disposition`.
- Também (pendências da F102): o `UnitRunResult` passa a importar o próprio `unit-run.css`, para a gaveta fora do editor ter os estilos; e o painel mostra a hora da próxima tentativa no `awaiting_source` pelo `next_retry_at` (B154).
- Aceite: testes da gaveta com a definição congelada (nomes e números no padrão brasileiro), do grupo de erro sem nó filtrando por `without_node=true` e do nome do arquivo; o editor continua igual (os testes do unit-run passam).

**F119 · Manutenção: espelho dos exemplos de rascunho na v3 da B153**
- dep: B153, F116
- modelo: sonnet
- revisão: não
- arquivos: `e2e/support/contract.ts` (só os exemplos de rascunho e de definição)
- Fazer: depois que a B153 levar os exemplos do contrato à v3, o espelho do `e2e/support/contract.ts` passa a ser igual a eles, sem a conversão que a F116 fez no simulado para esses exemplos.
- Aceite: o `contract-examples.spec.ts` com `FLUXO_BACKEND_DIR` fica verde; o `pnpm e2e` simulado continua verde.

**F120 · Manutenção: tokens de raio e fim dos reexports dos formatadores (revisão da F115)**
- dep: F115
- modelo: sonnet
- revisão: não
- arquivos: `packages/react/src/design-system/tokens.css`, `packages/react/src/executions/parameter-form/`, `packages/react/src/editor/values/index.ts`, e os arquivos que importam os formatadores pelos reexports (só a troca do caminho para `design-system/format/`)
- Fazer:
  - o `tokens.css` ganha `--fc-radius-6` e `--fc-radius-12`, com os valores do `estilos.md`, e o `parameter-form.css` troca o `--fc-space-6` usado como raio por `--fc-radius-6`;
  - os reexports dos formatadores em `editor/values/index.ts` e `executions/parameter-form/literals.ts` saem, e quem importava por eles passa a importar de `design-system/format/` (o "a fazer" da ADR 0069).
- Aceite: nenhum token de espaço usado como raio; `git grep` não acha reexport dos formatadores; lint das fronteiras, testes e `pnpm e2e:visual` verdes.

**F121 · Manutenção: componentes avulsos de execuções no e2e e workflow com execuções (pendências da F105)**
- dep: F105, B157, B144, B165
- modelo: sonnet
- revisão: não
- arquivos: `apps/shell/src/embed-test.tsx`, `e2e/epic-6/`, `e2e/support/`, `packages/react/src/workflows/`
- Fazer:
  - a página de teste de incorporação monta o `<Executions>` e o `<Workflows>` avulsos (ADR 0070), e o e2e cobre os dois sozinhos: listar, abrir o painel, Executar lote pelo workflow e voltar;
  - apagar um workflow que já tem execuções mostra a mensagem do `409 workflow_has_executions` (B157) no diálogo de excluir; a fixture do e2e real aceita o 409 nas cópias que executaram e as nomeia de um jeito reconhecível.
  - (B165, D99-global) o `409 workflow_busy` mostra a mensagem da API no diálogo de excluir o workflow, no Executar lote e no renomear (B189), sem quebrar a tela; a F121 passa a depender também da B165.
  - (B144) o exemplo `ExecutionDraftHasProblems` de `e2e/support/contract.ts` passa a trazer o texto novo do `openapi.yaml` do back (o texto do motor, pela D53), validado contra o contrato (ADR 0060).
- Aceite: `pnpm e2e` verde com os avulsos montados; teste do diálogo de excluir com o 409.

**F135 · Correção da integração do épico 6: editor em branco com os filtros da fonte do lote**
- dep: F121
- modelo: sonnet
- arquivos: `packages/react/src/editor/sources/filters/`, `packages/react/src/formula/parameters.ts`, `packages/react/src/formula/` (só o teste do `readParameterReference`), `e2e/support/contract.ts`, `e2e/epic-6/support/simulation.ts`, e (D44 do front) `packages/react/src/editor/parameters/` e `packages/react/src/design-system/format/` (só o teste do `readBrazilianNumber` com valor ausente)
- Fazer: o editor abre o rascunho real da Campanha de referência sem quebrar. No `batch_source` do contrato, os filtros apontam a variável por `variable` (nome), não por `variable_id`, e o `LiteralField` e o `readParameterReference` recebiam `undefined` (`TypeError ... reading 'trim'`).
  - O filtro da fonte do lote é lido pela forma do contrato.
  - O `readParameterReference` aceita valor ausente sem quebrar.
  - A simulação e os exemplos do `contract.ts` passam a ter um `batch_source` com filtros por `variable` e `values` com parâmetro (`["@periodo.inicio"]`), validado contra o `openapi.yaml` (ADR 0060), para o simulado pegar essa forma.
- (D44 do front) A causa real: o rascunho real chega com `settings` sem `error_limit_percent` e sem `trace_level`, e o `readBrazilianNumber` quebra em `readErrorLimit` e `validateLimit`. O editor lê os padrões do contrato quando o campo falta (`"5"` e `standard`) e grava sempre os dois. O back passa a servir os padrões (B193); a leitura tolerante fica no front do mesmo jeito, para rascunhos antigos. O `contract.ts` e a simulação ganham também um rascunho com `settings` incompleto, marcado como forma legada.
- Aceite: começa por um teste que monta o editor com o rascunho no formato real e falha antes (tela em branco, `TypeError`) e passa depois; o `declare-parameter` e o `preview-and-calculate` passam no simulado com a forma nova.

**F136 · Correção da integração do épico 6: e2e real com o mês dos dados e o nome da conta (D105-global)**
- dep: F121
- modelo: sonnet
- revisão: não
- arquivos: `e2e/epic-6/`, `README.md` (só a seção do épico 6)
- Fazer (D105-global):
  - os dados da campanha são de fevereiro de 2026 e não mudam (B98 e B100). O `DATA_MONTH` passa a ser fixo, `2026-02-01` a `2026-02-28`, numa constante só. Todo teste que confere totais, erros, trace ou CSV dispara com esse período fixo;
  - o padrão "Mês anterior" tem um teste próprio, que confere só o período resolvido pela API (o mês anterior ao dia do teste), sem conferir totais;
  - o `roles.spec.ts` usa o nome da conta que o `prepare-local` cria no modo real ("Admin Demonstração"), e o da simulação no simulado, sem texto fixo duplicado;
  - o `README.md` da raiz, na seção do épico 6, troca o aviso "ajuste as datas" pela regra nova. Cancelar no meio e derrubar o worker continuam cobertos pelo simulado e pelos testes do back (B144), não pelo real.
- Aceite: o `pnpm e2e:real e2e/epic-6` passa contra o back real em qualquer dia do ano, com os totais da B100 (58 lidos, 44 ok, 4 avisos, 2 erros, 6 ignorados, 2 filtrados); o simulado continua verde.

**F138 · Correção da integração do épico 6, rodada 2: três specs reais desalinhados**
- dep: F136
- modelo: sonnet
- revisão: não
- arquivos: `e2e/epic-6/`
- Fazer (relatório `.orquestracao/integracao-epico-6-r2.md`):
  - `preview-and-calculate.spec.ts`: o editor real mostra o período como dois filtros, "Valor (filtro 2)" com `@periodo.inicio` e "Valor (filtro 3)" com `@periodo.fim`, e não "De/Até (filtro 2)". O spec segue a forma real, e a simulação também, para os dois modos baterem;
  - `defects-and-abort.spec.ts`: os dois testes passam a disparar pelo `openTriggerForDataMonth` (fevereiro de 2026, D105-global);
  - `expected.ts`: o `DEFECTS_TOTALS` passa ao valor real do lote de defeitos em fevereiro de 2026 (8 lidos, 6 ok e 2 erros, chave repetida e chave nula), que passa do limite de 5% e termina `aborted` com `error_limit_exceeded`, sem CSV. Confira contra o `backend/docs/campanha-de-referencia.md`;
  - procurar no `e2e/epic-6/` qualquer outro `openTrigger` que confira totais e trocar também.
- Aceite: o `pnpm e2e:real e2e/epic-6` passa contra o back real (no banco `fluxo_int6`), e o simulado continua verde.

**F106 · Portão do épico 6**
- tipo: portao
- dep: F97, F98, F99, F100, F101, F102, F103, F104, F105, F109, F110, F111, F114, F115, F116, F117, F118, F119, F120, F121, F135, F136, F138
- modelo: sonnet
- Aceite: o mesmo da F71, com as telas do épico 6 provadas pelo `pnpm e2e:visual`.

### Épico 7 — Pré-validação, agendamento e arquivo de referência

As decisões E7-1 a E7-19, o esquema na versão 4, a pré-validação, a sobreposição, os agendamentos, o arquivo de referência, a comparação e o sino estão no plano do back (`../backend/docs/plano.md`, épico 7, e Contratos, "Pré-validação, agendamento e arquivo de referência"). O contrato é o da B166. Decisões do front, tomadas pela sessão global em 2026-11-24:
- **E7-20, onde fica cada coisa:**
  - `executions/`: a pré-validação e a decisão no painel (`detail/`), a sobreposição no disparo (`trigger/`), a comparação (`comparison/`, nova), os agendamentos (`schedules/`, nova) e o formulário de parâmetros com a busca e o modo agendamento (`parameter-form/`);
  - `editor/parameters/`: os valores permitidos por consulta e o alerta da pré-validação;
  - `test-cases/reference-files/`: o arquivo de referência, na tela Testes do workflow;
  - `notifications/`: o sino;
  - `module/`: rotas, menus, abas e a barra do conteúdo.
  - Motivo: ADR 0003. As verticais `test-cases` ("casos de teste do workflow e arquivo de referência") e `notifications` ("sino") já existem vazias para isso; os agendamentos são uma aba da tela Execuções e usam o formulário de parâmetros.
- **E7-21, estados e pré-validação no painel:**
  - **rótulos:** `pre_validating` e `comparing` → "Calculando" (estilos §7.3, linha de PRÉ-VALIDANDO); `awaiting_decision` → "Aguardando decisão", ponto `amber-700` sem pulsar, como as esperas do §7.3 (decidido sem base no design); a simulação que termina sem erros → "Sem entrega" (§7.3);
  - **fases:** Carga → Pré-validação → Cálculo → Entrega, ou → Comparação na simulação;
  - **em `awaiting_decision`:** uma nota âmbar (estilos §7.7) "A pré-validação encontrou campos vazios acima do limite.", com a lista ("quantidade: 22,22% vazios, limite 1%"), o prazo ("Sem resposta até 25/11 às 14:30, a execução é cancelada.") e as ações **Prosseguir** (principal) e **Cancelar** (secundária, com a confirmação da E6-21). Sem a permissão do modo, a nota aparece sem os botões, com "Só quem executa lotes pode decidir." (ou "simulações", na simulação);
  - **resumo da pré-validação:** registros, linhas vazias, chaves nulas, chaves repetidas (até 5 exemplos em mono) e vazios por variável;
  - **seção Fontes:** as contagens por bloco Fonte, com ponto e palavra, como a aba Prévia (F66);
  - **agendada:** "Agendada · Fechamento mensal" no lugar de quem disparou, na lista e no painel (estilos §7.6);
  - **sobreposição confirmada:** "Executada de novo sobre a execução de 03/11 às 02:00", com link;
  - **lista:** ganha o filtro de modo (Lotes, Simulações).
  - Motivo: design §10 ("alerta → Prosseguir ou Cancelar") e estilos §7.3.
- **E7-22, sobreposição no disparo:** o `409 scope_already_delivered` não fecha o diálogo de **Executar lote**. Ele mostra uma nota âmbar ("Este escopo já foi entregue. Executar de novo entrega tudo outra vez, com uma revisão nova. O reprocessamento só do que mudou chega depois.") com as execuções (status, quando, quem ou "Agendada", com link). O botão principal continua **Executar lote** e agora envia `confirm_overlap`. Mudar qualquer parâmetro tira a nota.
  - Motivo: estilos §13 (um rótulo por ação); design §10 ("avisa").
- **E7-23, valores permitidos por consulta:**
  - **no editor:** "Valores permitidos" vira um controle segmentado Nenhum | Lista | Consulta (só em Texto, Inteiro e Data). Na Consulta: o dataset (a busca no catálogo da fonte do lote), a variável (só as do tipo do parâmetro) e os filtros (o componente da F64, sem `@`). Trocar de Lista para Consulta, ou o contrário, pede confirmação do que se perde;
  - **no formulário:** o campo vira uma busca (combobox) com os valores da API, pedidos 300 ms depois da última tecla. Com `truncated`, a nota "Mostrando os primeiros 1.000. Digite para filtrar."; numa lista, várias escolhas, como etiquetas;
  - **seção Execução do editor:** ganha "Alerta de campos vazios (%)", com a explicação "A pré-validação avisa quando uma variável da fonte do lote tem mais vazios que isso.".
  - Motivo: design §10 ("lista fechada ou consulta a um dataset do catálogo") e E6-17.
- **E7-24, agendamentos:**
  - **onde:** a tela Execuções (a global e a do workflow) ganha as abas **Execuções** e **Agendamentos** (ADR 0027), com rota própria para a aba (`/executions/schedules` e `/workflows/:id/executions/schedules`). Não há item novo no menu: o design §15 não lista um;
  - **lista:** nome, workflow (só na global), recorrência em texto ("Todo dia 1 às 02:00", "Toda segunda e quinta às 08:00", "Todo último dia do mês às 23:00"), parâmetros resumidos ("Período: Mês anterior"), próxima execução, último disparo (resultado com ponto e palavra e link para a execução) e um switch Ativo (com `executions.schedule`);
  - **Novo agendamento** (com `executions.schedule`, só na aba do workflow): diálogo com o nome; a recorrência (Diária | Semanal | Mensal, o horário, os dias da semana ou o dia do mês, com "Último dia"); o fuso, só como texto ("Horário de America/Sao_Paulo"); o formulário de parâmetros no modo agendamento (cada parâmetro Fixo ou Relativo); e Ativo;
  - **revisão:** a nota "Roda a revisão 42 do rascunho salvo."; quando o rascunho andou, "O rascunho está na revisão 57." e **Usar a revisão atual**;
  - **apagar:** pelo menu "…", com confirmação;
  - **Visão geral do workflow:** "Próxima execução: 01/12 às 02:00 · Fechamento mensal" (estilos §16).
  - Motivo: design §10 ("o agendamento guarda valores fixos ou relativos") e estilos §16. O rótulo **Novo agendamento** segue o "Criar → Novo …" do estilos §13.
- **E7-25, Testes e arquivo de referência:**
  - o menu do workflow ganha **Testes** (rota `/workflows/:id/tests`, com `workflows.view`), com só a seção **Arquivo de referência** neste épico. Os testes em linha entram no épico 10;
  - **envio** (com `test_cases.edit`): arrastar ou escolher um `.csv`, com a barra de progresso (ADR 0035), e a nota do formato ("As colunas da chave do registro e os campos da saída. Um CSV entregue serve."). O `422 invalid_reference_file` mostra a lista de erros por linha e coluna;
  - **lista:** nome, registros, quem enviou e quando, SHA-256 encurtado com cópia, e a última comparação ("100% iguais", com link para a simulação);
  - **Simular** (com `simulations.run`): diálogo com o formulário de parâmetros e a nota "Simula o rascunho salvo (revisão N) e compara com o arquivo. Nada é entregue."; ao confirmar, abre o painel da simulação. O `409 reference_file_mismatch` aparece no diálogo, com a mensagem da API;
  - **apagar** (com `test_cases.edit`): pelo menu "…", com confirmação;
  - vazio: "Nenhum arquivo de referência" · "Envie um CSV com os resultados que você já conhece." · **Enviar arquivo**.
  - Motivo: design §15 ("Testes: … importação de arquivo de referência") e estilos §13 (**Simular** é o rótulo do lote sem entrega).
- **E7-26, comparação no painel:** na simulação com arquivo, a seção **Comparação com o arquivo de referência** fica no topo do painel:
  - **resumo:** "100% iguais · 58 de 58 registros" ou "98,27% iguais · 57 de 58 registros", com o percentual da API, nunca recalculado; e as contagens por resultado: iguais, diferentes, status diferente, fora do resultado, fora do arquivo e fora da comparação;
  - **tabela** (com `simulations.run` ou `traces.view`): a chave, o resultado (ponto + palavra) e, para cada campo diferente, esperado × obtido em mono, com números no padrão brasileiro e o nulo como "vazio"; filtro por resultado; paginação por cursor;
  - clicar num registro abre a gaveta do trace (F118);
  - **Baixar CSV** fica desabilitado, com "A simulação não entrega arquivo.".
  - Motivo: design §12 ("compara registro a registro, com o diff").
- **E7-27, sino:**
  - **onde:** na barra do conteúdo do casca (56 px, à direita, estilos §9), que nasce neste épico só com o sino (o caminho e a busca Ctrl K ficam para depois); no incorporado, no fim da linha das abas. Só com `executions.view`;
  - **botão:** ícone de sino (só ícone, com `aria-label` "Alertas, 3 não lidos") e a contagem de não lidos num badge neutro (estilos §7.4, contagens);
  - **lista** (popover Radix, dentro da raiz do módulo): ponto + título, o detalhe, quando ("há 2 h") e o link (abre a execução ou a aba Agendamentos); abrir um alerta o marca como lido; **Marcar todos como lidos**; vazio: "Nenhum alerta";
  - **atualização:** a cada 30 s (ADR 0067).
  - Motivo: design §15 ("Sino: alertas de pré-validação, execuções com erro ou abortadas") e estilos §9.

**F122 · Tipos da API do épico 7**
- tipo: contrato
- dep: B166, F106
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/epic-4/support/`, `e2e/epic-5/support/`, `e2e/epic-6/support/`, `packages/react/src/editor/draft/` (só a versão gravada passar a 4, com `pre_validation_alert_percent`, como a F117), `packages/react/src/executions/api/` (só o ajuste mínimo de tipo: os estados novos com os rótulos da E7-21 e o `triggered_by` nulo)
- Fazer: gerar os tipos do contrato da B166 (`pnpm generate:api`); acrescentar os exemplos do épico 7 ao contrato simulado do e2e; passar **todas** as definições do simulado (épicos 4 a 6) à versão 4, validadas contra o esquema (ADR 0060); o editor lê rascunhos nas versões 1 a 4 e grava sempre a 4, pela constante única da F117. Nada de mascarar no componente com `?? []`.
- (D99 do back, B194) os tipos também trazem o motivo de aborto novo `excel_file_unreadable`; o painel da execução mostra a mensagem da API para ele, como para os outros motivos, com um teste.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; o `pnpm e2e` dos épicos 4 a 6 verde no simulado; um teste que abre um rascunho v3 e grava v4, com `pre_validation_alert_percent: "1"`; `git grep` não acha outra versão gravada fixa no editor.

**F123 · Editor: valores permitidos por consulta e alerta da pré-validação**
- dep: F122
- modelo: opus
- arquivos: `packages/react/src/editor/parameters/`, e (só se ainda faltar) a exportação do componente de filtros em `packages/react/src/editor/sources/index.ts`
- Fazer (E7-23):
  - em cada parâmetro de Texto, Inteiro ou Data, "Valores permitidos" com Nenhum | Lista | Consulta; na Consulta, o dataset, a variável (só as do tipo) e os filtros sem `@`;
  - a seção Execução ganha "Alerta de campos vazios (%)";
  - os problemas `allowed_values_type_mismatch`, `parameter_in_allowed_values`, `unknown_dataset` e `variable_not_from_dataset` no campo certo, pelo `path`;
  - só leitura: tudo desabilitado, com o motivo.
- Aceite: testes de trocar Lista por Consulta com a confirmação, de escolher o dataset e a variável (as de outro tipo não aparecem), do filtro que recusa `@`, de cada problema no campo, do alerta com 3 casas recusado no front, e do modo só leitura; os testes da F98 seguem verdes.

**F124 · Formulário de parâmetros: valores por consulta e modo agendamento**
- dep: F122
- modelo: opus
- arquivos: `packages/react/src/executions/parameter-form/`, `packages/react/src/executions/index.ts`, e (ratificado pela global) uma linha em `packages/react/src/executions/trigger/TriggerExecutionDialog.tsx` e uma em `packages/react/src/editor/preview/parameters.ts`, só para passar `{ workflowId }`
- Fazer (E7-23, E7-24):
  - o campo de um parâmetro com consulta vira a busca com os valores de `GET .../allowed-values`, com o `truncated` e, na lista, várias escolhas; os erros de leitura com a mensagem da API;
  - o modo agendamento (`mode="schedule"`): cada parâmetro com Fixo | Relativo (só os relativos que servem ao tipo, pelos `RELATIVE_LABELS`), enviado como `{kind, value}`;
  - o `422 invalid_parameter` "não está entre os valores permitidos" no campo.
- Aceite: testes da busca (com relógio falso para os 300 ms), do `truncated`, da lista com várias escolhas, do modo agendamento em cada tipo (o Relativo só aparece no tipo que tem), do envio no formato de Contratos e do 422 no campo; os testes da F100 seguem verdes.

**F125 · Execuções: pré-validação, decisão e os estados novos no painel e na lista**
- dep: F122
- modelo: opus
- arquivos: `packages/react/src/executions/detail/`, `packages/react/src/executions/list/`, `packages/react/src/executions/api/`, e (ratificado pela global) em `packages/react/src/module/screens.tsx` só o `onOpenExecution` passado ao `ExecutionPanel`, e a fixture de `packages/react/src/module/standalone/StandaloneScreens.test.tsx`
- Fazer (E7-21): as fases; a nota de `awaiting_decision` com **Prosseguir** e **Cancelar** (com a permissão pelo modo) e o `409 not_awaiting_decision` relendo a execução; o resumo da pré-validação; a seção Fontes; o aborto `duplicate_record_key` com os exemplos; "Agendada" e o nome do agendamento; a sobreposição confirmada; a simulação ("Sem entrega" e Baixar CSV desabilitado com o motivo); o filtro de modo na lista.
- Aceite: testes de cada estado novo (ponto e palavra), da decisão (Prosseguir, Cancelar com confirmação, botões escondidos sem permissão e o 409), do resumo, das Fontes, do aborto por chave repetida, da agendada e da simulação; a atualização a cada 2 s continua em `awaiting_decision` e para no estado final; os testes da F101 e da F102 seguem verdes.

**F126 · Execuções: sobreposição de escopo no disparo**
- dep: F122
- modelo: sonnet
- arquivos: `packages/react/src/executions/trigger/`
- Fazer (E7-22): o `409 scope_already_delivered` vira a nota no próprio diálogo, com as execuções e os links; **Executar lote** de novo envia `confirm_overlap: true`; mudar um parâmetro tira a nota.
- Aceite: testes do 409 com uma e com cinco execuções, do reenvio com `confirm_overlap`, da nota que some ao trocar o período e do link que abre o painel; os testes da F101 seguem verdes.

**F127 · Execuções: comparação com o arquivo de referência no painel**
- dep: F125
- modelo: opus
- arquivos: `packages/react/src/executions/comparison/` (nova), `packages/react/src/executions/detail/` (só a inclusão da seção no painel da simulação)
- Fazer (E7-26): o resumo, as contagens, a tabela do diff com filtro e cursor e a gaveta do trace ao clicar.
- Aceite: testes do resumo a 100% e com divergências (o percentual no padrão brasileiro, como veio da API), do filtro por resultado, de esperado × obtido (números no padrão brasileiro e nulo como "vazio"), dos estados vazio ("Nenhuma divergência"), carregando e erro, e da tabela escondida sem `simulations.run` nem `traces.view`; clicar abre a gaveta do trace.

**F128 · Execuções: agendamentos**
- dep: F124
- modelo: opus
- arquivos: `packages/react/src/executions/schedules/` (nova), `packages/react/src/executions/index.ts`
- Fazer (E7-24): a lista (global e do workflow, o mesmo componente com o filtro do workflow fixo); o switch Ativo; **Novo agendamento** e a edição no diálogo, com a recorrência e o formulário no modo agendamento; **Usar a revisão atual**; apagar com confirmação; os erros `schedule_name_taken`, `too_many_schedules`, `draft_conflict`, `draft_has_problems`, `missing_parameter` e `invalid_parameter` no lugar certo; o texto da recorrência; e, para a Visão geral, o componente da próxima execução, exportado pelo `executions/index.ts`.
- Aceite: testes da lista com cada resultado do último disparo, do texto de cada recorrência (inclusive "Último dia"), de criar um agendamento de cada recorrência com parâmetro relativo e fixo, de ativar e desativar, da revisão desatualizada e do **Usar a revisão atual**, de cada erro, de apagar e dos controles escondidos sem `executions.schedule`.

**F129 · Testes do workflow: arquivo de referência**
- dep: F122, F124
- modelo: opus
- arquivos: `packages/react/src/test-cases/`, e (ratificado pela global) `packages/react/src/api/client/upload.ts` e o teste dele, só para o `pathParams`
- Fazer (E7-25): a seção Arquivo de referência (envio com progresso, erros por linha, lista, apagar) e o diálogo **Simular**, que usa o formulário de parâmetros pelo `executions/index.ts` e abre o painel da simulação ao confirmar; a tela exportada pelo `test-cases/index.ts`.
- Aceite: testes do envio com progresso, do 422 com três erros, do 413, da lista com e sem comparação, do **Simular** com sucesso, com o 409 `reference_file_mismatch` e com o 422 de parâmetro, de apagar e dos controles escondidos sem `test_cases.edit` e sem `simulations.run`; os quatro estados da lista.

**F130 · Sino de alertas**
- dep: F122
- modelo: opus
- arquivos: `packages/react/src/notifications/`, e (ratificado pela global, E7-27) `packages/react/package.json` e `pnpm-lock.yaml` só para a dependência `@radix-ui/react-popover`
- Fazer (E7-27): o botão do sino com a contagem, o popover com a lista, os links (pela render prop de navegação, sem importar `module/`), marcar como lido ao abrir, **Marcar todos como lidos** e a atualização a cada 30 s.
- Aceite: testes da contagem, da lista com cada tipo, do vazio, do carregando e do erro, de abrir um alerta (marca como lido e navega), de marcar todos, da atualização (com relógio falso), do teclado (abre com Enter, fecha com Esc e devolve o foco ao botão) e do `aria-label` com a contagem.

**F131 · Integração do épico 7: módulo, menus, sino e interface pública**
- dep: F123, F125, F126, F127, F128, F129, F130
- modelo: sonnet
- arquivos: `packages/react/src/module/`, `packages/react/src/workflows/overview/`, `docs/glossario.md`, `README.md`, `.changeset/`, e (ratificado pela global na tentativa 2) `e2e/support/` (a API simulada responde `GET /v1/notifications` e `GET /v1/schedules` com os exemplos do contrato, como nas D11 e D14) e 6 linhas em `packages/react/src/workflows/Workflows.tsx` (o `tab` repassado ao `WorkflowExecutions`); também as simulações `e2e/epic-2/support/simulation.ts` a `e2e/epic-6/support/simulation.ts` (só `GET /v1/notifications` e `GET /v1/schedules` nas rotas conhecidas, e no épico 2 em `AUTHENTICATED_ROUTES`) e `e2e/visual/__screenshots__/` (regravar as 71 baselines que mudam só pela barra do conteúdo com o sino, 56 px; o relatório lista as telas)
- Fazer:
  - a rota `/workflows/:id/tests` e o item **Testes** no menu do workflow (com `workflows.view`);
  - as abas Execuções | Agendamentos nas duas telas de execuções, com as rotas das abas;
  - a barra do conteúdo do casca, com o sino à direita, e o sino no fim da linha das abas do incorporado (sem `executions.view`, sem sino);
  - os destinos dos links do sino (a execução e a aba Agendamentos);
  - a "Próxima execução" na Visão geral do workflow;
  - os nomes novos no glossário, com um changeset `minor`.
- Aceite: testes por papel (o Operador agenda e decide o alerta do lote; o Configurador envia o arquivo e simula; o Aprovador simula e vê o diff, sem agendar; o Auditor vê tudo só para leitura, inclusive o sino); `pnpm build` verde; a barra do conteúdo nas três faixas de largura do estilos §15.

**F132 · Testes ponta a ponta do épico 7**
- dep: F131
- modelo: opus
- arquivos: `e2e/epic-7/` (nova), `e2e/support/`, `e2e/visual/`, `e2e/epic-6/` (só o `defects-and-abort.spec.ts`, que no modo real passa a esperar o bloqueio `duplicate_record_key` da pré-validação, E7-2, e os disparos que repetem o mesmo período no mesmo workflow, que passam a confirmar a sobreposição), `README.md`
- Fazer: **todos** os fluxos do épico 7 do plano global ("Fluxos ponta a ponta" e "Roteiro de teste"), no modo simulado. A lista abaixo é o mínimo (D30):
  - enviar o arquivo de referência da campanha, **Simular** e ver 100% de igualdade; um arquivo com um valor mudado e uma linha a menos, com o diff; um arquivo com erros de linha;
  - um agendamento que dispara sozinho e aparece como "Agendada"; um com período relativo; um pulado pela sobreposição, com o alerta no sino;
  - a "Campanha de referência — vazios" com Prosseguir e com Cancelar; a de defeitos bloqueada pela chave repetida;
  - a sobreposição no disparo, confirmada;
  - um parâmetro com valores por consulta, no editor e no formulário;
  - o sino: alertas, abrir um e marcar todos;
  - os papéis;
  - as telas do épico 7 (painel com a decisão e com a comparação, diálogo de sobreposição, aba Agendamentos e o diálogo, tela Testes, sino aberto e a barra do conteúdo) no `pnpm e2e:visual`, nos dois temas e nas faixas de largura do estilos §15.
  - **No modo real:**
    - o `FLUXO_BACKEND_DIR` dá o `tests/fixtures/reference_campaign/expected.csv`;
    - o agendamento é uma cópia da campanha com o período fixo de fevereiro de 2026, marcada para o minuto seguinte no fuso `E2E_BUSINESS_TIMEZONE`, com espera de até 3 min;
    - as cópias evitam cruzar a sobreposição com os testes do épico 6.
  - **README (achado da F134):** a seção do `e2e:visual` (hoje linhas 109 a 114) ainda diz que ele só salva capturas e fica fora da posse. Atualize-a: desde a F134 (ADR 0071), ele compara pixels com `toHaveScreenshot` e usa máscara nas áreas que mudam (data, hora, duração e id).
- Aceite: `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 6 verdes. O modo real é exercitado no teste de integração do CK7.

**F134 · Manutenção: baselines do e2e:visual defasados (achado da F121)**
- dep: F106
- modelo: sonnet
- revisão: não
- arquivos: `e2e/visual/`, `playwright.config.ts` (só o projeto do `e2e:visual`)
- Fazer: os baselines de `epic5-*`, `editor-canvas`, `editor-properties`, `editor-calculate`, `overview` e `epic6-trace-drawer` estão com 11% a 12% de diferença real de tela. Para cada um:
  - achar a tarefa que mudou a tela (`git log` dos componentes) e conferir, pelo `docs/estilos.md` e pela tarefa, que a mudança era esperada;
  - só então regravar.
  Uma diferença que não tenha tarefa por trás é regressão: não regrave, e avise a global.
  Se a tolerância do `e2e:visual` deixou passar 11% de mudança, ajuste-a para um valor que pegue uma mudança real e não pegue ruído de renderização.
- (D45 do front, opção C) O `e2e:visual` hoje só salva as capturas, e a diferença medida é de 0% a 2%. Ele passa a comparar pixels (`toHaveScreenshot`) só nas telas estáveis, com máscara nas áreas que variam (datas, ids, horários) e uma tolerância pequena. As telas que não estabilizam continuam só salvando a captura, listadas no cabeçalho do spec com o motivo.
- Aceite: o relatório lista cada baseline com a tarefa que explica a mudança; o `pnpm e2e:visual` fica verde com a tolerância nova e falha numa mudança de tela feita de propósito numa tela estável; rodar duas vezes seguidas sem mudança não acusa diferença.

**F137 · Manutenção: tipos do e2e checados no `pnpm typecheck` (achado da F135)**
- dep: F106
- modelo: sonnet
- revisão: não
- arquivos: `e2e/`, `package.json` (só o script `typecheck`)
- Fazer: o `tsc -p e2e/support/tsconfig.json` dá 9 erros na main e o `pnpm typecheck` não checa o e2e. Corrigir os 9 (8 antigos em epic-4 e epic-5: `settings` e `batch_source` desatualizados e chaves duplicadas; 1 da F135, o cast do `LEGACY_DRAFT_EMPTY` em `e2e/support/contract.ts`); usar o `LEGACY_DRAFT_EMPTY` num teste ou apagá-lo; pôr o tsconfig do e2e no `pnpm typecheck`.
- Aceite: o `pnpm typecheck` checa o e2e e fica verde; um erro de tipo posto de propósito num spec faz o `pnpm typecheck` falhar.

**F139 · Manutenção: acabamentos agrupados do épico 7 (achados médios e baixos)**
- dep: F131
- modelo: sonnet
- arquivos: `packages/react/src/editor/parameters/`, `packages/react/src/editor/sources/filters/`, `packages/react/src/editor/properties/workflow/`, `packages/react/src/executions/parameter-form/`, `packages/react/src/executions/detail/`, `packages/react/src/executions/list/`, `packages/react/src/editor/layout/EditorScreen.test.tsx`, `packages/react/src/editor/layout/EditorBar.tsx`, `packages/react/src/workflows/overview/WorkflowOverview.tsx`, `packages/react/src/executions/trigger/`, `packages/react/src/catalog/Catalog.test.tsx`, `e2e/epic-2/configurator-and-reset-link.spec.ts`, `packages/react/src/executions/comparison/`, `packages/react/src/notifications/`, `packages/react/src/catalog/datasets/DatasetVariables.test.tsx`, `packages/react/src/executions/schedules/`, `packages/react/src/executions/index.ts`, `packages/react/src/test-cases/`, `packages/react/src/module/workflowsByRole.test.tsx`, `e2e/epic-2/api-key-and-embed.spec.ts`, `packages/react/src/module/`, `docs/adr/0073-formulario-de-parametros-exige-workflow-id-e-modo-agendamento-irmao.md`, e (ratificado pela global) `packages/react/src/executions/records/ExecutionRecords.tsx`, `packages/react/src/editor/layout/EditorBar.test.tsx` e `packages/react/src/workflows/overview/WorkflowOverview.test.tsx`, e `e2e/visual/__screenshots__/` só para as telas que a F139 muda (painel da simulação, Fontes sem `traces.view`, título focável), regravadas depois de a F132 entrar na `main`
- Fazer (a global acrescenta itens aqui enquanto a tarefa estiver pendente):
  - (F123) as setas do seletor Nenhum | Lista | Consulta não gravam no rascunho nem tiram o foco; só a escolha confirmada grava;
  - (F123) as marcas de problema velhas no dataset e na variável da consulta somem quando a análise volta (ADR 0044);
  - (F123) os problemas de `allowed_values` têm lugar na tela enquanto se escolhe a consulta;
  - (F123) o `＠` recusado no `LiteralField` não some quando a análise volta;
  - (F123) o `requestAnimationFrame` do foco é cancelado ao desmontar;
  - (F123) `pre_validation_alert_percent` entra no `SHOWN` do `WorkflowProperties`;
  - (F123) na consulta dos valores permitidos, o texto "A fonte aceita até 20 filtros" passa a falar da consulta, não da fonte.
  - (F124) durante o debounce e a busca em voo, a lista antiga de valores não fica ativa: Enter e as setas não escolhem um valor que não bate com o texto, o `active` não guarda um índice velho, e aparece "Carregando" mesmo com `keepPreviousData`;
  - (F124) no Safari, clicar em "Tentar de novo" ou em "Remover" não fecha o popup antes do clique (`onMouseDown` com `preventDefault` no popup);
  - (F124) o campo de consulta recebe `onBlur` e `touched` como os outros campos;
  - (F124) ir de Relativo para Fixo e voltar para Relativo mantém o relativo escolhido;
  - (F124) o erro do Fixo "tocado" não reaparece ao voltar de Relativo;
  - (F124) o ícone svg usa o token de tamanho, não `14` cru;
  - (F124) o `relativesFor` duplicado usa o de `editor/parameters/parameterRules.ts`.
  - (F125) o erro do Prosseguir some quando a execução sai de `awaiting_decision` (`proceed.reset`, ou mostrar só enquanto aguarda);
  - (F125) o Cancelar do alerta e o do cabeçalho usam uma instância estável do diálogo: o 409 `execution_finished` mostra o erro sem desmontar o diálogo e sem mandar o foco ao `body`;
  - (F125) o diálogo de cancelar, na pré-validação e em `awaiting_decision`, não diz "Os registros já calculados não são entregues", porque nada foi calculado; ele usa um texto próprio dessa fase;
  - (F125) o motivo do CSV na simulação termina com ponto final;
  - (F125) o filtro "Entregue" da lista não traz as simulações "Sem entrega";
  - (F125, D111-global) em Fontes, a cor das contagens segue o valor, com ou sem `traces.view`: `no_match` ou `multiple_rows` > 0 ficam na cor de aviso, e sem a permissão some só o link para os registros;
  - (F125) o `toHaveFocus` de `EditorScreen.test.tsx:279`, que falhou uma vez com a suíte sob carga, passa a esperar o foco (`waitFor`), sem afrouxar o que confere.
  - (F126) a prop `onOpenExecution` do disparo e do diálogo é passada pelo `EditorBar.tsx`, pelo `WorkflowOverview.tsx` e pelas duas ocorrências do `ExecutionList.tsx`, e as execuções da nota de sobreposição viram links que abrem a execução;
  - (F126) a nota de sobreposição some ao mudar um parâmetro por um sinal explícito do formulário, e não pela identidade de `form.formProps.values` do `useParameterForm`;
  - (F126) o JSDoc do `TriggerExecutionDialog` fica curto;
  - (F126) o e2e `epic-2/configurator-and-reset-link.spec.ts:24` e o `catalog/Catalog.test.tsx`, que falharam uma vez com a máquina sob carga, passam a esperar o estado certo (`waitFor` ou `expect.poll`), sem afrouxar o que conferem.
  - (F127) o foco não vai ao `body` quando "Carregar mais registros" some na última página: ele vai para a última linha carregada ou para o título da tabela;
  - (F127) a troca de filtro e a paginação são anunciadas por um `role="status"` sempre montado, inclusive "Nenhum registro"; o Notice de erro da primeira página também é anunciado;
  - (F127) o erro `invalid_data` do filtro oferece "Ver as divergências" (volta ao filtro padrão), e não só "Tentar de novo";
  - (F127) sem `aria-label` no `<dl>` (o mesmo padrão do `RecordTraceDrawer` fica para o épico 15);
  - (F127) testes que faltam: cursor com troca de filtro e resposta tardia, `invalid_cursor`, erro em "Carregar mais" e a gaveta só com `simulations.run`.
  - (F130) a sondagem de 30 s fica pausada enquanto houver um "marcar como lido" pendente, para não desfazer o "lido" otimista;
  - (F130) o `invalidate` do `onSettled` não retoma a sondagem com a lista em erro; só "Tentar de novo" retoma (ADR 0067);
  - (F130) sem portal (`useFluxoPortal` nulo), o popover não abre vazio com `aria-expanded=true`: ele cai no `body` ou não abre;
  - (F130) testes que faltam: marcar como lido com sondagem em voo, troca de sessão e retomada depois de "Tentar de novo";
  - (F130) o `DatasetVariables.test.tsx:103`, que falhou uma vez com a máquina sob carga, passa a esperar o estado certo, sem afrouxar o que confere.
  - (F128) o 409 `draft_conflict`, o `draft_has_problems` e o `schedule_name_taken` no diálogo de edição invalidam a lista e derivam o agendamento do cache, sem repetir o conflito; o `draft_conflict` tem um texto próprio;
  - (F128) a troca de `workflowId` com a lista montada limpa o diálogo e o `changeError`;
  - (F128) o `format.ts` avisa quando o `Intl` não conhece o fuso, em vez de cair em silêncio no fuso do navegador;
  - (F128) o `useScheduleDraft` não troca a revisão sob o diálogo aberto (sem `refetchOnWindowFocus` enquanto ele estiver aberto);
  - (F128) o erro de `recurrence.day` aparece sob o dia, não sob o horário;
  - (F129) o `DeleteReferenceFileDialog` chama `onDeleted` com a marca da sessão (ADR 0015); o diálogo de remoção trava Esc e Cancelar durante a requisição; o cancelamento do envio é anunciado; a "última comparação" ganha o ponto de status (`statusPresentation` exportado pelo `executions/index.ts`);
  - (F129) a ADR 0073 passa a citar o `useParameterForm`, que é o que a F129 usa;
  - (F129) o `workflowsByRole.test.tsx:89`, que falhou uma vez com a máquina sob carga, passa a esperar o estado certo, sem afrouxar o que confere.
  - (F128) o switch Ativo da lista não mostra a mensagem crua da API num 409: o `changeErrorMessage` ganha os códigos de conflito do contrato, com texto próprio;
  - (F129) teste de que o cancelamento do envio no desmonte não invalida a lista quando a marca da sessão muda;
  - (F130) o e2e `epic-2/api-key-and-embed`, que falhou uma vez com a máquina sob carga, passa a esperar o estado certo, sem afrouxar o que confere.
  - (F131) os filtros da `ExecutionList` não zeram ao trocar entre as abas Execuções e Agendamentos;
  - (F131) o "Voltar" do painel volta à origem: `state.from` também em `/executions/schedules` e nos links do sino;
  - (F131) no incorporado, o sino fica na barra das abas (`margin-left: auto`), e não em overlay absoluto que cobre abas em largura estreita;
  - (F131) no incorporado, as duas fileiras de abas com painéis focáveis seguem o fluxo de Tab da ADR 0027;
  - (F131) depois de abrir um alerta, o foco vai para a tela de destino, não volta ao sino (`onCloseAutoFocus` no `notifications/`).
  - (F132) na lista de Testes, em 900 px, o nome de quem enviou o arquivo não quebra no meio da palavra (quebra entre palavras ou reticências);
  - (F132) a nota de sobreposição mostra a data no formato do estilos §10 (com "às" e sem segundos).
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes.

**F140 · Correção: e2e real do épico 6 com a sobreposição do épico 7**
- dep: F132
- modelo: sonnet
- arquivos: `e2e/epic-6/` (menos o `defects-and-abort.spec.ts`, que já é da F132), `e2e/epic-6/support/`
- Fazer: no modo real, os specs do épico 6 que disparam fevereiro na "Campanha de referência" compartilhada (`trigger-and-download`, `roles`, `awaiting-source`, `cancel`, e o `errors-and-trace`, que já usa cópia) deixam de falhar com `409 scope_already_delivered` depois do épico 7: cada um usa uma cópia própria da campanha ou confirma a sobreposição, como o `defects-and-abort.spec.ts` da F132.
- Aceite: `pnpm e2e:real e2e/epic-6` verde duas vezes seguidas no mesmo banco, com o back do épico 7; o modo simulado continua verde.

**F153 · Correção da integração do épico 7: testes reais do arquivo de referência e dos valores permitidos**
- dep: F140
- modelo: sonnet
- arquivos: `e2e/epic-7/reference-file.spec.ts`, `e2e/epic-7/allowed-values.spec.ts`, `e2e/epic-7/support/`
- Fazer: a integração do épico 7 reprovou em dois testes do front no modo real:
  - `reference-file.spec.ts:128` mandava um arquivo com coluna desconhecida e número com vírgula e esperava os dois erros. Pela D102 do back, com erro de cabeçalho as linhas não são lidas (D121-global confirma). O teste passa a usar dois arquivos: um com a coluna desconhecida (só o erro de cabeçalho) e outro com o número com vírgula (o erro por linha e coluna);
  - `allowed-values.spec.ts:45` procurava o dataset "Lojas", mas no back real o nome é "Campanha: lojas". O teste usa o nome real no modo real (o simulado pode manter o próprio).
- Aceite: os dois specs verdes no simulado e no modo real contra o back da `main`; nenhum outro spec muda.

**F133 · Portão do épico 7**
- tipo: portao
- dep: F122, F123, F124, F125, F126, F127, F128, F129, F130, F131, F132, F134, F137, F139, F140, F153
- modelo: sonnet
- Aceite: o mesmo da F106, com as telas do épico 7 provadas pelo `pnpm e2e:visual`.

### Épico 8 — Fonte Múltipla e agregações

As decisões E8-1 a E8-16, o esquema na versão 5, o modo Múltiplo, os filtros com variável e data relativa, o `onde`, a prévia, as contagens e o trace estão no plano do back (`../backend/docs/plano.md`, épico 8, e Contratos, "Fonte Múltipla e agregações"). O contrato é o da B198. Decisões do front, propostas pela sessão global em 2026-11-25:
- **E8-17, onde fica cada coisa:**
  - `editor/sources/source-block/`: o modo Múltiplo nas propriedades do bloco Fonte, e `editor/canvas/NewSourceDialog.tsx` (a escolha do modo ao criar);
  - `editor/sources/filters/`: o valor do filtro com variável do registro e a data relativa;
  - `formula/`: o `onde` no Monaco e no campo simples;
  - `editor/canvas/` e `editor/layers/`: o bloco Múltiplo no canvas, na barra de ferramentas e nas camadas;
  - `editor/preview/`: as contagens do Múltiplo na aba Prévia;
  - `editor/unit-run/`: os itens do Múltiplo no trace do Calcular;
  - `executions/detail/` e `executions/records/`: as contagens no painel (seção Fontes) e os itens no trace guardado.
  - Motivo: ADR 0003 e a mesma divisão das E5-16 a E5-21. Nenhuma vertical nova.
- **E8-18, bloco Fonte no modo Múltiplo:**
  - o controle segmentado do modo passa a **Linear | Múltiplo | Filtro** (estilos §7.2, que já traz o exemplo);
  - **campos, nesta ordem:** Dataset; Nome da lista (mono, com `[]` mostrado depois do nome, sugerido pelo id do bloco); Ligações; Filtros; Ordenação (obrigatória, com a ajuda "Define a ordem dos itens da lista."); Sem itens (Lista vazia | Gerar erro | Descartar o registro); Limite de itens por registro (número, padrão 10.000, com a ajuda "Acima disso, o registro dá erro."); Registro atual (Excluir | Incluir, só quando o dataset é o da fonte do lote, com a ajuda "Excluir evita contar o registro corrente duas vezes."); Saídas, mostradas como campos da lista (`valor_compra[]`);
  - **trocar de modo** com saídas usadas em fórmulas pede confirmação: "As fórmulas que usam as saídas deste bloco vão mostrar problemas até você ajustá-las." (decidido sem base no design);
  - os problemas `multiple_in_link`, `not_visible`, `link_to_calculated`, `filter_type_mismatch` e `duplicate_name` (do nome da lista) aparecem no campo certo, pelo `path`;
  - só leitura: tudo desabilitado, com o motivo.
  - **diálogo de fonte nova** (D49): escolhe o modo e o dataset; no Múltiplo e no Filtro pede também a primeira ligação (variável do registro → coluna do dataset, só pares do mesmo tipo) e, no Múltiplo, a ordenação, porque o contrato recusa o bloco sem elas. O botão de criar fica desabilitado até tudo estar escolhido; o nome da lista é sugerido pelo id do bloco e os outros campos do Múltiplo nascem nos padrões (`empty_list`, 10.000, `exclude`). Sem nenhum par de tipo compatível, o diálogo diz "Nenhuma variável do registro combina com as colunas deste dataset." e não cria.
  - Motivo: design §7 (tabela de configuração) e estilos §7.2. Os textos vêm da D-E8-9 e da D-E8-4.
- **E8-19, canvas e camadas:**
  - o bloco Múltiplo usa a categoria `--fc-cat-multi` (estilos §2), com o tipo "Múltiplo" no cabeçalho;
  - as portas de saída mostram `campo[]` em `mono-12`; a porta da lista mostra `pontuacoes[]`;
  - a barra de ferramentas ganha **Fonte Múltiplo**, com o quadrado da categoria, e o diálogo de fonte nova passa a oferecer os três modos;
  - na árvore de camadas e no painel Variáveis, os campos da lista aparecem com `[]` e o quadrado `cat-multi`;
  - depois de um Calcular, o bloco mostra "2 itens" no lugar dos valores (os valores do canvas, E5-21).
  - Motivo: estilos §2 e §8; design §8 (a referência a um múltiplo leva `[]`).
- **E8-20, filtros com variável e data relativa:**
  - o valor do filtro de um bloco Fonte ganha um seletor **Valor | Variável | Data relativa**, ao lado do botão `@` que já existe (F99);
  - **Variável:** uma busca com as variáveis lidas e visíveis naquele ponto, só do tipo da coluna (inteiro e decimal juntos), em mono;
  - **Data relativa** (só em colunas de data e data e hora; operador "Nos últimos"): "Nos últimos [30] dias antes de [Hoje | @periodo.inicio | …]", com a explicação "Da data − 30 dias até a véspera." (texto ligado à resposta da D-E8-5);
  - a fonte do lote não ganha nada disso (D-E8-6).
  - Motivo: design §6 e §7 (filtros com valor fixo, variável, parâmetro e data relativa).
- **E8-21, `onde` na fórmula:**
  - `onde` e `e` são palavras-chave, em `cat-decision` (estilos §8);
  - depois de `onde`, o autocomplete oferece primeiro os campos da lista da agregação, **sem** `[]`, e depois as variáveis lineares e os parâmetros;
  - os operadores do `onde` vêm do `GET /v1/formula-language` (bloco `where`), nunca fixos no front (E4-17);
  - os problemas `where_outside_aggregation` e os do `onde` sublinham o trecho, como os outros.
  - Motivo: estilos §8 ("palavras-chave em `cat-decision`") e E4-17.
- **E8-22, prévia:**
  - na aba Prévia, o bloco Múltiplo mostra "29 com itens · 19 sem itens · média de 0,98 item por registro · máximo de 2", com ponto e palavra como as outras fontes (F66); `item_limit_exceeded` > 0 aparece em vermelho, com "3 acima do limite";
  - o máximo traz as chaves de exemplo em mono;
  - a amostra mostra os itens com a coluna da chave do registro primeiro;
  - os números vêm da API, no padrão brasileiro, nunca recalculados (E4-24).
  - Motivo: design §6 ("no modo Múltiplo: média e máximo de itens por registro").
- **E8-23, trace do Calcular:** o nó Múltiplo mostra "2 itens" e uma tabela compacta com os itens (até 100; acima disso, "Mostrando 100 de 250 itens.", D-E8-8), com os números no padrão brasileiro e o nulo como "vazio"; os erros `no_items` e `item_limit_exceeded` aparecem no nó, com a mensagem da API.
  - Motivo: design §12 (trace com os múltiplos).
- **E8-24, execuções:**
  - na seção Fontes do painel, o bloco Múltiplo mostra com itens, sem itens, acima do limite, média e máximo, com a cor de aviso quando sem itens ou acima do limite passa de 0 (a regra da D111-global);
  - na gaveta do trace do registro, o nó Múltiplo mostra "2 itens" e o hash; no nível completo, também a tabela dos itens; nos outros, a nota "Os itens só ficam guardados no nível de trace completo.".
  - Motivo: design §12 (níveis do trace) e E7-21 (seção Fontes).

**F141 · Tipos da API do épico 8**
- tipo: contrato
- dep: B198, F133
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/epic-4/support/`, `e2e/epic-5/support/`, `e2e/epic-6/support/`, `e2e/epic-7/support/`, `packages/react/src/editor/draft/` (só a versão gravada passar a 5, como a F122); e, pela D47, só para o ajuste mínimo de tipo do contrato novo: `packages/react/src/editor/parameters/AllowedValuesQueryFields.tsx`, `packages/react/src/editor/preview/PreviewResult.tsx`, `packages/react/src/editor/sources/source-block/SourceBlockProperties.tsx`, `packages/react/src/editor/sources/source-block/labels.ts`, `packages/react/src/editor/sources/filters/`, `packages/react/src/executions/detail/SourceCounts.tsx`, os testes e arquivos de apoio que o `pnpm typecheck` apontar pelo mesmo motivo, `e2e/support/contract-schema.ts` e o spec dele, e `e2e/epic-4/draft-version.spec.ts` (só o número da versão esperada, de 4 para 5)
- Fazer: gerar os tipos do contrato da B198 (`pnpm generate:api`); acrescentar os exemplos do épico 8 ao contrato simulado do e2e; passar **todas** as definições do simulado (épicos 4 a 7) à versão 5, validadas contra o esquema (ADR 0060); o editor lê rascunhos nas versões 1 a 5 e grava sempre a 5, pela constante única da F117. Nada de mascarar no componente com `?? []`.
  - (D47) o ajuste fora das pastas de tipos é só de tipo: `anchor: null` gravado pelo editor nos filtros, `mode` estreitando o `SourceNode`, campos novos nulos ou vazios onde o contrato pede. Sem cast, sem `any`, sem `?? []` para mascarar, e nenhum comportamento novo: a interface do Múltiplo, da data relativa e dos itens fica com a F142 a F148.
  - (achado da B185, D53 do back) a B185 mudou o texto de 3 exemplos dos valores permitidos no `contracts/openapi.yaml`; se o simulado ou o `e2e/support/contract.ts` copia esses exemplos, alinhar com o contrato novo.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; o `pnpm e2e` dos épicos 4 a 7 verde no simulado; um teste que abre um rascunho v4 e grava v5; `git grep` não acha outra versão gravada fixa no editor.

**F142 · Editor: bloco Fonte no modo Múltiplo**
- dep: F141
- modelo: opus
- arquivos: `packages/react/src/editor/sources/source-block/`, `packages/react/src/editor/canvas/NewSourceDialog.tsx`, `packages/react/src/editor/canvas/NewSourceDialog.test.tsx` (novo), `packages/react/src/editor/canvas/WorkflowCanvas.tsx` (só para o bloco nascer no modo escolhido no diálogo, D50), e (só se ainda faltar) a exportação em `packages/react/src/editor/sources/index.ts`
- Fazer (E8-18): o modo Múltiplo nas propriedades do bloco Fonte, com os campos, a ordem e os textos da E8-18; o Registro atual só com o dataset da fonte do lote; a confirmação ao trocar de modo; o diálogo de fonte nova com os três modos; os problemas no campo pelo `path`; o só leitura.
- Aceite: testes de criar um Múltiplo pelo diálogo; de cada campo gravando no rascunho no formato do contrato (`list_name`, `no_items`, `row_limit`, `current_record`); do limite fora de 1 a 10.000 recusado no front; do Registro atual escondido em outro dataset e visível no da fonte do lote; da troca Linear → Múltiplo com a confirmação; de cada problema no campo; e do só leitura. Os testes da F64 seguem verdes.

**F143 · Editor: filtros com variável do registro e data relativa**
- dep: F141, F142
- modelo: opus
- arquivos: `packages/react/src/editor/sources/filters/`, e (D48) `packages/react/src/editor/sources/source-block/SourceBlockProperties.tsx` só na ligação do componente de filtros (passar as variáveis do registro e deixar de gravar `anchor: null` fixo), na tentativa 2, depois que a F142 entrar na main; e (D51) a linha 318 de `SourceBlockProperties.multiple.test.tsx`, só o papel de `textbox` para `combobox`, porque `values: ['loja_id']` passou a ser variável do registro
- Fazer (E8-20): o seletor Valor | Variável | Data relativa nos filtros do bloco Fonte (nos três modos), com a busca das variáveis visíveis do tipo e o "Nos últimos N dias antes de …" com a âncora Hoje ou um parâmetro de data (ou `.inicio` e `.fim` de um período); o envio no formato do contrato (`values` com o nome; `last_days` com `anchor`); os problemas no campo; a fonte do lote sem as opções novas.
- Aceite: testes de escolher uma variável (só as do tipo, inclusive inteiro com decimal); da data relativa com "Hoje" e com `@periodo.inicio` (o envio é `{"operator": "last_days", "values": ["30"], "anchor": "@periodo.inicio"}`); de N fora de 1 a 3.650 recusado; da data relativa só em colunas de data; de cada problema no campo; da fonte do lote sem as opções; os testes da F64 e da F99 seguem verdes. Escolhas de tela confirmadas (D48): um seletor "Comparar com" por filtro; a data relativa começa em 30 dias e "Hoje"; "Data relativa" some fora das colunas de data; o seletor de operador some na data relativa.

**F144 · Fórmula: `onde` nas agregações**
- dep: F141
- modelo: opus
- arquivos: `packages/react/src/formula/`
- Fazer (E8-21): `onde` e `e` como palavras-chave no realce; o autocomplete depois de `onde` (os campos da lista sem `[]`, depois os lineares e os parâmetros); os operadores do bloco `where` do `formula-language`; os problemas novos sublinhados; o mesmo no campo simples (sem Monaco).
- Aceite: testes do realce; do autocomplete dentro de `SOMA(valor_compra[] * taxa[] onde |)` (oferece `campanha_id`, `valor_compra` e `taxa` sem `[]`, antes dos lineares); dos operadores lidos da API (um operador a menos na resposta simulada some da lista); do `where_outside_aggregation` sublinhado; e do campo simples. Os testes da fórmula do épico 4 e da F99 seguem verdes.

**F145 · Canvas e camadas: o bloco Múltiplo**
- dep: F141
- modelo: opus
- arquivos: `packages/react/src/editor/canvas/` (menos o `NewSourceDialog.tsx`, da F142), `packages/react/src/editor/layers/`, `packages/react/src/editor/definition/nodes.ts` (D50); e (D52) `packages/react/src/editor/definition/index.ts` (só exportar `nodeVariableNames`), `packages/react/src/editor/sources/source-block/sourceNode.ts` (só o `sourceNameCounts` chamar o `variableNameCounts`) e `packages/react/src/editor/Editor.sources.test.tsx` (só o botão "Fonte Múltiplo" na lista esperada)
- Fazer (E8-19): o bloco Múltiplo com a categoria `cat-multi` e o tipo "Múltiplo"; as portas com `[]`; **Fonte Múltiplo** na barra de ferramentas; as camadas e o painel Variáveis com os campos da lista; "2 itens" no bloco depois do Calcular.
  - (achado da F142) o `blockKindLabel` de `editor/canvas/messages.ts` diz "Fonte Linear" para o Múltiplo: passa a dizer "Fonte Múltiplo" (e "Fonte Filtro" no Filtro, se ainda não disser), com teste.
  - (D50, pendência da F142) o `editor/definition/nodes.ts` passa a contar o nome da lista e os campos do Múltiplo, para o aviso de nome repetido e a contagem do Delete no canvas; com teste de cada um.
  - (D52) o editor não tem painel Variáveis: os campos da lista aparecem nas camadas, e isso cumpre o item da E8-19. O cabeçalho e o nome acessível dizem "Fonte Múltiplo", como "Fonte Linear".
- Aceite: testes do bloco (cor, tipo e portas), da barra de ferramentas criando um Múltiplo, das camadas com o ícone e os campos `[]`, e do "N itens" depois de um Calcular (some na próxima edição, E5-21); a ligação desenhada vem da referência, como sempre (E4-9). Os testes da F65 e da F68 seguem verdes.

**F146 · Prévia: média e máximo de itens**
- dep: F141
- modelo: sonnet
- arquivos: `packages/react/src/editor/preview/`
- Fazer (E8-22): as contagens do Múltiplo na aba Prévia, com o máximo e as chaves de exemplo, o "acima do limite" e a amostra de itens com a chave do registro.
- Aceite: testes com a prévia do exemplo do contrato ("29 com itens · 19 sem itens · média de 0,98 item por registro · máximo de 2"); com `item_limit_exceeded` 3 em vermelho; com nenhum registro no bloco (média "—"); e a amostra com a chave primeiro. Os testes da F66 seguem verdes.

**F147 · Calcular: os itens do Múltiplo no trace**
- dep: F141
- modelo: sonnet
- arquivos: `packages/react/src/editor/unit-run/`
- Fazer (E8-23): o nó Múltiplo no resultado do Calcular, com a contagem, a tabela dos itens (até 100, com a nota do corte), o nulo como "vazio" e os erros `no_items` e `item_limit_exceeded` no nó. A tabela de itens chega às Execuções pela render prop do `UnitRunResult`, porque `executions` não importa `editor` (ADR 0062); foi o que a F148 fez.
- Aceite: testes com o registro (1, 1) do exemplo do contrato (2 itens, "200,00" e "100,00", na ordem da API); com 101 itens (a nota "Mostrando 100 de 101 itens."); com `item_limit_exceeded`; com `no_items`; e o teclado da tabela. Os testes da F67 seguem verdes.

**F148 · Execuções: o Múltiplo em Fontes e no trace do registro**
- dep: F141, F147
- modelo: sonnet
- arquivos: `packages/react/src/executions/detail/`, `packages/react/src/executions/records/`
- Fazer (E8-24): os campos do Múltiplo na seção Fontes (com a cor de aviso da D111-global) e o nó Múltiplo na gaveta do trace (contagem e hash; a tabela de itens da F147 só no nível completo; a nota nos outros níveis).
- Aceite: testes das Fontes com o exemplo do contrato; das cores com sem itens e acima do limite; da gaveta no `standard` (com a nota) e no `full` (com a tabela); e do `no_items` nos grupos de erro. Os testes da F118 e da F125 seguem verdes.

**F149 · Integração do épico 8: interface pública, simulado e glossário**
- dep: F142, F143, F144, F145, F146, F147, F148
- modelo: sonnet
- arquivos: `packages/react/src/editor/index.ts`, `packages/react/src/module/`, `e2e/support/` (a API simulada responde a análise, a prévia e o Calcular da "Campanha de referência — histórico" com os exemplos do contrato), `docs/glossario.md`, `README.md`, `.changeset/`, e `e2e/visual/__screenshots__/` só para as telas que mudam pelo modo Múltiplo (o relatório lista as telas)
- Fazer: ligar as peças do épico no editor e no módulo (o diálogo de fonte nova, a barra de ferramentas, as propriedades, a Prévia, o Calcular e o painel); a API simulada com o workflow do histórico; os nomes novos no glossário (Fonte Múltiplo, lista, item, `onde`, data relativa, âncora, registro atual), com um changeset `minor`.
- Aceite: um teste de ponta a ponta no editor simulado: criar um Múltiplo, ligar, escrever `EXISTE(pontuacoes[] onde campanha_id = 1)` na Tabela, ver a Prévia e o Calcular; `pnpm build` verde; o Auditor vê o bloco e o trace só para leitura.

**F150 · Testes ponta a ponta do épico 8**
- dep: F149
- modelo: opus
- arquivos: `e2e/epic-8/` (nova), `e2e/support/`, `e2e/visual/`, `README.md`, e (D53) `e2e/epic-7/support/simulation.ts`, só para um ponto de injeção opcional no construtor (motor, catálogo e workflows semeados); sem o parâmetro, o épico 7 não muda e os e2e dele seguem verdes; e (D51 do front) `e2e/epic-4/connection-test-limit.spec.ts`
- Fazer: **todos** os fluxos do épico 8 do plano global ("Fluxos ponta a ponta" e "Roteiro de teste"), no modo simulado. A lista abaixo é o mínimo (D30):
  - (movido da F151 pela D51 do front; achados do portão F133, rodada 2) o comentário do cast via `unknown` do `EXAMPLE_DRAFT_DEFINITION` em `e2e/support/contract.ts` sai, porque o `Draft` já traz `batch_source`; o `e2e/epic-4/connection-test-limit.spec.ts` (projeto `real-limit`), que falhou duas vezes no modo real, é investigado: corrigir se for do teste, registrar no relatório se for ambiente.
  - abrir a "Campanha de referência — histórico", ver o bloco "Pontuações anteriores" e a Prévia com fevereiro de 2026 (29 com itens, 19 sem itens, média 0,98, máximo 2);
  - Calcular (1, 1), (2, 2), (5, 1) e (17, 2), com os itens e os valores da tabela de Contratos;
  - executar o lote com fevereiro de 2026 e ver as Fontes no painel; baixar o CSV;
  - na tela Testes, enviar o `expected_history.csv` e **Simular**: 100% iguais;
  - numa cópia, o limite 1 e o Calcular de (1, 1) com o erro; o Sem itens "Descartar o registro" e o Calcular de (3, 1) ignorado;
  - escrever um `onde` errado e ver o problema; o `onde` fora de agregação;
  - uma execução com o trace completo, com os itens na gaveta, e uma com o padrão, com a nota;
  - as telas do épico 8 (propriedades do Múltiplo, filtro com data relativa, autocomplete do `onde`, Prévia, Calcular e gaveta do trace) no `pnpm e2e:visual`, nos dois temas e nas faixas de largura do estilos §15.
  - **No modo real:**
    - o `FLUXO_BACKEND_DIR` dá o `tests/fixtures/reference_campaign/expected_history.csv`;
    - as mudanças de limite, de Sem itens e de nível do trace são feitas em cópias do workflow do histórico, criadas pelo teste, para não cruzar a sobreposição (E7-6) nem mudar a campanha que os outros specs usam.
- Aceite: `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 7 verdes. O modo real é exercitado no teste de integração do CK8.

**F151 · Manutenção: acabamentos agrupados do épico 8 (achados médios e baixos)**
- dep: F149
- modelo: sonnet
- arquivos: (a global preenche ao acrescentar cada item, sem sobrepor uma tarefa do épico que ainda esteja rodando) `packages/react/src/editor/formula/parameters.ts`, e o teste da F99 que usa o `formulaSegments`, `packages/react/src/editor/sources/source-block/SourceBlockProperties.tsx` e os testes dele, `packages/react/src/editor/sources/filters/filters.css`, `packages/react/src/editor/sources/filters/filters.css.test.ts` (novo), `packages/react/src/module/executionsByRole.test.tsx`
- Fazer (a global acrescenta itens aqui enquanto a tarefa estiver pendente): os achados médios e baixos dos verificadores e revisores das tarefas F141 a F150, um item por achado, com a tarefa de origem entre parênteses.
  - (F143 e F145) o `module/executionsByRole.test.tsx` falha com a máquina carregada e passa isolado: fica determinístico (espera pelo elemento, não pelo tempo), sem afrouxar o que confere.
  - (achado da F143) em `editor/sources/filters/filters.css`, a coluna de `96px` da `.fc-filters-relative` e os outros px crus do arquivo passam a usar os tokens do `estilos.md` (o teste é o lint de estilo, ou uma conferência de que o arquivo não tem px crus).
  - (achado da F142) a confirmação da troca de modo do bloco Fonte usa as `dependencies` da última análise sem esperar a análise em curso; com uma análise pendente, ela espera o resultado (ou confere as fórmulas do rascunho atual) antes de decidir se avisa, com teste da troca logo depois de uma edição.
  - (achado da F144) o `formulaSegments` de `editor/formula/parameters.ts` ficou sem uso em produção: sai, com o teste da F99 que só ele usa ajustado (sem perder o que o teste confere do resto).
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes.

**F154 · Correção: as sugestões do editor de fórmula no navegador**
- dep: F150
- modelo: opus
- arquivos: `packages/react/src/formula/loadMonaco.ts`, `packages/react/src/formula/` (só o que o carregamento pedir), `e2e/epic-8/where-problems.spec.ts`, `e2e/visual/`, `docs/adr/` (ADR nova que complementa a 0037), `packages/react/src/formula/monacoContributions.ts` (novo) e (D54 da frente) `packages/react/vite.config.ts`, só para a fonte `codicon` ir no pedaço `monaco`, carregado sob demanda, e não no `styles.css`
- Fazer (achado da F150, D da frente): o `loadMonaco.ts` importa só `monaco-editor/editor/editor.api`, sem as contribuições do editor, e nenhuma lista de sugestões abre no navegador (nem nos épicos 4 e 6). Importar as contribuições que o editor de fórmula usa: sugestões, correções rápidas, hover e o que mais o produto já usa. Importar só essas, não o pacote inteiro, e medir o tamanho do pacote antes e depois. A ADR nova registra a escolha e o tamanho, complementando a 0037.
  - (D54 da frente) o corpo do teste do autocomplete em `where-problems.spec.ts` (aceite vindo da F150) é reescrito com a mesma intenção: o `\b` fora da template string, o papel do item que o Monaco usa no Windows (`listitem` ou `option`) e o texto digitado que mostra todos os campos da lista; no mesmo arquivo, os e2e do nome simples (épico 4) e do hover. A permissão da frente negou essa edição: ela só acontece depois que o dono liberar na sessão do front.
- Aceite: o `test.fixme` do autocomplete em `e2e/epic-8/where-problems.spec.ts` vira teste normal e passa: digitar dentro de `SOMA(... onde ` oferece os campos da lista. Um e2e mostra a lista abrindo para um nome simples (épico 4) e a correção rápida, ou o hover, se o produto oferecer. A captura entra no `pnpm e2e:visual`. `pnpm typecheck`, `pnpm lint`, `pnpm build` e `pnpm test` verdes, com o tamanho do pacote no relatório.

**F155 · Correção: itens do Múltiplo formatados na Prévia e no trace da execução**
- dep: F150
- modelo: sonnet
- arquivos: `packages/react/src/editor/preview/`, `packages/react/src/executions/records/MultipleItems.tsx` e os testes deles; e (D da frente na F155) `packages/react/src/module/screens.tsx` e, se preciso, `packages/react/src/editor/unit-run/UnitRunResult.tsx`: o `renderRecordTrace` busca no catálogo (`useDatasetVariables`) os tipos das variáveis dos blocos Múltiplo e os passa como `symbols`; `executions` não muda e não importa `editor`; e `packages/react/src/module/epic8ByRole.test.tsx` (da F149), só para afirmar o item formatado no lugar do cru e o caso da variável que sumiu do catálogo
- Fazer (achado médio da F150): na Prévia e na gaveta do trace da execução, os itens do Múltiplo saem crus como a API escreve (`200.00`, `2026-01-10`). Passam a usar o mesmo `formatValue` do Calcular (`RecordItemsTable`), pelo tipo de cada campo (`200,00`, `10/01/2026`), sem `executions` importar `editor` (ADR 0062). Se o formatador estiver só no `editor`, ele chega por prop ou por um módulo compartilhado que as duas verticais já possam usar.
- Aceite: testes de um decimal e de uma data de item na Prévia e no trace, formatados como no Calcular; o nulo segue como "vazio".

**F152 · Portão do épico 8**
- tipo: portao
- dep: F141, F142, F143, F144, F145, F146, F147, F148, F149, F150, F151, F154, F155
- modelo: sonnet
- Aceite: o mesmo da F133, com as telas do épico 8 provadas pelo `pnpm e2e:visual`.

### Épico 9 — Bloco de Estado e extrato

As decisões E9-1 a E9-20, o esquema na versão 6, o recurso Estado, a trava, o extrato, o ajuste, a simulação de cascata e o trace estão no plano do back (`../backend/docs/plano.md`, épico 9, e Contratos, "Bloco de Estado e extrato"). O contrato é o da B215. Decisões do front, propostas pela sessão global em 2026-11-27 (as marcadas "Qn" esperam a resposta do dono no `duvidas.md` do épico 9):
- **E9-21, onde fica cada coisa:**
  - `editor/states/` (novo): as propriedades do bloco de Estado, o diálogo do bloco novo e o diálogo do estado novo (criar e editar a definição);
  - `formula/`: os nomes `estado`, `estado_antes` e `estado_depois`, cada um só no campo em que vale;
  - `editor/canvas/` e `editor/layers/`: o bloco de Estado no canvas, na barra de ferramentas e nas camadas;
  - `editor/preview/` e `editor/unit-run/`: o Estado na Prévia e no Calcular;
  - `executions/`: os estados `awaiting_state` e `applying_state`, a seção Estado do painel e o nó de Estado na gaveta do trace;
  - `states/` (a vertical que já existe vazia): `states/api/`, `states/list/`, `states/detail/`, `states/statement/`, `states/adjustment/` e `states/cascade/`, com a ADR 0081;
  - `module/`: o item **Estados** no menu, as rotas e o `<States>`.
  - Motivo: ADR 0003 (a vertical nasce da tela: a tela do Estado é do design §15) e a divisão da E8-17. O editor cria o estado pela rota do workflow (`POST /v1/workflows/{id}/states`) dentro da própria vertical, sem importar `states/`.
- **E9-22, bloco de Estado no editor:**
  - **diálogo do bloco novo** ("Novo bloco de Estado"): escolhe um estado do workflow (`GET /v1/workflows/{id}/states`) ou **Novo estado…**, que abre o diálogo do estado novo; o bloco nasce com o id sugerido pelo nome, a chave já ligada quando há uma variável visível com o nome e o tipo da parte, uma saída `{id}_depois` = `estado_depois` do tipo do estado e a regra vazia (a análise mostra "A fórmula está vazia"). O botão **Criar bloco** fica desabilitado, com o motivo, até o estado estar escolhido;
  - **diálogo do estado novo** ("Novo estado"): Nome; Tipo (Texto, Inteiro, Decimal, Data, Data e hora, Verdadeiro ou falso) e Casas no decimal; Chave, num controle segmentado **Global | Por chave**, com até 3 partes (nome em mono e tipo Texto, Inteiro ou Data); Valor inicial, num segmentado **Valor fixo | De um dataset** (o fixo no padrão brasileiro; o dataset com a variável do valor, uma variável por parte da chave, do mesmo tipo, e filtros só com valores fixos). A ajuda diz "O valor inicial só vale enquanto o estado (ou a chave) ainda não tem valor." O tipo e a chave aparecem como só leitura ao editar um estado que já existe, com "Para mudar o tipo ou a chave, crie outro estado.";
  - **propriedades do bloco, nesta ordem:** Nome do bloco; Estado (o nome, o tipo e "Global" ou "Por chave: cliente_id", com **Editar estado** e, com `states.view`, o link "Abrir estado"); Chave (uma linha por parte: `cliente_id` ← variável, só as lineares visíveis do tipo); Regra de atualização (fórmula, com a ajuda "Use estado para o valor antes deste registro."); Saídas (nome em mono, tipo, casas e fórmula, com a ajuda "Use estado_antes e estado_depois."); Arredondamento (Herdar do workflow, Meio para cima, Meio para o par, Cortar);
  - os problemas novos (`unknown_state`, `state_from_other_workflow`, `duplicate_state`, `state_key_mismatch`, `state_key_type_mismatch`, `state_symbol_not_allowed`, `state_symbol_shadows_variable`, `state_update_uses_state`, `state_outside_root`) aparecem no campo certo, pelo `path`;
  - só leitura: tudo desabilitado, com o motivo; sem `workflows.edit`, sem **Novo estado** nem **Editar estado**.
  - Motivo: design §8 (tabela do bloco de Estado), §14 e estilos §7.2 (segmentado). Os textos das ajudas são decididos sem base no design.
- **E9-23, fórmula:** `estado` só é oferecido no autocomplete da Regra de atualização, e `estado_antes` e `estado_depois` só nas fórmulas das Saídas, lidos dos `symbols` da análise (`origin: "state_value"` com o `scope`), nunca fixos no front (E4-17). Eles aparecem com o tipo do estado e o quadrado `cat-state`. Fora desses campos, não são sugeridos.
  - Motivo: E4-17 e estilos §8 (autocomplete com o quadrado da categoria de origem).
- **E9-24, canvas e camadas:**
  - o bloco de Estado usa a categoria `--fc-cat-state` (estilos §2.4), com o tipo "Estado" no cabeçalho; as portas de saída mostram as saídas em `mono-12`;
  - a barra de ferramentas ganha **Estado**, com o quadrado da categoria, que abre o diálogo do bloco novo;
  - nas camadas, o bloco aparece com o quadrado `cat-state`;
  - depois de um Calcular, o bloco mostra "1.000,00 → 976,66" no lugar dos valores (os valores do canvas, E5-21);
  - o bloco só nasce no grupo raiz: dentro de um grupo, a ferramenta fica desabilitada, com "O bloco de Estado só vale fora dos grupos.".
  - Motivo: estilos §2.4 e §8.
- **E9-25, Prévia e Calcular:**
  - **Prévia:** uma linha por bloco de Estado: "Orçamento da campanha: começa em 1.000,00 · termina em 0,00 · 48 registros aplicados" (global) ou "Teto por cliente: 8 chaves · 48 registros aplicados" (por chave), com "valor inicial" quando o estado ainda não tem valor, e a nota "A prévia não altera o estado.";
  - **Calcular:** o nó de Estado mostra "Antes 1.000,00 · depois 976,66", com o badge neutro "valor inicial" quando `initial`, as saídas e a nota "O Calcular não altera o estado."; os erros `null_state_key`, `state_no_initial_value` e os da regra aparecem no nó, com a mensagem da API; o `409 state_initial_value` aparece como erro da aba, com a mensagem.
  - Os números vêm da API, no padrão brasileiro, nunca recalculados (E4-24).
  - Motivo: design §8 ("Leitura") e §12; E9-13 do back.
- **E9-26, execuções:**
  - **status** (estilos §7.3): `awaiting_state` = "Aguardando estado", ponto `amber-700` sem pulsar; `applying_state` = "Calculando", pulsando; a lista e o filtro de status ganham os dois;
  - **fases do painel:** "Aplicação do estado" entre o cálculo e a entrega, com "chunk 2 de 3" durante a aplicação;
  - **espera:** a nota "Aguardando a execução 3f2a1c terminar de aplicar o estado Orçamento da campanha.", com o link para ela;
  - **seção Estado** do painel (com `executions.view`): por estado, "Orçamento da campanha · 1.000,00 → 0,00 · 48 registros · versão 49" (global) ou "Teto por cliente · 8 chaves · 48 registros" (por chave), com o link "Abrir estado" para quem tem `states.view`; antes da transação final, "provisório"; na simulação, "Simulação: o estado não mudou."; abortada ou cancelada, "O estado não mudou.";
  - **Cancelar** desabilitado depois da transação final, com o motivo "O estado já foi aplicado.", e o `409 state_already_applied` com o texto da API;
  - **gaveta do trace:** o nó de Estado com antes, depois e a versão; num registro com erro, "não aplicado" e "O registro deu erro, e o estado não mudou."; no nível mínimo, a nota de sempre.
  - Motivo: design §10 (estados da execução) e estilos §7.3.
- **E9-27, tela Estados** (menu do tenant, depois de Execuções, com `states.view`; design §15):
  - **lista** no estilo dos deploys (estilos §7.6): nome (`heading-14`) e "Global · Decimal, 2 casas · Campanha de referência — orçamento"; o valor atual em mono (ou "8 chaves"); "versão 49 · há 2 h"; "● Aplicando" (âmbar, pulsando) enquanto uma execução segura a trava; "Ainda sem valor" quando o estado não tem valor; **Filtrar por nome**;
  - **vazio:** "Nenhum estado ainda" · "Crie um bloco de Estado no editor de um workflow." · **Abrir workflows**;
  - **tela do Estado:** título com o nome; a linha "Global · Decimal, 2 casas · usado por Campanha de referência — orçamento" (link); a caixa **Valor atual** (valor grande em mono, "versão 49 · atualizado há 2 h"), com **Ajustar valor** (principal) e **Simular cascata** (secundário); a caixa **Valor inicial** ("De campanha.campanhas, orcamento_total, onde id = 1" ou "Valor fixo: 200,00", com a nota "Usado só enquanto o estado (ou a chave) ainda não tem valor.");
  - **por chave:** a tabela **Valores por chave** (Chave em mono · Valor · Versão · Atualizado · **Ajustar valor** por linha), com **Filtrar por chave**;
  - **Extrato:** a tabela Versão (mono) · Origem · Registro (mono) · Antes · Depois · Quando · Quem · Motivo, da mais nova para a mais velha, com **Carregar mais**; origens "Valor inicial", "Execução 3f2a1c" (link), "Ajuste" e "Ajuste pela cascata"; o filtro segmentado **Tudo | Execuções | Ajustes**; no estado por chave, o filtro pela chave; vazio: "Nenhuma linha no extrato" · "O extrato começa na primeira execução que aplicar o estado.";
  - carregando, erro e desabilitado com motivo como no estilos §14.
  - Motivo: design §15 ("tela por estado com valor atual, versão, extrato, 'Ajustar valor' (com motivo) e 'Simular cascata'") e §8 (colunas do extrato).
- **E9-28, Ajustar valor** (estilos §7.7, "Modal de confirmação com motivo"; §13, rótulo único):
  - o modal "Ajustar valor" mostra o valor atual e a versão (e a chave, no estado por chave), o campo **Novo valor** (no padrão brasileiro, com as casas do tipo) e o **Motivo** obrigatório (até 500 caracteres, com o contador);
  - **Ajustar valor** fica desabilitado com o motivo ao lado: "Escreva o motivo.", "O novo valor é igual ao atual." ou "Use no máximo 2 casas.";
  - sem `states.adjust`, o botão não aparece; com a trava presa, fica desabilitado com "A execução 3f2a1c está aplicando este estado."; sem valor, com "O estado ainda não tem valor: ele nasce na primeira execução.";
  - `409 state_version_conflict` → "O valor mudou desde que você abriu (agora 120,00, versão 51). Confira e ajuste de novo.", com o valor atual recarregado; `409 state_locked` → o texto da API;
  - depois do ajuste, o modal fecha, o valor e o extrato se atualizam, e a linha nova fica destacada.
- **E9-29, Simular cascata:**
  - o diálogo pede a **Execução de partida** (lista de `GET /v1/states/{id}/applications`, com "27/11 14:05 · fev/2026 · 1.000,00 → 0,00"), o **Valor antes desta execução** e, no estado por chave, a **Chave**; **Simular cascata** fica desabilitado com o motivo até tudo estar preenchido; o `409 cascade_needs_trace` lista as execuções sem trace, com o texto da API;
  - a tela da simulação (`/states/:id/cascades/:cascadeId`): o andamento ("Simulando o passo 2 de 3"); os passos em lista ("Execução 3f2a1c · fev/2026" com "original 500,00 → 0,00" e "simulado 2.500,00 → 585,60" e "48 mudam · 0 iguais"; o ajuste como "Ajuste de 27/11 por Ana: +500,00"); **Ver registros** por passo, só com `traces.view` ou `simulations.run`;
  - o **resultado:** "Valor atual 0,00 · pela simulação 585,60 · diferença +585,60", com **Ajustar valor** pré-preenchido (valor 585,60 e o motivo "Correção pela simulação de cascata de 27/11/2026.", editável); sem diferença, "O valor atual já é o da simulação.", sem ação; com `stale`, a nota "O estado mudou depois desta simulação. Simule de novo para ajustar." e **Simular de novo**; falha, a nota de erro com a mensagem;
  - **Ver registros:** a tabela Registro · Antes · Depois · Campos que mudam (original → simulado), com o filtro "Só os que mudam".
  - Motivo: design §8 ("mostra qual seria o valor atual correto e propõe um ajuste") e §15 ("Simular cascata"). A tela da cascata é decidida sem base no design (Q9).
- **E9-30, módulo e interface pública:** a rota `/states` (lista), `/states/:id` e `/states/:id/cascades/:cascadeId`; o item **Estados** no menu do tenant, depois de **Execuções** (design §15: Início, Workflows, Execuções, Estados…); a aba Estados no incorporado; o `<States>` exportado, que funciona sozinho como os outros componentes por tela (F38), e `screen="states"` no `<FluxoCalculo>`.
  - Motivo: design §15 e Contratos do front ("Componentes por tela").

**F156 · Tipos da API do épico 9**
- tipo: contrato
- dep: B215, F152
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/epic-4/support/`, `e2e/epic-5/support/`, `e2e/epic-6/support/`, `e2e/epic-7/support/`, `e2e/epic-8/support/`, `e2e/support/history-campaign.ts`, `e2e/support/history-fixtures.ts`, `e2e/support/history-simulation.ts`, `packages/react/src/editor/draft/` (só a versão gravada passar a 6, como a F141); e, pela D47, só para o ajuste mínimo de tipo do contrato novo, os componentes e testes que o `pnpm typecheck` apontar (o `ExecutionStatus` com os dois estados novos nos mapas de rótulo, o `SourceNode` e os nós estreitados pelo `type`), `e2e/support/contract-schema.ts` e o spec dele, e `e2e/epic-4/draft-version.spec.ts` (só o número da versão esperada, de 5 para 6)
- Fazer: gerar os tipos do contrato da B215 (`pnpm generate:api`); acrescentar os exemplos do épico 9 ao contrato simulado do e2e; passar **todas** as definições do simulado (épicos 4 a 8) à versão 6, validadas contra o esquema (ADR 0060); o editor lê rascunhos nas versões 1 a 6 e grava sempre a 6, pela constante única da F117. Nada de mascarar no componente com `?? []`.
  - (D47) o ajuste fora das pastas de tipos é só de tipo: os dois estados novos com um rótulo provisório igual ao de "Calculando" nos mapas exaustivos, o nó `state` ignorado onde o editor ainda não o conhece. Sem cast, sem `any` e nenhum comportamento novo: a interface do Estado fica com a F157 a F164.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; o `pnpm e2e` dos épicos 4 a 8 verde no simulado; um teste que abre um rascunho v5 e grava v6; `git grep` não acha outra versão gravada fixa no editor.

**F157 · Fórmula: os nomes do Estado em cada campo**
- dep: F156
- modelo: opus
- arquivos: `packages/react/src/formula/`
- Fazer (E9-23): o editor de fórmula (Monaco e campo simples) recebe o campo em que está (regra ou saída de um bloco de Estado, com o `node_id`) e oferece só os símbolos `state_value` daquele bloco e daquele `scope`, com o tipo e o quadrado `cat-state`; fora disso, nunca os oferece; os problemas `state_symbol_not_allowed` e `state_symbol_shadows_variable` sublinham o trecho.
- Aceite: testes do autocomplete na regra (oferece `estado`, com "decimal" e o quadrado `cat-state`, e não `estado_antes`); numa saída (oferece `estado_antes` e `estado_depois`, e não `estado`); num Cálculo comum (não oferece nenhum dos três); de outro bloco de Estado (não oferece os nomes do primeiro); com a análise sem o símbolo (nada é oferecido, nunca fixo no front); do sublinhado de `state_symbol_not_allowed`; e do campo simples. Os testes da fórmula dos épicos 4, 6 e 8 seguem verdes.

**F158 · Editor: bloco de Estado — propriedades, bloco novo e estado novo**
- dep: F156, F157
- modelo: opus
- arquivos: `packages/react/src/editor/states/` (novo), `packages/react/src/editor/properties/` (só o ramo do tipo `state` no painel), e (só se ainda faltar) a exportação em `packages/react/src/editor/index.ts` do diálogo do bloco novo, para a F159
- Fazer (E9-22): o diálogo do bloco novo, o diálogo do estado novo (criar e editar pela rota do workflow e pelo `PUT /v1/states/{id}`), as propriedades do bloco na ordem e com os textos da E9-22, a chave com as variáveis lineares visíveis do tipo, a regra e as saídas com o campo certo da F157, os problemas no campo pelo `path` e o só leitura.
- Aceite: testes de criar um estado global de dataset (o envio no formato do contrato: `initial_value` com `kind: "dataset"`, `variable_id`, `key_variable_ids` vazio e o filtro `id = 1`); de criar um por chave com valor fixo 200,00 (o envio é `"200.00"`); de "200,001" recusado no front, sem arredondar; do nome repetido (`409 state_name_taken` no campo Nome); do tipo e da chave só leitura ao editar; de criar o bloco com a saída padrão e a chave ligada sozinha; de cada campo gravando no rascunho (`state_id`, `key`, `update`, `outputs`, `rounding_mode`); de cada problema da E9-22 no campo; e do só leitura. Os testes da F64 e da F142 seguem verdes.

**F159 · Canvas e camadas: o bloco de Estado**
- dep: F158
- modelo: opus
- arquivos: `packages/react/src/editor/canvas/`, `packages/react/src/editor/layers/`, `packages/react/src/editor/definition/nodes.ts` (os nomes das saídas do bloco de Estado na contagem de nomes e no Delete), `packages/react/src/editor/Editor.sources.test.tsx` (só o botão "Estado" na lista esperada)
- Fazer (E9-24): o bloco com a categoria `cat-state` e o tipo "Estado", as portas das saídas, **Estado** na barra de ferramentas abrindo o diálogo da F158, a ferramenta desabilitada dentro de um grupo, as camadas com o quadrado e "antes → depois" no bloco depois do Calcular.
- Aceite: testes do bloco (cor, tipo, portas e nome acessível "Orçamento, Estado", no padrão dos outros blocos (D60)); da barra criando um bloco pelo diálogo; da ferramenta desabilitada dentro de um grupo, com o motivo; das camadas com o quadrado; do "1.000,00 → 976,66" depois de um Calcular, que some na próxima edição (E5-21); e do aviso de nome repetido com uma saída do bloco. Os testes da F65, da F68 e da F145 seguem verdes.

**F160 · Prévia e Calcular: o Estado**
- dep: F156
- modelo: sonnet
- arquivos: `packages/react/src/editor/preview/`, `packages/react/src/editor/unit-run/`
- Fazer (E9-25): a linha de cada bloco de Estado na Prévia; o nó de Estado no resultado do Calcular (antes, depois, o badge "valor inicial", as saídas, a nota e os erros); o `409 state_initial_value` nas duas abas. O nó de Estado chega à gaveta das Execuções pela render prop do `UnitRunResult` (ADR 0062), como a F147.
- Aceite: testes da Prévia com o exemplo do contrato ("Orçamento da campanha: começa em 1.000,00 · termina em 0,00 · 48 registros aplicados", com "valor inicial"); com o estado por chave ("Teto por cliente: 8 chaves · 48 registros aplicados"); do Calcular de (1, 1) ("Antes 1.000,00 · depois 976,66", "valor inicial", `pontos_concedidos` 23,34 e a nota); com `state_no_initial_value` no nó; e do `409 state_initial_value`. Os testes da F66, da F67, da F146 e da F147 seguem verdes.

**F161 · Execuções: aguardando estado, aplicação do estado e o nó de Estado no trace**
- dep: F156, F160, F185
- modelo: sonnet
- arquivos: `packages/react/src/executions/api/`, `packages/react/src/executions/list/`, `packages/react/src/executions/detail/`, `packages/react/src/executions/records/`, e (D58, decidido pela global) `packages/react/src/module/screens.tsx` (só repassar os `symbols` à gaveta), `packages/react/src/module/standalone/StandaloneScreens.test.tsx` (só o `state_application: null` da fixture) e `packages/react/src/editor/unit-run/UnitRunResult.tsx` (só a prop que esconde a linha do Estado e a nota "O Calcular não altera o estado." fora do Calcular)
- Fazer (E9-26): os rótulos e pontos dos dois estados novos; a fase "Aplicação do estado" com o andamento; a nota da espera com o link; a seção Estado (global e por chave, provisório, simulação, abortada); o Cancelar desabilitado depois da transação final; o nó de Estado na gaveta do trace (pela render prop da F160).
  - (verificação da F160) a gaveta do trace das Execuções passa os `symbols` na render prop do nó de Estado, para o valor sair no padrão brasileiro, como no Calcular.
- Aceite: testes do status "Aguardando estado" (âmbar, sem pulsar) e de "Calculando" no `applying_state`; da nota da espera com o link para a execução que segura a trava; da seção Estado com a primeira execução do orçamento ("Orçamento da campanha · 1.000,00 → 0,00 · 48 registros · versão 49"), com o teto ("8 chaves · 48 registros") e com uma simulação ("Simulação: o estado não mudou."); do link "Abrir estado" só com `states.view`; do Cancelar desabilitado com "O estado já foi aplicado."; da gaveta com (10, 2) ("29,95 → 0,00", versão 27) e com um registro com erro ("não aplicado"); e do filtro de status com os dois estados novos. Os testes da F118, da F125 e da F148 seguem verdes.

**F162 · Estados: lista, tela do Estado, valores por chave e extrato**
- dep: F156
- modelo: opus
- arquivos: `packages/react/src/states/` (menos `states/adjustment/` e `states/cascade/`), `docs/adr/` (a ADR 0081, das sub-pastas da vertical `states`)
- Fazer (E9-27): as consultas (`states/api/`, com as chaves de cache `['states', 'list', filtro]`, `['states', id]` e, sob ela, `values`, `statement` e `applications`); a lista com os quatro estados do estilos §14; a tela do Estado com o valor atual, o valor inicial, os valores por chave e o extrato com os filtros e o **Carregar mais**; os lugares de **Ajustar valor** e **Simular cascata** (desabilitados com o motivo até a F163 e a F164 os ligarem); o `index.ts` exporta a tela e as rotas para o `module/`.
- Aceite: testes da lista com os dois estados do exemplo ("0,00 · versão 49" e "8 chaves"); do "● Aplicando" com a trava presa; do "Ainda sem valor"; do vazio; da tela do orçamento com o extrato da primeira execução (49 linhas, a v27 "(10, 2) · 29,95 → 0,00", a v1 "Valor inicial"); do filtro **Ajustes** (só a v50 no exemplo do ajuste); da tabela do teto (8 chaves, cliente 2 com 30,74) e do filtro pela chave; do **Carregar mais** com o cursor; e da navegação por teclado nas tabelas. `pnpm lint` verde com as fronteiras.

**F163 · Estados: Ajustar valor**
- dep: F162
- modelo: sonnet
- arquivos: `packages/react/src/states/adjustment/` (novo), `packages/react/src/states/detail/` (só ligar o botão e a ação por chave), e (D57, decidido pela global) `packages/react/src/states/statement/Statement.tsx` e `statement.css`, só para o destaque da linha do ajuste
- Fazer (E9-28): o modal com o motivo, as regras de desabilitado com o motivo, o envio (`expected_version`, `value` com ponto, `reason`, `key` e `cascade_simulation_id` quando vem da cascata), os textos dos `409` e a atualização do valor e do extrato.
- Aceite: testes do ajuste 0,00 → 500,00 com o motivo (o envio é `{"key": null, "expected_version": 49, "value": "500.00", "reason": "Aporte extra aprovado pela diretoria", "cascade_simulation_id": null}` e a linha v50 aparece destacada); do motivo vazio e só com espaços; do valor igual ao atual; de "500,001"; do `409 state_version_conflict` (texto com o valor e a versão novos, e o valor recarregado); do `409 state_locked`; do botão escondido sem `states.adjust`; do desabilitado com a trava presa; do ajuste de uma chave do teto; e do foco que volta ao botão ao fechar o modal.

**F164 · Estados: Simular cascata**
- dep: F163
- modelo: opus
- arquivos: `packages/react/src/states/cascade/` (novo), `packages/react/src/states/detail/` (só ligar o botão e a rota da simulação), `packages/react/src/states/api/` (só as consultas da cascata), e (D59, decidido pela global) `packages/react/src/states/States.tsx` e `States.test.tsx` (só a rota da simulação e o Voltar) e `packages/react/src/states/adjustment/index.ts` (só as exportações de `readNewValue`, `initialValueText` e `NewValueReading`)
- Fazer (E9-29): o diálogo, a tela da simulação com o andamento (consulta a cada 2 s enquanto `pending` ou `running`, como o painel da execução), os passos, o resultado com a proposta, o `stale`, a falha e **Ver registros**; o **Ajustar valor** pré-preenchido pelo modal da F163.
- Aceite: testes com a cascata da segunda execução do exemplo (1 passo, "original 500,00 → 0,00", "simulado 2.500,00 → 585,60", "48 mudam · 0 iguais", "diferença +585,60" e o modal aberto com 585,60, o motivo pré-preenchido e `cascade_simulation_id`); com a da primeira (3 passos, o ajuste "+500,00" e "O valor atual já é o da simulação.", sem ação); do `stale`; do `409 cascade_needs_trace`; de **Ver registros** escondido sem `traces.view` e `simulations.run`; da página de registros com (6, 1) ("59,92 → 150,00"); e do andamento "Simulando o passo 2 de 3".

**F165 · Integração do épico 9: menu Estados, interface pública, simulado e glossário**
- dep: F157, F158, F159, F160, F161, F162, F163, F164
- modelo: sonnet
- arquivos: `packages/react/src/module/`, `packages/react/src/index.ts` (só o `<States>`), `packages/react/src/editor/index.ts`, `e2e/support/` (a API simulada responde os estados, o extrato, o ajuste, a cascata, a análise, a Prévia, o Calcular e a execução da "Campanha de referência — orçamento" e da "— teto por cliente" com os exemplos do contrato), `docs/glossario.md`, `docs/incorporacao.md`, `README.md`, `.changeset/`, e `e2e/visual/__screenshots__/` só para as telas que mudam pelo épico (o relatório lista as telas)
- Fazer (E9-30): o item **Estados** no menu e nas abas do incorporado; as rotas; o `<States>` e o `screen="states"`; ligar as peças no editor (barra, propriedades, Prévia, Calcular) e no painel; a API simulada com os dois workflows e os dois estados; os nomes novos no glossário (estado, valor atual, extrato, ajuste, trava, simulação de cascata, passo, proposta), com um changeset `minor`.
- Aceite: um teste de ponta a ponta no módulo simulado: criar um bloco de Estado com um estado novo, escrever a regra com `estado`, ver a Prévia e o Calcular, abrir **Estados** e ajustar o valor; o `<States>` sozinho abre a lista; o item **Estados** some sem `states.view`; `pnpm build` verde; o Auditor vê o bloco, o painel e o extrato só para leitura, sem **Ajustar valor** nem **Simular cascata**. Nenhum botão da tela dos Estados fica com o motivo provisório "Ainda não disponível." (D56).

**F166 · Testes ponta a ponta do épico 9**
- dep: F165
- modelo: opus
- arquivos: `e2e/epic-9/` (nova), `e2e/support/`, `e2e/visual/`, `README.md`, e (D61, decidido pela global) `e2e/epic-7/support/simulation.ts`, só para um `stateApplier` opcional que aplica o estado no lote simulado, sem mudar o comportamento dos épicos 7 e 8
- Fazer: **todos** os fluxos do épico 9 do plano global ("Fluxos ponta a ponta" e "Roteiro de teste"), no modo simulado. A lista abaixo é o mínimo (D30):
  - abrir a "Campanha de referência — orçamento", ver o bloco "Orçamento" (`cat-state`), a regra `estado - MÍN(pontos, estado)` e as saídas; nas propriedades, o estado "Orçamento da campanha", global, com o valor inicial de `campanha.campanhas`;
  - criar um bloco de Estado com um estado novo por chave (`cliente_id`, fixo 200,00); ver `estado` oferecido só na regra; escrever `estado_antes` na regra e ver o problema;
  - Prévia de fevereiro de 2026: "começa em 1.000,00 · termina em 0,00 · 48 registros aplicados";
  - Calcular (1, 1): "Antes 1.000,00 · depois 976,66", `pontos_concedidos` 23,34; Calcular (10, 2): "depois 954,32";
  - na tela Testes, enviar o `expected_budget.csv` e **Simular** com o estado sem valor: 100% iguais;
  - **Executar lote** de fevereiro: a fase "Aplicação do estado"; a seção Estado "1.000,00 → 0,00 · 48 registros · versão 49"; baixar o CSV com (10, 2) 29.95 e (9, 2) 3.03 / 61.74;
  - **Estados:** o orçamento com 0,00 · versão 49; o extrato com 49 linhas e a v27 "(10, 2) · 29,95 → 0,00";
  - **Ajustar valor** para 500,00 com o motivo (v50); o botão desabilitado sem motivo; o conflito de versão com o texto;
  - executar de novo (confirmando a sobreposição): (6, 1) recebe 59,92; o valor volta a 0,00 na versão 98;
  - **duas execuções em paralelo** numa cópia com um estado novo de 2.500,00: uma fica "Aguardando estado", com o link para a outra; no fim, 585,60 → 0,00, (6, 1) com 145,52, e os dois CSVs somam 2.500,00;
  - **Simular cascata** a partir da segunda execução com 2.500,00: "48 mudam", proposta 585,60, **Ajustar valor** pré-preenchido e a linha "Ajuste pela cascata"; a partir da primeira com 2.000,00: 3 passos e "O valor atual já é o da simulação.";
  - **Teto por cliente:** depois do lote, 8 chaves, cliente 2 com 30,74 e cliente 8 com 124,65; o extrato filtrado pelo cliente 1; ajustar a chave 2;
  - uma cópia com o limite de erro 0%: a execução aborta, e o estado continua "Ainda sem valor";
  - papéis: o Operador vê **Estados**, ajusta e simula a cascata, sem **Ver registros**; o Configurador cria o bloco e o estado e vê o Calcular, sem o item **Estados**; o Auditor vê tudo, sem ajustar nem simular;
  - as telas do épico 9 (propriedades do bloco, diálogo do estado novo, Prévia, Calcular, painel com a seção Estado e a espera, lista de Estados, tela do Estado com o extrato, modal do ajuste e tela da cascata) no `pnpm e2e:visual`, nos dois temas e nas faixas de largura do estilos §15.
  - **No modo real:**
    - o `FLUXO_BACKEND_DIR` dá o `tests/fixtures/reference_campaign/expected_budget.csv` e o `expected_cap.csv`;
    - o lote, o ajuste, o paralelo, a cascata e o aborto rodam em cópias do workflow criadas pelo teste, **cada uma com um estado novo** (pela rota `POST /v1/workflows/{id}/states`), para o resultado não depender da ordem dos specs nem do que outra execução já consumiu, e para não cruzar a sobreposição (E7-6).
- Aceite: `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 8 verdes. O modo real é exercitado no teste de integração do CK9.

**F185 · Correção: relógio fixo nos testes do "Baixar CSV" do painel da execução**
- dep: —
- modelo: sonnet
- arquivos: `packages/react/src/executions/detail/ExecutionPanel.test.tsx`
- Fazer (achado da F156, decidido pela global em 2026-12-02): os 4 testes do "Baixar CSV" usam um `expires_at` fixo de 28/11/2026, que já venceu, e falham na main desde então. Fixe o relógio nesses testes (`vi.useFakeTimers` com `vi.setSystemTime` numa data anterior ao `expires_at`, ou um `expires_at` relativo ao relógio fixado), sem mudar o código do painel. Procure no mesmo arquivo outras datas absolutas que vençam com o tempo e trate do mesmo jeito.
- Aceite: os 4 testes passam na main; `pnpm test` inteiro verde; o teste continua verde com o relógio do sistema adiantado em um ano (conferido uma vez à mão, com `vi.setSystemTime`).

**F167 · Manutenção: acabamentos agrupados do épico 9 (achados médios e baixos)**
- dep: F165, F166
- modelo: sonnet
- arquivos: (a global preenche ao acrescentar cada item, sem sobrepor uma tarefa do épico que ainda esteja rodando), `e2e/epic-6/support/simulation.ts` e `e2e/epic-7/support/simulation.ts` (só os comentários da versão), `packages/react/src/editor/preview/` e `packages/react/src/editor/unit-run/` (só os itens da F160), `packages/react/src/formula/FormulaEditor.state.test.tsx` (item da F157), `packages/react/src/executions/records/StateTrace.tsx`, `packages/react/src/executions/api/state.ts` e o `RecordTraceDrawer.tsx` (itens da F161) e `packages/react/src/states/statement/`, `states/detail/StateValues.tsx` e `states/list/StateList.tsx` (itens da F162), `packages/react/src/states/cascade/` e `packages/react/src/states/detail/StateDetail.tsx` (itens da F164), `packages/react/src/editor/states/` (itens da F158), `packages/react/src/editor/canvas/` (itens da F159), `packages/react/src/editor/decision-table/clipboard.test.ts`, `packages/react/src/module/` e `packages/react/src/states/States.tsx` (itens da F165), `docs/incorporacao.md`, `.changeset/`, `apps/shell/src/embed-test.tsx`, `e2e/epic-6/standalone.spec.ts`, e `e2e/visual/` só para a captura `epic8-where-autocomplete` e as comparações da tela do estado e do Ajustar valor em `epic-9-screens.spec.ts` (depois da F166)
- Fazer (a global acrescenta itens aqui enquanto a tarefa estiver pendente): os achados médios e baixos dos verificadores e revisores das tarefas F156 a F166, um item por achado, com a tarefa de origem entre parênteses.
  - (D125 do back, épico 8) no exemplo `UnitRunIgnoredNoItems` de `e2e/support/contract.ts`, os `values` do aviso `no_items` do registro passam a `{ items_count: '0' }`, como o contrato corrigido pela B207.
  - (F156) comentários velhos em `e2e/epic-6/support/simulation.ts` (perto da linha 831) e `e2e/epic-7/support/simulation.ts` (perto da linha 1486): dizem "1 to 4 read as 5", mas o código aceita da v1 à v6; o texto passa a dizer isso.
  - (revisão da F160) na linha do Estado do Calcular, o nome do estado não aparece repetido; num nó de Estado com erro, a nota "O Calcular não altera o estado" não aparece (ela só vale quando o nó foi aplicado na simulação).
  - (revisão da F161, tentativa 2) o tipo do valor do estado na gaveta deixa de ser adivinhado pela forma quando o bloco não tem a saída `estado_depois` (`executions/records/StateTrace.tsx`, `executions/api/state.ts`) e no ramo sem `renderRecordTrace` (`RecordTraceDrawer.tsx`): vem do tipo do estado; o comentário do cabeçalho de `executions/api/state.ts` é atualizado, e o `stateSymbols` deixa de ser recalculado a cada render (`useMemo`).
  - (revisão da F164, médios, em `states/`) (1) a simulação aberta é conferida contra o estado da rota: com `simulation.state_id !== state.id`, a tela mostra "não encontrada" e o Ajustar valor não posta com o `cascade_simulation_id` de outro estado (`cascade/CascadeSimulationView.tsx`, `detail/StateDetail.tsx`); (2) fechar o diálogo durante o POST não chama `mutation.reset()` de um jeito que deixe reenviar e criar uma segunda simulação (`cascade/CascadeDialog.tsx`); (3) o ramo `failed` oferece **Simular cascata** de novo, como o texto manda (`cascade/CascadeResult.tsx`); (4) o foco não se perde ao voltar ao estado depois do Ajustar valor da proposta (`detail/StateDetail.tsx`); (5) o erro da chave aparece uma vez, não em cada parte (`cascade/CascadeDialog.tsx`); (6) um `executionId` que sumiu da lista recarregada deixa de estar selecionado e não é enviado.
  - (revisão da F158, médios, em `editor/states/`) (1) `isShownField` (`stateForm.ts`) só trata `variable`, `filters` e `keyVariable:*` como visíveis quando as variáveis do dataset carregaram; antes disso, ou se a carga falhar, um 422 nesses campos vai para a nota geral; (2) a limpeza das seleções velhas sai do efeito de `InitialDatasetFields.tsx` e vai para o handler do tipo da parte e das casas (`StateDialog.tsx`), sem apagar os erros da API; (3) o ramo `state_name_taken` zera o `apiMessage`; (4) testes da limpeza de `keyVariableIds`, de `initial_value.key_variable_ids[i]` na nota e dos botões travados no salvamento; (5) acessibilidade: com Enter, o foco não se perde no `fieldset` desabilitado, e no 422 volta ao campo com erro ou à nota; (6) a indentação dentro do `<fieldset>` de `StateDialog.tsx`.
  - (revisão da F159, médios, em `editor/canvas/`) (1) `graph.ts`: `readsByNode` filtra os nomes `state_value` do próprio bloco de Estado (sem porta "Lê" falsa nem elo falso de uma variável comum `estado_depois`), com teste; (2) `run-values/RunValues.tsx` e `run-values.css`: o "antes → depois" ganha nome acessível ("Estado de 1.000,00 para 976,66") e não é cortado com reticências; (3) `run-values/views.ts`: os valores das saídas do bloco de Estado depois do Calcular seguem a regra escrita num comentário e fixada por teste; (4) `run-values/views.ts`: o `symbols.find` por bloco vira um `Map` montado uma vez; (5) `graph.ts`: o `isBlock` volta à lista explícita (ou `switch` com `never`).
  - (portão do front, estabilidade) `editor/decision-table/clipboard.test.ts` estoura o tempo ao subir o worker no `pnpm test` completo e passa sozinho: o teste espera o worker de forma determinística (ou ganha o tempo próprio), sem aumentar o tempo global.
  - (revisão da F165, médios) (1) `docs/incorporacao.md`: a linha da prop `screen` lista também `'executions'` e `'states'`; (2) `module/statesByRole.test.tsx`: teste do "Abrir estado" do editor até `/states/:id`, e o caso sem `states.view`; (3) decidido pela global: o Voltar da tela do estado respeita a origem (`location.state.from`): quem chegou pela execução volta à execução ("Voltar para a execução"), pelo editor volta ao editor ("Voltar para o editor"), e só sem origem volta à lista (`module/screens.tsx`, `states/States.tsx`); (4) `module/screens.tsx`: a origem é conferida pelo primeiro segmento do caminho, não por `startsWith('/states')`; (5) `.changeset/f165-estados.md` não cita props que não são exportadas (`onOpenState`); (6) o `<States>` avulso ganha prova no navegador (`apps/shell/src/embed-test.tsx` e `e2e/epic-6/standalone.spec.ts`); (7) teste do Auditor na rota `/states/:id/cascades/:cascadeId`, sem os botões de ação.
  - (F165, estabilidade) `epic8-where-autocomplete-light-900` do `e2e:visual` falhou uma vez logo depois do `pnpm e2e` e passou sozinho: a captura espera o autocomplete estável (sem animação nem foco pendente) de forma determinística.
  - (verificação da F166) a tabela do extrato tem larguras de coluna estáveis (larguras definidas ou `table-layout: fixed` em `states/statement/statement.css`), e as capturas da tela do estado e do modal Ajustar valor passam a ser comparadas por pixel em `e2e/visual/epic-9-screens.spec.ts`.
  - (revisão da F157) `formula/FormulaEditor.state.test.tsx`: troque o `parentElement!.querySelectorAll('.fc-formula-problem')` por consultas do Testing Library (regra `.claude/rules/testes.md`), e teste o sublinhado de `state_symbol_shadows_variable` também no campo simples, não só no Monaco.
  - (revisão da F162, acessibilidade) o foco não se perde ao limpar os filtros (`states/statement/Statement.tsx`, `states/detail/StateValues.tsx`, `states/list/StateList.tsx`: vai para o primeiro filtro); a mudança de filtro é anunciada por uma região de status (`role="status"`, com o total de linhas); o filtro por chave incompleta não é ignorado calado (`states/statement/KeyFilter.tsx`: diz "Preencha todas as partes da chave para filtrar").
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes.

**F186 · Manutenção: médios da revisão da F163 (Ajustar valor)**
- dep: F167
- modelo: sonnet
- arquivos: `packages/react/src/states/adjustment/`, `packages/react/src/states/detail/StateValues.tsx`, `packages/react/src/states/detail/StateDetail.tsx`, `packages/react/src/states/statement/Statement.tsx`, `packages/react/src/states/statement/statement.css`
- Fazer (revisão React da F163, decidido pela global em 2026-12-02; os itens não chegaram à F167):
  1. fechar o modal durante o envio não perde o resultado: se o ajuste for gravado, o `onAdjusted` dispara e a linha nova fica destacada (`adjustment/AdjustValueDialog.tsx`);
  2. a mensagem de erro do Motivo entra no `aria-describedby` do campo;
  3. uma linha com `key` nula num estado por chave não abre o ajuste como se fosse o valor global (`detail/StateValues.tsx`): o botão fica desabilitado com o motivo;
  4. data e data e hora são validadas de verdade (`2026-13-45` é recusada), não só pela regex (`adjustment/newValue.ts`);
  5. o destaque da linha nova sai depois de um tempo ou na próxima navegação (`detail/StateDetail.tsx`, `statement/Statement.tsx`), com `prefers-reduced-motion` respeitado;
  6. depois de um `409 state_locked`, o botão do modal fica desabilitado com o motivo até o usuário mudar algo ou fechar.
  7. (verificação da F167) o extrato com larguras fixas não quebra nem invade: a coluna Quem cabe "Administradora Demonstração" numa linha (a largura sai da coluna Motivo), e as células mono (Chave, Registro, Antes, Depois) ganham `overflow-wrap` para "1.000.000,00" e chaves longas (`states/statement/Statement.tsx`, `statement.css`).
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm test` e `pnpm build` verdes.

**F187 · Correção: limpeza dos testes ponta a ponta do épico 9 com papel sem permissão de apagar**
- dep: —
- modelo: sonnet
- arquivos: `e2e/epic-9/support/fixtures.ts`, `e2e/epic-9/roles.spec.ts` (só se a troca de sessão precisar de um ajuste no teste)
- Fazer (integração do épico 9 reprovada, decidido pela global; relatório em `../.orquestracao/relatorios/integracao-E9.md`): no modo real, a limpeza da fixture (`fixtures.ts:134`) apaga as cópias com a sessão que a página tem no fim do teste. Em `roles.spec.ts:44` (Operador) e `:96` (Auditor), essa sessão não pode apagar workflow, e o `DELETE /v1/workflows/{id}` volta `403 no_permission`; o corpo dos testes passa, só o teardown falha. A limpeza passa a usar sempre a sessão do Admin (um contexto de API próprio da fixture, com o login do Admin), independente do papel com que o teste terminou. Comece reproduzindo: rode os dois testes no modo real e veja o 403 no teardown. A limpeza também não pode falhar se a cópia já não existir (404 é aceito).
- Aceite: `roles.spec.ts` passa inteiro no modo real e no simulado; nenhuma cópia do teste fica no banco depois da rodada; o resto do `e2e/epic-9` continua verde.

**F168 · Portão do épico 9**
- tipo: portao
- dep: F156, F157, F158, F159, F160, F161, F162, F163, F164, F165, F166, F167, F185, F186, F187
- modelo: sonnet
- Aceite: o mesmo da F152, com as telas do épico 9 provadas pelo `pnpm e2e:visual`.

### Épico 10 — Versões, aprovação, testes e descrição

As decisões E10-1 a E10-24, as versões, os testes do workflow, a descrição gerada, o diff, o lote na versão publicada e a auditoria de configuração estão no plano do back (`../backend/docs/plano.md`, épico 10, e Contratos, "Versões, aprovação, testes e descrição"). O contrato é o da B241. Decisões do front, propostas pela sessão global em 2026-12-02 (as marcadas "Qn" esperam a resposta do dono no `duvidas.md` do épico 10):
- **E10-25, onde fica cada coisa:**
  - `formula/test-line/` (novo): a linguagem da linha do teste no Monaco e no campo simples (cores, autocomplete pelos `names` da análise da linha, sublinhado dos problemas);
  - `test-cases/cases/` (novo): a lista dos testes, o editor da linha, a origem, a justificativa, o histórico e a importação; `test-cases/runs/` (novo): **Rodar testes**, a grade esperado × obtido e o trace do teste; `test-cases/save-as-test/` (novo): o diálogo "Salvar como teste";
  - `workflows/versions/` (novo): as consultas e mutações das versões, a lista **Versões**, a tela da versão (a revisão), **Aprovar**, **Devolver**, **Publicar versão**, o diálogo **Enviar para revisão** e o badge de estado da versão; `workflows/description/` (novo): a tela **Descrição**, o diff em texto e o **Baixar Markdown**;
  - `workflows/overview/` e `workflows/list/`: a versão em produção e o rascunho;
  - `editor/layout/`: a versão na barra, **Rodar testes**, **Enviar para revisão** e a aba **Testes** do painel inferior;
  - `executions/`: o lote na versão publicada, a versão na lista, no painel e nos agendamentos, e o `catalog_changed`;
  - `reviews/` (vertical nova, com ADR): a tela **Revisões** do tenant;
  - `home/` e `notifications/`: as aprovações no "Precisa de você" e no sino;
  - `audit/configuration/` (novo): a seção **Configuração** da Auditoria;
  - `module/`: os itens **Versões** e **Descrição** no menu do workflow, **Revisões** no menu do tenant, as rotas e o `<Reviews>`.
  - Dependências entre verticais (pelo `index.ts`, sem ciclo): `editor` → `test-cases` e `workflows`; `workflows` → `test-cases`; `executions` → `test-cases`; `test-cases` → `formula` (nunca `editor`, `workflows` nem `executions`). O que `test-cases` e `workflows` precisam do `editor` (o desenho do trace e o Calcular na versão) chega por render prop do `module/`, como a ADR 0062.
  - Motivo: ADR 0003 (a vertical nasce da tela: Revisões, Versões e Descrição são telas do design §15) e o comentário do `workflows/index.ts`, que já reserva "versions, review and approval, generated description".
- **E10-26, editor:**
  - **barra** (estilos §9 e §16): depois do caminho, "Rascunho" (badge neutro) e, quando há, "baseado na v1" em mono; à direita, **Rodar testes** (secundário) e **Enviar para revisão** (o principal da barra; o **Executar lote** passa a secundário, porque roda a publicada);
  - **Enviar para revisão** desabilitado com o motivo ao lado (estilos §14), nesta ordem: "Resolva 1 problema e 1 teste para enviar" (as contagens do rascunho e da última rodada; os testes rodam sozinhos ao abrir o editor e 400 ms depois de cada salvamento, como a análise), "A versão 2 ainda está em revisão.", "Salvando…"; sem `versions.submit`, o botão não aparece;
  - o diálogo **Enviar para revisão**: a mensagem (1 a 200 caracteres, com o contador e o exemplo "Ajusta fator da categoria A para 0,20"), o resumo "o que muda" (o diff do rascunho contra a publicada, `GET …/draft/diff`) e os testes ("5 passando"); o `409 test_cases_failing`, o `version_open` e o `draft_conflict` com o texto da API; depois de enviar, a nota "Versão 2 enviada para revisão." com o link para a tela da versão;
  - **aba Testes** do painel inferior (estilos §16: "o resumo '11 passando · 1 falhando · rodados há 1 min'"): a lista compacta dos testes com o resultado e o link "Abrir em Testes"; sem botão duplicado (o **Rodar testes** é o da barra).
  - Motivo: estilos §9 ("Editor: barra superior… Testar, Simular, Enviar para revisão"), §14 e §16. O **Simular** da barra é do épico 11.
- **E10-27, tela Testes** (`/workflows/:id/tests`; design §15, "Testes: lista de testes em linha no editor de fórmulas"):
  - a seção **Testes do workflow** fica acima de **Arquivo de referência**; título, a contagem ("5 testes · 4 do cliente") e as ações **Rodar testes** (principal), **Novo teste** e **Importar testes** (secundárias, com `test_cases.edit`);
  - a lista no estilo dos deploys (estilos §7.6): o nome (`heading-14`), o badge da origem ("Cliente" azul, "Configurador" neutro, estilos §7.4), a linha em `mono-13` (cortada em uma linha, inteira ao abrir), o resultado da última rodada (ponto + palavra: "passando", "falhando", "inválido") e o menu "…" (**Editar**, **Ver histórico**, **Apagar**);
  - **editor da linha:** o editor de fórmula da F170, com o nome do teste; salvar pede a justificativa quando a saída esperada mudou (a tela compara pela análise da linha: os pares depois do `=>`), com o modal de confirmação com motivo (estilos §7.7) "Justificativa da mudança", e sempre ao apagar;
  - teste do cliente sem `client_test_cases.edit`: **Editar** e **Apagar** desabilitados com "Só quem pode alterar testes do cliente muda este teste."; teste do configurador sem `test_cases.edit`: o mesmo, com "Você não pode alterar testes.";
  - o badge "Cliente" mostra, no detalhe, o nome do arquivo e o SHA-256 (cortado em 12 caracteres, em mono, com o inteiro no `title` e na cópia);
  - **histórico** (gaveta): a lista das mudanças (criado, importado, alterado, apagado), com antes e depois da linha, "saída esperada alterada" (badge âmbar), a justificativa, quem e quando;
  - **importação:** o arquivo `.txt` (até 1 MB), com o texto de ajuda do formato e um exemplo; o `422 invalid_test_file` vira a lista de erros por linha ("Linha 3: valor_iten não existe. Você quis dizer valor_item?"), e nada muda; o sucesso mostra "4 testes importados de casos-do-cliente.txt";
  - vazio: "Nenhum teste ainda" · "Escreva um teste em linha ou importe os casos do cliente." · **Novo teste**.
  - Motivo: design §12 ("Origem", "Alterar a saída esperada exige justificativa", "com o hash do arquivo") e estilos §7.4, §7.6, §7.7 e §14. O formato do arquivo é o da E10-9 do back (Q12).
- **E10-28, Rodar testes e a grade** (design §12, "Resultado: grade com cada teste ✓/✗, esperado contra obtido e link para o debug"):
  - o resumo "4 passando · 1 falhando · rodados há 1 min" (estilos §16), com o ponto verde ou vermelho;
  - por teste que falha: a tabela Campo · Esperado · Obtido, com os números no padrão brasileiro (E4-24), a linha diferente marcada (ícone e texto "diferente", nunca só cor); o erro do registro com o nó e a mensagem da API; os avisos; o `invalid` com os problemas da linha;
  - o link "Ver trace" abre o trace do teste numa gaveta, desenhado pelo `UnitRunResult` do editor (render prop do `module/`); o debug completo é do épico 11;
  - a rodada é um POST sem efeito, tratado como consulta (ADR 0025), com a chave `['test-cases', workflowId, 'run', revision]`; a da versão `['workflows', id, 'versions', number, 'test-run']`.
- **E10-29, Salvar como teste** (design §12; Q13):
  - no resultado do **Calcular** pela chave do registro (`editor/unit-run/`) e na gaveta do trace de um registro do painel da execução (`executions/records/`), a ação **Salvar como teste** (secundária), com `test_cases.edit` (e `traces.view` na gaveta);
  - o diálogo mostra a linha proposta pela API no editor da F170, já editável, e o nome sugerido; a nota "Confira as saídas esperadas: elas vieram do resultado de hoje."; **Salvar teste** cria pelo `POST …/test-cases`; o `409 trace_lacks_items` e os outros com o texto da API, sem o diálogo.
- **E10-30, Versões e a revisão** (design §12 e §15):
  - **Versões** (`/workflows/:id/versions`): a lista no estilo dos deploys: "v2" em mono, a mensagem, o badge do estado ("Em revisão" azul, "Aprovada" e "Publicada" verdes, "Substituída" e "Devolvida" neutros; estilos §7.4), "Carla · há 2 h", o resumo dos testes ("5 de 5"); no topo, a descrição da publicada em resumo (design §12, "no topo da lista de versões") com o link **Ver descrição**; vazio: "Nenhuma versão ainda" · "Envie o rascunho para revisão no editor." · **Abrir editor**;
  - **tela da versão** (`/workflows/:id/versions/:number`): o título "Versão 2", o badge, a mensagem, quem enviou e quando, a base ("contra a v1"); a decisão (quem, quando, o motivo da devolução);
    - **ações** (uma principal por área, estilos §12): em `in_review`, **Aprovar** (principal) e **Devolver** (secundário, com o modal de motivo, estilos §7.7); em `approved`, **Publicar versão** (principal, com a confirmação "A v1 deixa de rodar. A v2 passa a ser a versão dos lotes e dos agendamentos."); cada uma só com a permissão dela; **Aprovar** desabilitado com "1 teste falhando nesta versão." quando a última rodada não passou;
    - **Testes**: o resumo e a grade da E10-28 (o resultado gravado; **Rodar testes** roda de novo na versão);
    - **O que muda**: o diff em texto (E10-31) e os testes mudados, com o do cliente com a saída alterada em destaque (badge "Cliente" + "saída esperada alterada" âmbar, a justificativa, quem e quando);
    - **Calcular** na versão (render prop do `module/` com o `RecordRunPanel` do editor sobre `POST …/versions/{n}/unit-runs`) e **Simular** com o arquivo de referência (o `SimulateDialog` de `test-cases` com o alvo `version`), com `simulations.run` ou `workflows.edit`;
  - os `409` (`version_not_in_review`, `version_not_approved`, `test_cases_failing`) com o texto da API e a tela recarregada.
  - Motivo: design §12 ("Na revisão, o aprovador pode rodar teste unitário e simulação"; "diff em texto"; "o aprovador vê a alteração em destaque") e estilos §7.4, §7.6 e §13 ("Aprovar / Devolver"). O rótulo **Publicar versão** é novo (E10-36).
- **E10-31, Descrição** (`/workflows/:id/description`; design §12, "Aparece na aba Descrição do workflow"):
  - o seletor "Versão publicada (v2) · Rascunho · outras versões", com a publicada como padrão (o rascunho quando não há publicada);
  - o objetivo no topo (texto 16px) e as seções da API como títulos `heading-16`, com os itens e os filhos recuados; os segmentos `code` em `mono-13`, os `value` como texto comum (já vêm no padrão brasileiro), nunca recalculados;
  - **Baixar Markdown** (secundário), pelo download da rota com o `Content-Disposition` (como o **Baixar CSV**);
  - o **diff** (componente da vertical, usado também na tela da versão): uma lista de frases com o tipo à esquerda ("Mudou", "Novo", "Removido", "Moveu", em badge neutro; o removido em vermelho só no badge), agrupada pela seção; sem mudança: "Nenhuma mudança no fluxo.".
- **E10-32, Visão geral, lote, execuções e agendamentos** (estilos §7.6 e §16; Q1, Q2):
  - **Versão em produção** (card de detalhe, estilos §7.6): "v2" em mono, a mensagem, "publicada por Bruno há 2 h", os testes e a "Próxima execução"; sem publicada, o vazio "Nenhuma versão publicada" · "Envie o rascunho para revisão e publique." · **Abrir editor**;
  - **Rascunho** em uma linha: "Rascunho · revisão 31 · 1 problema · 1 teste falhando" com o motivo do bloqueio do envio e, com versão aberta, "v3 em revisão" (link);
  - **Executar lote** (na Visão geral, no editor e na lista do workflow) roda a publicada: o diálogo diz "Versão 2" no topo e manda `version`; sem publicada, desabilitado com "Publique uma versão para executar o lote." (estilos §14); o `409 published_version_changed` → "A versão publicada mudou para a v3. Confira e execute de novo.", com o diálogo recarregado;
  - **card de workflow** e "Workflows recentes": "Ajusta multiplicador de PE para 1,25" + "v2 · Bruno · há 2 h" (estilos §7.6);
  - **execuções:** a coluna da versão em mono ("v2"; "rascunho" na simulação do rascunho), no painel ao lado do status; o `abort_reason` `catalog_changed` com a mensagem da API e a ação **Abrir catálogo**;
  - **agendamentos:** "Roda a versão publicada (hoje v2)" no formulário e na lista; criar sem publicada desabilitado com o mesmo motivo do lote; o "Não disparou" com `parameters_changed` mostra a mensagem da API.
  - (D161 do back) o formulário de agendamento não manda mais `revision` e não trata `draft_conflict` nem `draft_has_problems` ao criar ou alterar; o `parameters_changed` chega só na `message` do "Não disparou".
- **E10-33, Revisões, Início e sino:**
  - **Revisões** (menu do tenant, entre Estados e Auditoria, com `workflows.view`; design §15): duas seções, **Em revisão** e **Aprovadas sem publicar**, no estilo dos deploys (workflow, "v2" e a mensagem, quem enviou e quando, o resumo dos testes) e a ação **Revisar versão** (com `versions.approve`) ou **Publicar versão** (com `versions.publish`), que abre a tela da versão; e **Decididas recentemente** (as 20 últimas publicadas ou devolvidas); vazio: "Nenhuma versão esperando revisão";
  - **Precisa de você** (estilos §16): com `versions.approve`, um item por versão em revisão ("● Em revisão · Campanha de referência — versões v2 · enviada por Carla há 2 h · **Revisar versão**"); com `versions.publish`, as aprovadas ("**Publicar versão**"); o vazio de hoje continua quando não há nada; os alertas de execução ficam para o épico 11;
  - **sino:** os tipos `version_submitted`, `version_returned` e `execution_delivery_stalled` (D147: ícone de execução, destino o painel da execução), com o ícone de versão, o texto da API e o destino na tela da versão.
- **E10-34, Auditoria › Configuração** (D31; design §12):
  - a Auditoria ganha as abas internas **Acessos** (a de hoje) e **Configuração**;
  - a lista: quando (data e hora, `dd/mm HH:mm`), quem (avatar + nome; "Pessoa removida"), o evento em palavras ("Versão publicada", "Teste alterado", "Conexão criada", "Aceite de mais de uma linha"…, um rótulo por tipo, nunca o código), a entidade ("Workflow · Campanha de referência — versões" pelo `entity_label`, ou o tipo e o id curto em mono) e **Ver detalhe**;
  - o detalhe (gaveta): o antes e o depois do `detail` em pares rótulo/valor, com o que mudou marcado; a justificativa e o motivo em destaque; JSON aninhado em `mono-12`;
  - filtros: período (os mesmos da aba Acessos), tipo de entidade e evento; **Mostrar salvamentos do rascunho** desligado por padrão (o `workflow_draft_saved` sai a cada 2 s, E4-23); o filtro por workflow chega pelo endereço (`?entity=workflow&entity_id=…`), e a tela **Versões** tem o link **Ver histórico na auditoria** (com `audit.view`);
  - **Carregar mais** pelo cursor; os quatro estados do estilos §14.
- **E10-35, módulo e interface pública:** as rotas `/workflows/:id/versions`, `/workflows/:id/versions/:number`, `/workflows/:id/description`, `/reviews`, `/audit` (Acessos) e `/audit/configuration`; o menu do workflow com **Visão geral, Versões, Execuções, Testes, Descrição**, nessa ordem (design §15; **Configurações** não entra: as configurações estão nas propriedades do workflow no editor desde a E6-17); **Revisões** no menu do tenant e nas abas do incorporado; o `<Reviews>` exportado, que funciona sozinho como os outros componentes por tela (F38), e `screen="reviews"` no `<FluxoCalculo>`; o evento `onEvent` `version_published` (design §3, "eventos: … versão publicada").
- **E10-36, rótulos novos** (estilos §13, uma frase por ação; a global acrescenta ao `docs/estilos.md`): **Publicar versão**, **Novo teste**, **Importar testes**, **Salvar como teste**, **Salvar teste**, **Baixar Markdown**, **Ver histórico**, **Ver trace**. Os que já existem: **Rodar testes**, **Enviar para revisão**, **Aprovar**, **Devolver**, **Revisar versão**, **Abrir editor**, **Executar lote**.

**F169 · Tipos da API do épico 10**
- tipo: contrato
- dep: B241, F168
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/support/contract-schema.ts` e o spec dele, `e2e/epic-6/support/`, `e2e/epic-7/support/`, `e2e/epic-8/support/`, `e2e/epic-9/support/`, `e2e/support/history-campaign.ts`, `e2e/support/history-fixtures.ts`, `e2e/support/history-simulation.ts`; e, pela D47, só para o ajuste mínimo de tipo do contrato novo, os componentes e testes que o `pnpm typecheck` apontar (o diálogo de **Executar lote** em `executions/trigger/` manda `version` = a `published_version.number` que o `Workflow` já traz; a simulação em `test-cases/reference-files/` manda `{revision}`; os mapas exaustivos de `notifications/` e de `abort_reason` com rótulo provisório)
- Fazer: gerar os tipos do contrato da B241 (`pnpm generate:api`); acrescentar os exemplos do épico 10 ao contrato simulado do e2e; os simuladores dos épicos 6 a 9 respondem o disparo com `version` (e o `422` com `revision`), e todo workflow semeado neles tem a v1 publicada (`published_version`). Nada de mascarar no componente com `?? []`.
  - (D47) o ajuste fora das pastas de tipos é só de tipo: nenhum comportamento novo (o **Executar lote** desabilitado sem publicada é da F177).
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; o `pnpm e2e` dos épicos 4 a 9 verde no simulado; um teste do diálogo de **Executar lote** que confere o envio com `version` 1 e sem `revision`.

**F170 · Fórmula: a linha do teste no editor**
- dep: F169
- modelo: opus
- arquivos: `packages/react/src/formula/test-line/` (novo), `packages/react/src/formula/index.ts` (só exportar o editor da linha)
- Fazer (E10-25): o modo "linha de teste" do editor de fórmula (Monaco, com o campo simples quando o Monaco não carrega, E4-21): as cores (nomes, valores, `=>`, `@`), o autocomplete pelos `names` da `POST …/test-cases/line-analysis` (entradas com o tipo e o quadrado da categoria de origem; os campos de uma lista dentro de `[{`; os parâmetros depois de `@`; os blocos de Estado; as saídas depois do `=>`), a análise 400 ms depois da última tecla (E4-23) e o sublinhado dos problemas pelas posições em pontos de código (convertidas para o Monaco, como a fórmula).
- Aceite: testes do autocomplete antes do `=>` (oferece `valor_item` com "decimal", não oferece `pontos`), depois do `=>` (oferece `pontos` e `elegivel`, não `valor_item`), dentro de `pontuacoes = [{` (oferece `valor_compra` e `taxa`) e depois de `@` (oferece `periodo`); do sublinhado de `test_unknown_input` com a sugestão e de `test_too_many_decimals`; dos nomes vindos só da API (sem a análise, nada é oferecido); e do campo simples. Os testes da fórmula dos épicos 4, 6, 8 e 9 seguem verdes.

**F171 · Testes: lista, editor da linha, origem, justificativa, histórico e importação**
- dep: F170
- modelo: opus
- arquivos: `packages/react/src/test-cases/cases/` (novo), `packages/react/src/test-cases/TestCases.tsx`, `packages/react/src/test-cases/TestCases.test.tsx`, `packages/react/src/test-cases/test-cases.css`, `packages/react/src/test-cases/index.ts`, `e2e/epic-7/support/simulation.ts` (só a linha do simulado `GET /v1/workflows/{id}/test-cases` → `{ items: [] }`), `packages/react/src/test-cases/reference-files/reference-files.test-support.tsx` (só o `renderTestCases` com `userOptions` e as 2 linhas aceitas pelo verificador) (posse estendida pela global durante a implementação)
- Fazer (E10-27): as consultas (`['test-cases', workflowId, 'list']`, o histórico sob ela), a seção **Testes do workflow** acima do arquivo de referência, a lista, o editor da linha, criar, editar (com a `expected_revision` e o `409 test_case_conflict`), a justificativa quando a saída esperada muda e ao apagar, a permissão por origem, o histórico e a importação com os erros por linha.
- Aceite: testes da lista com os 5 testes do exemplo (4 "Cliente", 1 "Configurador"); de criar um teste do configurador (o envio `{name, line}`); do `422 invalid_test_line` com o problema sublinhado; de editar T1 mudando só a entrada (sem pedir justificativa) e mudando a saída (o modal pede; o envio traz a `justification`); de apagar (sempre pede); do teste do cliente sem `client_test_cases.edit` (desabilitado com o motivo); do Aprovador, só com `client_test_cases.edit`, editando T1 e sem **Novo teste**; do histórico com a mudança "saída esperada alterada"; da importação certa ("4 testes importados de …") e da errada (a lista de erros por linha, nada muda); do SHA-256 cortado com o inteiro no `title`; do vazio; e da navegação por teclado. Os testes do arquivo de referência (épico 7) seguem verdes.

**F172 · Testes: Rodar testes, grade esperado × obtido e trace do teste**
- dep: F171
- modelo: sonnet
- arquivos: `packages/react/src/test-cases/runs/` (novo), `packages/react/src/test-cases/cases/` (só o resultado em cada linha), `packages/react/src/test-cases/TestCases.tsx` (só o **Rodar testes** e o resumo no topo), `packages/react/src/test-cases/index.ts` (só exportar o painel compacto e o resumo para o editor e a tela da versão)
- Fazer (E10-28): a rodada no rascunho e numa versão (o alvo por prop), o resumo, a grade por teste, o `invalid` com os problemas, o erro e os avisos, e o "Ver trace" pela render prop `renderTrace`; o painel compacto para a aba Testes do editor.
- Aceite: testes com a rodada do exemplo (T1 `failed`: "Esperado 16,50 · Obtido 18,75", a linha marcada com ícone e texto); do resumo "4 passando · 1 falhando · rodados há 1 min"; de um `invalid` com o problema; de um erro do registro com o nó; do "Ver trace" chamando a render prop com o trace do teste; do `409 draft_has_problems` com o texto da API; e do painel compacto.

**F173 · Salvar como teste (Calcular e gaveta do trace)**
- dep: F172
- modelo: sonnet
- arquivos: `packages/react/src/test-cases/save-as-test/` (novo), `packages/react/src/test-cases/index.ts` (só exportar o diálogo), `packages/react/src/editor/unit-run/` (só a ação **Salvar como teste** no resultado do Calcular pela chave), `packages/react/src/executions/records/` (só a ação na gaveta do trace, recebida por uma render prop opcional, sem importar `test-cases`, pela ADR 0078); posse estendida pela global: `packages/react/src/module/screens.tsx` (só a ligação da render prop com o diálogo de `test-cases`), `packages/react/src/module/saveAsTest.test.tsx` (novo, o teste da ligação), `packages/react/src/executions/detail/ExecutionPanel.tsx` (só repassar a `renderRecordAction` até a gaveta) e `packages/react/src/executions/index.ts` (só exportar os tipos da prop)
- Fazer (E10-29): a proposta pela API (`draft_record` no Calcular, `execution_record` na gaveta), o diálogo com a linha editável e o nome sugerido, a nota, **Salvar teste**, as permissões e os `409` com o texto da API.
- Aceite: testes da proposta do exemplo (10, 2) no Calcular (o envio com `revision`, `record_key` e `parameters`) e na gaveta (o envio com `execution_id` e `result_key`); de salvar (o `POST …/test-cases` com o nome e a linha editados); do `409 trace_lacks_items` com o texto; da ação escondida sem `test_cases.edit` e, na gaveta, sem `traces.view`; e do foco que volta à ação ao fechar. Os testes do Calcular e da gaveta do trace (épicos 5 a 9) seguem verdes.

**F176 · Descrição: a tela, o diff em texto e o Markdown**
- dep: F169
- modelo: sonnet
- arquivos: `packages/react/src/workflows/description/` (novo), `packages/react/src/workflows/Workflows.tsx` (só a localização `description`), `packages/react/src/workflows/index.ts` (só exportar a tela e o componente do diff)
- Fazer (E10-31): as consultas (`['workflows', id, 'description', alvo]` e o diff), a tela com o seletor, as seções e os segmentos, **Baixar Markdown** e o componente do diff.
- Aceite: testes da descrição do exemplo (as seções na ordem, um item com filhos, o `code` em mono e o `value` "1,10" como veio); do seletor (publicada por padrão; o rascunho sem publicada); do **Baixar Markdown** (o nome do arquivo do `Content-Disposition`); do diff do exemplo ("Multiplicador, regra 4: multiplicador passou de 1,10 para 1,25." com o badge "Mudou") e do vazio "Nenhuma mudança no fluxo."; e dos quatro estados.

**F175 · Versões: lista, tela da versão, revisão e Enviar para revisão**
- dep: F172, F176
- modelo: opus
- arquivos: `packages/react/src/workflows/versions/` (novo), `packages/react/src/workflows/Workflows.tsx` (só as localizações `versions` e `version`), `packages/react/src/workflows/index.ts` (só exportar), `packages/react/src/workflows/queries.ts` (só as chaves de cache das versões, `['workflows', id, 'versions', …]`, e a invalidação do workflow depois de enviar, decidir e publicar), `packages/react/src/test-cases/reference-files/SimulateDialog.tsx` e o teste dele (só o alvo `version`); posse estendida pela global (D62), só depois que a F173 entrar na main: `packages/react/src/test-cases/index.ts` e `packages/react/src/test-cases/reference-files/index.ts` (só exportar `SimulateDialog`, `SimulateDialogProps`, `useReferenceFiles` e o tipo `Simulation`), `packages/react/src/test-cases/reference-files/queries.ts` (só a consulta da definição congelada da versão, `GET …/versions/{n}/definition`, com o alvo `version`) e `packages/react/src/test-cases/reference-files/messages.ts` (só a nota da versão e o erro `version_not_found`)
- Decidido pela global (D62): o **Simular** da tela da versão é um botão secundário que abre um menu com os arquivos de referência, do mais novo ao mais antigo; sem arquivos, fica desabilitado com "Envie um arquivo de referência na tela Testes."; o botão só aparece com `simulations.run` ou `workflows.edit`. A tarefa pode fazer agora tudo menos o **Simular** e acrescentá-lo depois que a F173 entrar na main.
- Fazer (E10-26 no diálogo de envio, E10-30): as consultas e mutações; a lista **Versões**; a tela da versão com as ações, o modal de **Devolver**, a confirmação de **Publicar versão**, os testes (o painel da F172 com o alvo da versão), o diff da F176 com os testes destacados, o **Calcular** (render prop `renderVersionUnitRun`) e o **Simular** (o `SimulateDialog` com `version`); o badge do estado e o diálogo **Enviar para revisão**, exportados para o editor, a Visão geral e as Revisões.
- Aceite: testes da lista com a v1 "Substituída", a v2 "Publicada", a v3 "Devolvida" e a v4 "Em revisão"; da tela da v2 em revisão com **Aprovar** e **Devolver** só com `versions.approve`; do **Aprovar** desabilitado com "1 teste falhando nesta versão."; do modal de devolução (motivo obrigatório, o envio `{reason}`); da confirmação de **Publicar versão** e da v1 virando "Substituída" depois; do teste do cliente em destaque com a justificativa; dos `409` com o texto da API; do **Simular** mandando `{version: 2}`; do diálogo de envio (a mensagem obrigatória com o contador, o envio `{revision, message}`, o `409 test_cases_failing` e o `version_open` com o texto); e do Auditor sem nenhuma ação.

**F174 · Editor: a versão na barra, Rodar testes, Enviar para revisão e a aba Testes**
- dep: F172, F175
- modelo: opus
- arquivos: `packages/react/src/editor/layout/`, `packages/react/src/editor/Editor.tsx` (só as props novas); posse estendida pela global: `packages/react/src/test-cases/runs/TestRunPanel.tsx` e `TestRunControls.tsx` (só a prop opcional `hideRunButton`, que esconde só o **Rodar testes** sem mudar o padrão) e `packages/react/src/test-cases/runs/TestRunPanel.test.tsx` (só o teste da prop); posse estendida pela global (aba Testes e rodada ao abrir): `packages/react/src/editor/Editor.test.tsx` e `packages/react/src/editor/Editor.sources.test.tsx` (só a lista de abas com 'Testes' depois de 'Problemas'), `e2e/epic-5/roles.spec.ts`, `e2e/epic-8/build-history.spec.ts` e `e2e/support/states-module.spec.ts` (só a lista de abas), e os simulados `e2e/epic-4/support/simulation.ts`, `e2e/epic-5/support/simulation.ts`, `e2e/epic-6/support/simulation.ts`, `e2e/epic-7/support/simulation.ts`, `e2e/support/history-simulation.ts` e `e2e/support/states-simulation.ts` (só o `POST /v1/workflows/{id}/draft/test-runs` com a rodada vazia `{target:{kind:'draft',revision,version:null}, ran_at, summary:{total:0,passed:0,failed:0,invalid:0}, results:[]}`); os simulados dos épicos 6 e 7 também são da F177, então a F174 entra depois dela na main, com rebase; e (posse estendida pela global, segunda vez) o `POST …/draft/test-runs` tratado como POST sem efeito (ADR 0025) nos filtros de gravação: `e2e/epic-5/support/screens.ts` (o regex do `watchWorkflowWrites`), `e2e/epic-8/build-history.spec.ts` e `e2e/support/states-module.spec.ts` (só o filtro; no `states-module.spec.ts`, também a segunda asserção de "não grava", na linha 174, com o mesmo propósito) e `e2e/epic-4/support/simulation.ts` (o registro de mutations não conta essa rota)
- Fazer (E10-26): "Rascunho" e "baseado na v1" na barra; **Rodar testes** e **Enviar para revisão** com as regras de desabilitado com o motivo; os testes rodando sozinhos ao abrir e depois de cada salvamento; o diálogo de envio da F175; a aba **Testes** com o painel compacto da F172; o **Executar lote** como secundário.
- Aceite: testes da barra com "Rascunho" e "baseado na v1"; do **Enviar para revisão** desabilitado com "Resolva 1 problema e 1 teste para enviar", com "A versão 2 ainda está em revisão." e escondido sem `versions.submit`; do **Rodar testes** atualizando a aba; da rodada automática depois de um salvamento (com o tempo simulado); da aba Testes com "4 passando · 1 falhando"; do envio abrindo a nota com o link; e do só leitura. Os testes da barra e do painel inferior do editor (épicos 4 a 9) seguem verdes.

**F177 · Visão geral, lista, Executar lote, execuções e agendamentos com a versão**
- dep: F175
- modelo: sonnet
- arquivos: `packages/react/src/workflows/overview/`, `packages/react/src/workflows/list/`, `packages/react/src/executions/trigger/`, `packages/react/src/executions/list/`, `packages/react/src/executions/detail/` (só a versão e o `catalog_changed`), `packages/react/src/executions/schedules/`; posse estendida pela global, só para acomodar o lote e o agendamento na versão publicada: `e2e/epic-6/support/simulation.ts` e `e2e/epic-7/support/simulation.ts` (o handler de `GET /v1/workflows/{id}/versions/{number}/definition` e o `published_version` coerente nos workflows simulados), `packages/react/src/executions/parameter-form/ParameterForm.dialog.test.tsx`, `packages/react/src/module/executionsByRole.test.tsx`, `packages/react/src/module/standalone/StandaloneScreens.test.tsx` e `packages/react/src/module/workflowsByRole.test.tsx` (só o fixture com versão publicada ou a consulta do teste, sem mudar outra asserção); e (posse estendida pela global, segunda vez) `packages/react/src/editor/layout/EditorBar.test.tsx` (a linha do `openEditor` que responde a definição da versão e as 2 asserções do texto antigo do Executar lote trocadas por 'Versão 1', aceitas pela global depois da edição; o arquivo também é da F174, que faz o rebase), `e2e/epic-7/schedules.spec.ts` (só a linha 50, que passa a esperar /Roda a versão publicada/), `e2e/epic-6/support/screens.ts` e `e2e/epic-7/support/screens.ts` (só os dois textos: "Versão 1" e "Roda a versão publicada (hoje v1)"), `e2e/epic-4/support/screens.ts`, `e2e/epic-5/support/screens.ts` e `e2e/epic-4/create-and-open-editor.spec.ts` (só o **Abrir editor** procurado no escopo do cabeçalho, sem `.first()`), e `e2e/visual/screens.spec.ts` só se falhar pelo mesmo motivo
- Fazer (E10-32): a **Versão em produção** e o **Rascunho** na Visão geral; a versão no card; o **Executar lote** na publicada, desabilitado sem ela, com o `409 published_version_changed`; a versão na lista e no painel; o `catalog_changed`; a versão e o motivo no agendamento.
- Aceite: testes da Visão geral com a v2 publicada ("v2 · publicada por Bruno há 2 h") e sem publicada (o vazio com **Abrir editor**); do rascunho com "1 problema · 1 teste falhando" e com "v3 em revisão"; do **Executar lote** desabilitado com "Publique uma versão para executar o lote."; do diálogo com "Versão 2" e o envio `{version: 2, …}`; do `409 published_version_changed` com o texto; da coluna "v2" e de "rascunho" na simulação; do `catalog_changed` com **Abrir catálogo**; do agendamento com "Roda a versão publicada (hoje v2)" e desabilitado sem publicada. Os testes da Visão geral, do disparo, da lista, do painel e dos agendamentos (épicos 6 e 7) seguem verdes.

**F178 · Revisões: a tela do tenant**
- dep: F175
- modelo: sonnet
- arquivos: `packages/react/src/reviews/` (novo), `docs/adr/` (a ADR da vertical `reviews`, a próxima livre)
- Fazer (E10-33): a consulta `GET /v1/versions` (`['reviews', filtro]`), as três seções, as ações por permissão, os quatro estados e o `index.ts` com a tela e a rota para o `module/`.
- Aceite: testes com a v2 em revisão do exemplo (**Revisar versão** só com `versions.approve`), com uma aprovada (**Publicar versão** só com `versions.publish`), com as decididas, do vazio e da navegação por teclado; `pnpm lint` verde com as fronteiras.

**F179 · Início e sino: as aprovações**
- dep: F175
- modelo: sonnet
- arquivos: `packages/react/src/home/`, `packages/react/src/notifications/`; posse estendida pela global: os simulados `e2e/epic-2/support/simulation.ts` a `e2e/epic-7/support/simulation.ts`, `e2e/support/simulated-api.ts`, `e2e/support/history-simulation.ts` e `e2e/support/states-simulation.ts`, só o `GET /v1/versions` respondendo `{items: [], next_cursor: null}` ao lado do `GET /v1/notifications`; esses simulados também são da F177 e da F174, então a ordem na main é F177, F174 e F179, cada uma com rebase
- Fazer (E10-33): o "Precisa de você" com as versões em revisão e as aprovadas, por permissão, e os dois tipos novos no sino, com o destino na tela da versão.
- Aceite: testes do "Precisa de você" com a v2 em revisão para quem tem `versions.approve` ("**Revisar versão**") e vazio para o Operador; com uma aprovada para quem tem `versions.publish`; do sino com `version_submitted`, `version_returned` e `execution_delivery_stalled` (D147: ícone de execução, destino o painel da execução) (texto da API, ícone e destino). Os testes do Início e do sino (épicos 1 e 7) seguem verdes.

**F180 · Auditoria › Configuração**
- dep: F169
- modelo: sonnet
- arquivos: `packages/react/src/audit/configuration/` (novo), `packages/react/src/audit/Audit.tsx`, `packages/react/src/audit/audit.css`, `packages/react/src/audit/index.ts`, `packages/react/src/audit/access/index.ts` (só os 5 exports exigidos pela ADR 0003; posse estendida pela global depois da verificação)
- Fazer (E10-34): as abas **Acessos** e **Configuração** (pela prop de aba, ligada às rotas pela F181), a consulta (`['audit', 'configuration', filtro]`), a lista, o detalhe, os filtros, **Mostrar salvamentos do rascunho**, o filtro pela entidade vindo de fora e **Carregar mais**.
- Aceite: testes da lista com a página do exemplo ("Versão publicada" e "Teste alterado", com quem e a entidade); do detalhe do `workflow_test_case_updated` com a justificativa e o que mudou marcado; de "Pessoa removida"; do filtro de período e de evento (o envio de `type` repetido); de **Mostrar salvamentos do rascunho** (desligado: o `type` não traz `workflow_draft_saved`); do filtro por `entity_id` vindo da prop; do **Carregar mais**; dos quatro estados; e da navegação por teclado. Os testes da aba Acessos (épico 2) seguem verdes.

**F181 · Integração do épico 10: menus, rotas, interface pública, simulado e glossário**
- dep: F170, F171, F172, F173, F174, F175, F176, F177, F178, F179, F180
- modelo: sonnet
- arquivos: `packages/react/src/module/`, `packages/react/src/index.ts` (só o `<Reviews>`), `e2e/support/` (a API simulada responde as versões, os testes, as rodadas, as propostas, a descrição, o diff, o Markdown, o lote na versão, a auditoria de configuração e o sino da "Campanha de referência — versões" com os exemplos do contrato), `docs/glossario.md`, `docs/incorporacao.md`, `README.md`, `.changeset/`, e `e2e/visual/__screenshots__/` só para as telas que mudam pelo épico (o relatório lista as telas); posse estendida pela global (decisão de 2026-12-06): um componente novo em `packages/react/src/editor/unit-run/` (o **Calcular** com alvo `{kind: 'version', number}` e `POST versions/{n}/unit-runs`), os exports dele em `packages/react/src/editor/unit-run/index.ts` e `packages/react/src/editor/index.ts`, ligado em `module/` como as outras render props (ADR 0062); e `e2e/visual/screens.spec.ts:58`, só o **Abrir editor** procurado no escopo do cabeçalho, sem `.first()` (como no c6d306c). As specs visuais das telas novas do épico 10 ficam com a F182; e `packages/react/src/editor/unit-run/queries.ts` (só o aditivo do `useVersionUnitRun`, do `VersionUnitRunRequest` e o import do `workflowVersionKey`; aceito pela global depois da edição)
- Fazer (E10-35): as rotas; os itens **Versões** e **Descrição** no menu do workflow, **Revisões** no menu do tenant e nas abas do incorporado; as abas da Auditoria nas rotas; o `<Reviews>` e o `screen="reviews"`; as render props (o trace do teste e o Calcular na versão, desenhados pelo editor); o evento `version_published`; o `module/screens.tsx` passa o `onOpenCatalog` ao `ExecutionPanel`, para o botão **Abrir catálogo** da F177 aparecer (achado da F177); a API simulada; os nomes novos no glossário (versão, versão em produção, versão aberta, devolver, publicar versão, teste do workflow, linha do teste, origem, justificativa, rodada, descrição gerada, diff, evento de configuração), com um changeset `minor`.
- Aceite: um teste de ponta a ponta no módulo simulado: mudar a regra no editor, ver o teste falhar e o envio desabilitado, alterar o teste como o Aprovador com a justificativa, enviar, aprovar e publicar pela tela da versão aberta das **Revisões**, ver o diff e a **Descrição**; o menu do workflow é "Visão geral, Versões, Execuções, Testes, Descrição"; o `<Reviews>` sozinho abre a lista; **Revisões** some sem `workflows.view`; `pnpm build` verde; o Auditor vê tudo só para leitura.

**F182 · Testes ponta a ponta do épico 10**
- dep: F181
- modelo: opus
- arquivos: `e2e/epic-10/` (nova), `e2e/support/`, `e2e/visual/`, `README.md`, e os helpers do modo real dos épicos 6 a 9 que criam cópias de workflow pela API (`e2e/epic-6/support/screens.ts`, `e2e/epic-7/support/`, `e2e/epic-8/support/`, `e2e/epic-9/support/` e `e2e/support/history-*.ts`), só para publicar a v1 da cópia (enviar, aprovar e publicar como o Admin) antes do lote, sem mudar outra asserção; e (posse estendida pela global) `e2e/epic-5/build-campaign.spec.ts`, só a consulta do status do **Calcular** e a espera que estoura
- Fazer: **todos** os fluxos do épico 10 do plano global ("Fluxos ponta a ponta" e "Roteiro de teste"), no modo simulado. A lista abaixo é o mínimo (D30):
  - a "Campanha de referência — versões" com a v1 publicada e os 5 testes passando;
  - mudar a regra 4 do Multiplicador para 1.25, **Rodar testes** ("4 passando · 1 falhando"; T1 16,50 × 18,75) e o **Enviar para revisão** desabilitado com o motivo;
  - o Configurador sem a ação no teste do cliente; o Aprovador altera T1 com a justificativa (e o botão desabilitado sem ela); o histórico;
  - enviar a v2 com a mensagem; abrir pelas **Revisões**, pelo sino e pelo "Precisa de você"; o diff e o teste destacado; **Calcular** na versão; **Simular** com o `expected.csv`; **Aprovar** e **Publicar versão**;
  - **Executar lote** na v2 e o CSV com `workflow_version` 2;
  - **Devolver** a v3 com motivo e o alerta para quem enviou;
  - um workflow novo com **Executar lote** desabilitado;
  - **Descrição** da v2 e do rascunho, e **Baixar Markdown**;
  - **Importar testes** com erro e sem erro;
  - **Salvar como teste** pelo Calcular e pela gaveta do trace;
  - **Auditoria › Configuração** filtrada pelo workflow;
  - papéis: o Configurador cria, roda e envia; o Aprovador aprova, devolve, publica e altera teste do cliente; o Operador executa a publicada sem **Aprovar**; o Auditor só lê;
  - as telas do épico 10 (barra do editor com o envio desabilitado, aba Testes, tela Testes com a grade, editor da linha com o autocomplete, histórico, importação com erro, Versões, tela da versão com o diff e o destaque, Descrição, Revisões, Precisa de você, Auditoria › Configuração com o detalhe) no `pnpm e2e:visual`, nos dois temas e nas faixas de largura do estilos §15.
  - **No modo real:**
    - o `FLUXO_BACKEND_DIR` dá o `tests/fixtures/reference_campaign/test_cases_versions.txt` e o `expected.csv`;
    - a mudança da regra, dos testes e das versões acontece em cópias do workflow "— versões" criadas pelo teste (cada uma com os testes importados e a v1 publicada pelo helper), para não depender da ordem dos specs nem mudar a cópia do `prepare-local`;
    - os specs dos épicos 6 a 9 continuam verdes, com o helper publicando a v1 das cópias.
  - (já falhava na main em c6e10e0, achado da verificação da F179) `e2e/epic-5/build-campaign.spec.ts:87`, "o Admin monta a campanha de referência…": o `getByRole('status')` casa 2 elementos no **Calcular** do editor e o teste estoura o tempo; a consulta passa a mirar só a região do Calcular (por nome ou escopo), sem `.first()` e sem aumentar o timeout.
- Aceite: `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 9 verdes. O modo real é exercitado no teste de integração do CK10.

**F183 · Manutenção: acabamentos agrupados do épico 10 (achados médios e baixos)**
- dep: F181
- modelo: sonnet
- arquivos: (a global preenche ao acrescentar cada item, sem sobrepor uma tarefa do épico que ainda esteja rodando), `packages/react/src/executions/api/state.ts`, `packages/react/src/executions/records/StateTrace.tsx`, `packages/react/src/states/list/StateList.tsx`, `packages/react/src/states/detail/StateDetail.tsx`, `packages/react/src/editor/canvas/run-values/` e o Voltar em `packages/react/src/module/screens.tsx` (itens da F167), `packages/react/src/states/adjustment/` e `packages/react/src/states/detail/StateValues.tsx` (itens da F186), `packages/react/src/audit/configuration/` e `packages/react/src/audit/Audit.tsx` (itens da F180), `packages/react/src/formula/test-line/`, `packages/react/src/formula/realMonaco.test.tsx`, `packages/react/src/formula/MonacoField.tsx` (só o `applyTheme`) e `packages/react/src/formula/index.ts` (itens da F170), `packages/react/src/workflows/versions/` e `packages/react/src/test-cases/reference-files/` (itens da F175), `packages/react/src/test-cases/save-as-test/`, `packages/react/src/executions/records/RecordTraceDrawer.tsx`, `packages/react/src/editor/unit-run/RecordRunPanel.tsx` e os testes dele, `packages/react/src/executions/comparison/` (só a ação na gaveta) e `packages/react/src/module/saveAsTest.test.tsx` (itens da F173), `packages/react/src/test-cases/runs/` (itens da F172), `packages/react/src/editor/sources/filters/SourceFilterList.test.tsx` e `packages/react/src/editor/sources/filters/FilterList.parameters.test.tsx` (só a estabilidade), `packages/react/src/reviews/` (itens da F178), `packages/react/src/editor/sources/source-block/SourceBlockProperties.test.tsx` e `SourceBlockProperties.tsx` (só se o defeito for do componente), `packages/react/src/workflows/overview/`, `packages/react/src/workflows/list/`, `packages/react/src/executions/trigger/`, `packages/react/src/executions/list/` e `packages/react/src/executions/schedules/` (itens da F177), `packages/react/src/home/Home.tsx`, `packages/react/src/home/Home.test.tsx` e `packages/react/src/notifications/NotificationBell.tsx` (itens da F179), `packages/react/src/notifications/NotificationBell.test.tsx` e `packages/react/src/workflows/description/WorkflowDescription.test.tsx` (só a estabilidade), (itens da F181) `packages/react/src/editor/unit-run/VersionUnitRun.tsx` e os testes dele, `packages/react/src/editor/preview/parameters.ts` (só a chave com a versão), `packages/react/src/workflows/queries.ts` (só o `refreshAfterVersionChange`), `packages/react/src/module/events.ts`, `packages/react/src/module/events.test.ts` (novo), `packages/react/src/module/ModuleProvider.tsx` (só a chamada do `onEvent`), `packages/react/src/module/TestTraceView.tsx` e o teste dele (novo), `packages/react/src/module/versionsByRole.test.tsx` e `packages/react/src/module/screens.tsx` (só o limite do número da versão); posse estendida pela global em 2026-12-08, só para os itens já listados: `editor/states/`, `editor/preview/` e `editor/unit-run/` (D158), `editor/canvas/run-values/RunValues.tsx` e `editor/canvas/StateBlock.test.tsx` (o "antes → depois" sem `role="group"`), `test-cases/index.ts` (reexportar o `VERSION_NOT_FOUND_MESSAGE`), `executions/detail/ExecutionPanel.tsx` (o `renderRecordAction` da comparação e o `title` redundante), `editor/layout/EditorBar.tsx` e `workflows/Workflows.tsx` (o `onOpenProblems`), o hook único entre `TestTraceView` e `VersionUnitRun` exportado por `workflows/index.ts` ou `editor/index.ts`, os testes novos `module/events.test.ts`, `module/TestTraceView.test.tsx` e `module/panelOrigin.test.ts`, e `module/epic7ByRole.test.tsx` e `module/screensByRole.test.tsx` (só a estabilidade). Estabilidade decidida pela global: espera maior por teste (`{ timeout: 4000 }` nas primeiras esperas, precedente D12/F43), sem mexer no timeout global nem no `vitest.config`.
- Fazer (a global acrescenta itens aqui enquanto a tarefa estiver pendente): os achados médios e baixos dos verificadores e revisores das tarefas F169 a F182, um item por achado, com a tarefa de origem entre parênteses.
  - (revisão da F186, épico 9) `states/adjustment/AdjustValueDialog.tsx`: uma exceção no `onAdjusted` não impede o `close()` nem deixa rejeição sem tratamento; `states/adjustment/newValue.ts`: o `isCalendarDate` trata os anos 0 a 99 sem o desvio de `Date.UTC` (1900 a 1999); `states/detail/StateValues.tsx`: o motivo "Esta linha não tem chave." só vale num estado por chave (não desabilita o botão num estado global).
  - (verificação da F167, épico 9) `executions/api/state.ts` e `records/StateTrace.tsx`: o `useMemo` de `useStateValueTypes` passa a funcionar (o `combine` não devolve um `Map` novo a cada render); `states/list/StateList.tsx`: a região de status existe desde a carga, e a contagem com filtro diz quando há páginas não carregadas; `states/detail/StateDetail.tsx`: a flag de foco do `closeCascade` não fica presa; o "antes → depois" do canvas é lido uma vez só pelo leitor de tela (sem `role="group"` com `aria-label` num `<p>`); o "Voltar para a execução" guarda a origem do próprio painel.
  - (D156 do back, contrato) o `GET` do extrato não tem mais `maxLength: 1000` no parâmetro `key` (chaves de até 3 partes de 10 000 caracteres): regerar os tipos da API e conferir que o filtro de chave do extrato (`states/`) não corta nem recusa a chave em 1000 caracteres; se cortar, deixar de cortar.
  - (D158 do back, contrato) depois da B264 do back: criar um estado pode responder `409 workflow_busy` (mostrar a mensagem e deixar tentar de novo, sem perder o que foi digitado) e `404 workflow_not_found`; as telas que leem o banco do cliente (Prévia, Calcular) mostram o `422 function_unavailable` com a mensagem do `detail`, como os outros erros da conexão. Regerar os tipos da API.
  - (revisão da F180) `audit/configuration/ConfigurationEvents.tsx:95-99` e `:308-315`: o Limpar filtros remove também o filtro vindo de fora, no estado vazio e no `invalid_data`.
  - (revisão da F180) `audit/configuration/detail.ts:58-71`: o `KEY_LABELS[key]` e o `STATUS_LABELS[value]` deixam de enxergar chaves herdadas do protótipo (`constructor`): usar `Object.hasOwn` ou `Map`.
  - (revisão da F180) `audit/configuration/detail.ts:79-81`: o "O que mudou" deixa de depender da ordem das chaves (sem `JSON.stringify` para comparar).
  - (revisão da F180) `ConfigurationEvents.tsx:360`: o detalhe não esvazia durante a animação de saída do diálogo.
  - (revisão da F180) `ConfigurationEvents.tsx:221-223`: o resumo ganha `aria-live`, e a contagem e o carregamento são anunciados ao mudar o filtro.
  - (revisão da F180) `ConfigurationEvents.tsx` com cerca de 300 linhas: extrair `useConfigurationFilters` e as colunas, sem mudar o comportamento.
  - (revisão da F180) `audit/Audit.tsx:37`: o `entityFilter` só é lido ao montar a aba não controlada; usar `key` para remontar quando o filtro de fora mudar.
  - (verificação da F170) `formula/test-line/TestLineEditor.tsx:162`: a região viva vazia não acrescenta mais os 6 px do `gap` de `.fc-formula` abaixo do campo (`.fc-test-line-status:empty { margin-block-start: -6px; }`, sem `display: none`, para continuar anunciando).
  - (verificação da F170) um teste digita de verdade o espaço e o `{` no Monaco real e confere que o autocomplete abre (hoje o `realMonaco.test.tsx:130` usa `triggerSuggest`).
  - (verificação da F170) `TestLineEditor.test.tsx:355` e `:383` trocam o `fireEvent.change` por `userEvent` com `setup()`, e o `getByTestId('valor')` de `:44` e `:356` vira consulta por papel ou rótulo.
  - (verificação da F170) um só `applyTheme`, exportado da `formula` e usado pelo `MonacoField.tsx` e pelo `TestLineMonacoField.tsx:42`, corrigindo o tema errado quando há dois temas.
  - (verificação da F175) os médios de `.claude/orquestracao/frontend/relatorios/F175-verificacao.md`, seção "Médios", um por um: o `draft_conflict` no envio passa a reler o rascunho; a marca de sessão nos callbacks de Aprovar, Devolver e Publicar; o texto de Publicar com o nome do workflow atualizado; o `403` dos arquivos de referência no Simular com a mensagem certa; os outros médios da revisão; e a constante `VERSION_NOT_FOUND_MESSAGE` num lugar só.
  - (verificação da F173) os médios de `F173-verificacao.md`, seção "Médios para a F183": `RecordTraceDrawer.tsx:110-111` com uma prop por linha; a ação **Salvar como teste** escondida ou desabilitada (com o motivo) quando o trace é `minimal` ou o registro não está `ok`; o `stale` no `RecordRunPanel`; a chave `['session']` vinda da constante e sem o `cleanup()` redundante nos testes; e a ação também na gaveta de `executions/comparison`, pela mesma render prop.
  - (verificação da F172) o `max-width` do `runs.css` volta a valer para os `Notice` e o trace (sem transbordar), e o `useNow` ganha teste da releitura de 30 s.
  - (verificação da F178) a classe `.fc-reviews-nowrap` sem uso sai, e as linhas das seções Em revisão e Aprovadas ganham o badge do estado da versão.
  - (instabilidade, F174 e F178) `FilterList.parameters.test.tsx` falhou 2 vezes em 3 rodadas isoladas, cada vez num teste diferente, e estourou o tempo no `pnpm test` inteiro: mesma abordagem do item abaixo.
  - (F182, defeito de produto) contraste da sugestão no editor da linha do teste, no tema claro: o destaque do prefixo digitado (`.monaco-highlighted-label .highlight`, rgb(187,231,255) sobre rgb(242,242,242)) tem 1,17:1; passa a ter contraste suficiente (estilos §contraste), pelo `applyTheme` único da `formula`. Teste ou captura que confere a cor.
  - (F182, defeito de produto) depois de **Salvar como teste** no Calcular do editor, a nota "Teste X criado." aparece (hoje some, provavelmente porque o `SaveAsTest` é remontado no `RecordRunPanel` depois do salvamento; na gaveta do trace ela aparece). Teste que falha antes e passa depois.
  - (instabilidade, F179 e F177, 3 ocorrências) `notifications/NotificationBell.test.tsx`, "mostra os não lidos num badge e no nome do botão" (o primeiro teste do arquivo): o `findByRole` de 1 s estoura no `pnpm test` inteiro e passa isolado. Mesma abordagem do item abaixo: ache a espera lenta (provavelmente o custo do primeiro render do arquivo) e estabilize sem aumentar o timeout global; prove com 5 rodadas seguidas da suíte inteira em paralelo.
  - (revisão React da F181, 1) `editor/unit-run/VersionUnitRun.tsx:71`: o `useRunParameters` usa uma chave com a versão (`editor/preview/parameters.ts:33`), para os parâmetros do Calcular da versão e do rascunho não se sobrescreverem. Teste.
  - (revisão React da F181, 2) `workflows/queries.ts:73-81`, `refreshAfterVersionChange`: deixa de invalidar `['workflows', id, 'versions', n, 'unit-run', runId]` (como o test-run, por `resetQueries`); aprovar, devolver, publicar ou enviar com um Calcular feito não refaz o `POST …/unit-runs`. Teste com um POST só.
  - (revisão React da F181, 3) `module/events.ts:26-28` e `ModuleProvider.tsx:54`: um `onEvent` do hospedeiro que lança erro não quebra o `setQueryData` nem o `onSuccess` do `useDecision` (`try/catch` com `reportError`, ou `queueMicrotask`). Teste.
  - (revisão React da F181, 4) `module/events.ts`: a chave vem do `workflowVersionKey` exportado (ADR 0088), sem 'workflows' e 'versions' à mão.
  - (revisão React da F181, 5) `module/events.test.ts` novo: o desmonte, o StrictMode, o refetch que já traz `published` sem emitir, a escrita depois de limpar a sessão, e o "avisa uma vez" esperando o refetch assentar.
  - (revisão React da F181, 6) testes do `TestTraceView` (o desenho, o carregando, o erro da definição e o trace da rota `/tests`) e, no `VersionUnitRun`, o erro de parâmetro e a entrada múltipla.
  - (revisão React da F181, 7) `module/versionsByRole.test.tsx`: casos negativos das linhas 271 (Início sem `workflows.view`) e 324 (Ver histórico só com `audit.view`); o teste de ausência do Calcular (236-242) com a definição simulada, para falhar sem a regra.
  - (revisão React da F181, baixos) o número da versão com limite (`Number.isSafeInteger`) em `module/screens.tsx:162`; o `entity_id` da auditoria validado; a query da definição duplicada em `TestTraceView.tsx:15-29` e `VersionUnitRun.tsx:33-39` vira uma só; os traces com `symbols`; o `onReload` do `RunError` que não faz nada passa a recarregar ou sai.
  - (instabilidade, F174, F178 e F179, 5 ocorrências) `packages/react/src/workflows/description/WorkflowDescription.test.tsx` estoura o tempo sob carga e passa isolado: mesma abordagem do item abaixo, sem aumentar o timeout global; prove com 5 rodadas seguidas da suíte inteira em paralelo.
  - (instabilidade, F169, F180 e F175) `SourceFilterList.test.tsx` estoura o tempo sob carga e passa isolado: ache a espera lenta (por exemplo, `findBy` com timeout curto ou digitação lenta) e estabilize sem aumentar o timeout global; prove com 5 rodadas seguidas da suíte inteira em paralelo.
  - (já falhava na main em c6e10e0, achado da verificação da F179) `editor/sources/source-block/SourceBlockProperties.test.tsx`, teste "inclui, muda e remove ligações": falha sempre, isolado, na worktree e na main. Ache a causa (teste ou componente) e corrija; prove com 5 rodadas seguidas.
  - (revisão React da F177) no switch do agendamento, o `no_published_version` relê o `publishedVersionKey` e a lista de workflows.
  - (revisão React da F177) o motivo do switch bloqueado aparece num tooltip acessível, não só no `title`.
  - (revisão React da F177) o **Executar lote** não busca o workflow duas vezes e exige `workflows.view`.
  - (revisão React da F177) nos testes: sem consulta por classe CSS, `closest('tr')` e `selector: 'span'`; nomes de teste corretos.
  - (revisão React da F177) o `onOpenProblems` sem uso sai.
  - (revisão React da F177) a coluna **Versão** não mostra célula vazia (traço ou texto do estilo).
  - (revisão React da F177) sai o `title` redundante em "v2".
  - (revisão React da F177) a coluna **Versão** não chama `new Date()` no render (relógio injetado ou `useNow`).
  - (revisão React da F177, tentativa 2) `executions/trigger/queries.ts:40-41`, `usePinnedWorkflow`: deixa de fixar o dado velho do cache ao abrir o diálogo (o agendamento não tem `published_version_changed` para corrigir e mostraria "hoje vN" com os parâmetros da vN velha): fixa só um dado que não esteja em refetch (`!query.isFetching`) ou o primeiro fetch concluído depois da montagem; o comentário de `queries.ts:12` passa a dizer o que o código faz.
  - (revisão React da F177, tentativa 2) `executions/trigger/queries.ts:40`: o pin guarda o `workflowId` e é ignorado quando o id muda com o diálogo montado (o `TriggerExecutionDialog` é exportado), ou o diálogo exige `key={workflowId}`, documentado.
  - (revisão React da F177, tentativa 2) `ScheduleDialog.test.tsx:~392-410` e `TriggerExecution.test.tsx:~313-333`: a espera passa a ser pela v3 no cache (`queryClient.isFetching() === 0` ou um sinal visível), não pela saída da requisição; provar que os dois testes falham com `const pinned = query.data`.
  - (verificação da F179) formatação à mão, sem formatador de fora: `home/Home.test.tsx:316` sem recuo e as linhas 330 e 332 acima de 120 colunas; as linhas longas do `HomeFrame` (`needs={needs}`) e do `!session.hasPermission(VIEW_PERMISSION)` em `home/Home.tsx`.
  - (verificação da F179) `notifications/NotificationBell.tsx`: sem non-null assertion em `notification.execution!` e `notification.version_number!`, estreitando pelo retorno de `alertDestination`.
  - (revisão React da F177, tentativa 2, baixos) o `readErrorMessage(workflowQuery.error ?? definitionQuery.error)` de `ScheduleDialog.tsx:~122` e `TriggerExecutionDialog.tsx:~158` mostra o erro certo, não o do refetch de fundo; o pin em `useState` é limpo na troca de sessão (ADR 0015); o `focusManager.setFocused(undefined)` de `ScheduleDialog.test.tsx:412` e do equivalente em `TriggerExecution.test.tsx` vai para `afterEach` ou `try/finally`.
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes.

**F202 · Correção: estabilidade do e2e "declarar parâmetro" do épico 6**
- dep: —
- modelo: sonnet
- arquivos: `e2e/epic-6/declare-parameter.spec.ts` e, só se a causa estiver lá, `e2e/epic-6/support/` (posse estendida pela global). Se a causa estiver no código do produto, pare e avise a global antes de editar.
- Fazer (instabilidade decidida pela global em 2026-12-08, 3ª ocorrência: F177, checagem combinada da F179 e tentativa 2 da F182): `e2e/epic-6/declare-parameter.spec.ts` falha quando roda junto com o `pnpm e2e:visual` (ou sob carga) e passa sozinho. Ache a causa: espera por tempo fixo, dado compartilhado entre workers, ordem de requisições, foco ou animação. Estabilize com esperas determinísticas (por estado da tela ou resposta da rede) e dados próprios do teste, sem aumentar o timeout global, sem `retries` e sem tirar o teste da suíte.
- Aceite: a spec passa 5 vezes seguidas rodando junto com o `pnpm e2e:visual`, e 3 vezes seguidas no `pnpm e2e` completo; nenhum outro teste muda de comportamento.

**F203 · Correção: espera do campo de fórmula nos e2e (mesmo padrão da F202)**
- dep: F202
- modelo: sonnet
- arquivos: `e2e/epic-4/support/screens.ts` (só o `formulaOf` e o `writeFormula`) e, nas specs que usam o campo de fórmula (`e2e/epic-4/`, `e2e/epic-5/`, `e2e/epic-8/`, `e2e/epic-9/`, `e2e/epic-10/`, `e2e/support/*-module.spec.ts` e `e2e/visual/epic-8-screens.spec.ts` e `epic-10-screens.spec.ts`), só a linha que espera o campo de fórmula aparecer; posse estendida pela global em 2026-12-08: os 6 PNGs `e2e/visual/__screenshots__/epic6-trace-drawer-{light,dark}-{900,1180,1440}.png`, regravados só pela captura `epic6-trace-drawer` (o baseline ficou velho com a F183, que desabilita o "Salvar como teste" num registro com erro), e os 12 PNGs `epic10-test-line-editor-{light,dark}-{900,1180,1440}.png` e `epic10-reviews-{light,dark}-{900,1180,1440}.png`, regravados só por essas duas capturas (mudanças intencionais da F183 em `test-line.css`, `Reviews.tsx` e `reviews.css`)
- Fazer (decidido pela global em 2026-12-08, a partir da F202): o campo de fórmula é o Monaco, carregado sob demanda; sob carga, o primeiro carregamento passa dos 5 s do `toBeVisible()`. A F202 corrigiu só a spec do épico 6. Leve a mesma correção para o ponto único (`formulaOf`/`writeFormula`): esperar o campo com `waitFor({ state: 'visible' })`, com teto no timeout do teste, sem aumentar timeout global e sem `retries`. Nas specs que esperam o campo direto com `toBeVisible()`, troque pela mesma espera. Confira também se a instabilidade do `e2e/epic-4/draft-autosave.spec.ts` (2 ocorrências até aqui) tinha essa causa.
- Aceite: o `pnpm e2e` completo passa 3 vezes seguidas e o `pnpm e2e:visual` 2 vezes seguidas; `e2e/epic-4/` com `--repeat-each=8 --workers=8` passa 8 de 8; nenhuma asserção muda.

**F205 · Correção da integração do épico 10: o nível do trace no e2e do épico 8 publica uma versão nova**
- dep: F203
- modelo: sonnet
- arquivos: `e2e/epic-8/trace-levels.spec.ts`, `e2e/support/published-version.ts` (só um auxiliar novo, sem mudar o `publishFirstVersion`) e o spec do auxiliar, se houver
- Fazer (integração do épico 10 reprovada, relatório `../.orquestracao/relatorios/integracao-E10.md`): o `e2e/epic-8/trace-levels.spec.ts:47` falha na API real (asserção da linha 32, `execution.trace_level` esperado `full`). Desde o épico 10 o lote roda só a versão publicada (E10-16), e a v1 da cópia está em `standard`; o spec muda o "Nível do trace" só no rascunho.
  - Um auxiliar novo em `e2e/support/published-version.ts` publica o rascunho salvo como versão nova (enviar, aprovar e publicar com a sessão do Admin, como o `publishFirstVersion`), mesmo que já exista versão publicada; devolve o número.
  - No spec, depois de cada `setTraceLevel`, publica o rascunho antes de disparar, só no modo real; no simulado, que já trata o primeiro rascunho limpo como publicado, nada muda.
  - O que o spec prova não muda: com Completo a gaveta mostra os itens; com Padrão, só a contagem e a nota.
- Aceite: o spec falha antes na API real e passa depois, nos dois modos; `pnpm typecheck` e `pnpm lint` verdes; os outros specs que usam o `published-version.ts` continuam verdes.

**F207 · Correção: exemplos do contrato simulado alinhados à B260 do back**
- dep: F205
- modelo: sonnet
- arquivos: `e2e/support/contract.ts` (só o `EXAMPLES` e o que a conferência apontar), `packages/react/src/api/generated/` (se o `pnpm generate:api` mudar algo) e, só se o `pnpm typecheck` apontar pelo `unexpected_failure`, os mapas de rótulo dos códigos de falha (`packages/react/src/executions/records/labels.ts`, `packages/react/src/editor/preview/messages.ts`) e os testes deles
- Fazer (achado do portão F184): a B260 do back (e02353e) mudou o `contracts/openapi.yaml`, e o `contract-examples` reprova. O exemplo `ExecutionAbortedCatalogChanged` passou a dizer "(decimal(2) → decimal(3))"; entraram o código de falha `unexpected_failure` e o `Problem` no lugar do `DraftRunConflictProblem` em duas rotas de agendamento. Alinhar o contrato simulado do e2e a todo o diff da B260 no `openapi.yaml` (`git -C ../backend diff checkpoint-9..main -- contracts/openapi.yaml`, olhando o que é da B260).
  - Se o `unexpected_failure` entrar nos tipos gerados, o rótulo é "Falha inesperada ao rodar esta linha. O detalhe está no log." (o mesmo que a F188 previa; a F188 só confere que já está lá).
- Aceite: o `contract-examples` verde; `pnpm typecheck`, `pnpm lint` e `pnpm test` verdes (fora as 3 da Home, do relógio, que a F206 corrige); o `pnpm e2e` sem a falha do contrato.

**F209 · Correção da integração do épico 10 (2ª): o diálogo do lote aceita a versão publicada pelo spec do nível do trace**
- dep: F207
- modelo: sonnet
- arquivos: `e2e/epic-6/support/screens.ts` (só o `openTrigger`) e `e2e/epic-8/trace-levels.spec.ts`
- Fazer (integração do épico 10 reprovada de novo, relatório `../.orquestracao/relatorios/integracao-E10.md`): com a F205, o spec publica o rascunho e o diálogo "Executar lote" mostra "Versão 2"; o `openTrigger` (`e2e/epic-6/support/screens.ts:54`) exige o texto exato "Versão 1" e estoura o tempo.
  - O `openTrigger` ganha um parâmetro opcional com a versão esperada, padrão 1; as outras 6 chamadas não mudam.
  - No modo real, o `trace-levels` passa o número que o auxiliar de publicação devolve.
- Aceite: o `trace-levels.spec.ts` passa nos dois modos. A prova no modo real é obrigatória desta vez: o verificador sobe a API, o worker e o agendador do back na main num banco e num bucket próprios (como o verificador de integração faz, banco criado por Python do host, nunca `docker exec`), roda o spec e encerra tudo, apagando o banco e o bucket que criou; o back está parado no CK10, sem conflito. As outras specs que usam o `openTrigger` continuam verdes no simulado; `pnpm typecheck` e `pnpm lint` verdes.

**F184 · Portão do épico 10**
- tipo: portao
- dep: F169, F170, F171, F172, F173, F174, F175, F176, F177, F178, F179, F180, F181, F182, F183, F202, F203, F205, F207, F209
- modelo: sonnet
- Aceite: o mesmo da F168, com as telas do épico 10 provadas pelo `pnpm e2e:visual`.

### Épico 11 — Simulação, reprocessamento e debug

As decisões E11-1 a E11-14 (modos, simulação sem arquivo, diff contra as entregas, reprocessamento com confirmação, reprocessar falhas, ignorar com justificativa, reprocessamento com Estado, sino) estão no plano do back (`../backend/docs/plano.md`, épico 11, e Contratos, "Simulação, reprocessamento e debug"). O contrato é o da B265. Decisões do front, propostas e decididas pela sessão global em 2026-12-03 (nenhuma espera o dono):
- **E11-16, capturas do `e2e:visual` (regra da global, D66):** toda tarefa do épico 11 que muda uma tela capturada tem na posse os PNGs dessas telas em `e2e/visual/__screenshots__/`. O implementador olha o diff de cada um e só regrava o que mudou pela própria tarefa; o relatório lista os PNGs regravados, cada um com a mudança; o verificador confere uma amostra e exige o `e2e:visual` com 42 de 42. Um PNG que muda por outro motivo (hora, fonte, outra tarefa) não é regravado: a tarefa para e avisa a global.
- **E11-15, onde fica cada coisa:**
  - `executions/diff/` (novo): o resumo e a lista do diff contra as entregas, a confirmação (**Confirmar entrega**), o prazo e o aviso do Estado; usado no painel da simulação sem arquivo e do reprocessamento;
  - `executions/simulation/` (novo): o diálogo **Simular** sem arquivo (rascunho ou versão, com o formulário de parâmetros de `executions/parameter-form/`), exportado pelo `index.ts` para o editor e para a tela da versão (pelo `module/`, como a ADR 0062);
  - `executions/reprocessing/` (novo): o diálogo **Reprocessar** (versão, todos ou os selecionados) e o `409 reprocessing_pending`;
  - `executions/failure-retry/` (novo): o diálogo **Reprocessar falhas**, com o envio do Excel corrigido por dataset;
  - `executions/dismissals/` (novo): o modal **Ignorar com justificativa** e a seção **Ignorados** do painel;
  - `executions/debug/` (novo): a tela **Depurar** de um registro; o canvas em modo leitura chega por render prop do `module/`, desenhado pelo `editor/canvas/run-values/` (ADR 0062), sem `executions` importar `editor`;
  - `executions/detail/`: o modo, a origem e as derivadas, o `awaiting_confirmation`, os arquivos lidos, as ações novas e a proposta de ajuste do Estado;
  - `executions/records/`: a seleção de registros, o status `dismissed`, **Depurar** e os tipos na gaveta (F118);
  - `executions/trigger/`: **Reprocessar** na nota de sobreposição;
  - `editor/layout/`: **Simular** na barra; `workflows/versions/`: **Simular** sem arquivo na tela da versão;
  - `notifications/` e `home/`: os tipos novos e o "Precisa de você" completo;
  - `module/shell/` e `module/embedded/`: o caminho na barra do conteúdo e a busca **Ctrl K**;
  - `module/`: a rota da depuração e as render props.
  - Dependências entre verticais sem ciclo: `executions` não importa `editor`, `workflows` nem `states`; a proposta de ajuste abre a tela do estado por link (rota), não por componente.
  - Motivo: ADR 0003 (a vertical nasce da tela) e a divisão da E10-25.
- **E11-16, Simular** (design §10 e §12; estilos §9, "Editor: barra superior… Testar, Simular, Enviar para revisão"):
  - **barra do editor:** **Simular** (secundário), entre **Rodar testes** e **Enviar para revisão**, com `simulations.run`; desabilitado com "Salvando…" ou "Resolva 1 problema para simular." (o rascunho com problema);
  - **tela da versão:** **Simular** abre a escolha "Contra o que foi entregue" (o diálogo novo) ou "Com arquivo de referência" (o `SimulateDialog` do E7, com o alvo `version`);
  - o diálogo: o alvo no topo ("Rascunho · revisão 31" ou "Versão 2"), o formulário de parâmetros com os padrões e a nota "Nada é entregue e o estado não muda."; **Simular** (principal) dispara e abre o painel da simulação;
  - os `409` (`draft_conflict`, `draft_has_problems`, `version_returned`) com o texto da API.
- **E11-17, o diff** (design §11, "312 mudam, 9.688 iguais", com valor antigo e novo):
  - no painel da simulação sem arquivo e do reprocessamento, a seção **Diferenças**, depois do resumo da execução: a linha "312 mudam · 9.688 iguais · 0 novos · 0 falharam · 0 fora do resultado" (os zeros em texto secundário), com o filtro por classe (os mesmos rótulos, como abas compactas);
  - a lista: a chave do registro em mono, a classe (badge: "Muda" âmbar, "Igual" neutro, "Novo" azul, "Falhou" vermelho, "Fora do resultado" neutro; ícone + texto, nunca só cor), a revisão entregue ("rev. 1"), e por campo mudado "16,50 → 18,75" (números no padrão brasileiro, E4-24; o campo mudado em `heading-14`); **Carregar mais** pelo cursor;
  - `old_values` `partial` ou `unavailable`: a nota "O trace da execução que entregou guardou só o mínimo: dá para ver o que muda, não os valores antigos." e "—" no antigo;
  - antes do fim (`comparing`): o carregando com "Comparando com o que foi entregue…".
- **E11-18, Reprocessar** (design §10 "Corrigir e prosseguir", §11):
  - **no painel** de uma execução de lote, reprocessamento ou `failure_retry` terminada: **Reprocessar** (secundário), com `executions.reprocess`; na lista de registros, **Selecionar registros** liga as caixas de seleção (até 10.000; "312 selecionados") e **Reprocessar selecionados**;
  - o diálogo: a versão ("Versão 2 (publicada)", fixa; com a origem em outra versão, a nota "A execução de origem usou a v1."), o escopo ("Todos os registros do período" ou "Só os 312 selecionados"), os parâmetros da origem só para leitura e a nota "O Fluxo simula primeiro. Nada é entregue sem a sua confirmação."; **Reprocessar** (principal);
  - **na sobreposição:** o `409 scope_already_delivered` do **Executar lote** passa a ter **Reprocessar** (principal), que abre o diálogo a partir da execução mais recente do `overlapping`, e **Executar mesmo assim** (secundário, o `confirm_overlap` de hoje);
  - `409 reprocessing_pending`: a mensagem da API e o link **Abrir reprocessamento pendente**; `version_not_published` e os outros com o texto da API.
- **E11-19, confirmar** (design §11, passo 4):
  - no painel em `awaiting_confirmation`: a faixa no topo "Aguardando confirmação · confirme até 17/12 às 14:00", com **Confirmar entrega** (principal) e **Cancelar** (secundário, o de hoje);
  - **Confirmar entrega** abre o modal "Entregar 312 registros com a revisão nova? Os 9.688 iguais não mudam."; o `409 reprocessing_outdated` mostra a mensagem da API e oferece **Cancelar** e **Reprocessar** de novo;
  - depois: o painel segue como o do lote (entregando, concluída, **Baixar CSV**); o `cancellation_reason` `confirmation_expired` mostra "Expirou sem confirmação. Nada foi entregue.".
- **E11-20, reprocessar falhas** (design §10; §11, "aceita o arquivo corrigido"):
  - no painel, com registros `error` não dispensados: **Reprocessar falhas** (secundário), com `executions.reprocess`;
  - o diálogo: "Relê só os 12 registros com erro, na mesma versão e no mesmo período."; para cada arquivo Excel lido (`files_read`), o nome do dataset, o arquivo e o SHA-256 cortado, e **Enviar arquivo corrigido** (opcional, `.xlsx` até 20 MB, com o nome escolhido e **Remover**); **Reprocessar falhas** (principal);
  - os erros do upload e o `no_failed_records` com o texto da API.
- **E11-21, ignorar com justificativa** (design §10, "Falha aceitável"):
  - **Ignorar com justificativa** (secundário, com `errors.ignore`) no grupo de erro do painel ("Ignorar os 12 deste grupo") e na lista de registros com seleção (só os `error` selecionados);
  - o modal com motivo (estilos §7.7): "Ignorar 12 registros com erro?", a justificativa (10 a 500 caracteres, com o contador) e a nota "Não dá para desfazer. Fica registrado quem, quando e por quê.";
  - depois: o badge "Ignorado com justificativa" (neutro) na lista e na gaveta; os totais com "1 ignorado"; a seção **Ignorados** no painel (a justificativa, quem e quando); o `409 record_not_failed` com o texto da API.
- **E11-22, Depurar** (design §12, "Tela de debug: canvas com os valores de um registro… erros agrupados por causa"):
  - **entradas:** **Depurar** na linha do registro, na gaveta do trace e no grupo de erro ("Depurar o primeiro"), com `traces.view`;
  - **a tela** (`/executions/:id/records/:resultKey/debug`, em tela cheia como o editor): no topo, "Voltar para a execução", a chave do registro em mono, o status, a versão ("v2") e **Salvar como teste** (E10, com `test_cases.edit`); o canvas da definição congelada **só para leitura**, com os valores do registro em cada bloco (o `RunValues` do E5-21: executou, falhou, não rodou, a regra que casou, o antes → depois do Estado), o bloco que falhou selecionado e o painel lateral com as entradas e as saídas do bloco selecionado, formatadas pelos `variable_types`; o erro com o nó, o código e a mensagem;
  - trace `minimal`: no lugar do canvas, "Esta execução guardou o trace mínimo. Não há valores para depurar." e o link para o painel;
  - a navegação entre os registros do mesmo grupo de erro: **Anterior** e **Próximo** (setas do teclado também).
- **E11-23, os tipos na gaveta (F118):** a gaveta do trace guardado formata os valores pelos `variable_types` da definição (decimal com as casas, data `dd/mm/aaaa`, data e hora, booleano "verdadeiro"/"falso"); com `variable_types` nulo (execução antiga), o comportamento de hoje. O `useStateValueTypes` (ADR 0085) continua para o Estado.
- **E11-24, reprocessamento com Estado** (design §8):
  - no diff de um reprocessamento com `state_notice`: a nota do back em destaque (âmbar) acima de **Confirmar entrega**;
  - depois da confirmação, a seção **Estado** do painel: no estado global, "Proposta de ajuste: 412,30 (a cascata a partir deste reprocessamento)" com **Ver proposta**, que abre a tela do estado com a simulação de cascata (`/states/:id?cascade=<id>`), onde o **Ajustar valor** da proposta já existe (E9); enquanto a cascata roda, "Simulando a cascata…"; a cascata `failed` mostra a mensagem dela; no estado por chave, "3 chaves mudaram" com a lista (até 100) e **Simular cascata** por chave (link para a tela do estado com a chave).
- **E11-25, sino, Início, caminho e Ctrl K** (design §15; estilos §16):
  - **sino:** os tipos `reprocessing_awaiting_confirmation` (ícone de execução, destino o painel) e `reprocessing_expired`, com o texto da API;
  - **Precisa de você** (Início): a lista do `GET /v1/notifications?needs_action=true`, um item por alerta, com a ação: **Decidir** (`awaiting_decision`), **Ver alerta** (`pre_validation_alert`), **Revisar versão** (`version_submitted`, substitui a lista de versões do E10-33 para quem aprova; o **Publicar versão** das aprovadas continua pela lista de versões), **Confirmar entrega** (`reprocessing_awaiting_confirmation`) e **Ver execução** (`execution_delivery_stalled`); até 10, com **Ver todos** no sino; o vazio de hoje continua;
  - **caminho** na barra do conteúdo (casca e incorporado): "Workflows / Campanha de referência — versões / Execuções / 10/12 14:00", cada parte um link, a última sem link, cortada com reticências no meio quando falta largura (estilos §15);
  - **Ctrl K** (⌘K no Mac), só no casca (no incorporado, só com a prop `commandPalette`, para não brigar com o atalho do sistema hospedeiro): a busca por nome em workflows, estados, datasets e telas do menu, sobre as listas que já existem (as primeiras páginas, filtradas no navegador), com as setas, Enter e Esc; o foco volta para onde estava.
- **E11-26, módulo e interface pública:** a rota `/executions/:id/records/:resultKey/debug`; as render props (o canvas da depuração e o **Simular** na tela da versão); a prop `commandPalette` no `<FluxoCalculo>` incorporado; o evento `onEvent` `reprocessing_confirmed` (design §3, "eventos").
- **E11-27, rótulos novos** (estilos §13; a global acrescenta ao `docs/estilos.md`): **Simular**, **Reprocessar**, **Reprocessar selecionados**, **Reprocessar falhas**, **Confirmar entrega**, **Ignorar com justificativa**, **Depurar**, **Ver proposta**, **Selecionar registros**, **Enviar arquivo corrigido**, **Abrir reprocessamento pendente**, **Executar mesmo assim**. Os que já existem: **Cancelar**, **Simular cascata**, **Salvar como teste**, **Baixar CSV**.

**F188 · Tipos da API do épico 11**
- tipo: contrato
- dep: B265, F184
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/support/contract-schema.ts` e o spec dele; e, pela D47, só para o ajuste mínimo de tipo do contrato novo, os componentes e testes que o `pnpm typecheck` apontar (os mapas exaustivos de `mode`, de status, de status de registro e de `notifications/` com rótulo provisório)
- Fazer: gerar os tipos do contrato da B265 (`pnpm generate:api`); acrescentar os exemplos do épico 11 ao contrato simulado do e2e. Nada de mascarar no componente com `?? []`.
  - (D47) o ajuste fora das pastas de tipos é só de tipo: nenhum comportamento novo.
  - (B260 do back, decidido pela global em 2026-12-09) o contrato ganha o código de falha `unexpected_failure` ("Falha inesperada ao rodar esta linha. O detalhe está no log."): os mapas de rótulo dos códigos de falha (`executions/records/labels.ts`, `editor/preview/messages.ts`) recebem esse rótulo, não um provisório.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; o `pnpm e2e` dos épicos 4 a 10 verde no simulado.

**F189 · Execuções: o diff contra as entregas e a confirmação**
- dep: F188
- modelo: opus
- arquivos: `packages/react/src/executions/diff/` (novo), `packages/react/src/executions/detail/` (só a seção **Diferenças**, a faixa de `awaiting_confirmation` e o `confirmation_expired`), `packages/react/src/executions/index.ts`
- Fazer (E11-17, E11-19): as consultas (`['executions', id, 'diff']` e `['executions', id, 'diff', 'records', classes]`), o resumo, a lista com o filtro por classe e o cursor, a nota do valor antigo indisponível, a faixa com o prazo, **Confirmar entrega** com o modal e o `409 reprocessing_outdated`, e o expirado.
- Aceite: testes do resumo do exemplo ("312 mudam · 9.688 iguais"); da lista com a chave `changed` "16,50 → 18,75" e o campo mudado; do filtro por classe (o envio de `class` repetido); do `old_values` `unavailable` ("—" e a nota); do `comparing`; da confirmação (o modal com as contagens, o POST e o painel indo para entregando); do `reprocessing_outdated` com as duas ações; do expirado; dos quatro estados; e da navegação por teclado.

**F190 · Simular sem arquivo no editor e na versão**
- dep: F189
- modelo: sonnet
- arquivos: `packages/react/src/executions/simulation/` (novo), `packages/react/src/executions/index.ts` (só exportar o diálogo), `packages/react/src/editor/layout/` (só o **Simular** na barra), `packages/react/src/workflows/versions/` (só a escolha do **Simular** na tela da versão), e os PNGs de `e2e/visual/__screenshots__/` que mudam pelo **Simular** (menos os do `epic10-needs-you`, que são da F224), regravados só depois de olhar o diff de cada um
- Fazer (E11-16): o diálogo com o alvo e os parâmetros, o disparo e a navegação ao painel; o botão na barra do editor (desabilitado com os motivos); a escolha na tela da versão (o diálogo novo ou o `SimulateDialog` do E7, recebidos por render prop do `module/`).
- Aceite: testes do diálogo do rascunho (o envio `{revision, parameters}` e a navegação) e da versão (`{version, parameters}`); do botão desabilitado com "Salvando…" e com o problema; dos `409` com o texto da API; da escolha na tela da versão; do botão sem `simulations.run` (não aparece); e da navegação por teclado. Os testes da barra do editor e da tela da versão (épico 10) seguem verdes. O `pnpm e2e:visual` passa, exceto o `epic10-needs-you`, e o relatório lista os PNGs regravados com a mudança de cada um; o verificador confere uma amostra.

**F191 · Reprocessar no painel, na lista de registros e na sobreposição**
- dep: F189
- modelo: opus
- arquivos: `packages/react/src/executions/reprocessing/` (novo), `packages/react/src/executions/detail/` (só o **Reprocessar**, a origem e as derivadas), `packages/react/src/executions/records/` (só a seleção e o **Reprocessar selecionados**), `packages/react/src/executions/trigger/OverlapNote.tsx`, `packages/react/src/executions/trigger/TriggerExecutionDialog.tsx` e `packages/react/src/executions/trigger/messages.ts` (só a sobreposição com **Reprocessar** e **Executar mesmo assim**), `packages/react/src/executions/index.ts`
- Fazer (E11-18): o diálogo e o disparo; a seleção de registros (até 10.000, com a contagem); a origem ("Reprocessamento de 10/12 14:00", link) e as derivadas no painel; a sobreposição com as duas ações; o `reprocessing_pending` com o link.
- Aceite: testes do diálogo a partir do painel (o envio `{}` e o `{result_keys}` dos selecionados); da origem em outra versão (a nota); da seleção (o limite de 10.000 desabilita com o motivo); da sobreposição (as duas ações; **Reprocessar** abre o diálogo com a execução mais recente do `overlapping`); do `reprocessing_pending` e do `version_not_published`; do botão sem `executions.reprocess` (não aparece); e da navegação por teclado. Os testes do disparo e da sobreposição (épico 7) seguem verdes.

**F192 · Reprocessar falhas com o Excel corrigido**
- dep: F188
- modelo: sonnet
- arquivos: `packages/react/src/executions/failure-retry/` (novo), `packages/react/src/executions/detail/` (só o **Reprocessar falhas** e os arquivos lidos), `packages/react/src/executions/index.ts`, e a linha `files_read: []` da fixture EXECUTION de `packages/react/src/module/standalone/StandaloneScreens.test.tsx` (campo exigido pelo contrato desde a F188; D66)
- Fazer (E11-20): o diálogo com os arquivos lidos e o envio opcional de cada arquivo corrigido (o multipart com `files[<dataset_id>]`), o disparo e os erros; os arquivos lidos no painel (o SHA-256 cortado, com o inteiro no `title`, e "corrigido").
- Aceite: testes do diálogo sem arquivo (o envio vazio) e com um arquivo (o multipart com o campo do dataset certo); do arquivo que não é `.xlsx` (recusado na tela, com o motivo); do `no_failed_records`; dos arquivos lidos no painel; e da navegação por teclado.

**F193 · Ignorar com justificativa**
- dep: F191
- modelo: sonnet
- arquivos: `packages/react/src/executions/dismissals/` (novo), `packages/react/src/executions/detail/` (só a ação no grupo de erro, os totais e a seção **Ignorados**), `packages/react/src/executions/records/` (só o status `dismissed` e a ação com a seleção; a seleção em si é da F191), `packages/react/src/executions/index.ts`
- Fazer (E11-21): o modal com a justificativa e o contador, o envio por grupo e por chaves, o `record_not_failed`, o badge, os totais e a seção **Ignorados** com a lista das dispensas.
- Aceite: testes da dispensa por grupo (o envio `{error_group, justification}`) e pela seleção (`{result_keys}`); da justificativa curta (desabilitado com o motivo); do `record_not_failed`; do badge e dos totais; da seção **Ignorados**; do botão sem `errors.ignore` (não aparece); e da navegação por teclado.

**F194 · Os tipos do catálogo na gaveta do trace**
- dep: F188
- modelo: sonnet
- arquivos: `packages/react/src/executions/records/RecordTraceDrawer.tsx`, `packages/react/src/executions/records/` (só a formatação pelos tipos), `packages/react/src/editor/values/variableTypes.ts` e `packages/react/src/editor/values/format.ts` (só aceitar os tipos vindos de fora, sem mudar o uso no editor)
- Fazer (E11-23): ler os `variable_types` da definição e formatar cada valor da gaveta por eles; sem eles, o comportamento de hoje.
- Aceite: testes da gaveta com `valor_item` "300,00", `quantidade` "2", uma data "10/02/2026" e um booleano "verdadeiro"; de um campo de Múltiplo; da execução antiga (sem tipos, como hoje); e os testes da gaveta dos épicos 6 a 9 seguem verdes.

**F195 · A tela Depurar**
- dep: F194, F193
- modelo: opus
- arquivos: `packages/react/src/executions/debug/` (novo), `packages/react/src/executions/records/` (só o **Depurar** na linha e na gaveta), `packages/react/src/executions/detail/ExecutionPanel.tsx` (só o "Depurar o primeiro" no grupo de erro) e `packages/react/src/executions/detail/ExecutionPanel.debug.test.tsx` (novo), `packages/react/src/executions/index.ts`, `packages/react/src/editor/canvas/run-values/` (só o modo leitura com os valores vindos de fora, exportado pelo `editor/index.ts`), `packages/react/src/editor/index.ts`
- Fazer (E11-22): a tela, com o topo, o canvas por render prop (o tipo da prop no `executions`, a implementação no `editor`), o painel do bloco, a navegação no grupo, o trace `minimal` e **Salvar como teste**.
- Aceite: testes da tela com o registro do exemplo que falhou (o bloco que falhou selecionado, o erro, as entradas formatadas pelos tipos); da troca de bloco pelo canvas; de **Anterior** e **Próximo** no grupo (e pelas setas); do trace `minimal`; de **Salvar como teste** (com e sem `test_cases.edit`); do **Depurar** sem `traces.view` (não aparece); dos quatro estados; e da navegação por teclado. Os testes do `run-values` do editor (épicos 5 e 9) seguem verdes.

**F196 · Reprocessamento com Estado: o aviso e a proposta de ajuste**
- dep: F191
- modelo: sonnet
- arquivos: `packages/react/src/executions/diff/` (só a nota do Estado), `packages/react/src/executions/detail/StateSection.tsx` (só a proposta e as chaves mudadas), `packages/react/src/states/detail/` (só abrir a simulação de cascata pelo `?cascade=` e a chave pelo endereço), (D68) `packages/react/src/states/cascade/CascadeDialog.tsx` e o teste dele (só a prop opcional `initialKey`)
- Fazer (E11-24): a nota antes da confirmação; a proposta com **Ver proposta**, o "Simulando a cascata…" e a cascata `failed`; as chaves mudadas com **Simular cascata** por chave; a tela do estado abrindo a cascata e a chave pelo endereço.
- Também (D68): a tela do estado lê `?key=<JSON da chave>` (o objeto das partes, codificado na URL) e abre o **Simular cascata** com a chave preenchida, sem disparar nada (a pessoa escolhe a execução de partida e o valor); `?key` inválido (JSON malformado ou partes que não são do estado) é ignorado, sem quebrar, com teste.
- Aceite: testes da nota no diff com `state_notice`; da proposta do estado global ("Proposta de ajuste: 412,30" e o link com o id da cascata); da cascata rodando e da `failed`; das 3 chaves mudadas com os links; da tela do estado aberta com `?cascade=` (a simulação aberta) e com a chave; e os testes da seção Estado do painel (épico 9) seguem verdes.

**F197 · Sino completo, Precisa de você, caminho e Ctrl K**
- dep: F188
- modelo: opus
- arquivos: `packages/react/src/notifications/`, `packages/react/src/home/`, `packages/react/src/module/shell/` (o caminho e a busca), `packages/react/src/module/embedded/` (só o caminho e a prop `commandPalette`) e, pela global, `packages/react/src/module/screens.tsx` (só o `RoutedHome`), `packages/react/src/module/epic7ByRole.test.tsx` e `packages/react/src/module/versionsByRole.test.tsx` (só o "Precisa de você"), `e2e/support/` (só o filtro do `needs_action` na API simulada), `e2e/epic-10/review-and-publish.spec.ts` (só o passo "Precisa de você") e `e2e/visual/__screenshots__/` (só as telas que mudam pela barra do conteúdo e pelo "Precisa de você"), `e2e/epic-2/support/simulation.ts` e `e2e/epic-7/support/simulation.ts` (só o filtro do `needs_action`) e `e2e/visual/epic-6-screens.spec.ts` (só a máscara do horário no caminho), para a `main` ficar verde no merge (D65)
- Fazer (E11-25): os tipos novos no sino; a consulta `['notifications', 'needs-action']` e o "Precisa de você" com as ações por tipo; o caminho na barra do conteúdo (a partir da rota e dos nomes já carregados); a busca **Ctrl K** com as listas que já existem.
- Regra da global (D65): quem aprova versões sempre vê as versões em revisão no Início. Com `executions.view`, pelo alerta `version_submitted` no "Precisa de você"; sem ele (papel personalizado), pela lista de versões em revisão com **Revisar versão**, porque o contrato só serve o sino a quem tem `executions.view`.
- Aceite: testes dos dois tipos novos no sino (o texto e o destino); do "Precisa de você" com um item de cada tipo e a ação certa, do limite de 10 com **Ver todos** e do vazio; do caminho numa execução (os links e o corte no meio em tela estreita); do **Ctrl K** (abre, filtra "camp", Enter abre o workflow, Esc fecha e devolve o foco) e do ⌘K; do incorporado sem a prop (o atalho não abre); e os testes do sino e do Início (épicos 7 e 10) seguem verdes.

**F198 · Integração do épico 11: rotas, interface pública, simulado e glossário**
- dep: F189, F190, F191, F192, F193, F194, F195, F196, F197, F224, F225
- modelo: sonnet
- arquivos: `packages/react/src/module/` (menos `shell/` e `embedded/`, que são da F197), `packages/react/src/index.ts` (só a prop `commandPalette`, se precisar), `e2e/support/` (a API simulada responde a simulação sem arquivo, o reprocessamento, o diff, a confirmação, o reprocessar falhas com o upload, as dispensas, o reprocessamento com Estado com a cascata, a definição com os tipos e o `needs_action`, com os exemplos do contrato), `docs/glossario.md`, `docs/incorporacao.md`, `README.md`, `.changeset/`, e `e2e/visual/__screenshots__/` só para as telas que mudam pelo épico (o relatório lista as telas), (pendências da F195, D67 e D173) `e2e/epic-4/support/`, `e2e/epic-5/support/`, `e2e/epic-6/support/`, `e2e/epic-7/support/`, `e2e/epic-8/support/engine.ts` e `e2e/epic-9/support/engine.ts` (só o caso `POST …/draft/analysis` aceitar `traces.view`), `packages/react/src/executions/api/executions.test-support.tsx` (só o `OPERATOR_PERMISSIONS` com `traces.view`) e os testes que essa troca fizer falhar só por fixture (ajuste mínimo, sem mudar o que verificam), (D68) `packages/react/src/states/index.ts` (só o `stateSearch` e o `readStateAddress`) e `packages/react/src/executions/detail/ExecutionPanel.tsx` (só o segundo argumento do `onOpenState`), (D69) `e2e/epic-2/support/simulation.ts` (só o `traces.view` no `INITIAL_ROLES.Operador`) e `e2e/epic-6/roles.spec.ts` (só o teste do Operador), (D70) `e2e/epic-9/roles.spec.ts` (só o teste do Operador: ele vê o **Ver registros**, provado também no modo real contra o back com a B313)
- Fazer (E11-26): a rota da depuração; as render props (o canvas da depuração e o **Simular** na tela da versão); o evento `reprocessing_confirmed`; a API simulada; os nomes novos no glossário (reprocessamento, execução de origem, diff contra as entregas, aguardando confirmação, confirmar entrega, reprocessar falhas, arquivo corrigido, ignorado com justificativa, depurar, precisa de ação, busca), com um changeset `minor`.
- Também (pendências da F195): o simulado aceita a análise da definição para quem tem `workflows.edit` ou `traces.view` (D67), e o Operador do simulado e dos testes por papel tem `traces.view` (D173); o Operador abre a **Depurar** com as ligações.
- Também (D68): o `onOpenState` passa a `onOpenState(stateId, { cascadeId?, key? })`, e o `ExecutionPanel` aceita esse segundo argumento; o `stateSearch` (`?cascade=` e `?key=`) e o `readStateAddress` saem no `states/index.ts`; a navegação para o estado usa o `stateSearch` no `module/screens.tsx`.
- Também (D69): o Operador do simulado tem `traces.view` (D173); o teste do Operador em `epic-6/roles.spec.ts` passa a esperar os registros, o trace, o **Depurar** e o **Ignorar com justificativa** (`errors.ignore`, F193), e continua sem **Reprocessar falhas** só se o papel não o tiver; o `pnpm e2e` fecha sem falha.
- Aceite: um teste de ponta a ponta no módulo simulado: publicar a v2, **Reprocessar** a execução da v1 pelo painel, ver o diff, **Confirmar entrega** e baixar o CSV; **Depurar** um registro com erro; `pnpm build` verde; o Auditor vê o diff, as dispensas e a depuração só para leitura.

**F199 · Testes ponta a ponta do épico 11**
- dep: F198
- modelo: opus
- arquivos: `e2e/epic-11/` (nova), `e2e/support/`, `e2e/visual/`, `README.md`
- Fazer: **todos** os fluxos do épico 11 do plano global ("Fluxos ponta a ponta" e "Roteiro de teste"), no modo simulado. A lista abaixo é o mínimo (D30):
  - **Simular** o rascunho pela barra do editor e uma versão pela tela da versão, com o diff e nada entregue;
  - **Reprocessar** uma execução da v1 com a v2 pelo painel, o diff com as chaves da regra 4, o pendente, **Confirmar entrega** e o CSV com as revisões;
  - **Reprocessar** pela nota de sobreposição do **Executar lote**; **Reprocessar selecionados**;
  - o `reprocessing_outdated` e o expirado;
  - **Reprocessar falhas** com o arquivo corrigido; **Ignorar com justificativa** por grupo e pela seleção;
  - **Depurar** um registro com erro (o canvas, o bloco que falhou, **Anterior**/**Próximo**, **Salvar como teste**) e o trace mínimo;
  - os tipos na gaveta do trace;
  - o reprocessamento com Estado: a nota, a proposta e **Ver proposta** até o ajuste;
  - o sino, o "Precisa de você" com **Confirmar entrega**, o caminho e o **Ctrl K**;
  - papéis: o Operador reprocessa, confirma, reprocessa falhas e ignora; o Configurador e o Aprovador simulam e não reprocessam; o Auditor só lê;
  - as telas do épico 11 (o diff com a faixa de confirmação, o diálogo **Reprocessar**, o **Reprocessar falhas** com o arquivo, o modal da justificativa, a **Depurar**, o "Precisa de você", o **Ctrl K**) no `pnpm e2e:visual`, nos dois temas e nas faixas de largura do estilos §15.
  - **No modo real:**
    - o `FLUXO_BACKEND_DIR` dá o `tests/fixtures/reference_campaign/fatores.xlsx` (o arquivo corrigido) e o `expected_reprocessing.csv`;
    - o reprocessamento acontece em cópias do workflow "— versões" criadas pelo teste (com a v1 publicada e a v2 publicada pelo helper), e o reprocessamento com Estado numa cópia do orçamento com um estado novo, como no épico 9;
    - o "— falhas" do `prepare-local` é usado por cópia, para não mudar o dele.
- Aceite: `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 10 verdes. O modo real é exercitado no teste de integração do CK11.

**F204 · Correção: captura estável do autocomplete do WHERE (épico 8)**
- dep: —
- modelo: sonnet
- arquivos: `e2e/visual/epic-8-screens.spec.ts` (só a captura `epic8-where-autocomplete`) e, se a imagem certa mudar, os PNGs `e2e/visual/__screenshots__/epic8-where-autocomplete-*.png`
- Fazer (decidido pela global em 2026-12-08, achado do portão F184; a mesma captura já tinha sido estabilizada na F167): `epic8-where-autocomplete-light-900` falha 3 de 3 rodando sozinha e 1 de 3 no `e2e:visual` completo, com 1060 px de diferença vindos da barra de rolagem da lista de sugestões do Monaco, capturada antes de a lista terminar de desenhar. Espere a lista estabilizar de forma determinística (número de itens e posição fixos, sem animação) ou esconda a barra de rolagem só na captura (`mask` ou CSS de teste), sem aumentar a tolerância de pixels nem o timeout global.
- Aceite: a captura passa 5 de 5 rodando sozinha e o `e2e:visual` completo passa 2 vezes seguidas; nenhum outro PNG muda (`git status`).

**F200 · Manutenção: acabamentos agrupados do épico 11 (achados médios e baixos)**
- dep: F198, F226
- modelo: sonnet
- arquivos: (a global preenche ao acrescentar cada item, sem sobrepor uma tarefa do épico que ainda esteja rodando), (itens da revisão da F183) `packages/react/src/workflows/versions/queries.ts` (só o `useDefinitionSymbols`), `packages/react/src/module/events.ts`, `packages/react/src/editor/unit-run/VersionUnitRun.tsx`, `packages/react/src/module/TestTraceView.tsx`, `packages/react/src/editor/canvas/run-values/RunValues.tsx`, `packages/react/src/executions/detail/ExecutionPanel.tsx` (só o tooltip da versão), (achado da B260) `packages/react/src/workflows/versions/messages.ts`, (achado do portão B261 do back) `packages/react/src/editor/layout/useDraftTests.ts`, (achados da F189) `packages/react/src/executions/diff/DeliveryDiff.tsx` e `ConfirmDelivery.tsx`, (achado da F197) `packages/react/src/home/NeedsYou.tsx`, (achados da F191) `packages/react/src/executions/trigger/TriggerExecutionDialog.tsx`, `packages/react/src/executions/records/RecordSelection.tsx` e `ExecutionRecords.tsx`, (D170 do back) `packages/react/src/notifications/queries.ts` (só a leitura do `needs_action`), (achados da F193) `packages/react/src/executions/dismissals/` e `executions/records/RecordSelection.tsx` e a montagem do modal de grupo em `executions/detail/ExecutionPanel.tsx`, (achados da F192) `packages/react/src/executions/failure-retry/` (o `FailureRetryDialog.tsx` e o `messages.ts`), `packages/react/src/executions/detail/ExecutionPanel.tsx` (só a montagem do diálogo de reprocessar falhas), uma spec Playwright nova para o foco do "Carregar mais" e os testes deles, (achados da F195) `packages/react/src/executions/debug/` e `packages/react/src/editor/canvas/run-values/` (o `RecordCanvas.tsx`, as mensagens do modo leitura e os seus testes), `executions/detail/ExecutionPanel.tsx` (só o `debugFirst`), (achados da F196) `packages/react/src/states/detail/` (`CurrentValue.tsx`, `StateDetail.tsx` e os seus testes) e `packages/react/src/executions/detail/StateSection.tsx` com os seus testes, (achados da F198) `packages/react/src/module/` (só a navegação entre a lista de execuções, o detalhe e a **Depurar**) e os seus testes, (D180 do back) `packages/react/src/executions/reprocessing/` (só quem pode ser reprocessado) e os seus testes, (contraste do botão de perigo) `packages/react/src/design-system/tokens/tokens.css` (só `--fc-danger-solid` e `--fc-danger-hover`) e `packages/react/src/design-system/form/button.css` (só a variante perigo), com o teste de contraste e as capturas do `e2e/visual/` que mostram um botão de perigo habilitado, `packages/react/src/executions/diff/ConfirmDelivery.test.tsx`, (achado da F226) `packages/react/src/audit/configuration/detail.ts` e `ConfigurationEventDetail.tsx` (só a função `Value`) e os seus testes, `e2e/support/versions-simulation.ts` (só o `csvOf` e a dispensa de grupo vazio), `e2e/support/reprocessing-module.spec.ts` e `e2e/epic-11/reprocess.spec.ts` (só a asserção da versão), (posse ampliada) `packages/react/src/editor/canvas/WorkflowCanvas.tsx` (só o nome acessível dos blocos e dos grupos), `packages/react/src/home/home.css` (só o "Precisa de você", com as capturas `epic10-needs-you` e `epic11-needs-you`), `packages/react/src/executions/diff/index.ts` e `packages/react/src/executions/index.ts` (só exportar o texto do resumo do diff)
- Fazer (a global acrescenta itens aqui enquanto a tarefa estiver pendente): os achados médios e baixos dos verificadores e revisores das tarefas F188 a F199, um item por achado, com a tarefa de origem entre parênteses.
  - (revisão React da F183, épico 10) `workflows/versions/queries.ts`: o `useDefinitionSymbols` passa a ter a definição (ou a revisão) na chave e deixa o `staleTime: Infinity`, para o trace do rascunho não ser formatado com tipos velhos.
  - (revisão React da F183) `module/events.ts`: o `reportError` só é chamado se existir (com recurso a `console.error`), para o tratador de erro não lançar dentro do listener do cache.
  - (revisão React da F183) `editor/unit-run/VersionUnitRun.tsx`: o "Recarregar" mostra o erro quando a recarga falha (o `reloadError` deixa de ser `false` fixo).
  - (revisão React da F183, baixos) `module/TestTraceView.tsx`: a query do rascunho não fica `pending` sem uso; `editor/canvas/run-values/RunValues.tsx`: o texto oculto ganha separador entre as partes; `executions/detail/ExecutionPanel.tsx`: volta o tooltip "Versão N".
  - (achado da B260 do back, contrato na B265) `workflows/versions/messages.ts`: o `409 workflow_busy` na publicação e no envio para revisão mostra a mensagem de workflow ocupado (no mesmo tom da do agendamento), e não a genérica.
  - (portão B261 do back, médio) `editor/layout/useDraftTests.ts`: o editor não deixa rodadas de testes do rascunho sobrepostas. Enquanto uma está no ar, um novo salvamento cancela a anterior (o `AbortSignal` da chamada) ou espera ela acabar para disparar só a última; nunca mais de uma ao mesmo tempo por editor, e o resultado mostrado é sempre o da revisão mais nova. Teste com uma rodada lenta e três salvamentos seguidos.
  - (F189, médio) `executions/diff/DeliveryDiff.tsx`: o foco do "Carregar mais" deixa de depender do par `onFocus`/`onBlur`. Antes de remover o botão, a decisão vem do `document.activeElement`, para o foco não cair no `body` quando o navegador dispara o `blur`. Cobrir com um teste Playwright.
  - (F189, baixo) `executions/diff/ConfirmDelivery.tsx`: a nota "Não foi possível cancelar", quando aparece fora de `awaiting_confirmation`, é limpa quando o status muda de novo.
  - (F189, baixo) `executions/diff/ConfirmDelivery.test.tsx`: o `settle()` dos testes da marca da sessão troca o `setTimeout` de 50 ms por uma espera determinística, e o teste que confere `status !== 'delivering'` passa a conferir também o cache.
  - (F197, médio) `home/NeedsYou.tsx`: abaixo de 1180 px, o "Precisa de você" mostra só o item e a ação, sem o detalhe e o horário (`estilos.md` §15). Num alerta, o item é o título mais o nome do workflow, com a versão quando houver ("Arquivo da execução atrasado · Campanha de referência — orçamento · Ver execução"); nome longo corta com reticências, sem cortar a ação, e o nome inteiro fica no nome acessível. Podem ser regravadas, com o diff mostrado, só as capturas de 900 px: `epic10-needs-you`, `epic11-needs-you`, `home-light-900`, `home-dark-900`, `epic7-bell-light-900` e `epic7-bell-dark-900`.
  - (F191, médio) `executions/trigger/TriggerExecutionDialog.tsx`: o Reprocessar da nota da sobreposição só aparece habilitado se a execução mais recente (`overlapping[0]`) passar no `isReprocessable`. Se não passar, o botão some ou fica desabilitado com `disabledReason`, e o "Executar lote" volta a ser a ação principal.
  - (F191, médio) `executions/records/RecordSelection.tsx`: ao ligar a seleção sem registro carregado, o foco vai para o primeiro controle habilitado, e não cai no `body`. Testar com a lista vazia e com a lista carregando.
  - (F191, médio) `RecordSelection.tsx` e `ExecutionRecords.tsx`: quando a barra de seleção desmonta com a seleção ativa (a permissão ou o status mudou), o foco volta ao título da tabela.
  - (F192, médio) `failure-retry/FailureRetryDialog.tsx`: ao escolher o arquivo de um dataset, o foco vai para o "Remover" do mesmo dataset e o arquivo escolhido é anunciado, e não cai no diálogo.
  - (F192, baixo) `FailureRetryDialog.tsx`: escolher e remover um arquivo limpam o erro da API (`retry.reset()`); remover limpa também os `problems`, e o alerta fica ligado ao botão por `aria-describedby`.
  - (F192, baixo) `failure-retry/messages.ts`: um arquivo de 0 byte é recusado já no cliente.
  - (F192, baixo) `executions/detail/ExecutionPanel.tsx`: uma mudança de permissão durante o envio não desmonta o diálogo de reprocessar falhas nem perde o `onOpenExecution`.
  - (D170 do back, contrato) `notifications/queries.ts`: o `?needs_action=true` pode devolver uma página com menos itens que o limite, até vazia, e com `next_cursor` (teto de varredura do back). A leitura do "Precisa de você" segue o cursor até juntar itens para a primeira página ou até vir sem `next_cursor`, com no máximo 5 chamadas; teste com uma página vazia com cursor seguida de uma com itens.
  - (F193, baixos) `executions/`: o título do modal de grupo usa a contagem atual, e não a congelada (`ExecutionPanel.tsx`); se o `canIgnore` virar falso com o modal aberto, ele fecha pelo `onClose` e o foco volta; o `onError` das dispensas só invalida a execução no `409` (`dismissals/queries.ts`).
  - (F193, baixos) `dismissals/DismissDialog.tsx` e `messages.ts`: o limite de 10 a 500 caracteres conta pontos de código, como a API (Python), no mesmo texto que o contador mostra (com o `trim`), sem `maxLength` no texto cru; com todas as chaves recusadas, o modal mostra uma frase própria no lugar de "Ignorar 0 registros"; o aviso de recusadas mostra o total real acima de 100.
  - (F193, baixos) `records/RecordSelection.tsx`: o "N com erro" tem `role="status"`; as chaves com erro são recalculadas quando a lista muda, e não só no clique.
  - (F195, médio) `run-values/RecordCanvas.tsx`: o canvas não remonta quando a análise chega ou quando o "Tentar de novo" dá certo (sem a `key` que troca entre `analyzed` e `alone`); o foco, o viewport e as setas ficam; o foco do "Tentar de novo" (`debug/RecordDebug.tsx`) vai para um destino estável quando o aviso sai.
  - (F195, baixos) `ExecutionPanel.tsx` `debugFirst`: o clique em outro grupo durante uma busca não é ignorado em silêncio (os botões mostram o estado ocupado); a mensagem de erro sai de `messages.ts` e distingue o `no_permission` (sem "tente de novo").
  - (F195, baixo) `debug/useGroupNavigation.ts`: a falha da página seguinte não desabilita o **Anterior** quando a posição é conhecida.
  - (F195, baixo) no canvas da depuração, o nome acessível dos blocos não diz "ok no último cálculo": o modo leitura usa a frase do valor do registro (`run-values/messages.ts`).
  - (F196, baixos) `states/detail/`: o `?key` é consumido ao ser lido: sai do endereço com `replace` logo ao abrir o diálogo, ou quando é ignorado (sem permissão de simular, chave inválida); assim o **Voltar** do navegador, a partir da cascata, volta ao estado sem reabrir o diálogo; num estado sem valor, a abertura pelo endereço respeita o `cascadeReason` (não abre, mostra o motivo); o caminho sem `onOpenCascade` tem teste.
  - (F196, baixos) `executions/detail/StateSection.tsx`: com o último dado `running` e erro persistente no poll (`403`/`404` ou falhas seguidas), a seção sai do "Simulando a cascata…" para um aviso com **Tentar de novo**; teste da passagem de `running` para `completed` e do erro de poll com dado em cache; o "Tentar de novo" e o `aria-label` da seção entram no `STATE_SECTION_TEXT`.
  - (F198, médio) os filtros da lista de execuções se mantêm quando a pessoa abre a **Depurar** e volta (no endereço ou no estado da navegação).
  - (F198, baixo) o **Voltar** da **Depurar** volta no histórico (ou usa `replace`), sem empilhar uma entrada nova no navegador.
  - (D180 do back) a execução `cancelled` também pode ser reprocessada, como a `aborted`: o **Reprocessar** aparece nela.
  - (F199, contraste) o botão de perigo usa o fundo `--fc-danger-solid` (`#C62A2F` no claro, `#d93036` no escuro) e o hover `--fc-danger-hover` (`#B42328` no claro, `#C62A2F` no escuro), como no `estilos.md` §7.1: o branco nele passa de 4,5:1 nos dois temas (hoje 3,91:1 sobre o `red-700`); o `red-700` continua nos ícones, bordas e estados; teste que mede o contraste das duas cores nos dois temas; a captura do modal da justificativa com o botão habilitado.
  - (D183 do back) `executions/detail/StateSection.tsx`: a cascata do reprocessamento que termina sem `proposed_adjustment` diz que o valor do estado já está certo, sem **Ver proposta**; teste.
  - (F226) `e2e/support/versions-simulation.ts` `csvOf`: no reprocessamento confirmado, as linhas `equal` saem com o `workflow_version` e o `run_id` do reprocessamento, como no CSV do back (só a `revision` continua a de antes); o `reprocessing-module.spec.ts:108`, que exige o valor errado, é corrigido; o `reprocess.spec.ts` confere a versão em todas as linhas, nos dois modos.
  - (F226, visível) `audit/configuration/detail.ts`: o detalhe dos eventos da Execução não mostra chave crua. Rótulos: `count` "Registros", `error_group` "Grupo de erro", `origin_execution_id` "Execução de origem", `workflow_version` "Versão do workflow", `counts` "Diferenças". O `error_group` sai como na tela de execuções ("produto · no_match", com o código em mono), e o `counts` com as palavras do resumo do diff ("6 mudam · 42 iguais · 2 falharam"), sem as classes com zero, os dois sem JSON; teste com os dois eventos.
  - (F226) `e2e/support/versions-simulation.ts`: ignorar um grupo sem registros responde `409 record_not_failed` e não grava evento, como no back; teste.
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes.

**F206 · Correção: testes da Home que dependem da hora do dia**
- dep: F184
- modelo: sonnet
- arquivos: `packages/react/src/home/Home.test.tsx`
- Fazer (achado do portão F184): 3 testes de `Home.test.tsx` falham entre 00:00 e 02:00 no horário local. O fixture usa `submitted_at = Date.now() - 2 h`, e antes das 02:00 o formatador escreve "ontem 22:23", não "há 2 h". O código está certo; o teste depende da hora. A hora passa a ser fixa (`vi.useFakeTimers` com `vi.setSystemTime` num meio-dia), sem mudar o que cada teste prova.
- Aceite: os 3 testes passam com o relógio fixo em qualquer hora; para provar, o verificador roda o arquivo com `TZ` em dois fusos que deixam a hora local antes e depois das 02:00; `pnpm typecheck` e `pnpm lint` verdes.

**F208 · Correção: capturas do e2e:visual sem depender da hora do dia**
- dep: F184, F204
- modelo: sonnet
- arquivos: `e2e/visual/` (a configuração e os auxiliares das capturas, e as specs só no ponto do relógio) e os PNGs de `e2e/visual/__screenshots__/` que a mudança do relógio alterar, regravados só se o diff de cada um for apenas o texto de data e hora
- Fazer (achado do portão F184): entre 00:00 e 02:00, no horário local, 36 capturas falharam (124 a 2475 px), e às 02:00 as 42 passaram sem regravar nada. Os textos relativos ("Salvo às HH:MM", "há 2 h", "ontem") dependem da hora real. As capturas passam a rodar com o relógio do navegador fixo (`page.clock`, num meio-dia de data fixa) e o fuso fixo na configuração do Playwright.
  - Se algum PNG mudar, o relatório mostra o diff de cada um e confirma que só o texto de data e hora mudou.
- Aceite: o `pnpm e2e:visual` passa 42 de 42 rodado duas vezes, com o relógio da máquina em horas diferentes (para provar, `TZ` em dois fusos que deixam a hora local antes e depois das 02:00); `pnpm typecheck` e `pnpm lint` verdes.

**F224 · Correção: o "Precisa de você" das capturas sem depender da hora**
- dep: F197, F208
- modelo: sonnet
- arquivos: `e2e/support/`, `e2e/epic-2/support/simulation.ts` e `e2e/epic-7/support/simulation.ts` (só a hora dos alertas simulados), `e2e/visual/` (só a spec do `epic10-needs-you`, no ponto do relógio, e o helper `freezeSimulationClockAtFixedNow()` em `e2e/visual/support.ts`) e os PNGs `epic10-needs-you` de `e2e/visual/__screenshots__/`, regravados só se o diff for apenas o texto de data e hora
- Fazer (achado da verificação da F189): depois da F197, a captura `epic10-needs-you` depende da hora. O horário relativo de cada alerta no "Precisa de você" vem do relógio real do servidor simulado, enquanto a página usa o relógio fixo da F208; a largura do texto muda com a hora e a descrição "Arquivo da execução atrasado" quebra a linha em outro ponto. Os alertas simulados passam a ter a hora derivada do mesmo relógio fixo da F208 (um deslocamento fixo dele), sem depender do relógio da máquina.
- Aceite: o `pnpm e2e:visual` passa 42 de 42 rodado duas vezes com o relógio da máquina em horas diferentes (como na F208); `pnpm e2e`, `pnpm typecheck` e `pnpm lint` verdes.
**F225 · Correção: capturas do e2e:visual sem depender da data da máquina**
- dep: F224
- modelo: sonnet
- arquivos: `e2e/support/` e as simulações `e2e/*/support/*.ts` (só o ponto do relógio), `e2e/visual/` (a configuração, o `support.ts` e as specs `epic-5-screens.spec.ts` a `epic-10-screens.spec.ts`, só no ponto do relógio) e os PNGs de `e2e/visual/__screenshots__/` afetados, regravados só depois de achar a causa e só se o diff de cada um for o que a causa explica, e `packages/react/src/test-cases/runs/TestRunPanel.test.tsx` (o teste "sem testes" que depende da data da máquina)
- Fazer (achado da F192, D66): depois da meia-noite de 2026-12-10 para 2026-12-11, o `e2e:visual` reprova em 68 PNGs no HEAD limpo (`epic5-*-dark`, `epic6-parameters-*`, `epic6-trigger-dialog-*-900`, `epic7-bell-*` e `epic8-*`; os `epic5-*-light` às vezes), e às 23:5x dava 42 de 42. Hipótese a provar primeiro: simulações que usam o `Date.now` real (como a `Epic7Simulation`) saem do relógio fixo da página (2026-12-10 12:00) quando a data da máquina muda. Todas as simulações passam a derivar a hora do mesmo relógio fixo (o helper da F224), sem depender da data nem da hora da máquina. Se a causa for outra, o relatório a mostra com a prova.
- Também (achado da F192): o teste "sem testes: diz que o workflow ainda não tem testes" de `TestRunPanel.test.tsx` espera "rodou há" e recebe "rodou ontem 11:00" quando a data da máquina muda; ele passa a usar um relógio fixo (`vi.setSystemTime` ou equivalente).
- Aceite: o `pnpm e2e:visual` passa 42 de 42 rodado com a data da máquina em dois dias diferentes (por exemplo, com o relógio fixo e o `TZ` deixando a data local antes e depois da meia-noite) e em horas diferentes; o relatório lista os PNGs regravados e a mudança de cada um; `pnpm e2e`, `pnpm typecheck` e `pnpm lint` verdes.
**F226 · Auditoria de configuração: a entidade Execução e os eventos do épico 11, e acabamentos dos e2e da F199**
- dep: F199
- modelo: sonnet
- arquivos: `packages/react/src/audit/configuration/eventTypes.ts` e os seus testes (e o componente do filtro da tela Auditoria › Configuração, só se a entidade nova pedir), `e2e/epic-11/` (a spec nova do roteiro 16 e, dos achados, `failures.spec.ts` e `reprocess.spec.ts`), `e2e/support/states-simulation.ts` (só os casts), as simulações de `e2e/*/support/` (só o arquivo corrigido do "Reprocessar falhas"), o `expectSameAsBackend` e o ponto do valor da cascata em `e2e/support/`, `e2e/epic-5/roles.spec.ts` (só a corrida do `status`), `e2e/support/versions-simulation.ts` (o `deadlineText`, a leitura do arquivo corrigido e os eventos de auditoria da execução), `e2e/epic-11/support/` e `e2e/visual/epic-11-screens.spec.ts`
- Fazer (achado da F199: o roteiro 16 do épico 11 não tem cobertura porque falta no produto):
  - `ENTITIES` ganha `execution` ("Execução") e `EVENT_KINDS` ganha `execution_reprocessing_confirmed` ("Reprocessamento confirmado") e `execution_records_dismissed` ("Registros ignorados"), como no contrato; a tela filtra por Execução e por esses tipos e mostra os rótulos, nunca o código cru; a Execução fica igual às outras entidades, sem link próprio (decisão da global: a tela não tem link para nenhuma entidade);
  - a spec do roteiro 16 em `e2e/epic-11/`, no simulado e no modo real;
  - (F199, baixo) `failures.spec.ts:95`, `reprocess.spec.ts:101` e `state-reprocessing.spec.ts:54` conferem um rótulo só, o que a tela mostra naquele caso ("Entregue" ou "Com erros", `estilos.md` §7.3), não `Entregue|Com erros`;
  - (F199, baixo) o `deadlineText` usa `hourCycle: "h23"` em vez de `hour12: false`;
  - (F199, baixo) sem `as unknown as ErrorBody` em `states-simulation.ts`: um tipo de corpo de erro próprio;
  - (F199, baixo) o simulado lê o conteúdo do arquivo corrigido do "Reprocessar falhas" e recusa um que não tenha as chaves pedidas;
  - (F199, baixo) o `expectSameAsBackend` falha (ou avisa com a lista) quando descarta colunas;
  - (F199, baixo) o valor esperado da cascata vem do arquivo de exemplo lido no teste, não fixo no código.
  - (F199, intermitente) `e2e/epic-5/roles.spec.ts:42` falha às vezes na suíte cheia por uma corrida antiga do `status`: esperar o estado certo antes de conferir; a spec passa 10 de 10 com `--repeat-each=10` dentro da suíte.
  - (F199 t2, baixo) `e2e/visual/epic-11-screens.spec.ts`: esperar a região "Canvas do registro" antes de capturar a Depurar (linha 136); a regex do id curto não casa um número de 8 dígitos (linha 48); usar o helper `debugBlockPanel` em vez de repetir o seletor (linha 135);
  - (F199 t2, baixo) `e2e/epic-11/failures.spec.ts:97`: esperar algo positivo da execução nova antes de conferir que o grupo de erro sumiu;
  - (F199 t2, baixo) `e2e/epic-11/debug.spec.ts`: "1 de N" (linhas 43, 47, 51 e 58) não aceita o final de um número maior; as asserções da gaveta (linhas 118 a 121) leem rótulo e valor em separado, sem depender do texto colado.
  - (D71) os três testes exigem "Com erros", no simulado e no modo real: a nota 5 item 3 e a nota 14 item 1 (`no_match` no nó `produto`) falham em toda execução de fevereiro. A simulação do orçamento passa a ter esses 2 erros (totais, grupo de erro e `failed` = 2 no diff), com o status `completed_with_errors`.
- Aceite: um teste por item; o `pnpm e2e` com a spec nova verde; `pnpm test`, `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes; o `pnpm e2e:visual` sem capturas mudadas, salvo as da tela de auditoria, se houver.

**F227 · Estado: cascata e ajuste a partir do reprocessamento (D187 do back)**
- dep: F200, F228, B275, B315
- modelo: sonnet
- arquivos: `packages/react/src/executions/detail/StateSection.tsx`, `packages/react/src/states/cascade/`, `packages/react/src/states/detail/` (só abrir pela chave vinda do reprocessamento e o ajuste da chave sem valor), `packages/react/src/api/generated/` (os tipos regenerados), `e2e/support/states-simulation.ts`, os módulos `e2e/support/versions-simulation-*.ts` (só o Estado do reprocessamento), `e2e/epic-11/state-reprocessing.spec.ts` e os testes desses arquivos; (D75) `packages/react/src/module/debugAndStateAddress.test.tsx` (só a troca do teste "?key=" pelo do `POST` da cascata).
- Fazer (partir da execução de origem refaria a conta com a versão antiga, sem mostrar a correção):
  - na seção de Estado do reprocessamento, a **Simular cascata** de cada chave dispara a cascata com `from_execution_id` = o reprocessamento, sem pedir o valor de antes (vem do extrato), e abre a simulação;
  - numa cascata com `origin` `reprocessing`, o "Simular de novo" parte do `origin.execution_id`, sem `before_value` (hoje parte da execução de origem, com a versão antiga);
  - a chave que ainda não tem valor mostra a proposta e o **Ajustar valor** funciona, com `expected_version` 0 e o `cascade_simulation_id`; depois do ajuste, a chave aparece na lista do estado;
  - o `409 execution_not_applied` e o `409 cascade_needs_trace` mostram o texto da API, sem oferecer tentar de novo;
  - a simulação dos e2e cobre a chave com valor, a chave sem valor e o "Simular de novo".
  - (D188 do back) com `kept_records` acima de zero, a seção de Estado e a simulação da cascata avisam, antes do **Ajustar valor**: "N registros continuam entregues, mas não consomem do Estado nesta conta." No `failed`: "Reprocesse as falhas para consumirem de novo."; no `not_in_result`: "Eles não aparecem mais na origem. Confira antes de ajustar.";
  - (D188 do back) o `409 execution_not_applied` de um reprocessamento antigo, na cascata e no ajuste, mostra o texto da API;
  - (D75) o aviso de `kept_records` tem singular e plural: "1 registro continua entregue, mas não consome do Estado nesta conta. Reprocesse a falha para consumir de novo.";
  - (D75) **Simular cascata** de cada chave só aparece com `states.adjust` ou `simulations.run`, as permissões da rota, com teste nos dois casos;
- Aceite: um teste por item, que falha antes e passa depois; um e2e do teto por cliente: reprocessar, simular a cascata de uma chave e ajustar; `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e` e `pnpm build` verdes.

**F229 · Manutenção: achados da F200 e as simulações dos testes divididas**
- dep: F200
- modelo: sonnet
- arquivos: `packages/react/src/editor/layout/useDraftTests.ts`, `packages/react/src/editor/layout/EditorTestRuns.test.tsx`, `packages/react/src/test-cases/runs/` (só a mensagem e o prazo da rodada do rascunho), `packages/react/src/notifications/queries.ts` (só a leitura com cursor), `packages/react/src/home/`, `packages/react/src/design-system/` (só o gancho da largura e a exportação), `packages/react/src/executions/list/` e `packages/react/src/executions/schedules/` (só o uso do gancho), `packages/react/src/executions/detail/ExecutionPanel.tsx`, `packages/react/src/executions/failure-retry/FailureRetryDialog.tsx`, `packages/react/src/executions/records/RecordSelection.tsx`, `packages/react/src/executions/diff/ConfirmDelivery.tsx`, `packages/react/src/states/detail/CurrentValue.tsx`, `packages/react/src/states/detail/StateDetail.tsx`, `packages/react/src/editor/unit-run/VersionUnitRun.tsx`, `packages/react/src/module/FluxoCalculo.tsx` (só a indentação), `e2e/support/versions-simulation.ts` e os módulos novos que saírem dele em `e2e/support/`, `e2e/support/states-simulation.ts` (só os tipos), `e2e/epic-11/diff-load-more-focus.spec.ts`, `docs/adr/0098-*.md` (só a situação: dívida paga), e os testes de todos eles
- Fazer, nesta ordem:
  1. `e2e/support/versions-simulation.ts` (2.068 linhas): dividir por assunto em módulos menores que 800 linhas, sem mudar comportamento; o `pnpm e2e` continua com as mesmas contagens. Primeiro, porque a F228 e a F227 mexem nele (veio da F222);
  2. `e2e/support/states-simulation.ts`: o `ProblemExample` deixa de aceitar qualquer campo extra, e sai o `as unknown as Schemas['ExecutionDiff']` (veio da F222);
  3. (ADR 0098) o gancho da largura do módulo sobe para o `design-system`, com o corte por parâmetro, e saem as cópias de `home` e `executions/list`;
  4. (médio, teste) `useDraftTests.ts`: um teste com outro observador na chave antiga, que falha sem o `cancelQueries` explícito; se não der para provar que ele faz diferença, tirar as linhas;
  5. **Rodar testes** clicado na pausa de 400 ms não manda a mesma revisão duas vezes: o clique dispara na hora e cancela a pausa;
  6. (só no rascunho) uma rodada sem resposta por 60 s é cancelada, e o painel mostra "A rodada demorou demais. Rode de novo.", com **Rodar testes** liberado;
  7. `NeedsYou.tsx`: com a varredura esgotada (5 leituras vazias e ainda com cursor), a tela diz "Nada recente precisa de você." e oferece **Procurar nos mais antigos**, que lê mais 5 páginas; a frase de hoje fica só quando não há mais cursor;
  8. o diálogo de reprocessar falhas, com a permissão perdida enquanto está aberto, desabilita o envio e diz o motivo, como os outros diálogos;
  9. `RecordSelection.tsx`: uma região de status só, com uma frase por clique;
  10. `ConfirmDelivery.tsx`: a nota sai do cálculo do render, sem efeito;
  11. `StateDetail.tsx` e `CurrentValue.tsx`: um segundo `?key` com a mesma tela aberta abre a chave nova, e a falha na primeira carga da sessão não descarta a chave;
  12. `VersionUnitRun.tsx`: o erro do Recarregar não depende do relógio (marca do clique, e não horário) e é limpo ao trocar de versão;
  13. `FluxoCalculo.tsx`: reindentar o bloco `<Routes>`; e o teste só com teclado de `diff-load-more-focus.spec.ts` fica como guarda do caminho comum, com isso no comentário (quem prova a correção é o do `focusout`).
- Aceite: um teste por item de 4 a 12, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e`, `pnpm e2e:visual` (54 de 54, sem regravar) e `pnpm build` verdes.

**F230 · Manutenção: achados da F229**
- dep: F229
- modelo: sonnet
- arquivos: `packages/react/src/notifications/queries.ts` (só a busca do Precisa de você), `packages/react/src/home/NeedsYou.tsx` (só se o teste pedir), `packages/react/src/states/cascade/CascadeDialog.tsx` (só o erro do envio), `e2e/support/versions-simulation-http.ts` e quem o usa em `e2e/support/versions-simulation-*.ts` (só os tipos), e os testes de todos eles
- Fazer:
  1. `notifications/queries.ts`: um alerta marcado como lido enquanto uma busca nos mais antigos está rodando não volta com a resposta dela;
  2. `notifications/queries.ts`: sair do Início cancela as chamadas da busca (o `signal` da consulta), em vez de só descartar a resposta;
  3. `CascadeDialog.tsx`: com um erro de envio na tela, a segunda chave vinda do endereço troca os campos e tira o erro antigo;
  4. testes próprios para as duas proteções que ficaram sem: a da linha 169 do `queries.ts` e o `searchError` sem permissão no `NeedsYou.tsx`; cada teste falha sem a proteção; se não der para provar que ela faz diferença, tirar as linhas;
  5. `versions-simulation-http.ts`: o `ProblemExample` deixa de aceitar qualquer campo extra, como na F229.
- Ficam como estão, decidido pela global em 2026-12-12: o alerta resolvido por outra pessoa sai da lista ao sair do Início (ao abrir, a pessoa vê o estado atual); com versões na lista, o **Ver todos** basta, porque o sino tem todos os alertas; a nota do cancelamento, porque o status não volta no contrato.
- Aceite: um teste por item de 1 a 4, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e` (162 passando, 12 puladas) e `pnpm build` verdes.

**F228 · Épico 11: os erros e os campos novos do contrato da B275**
- dep: F200, F229, F230, B275
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/` e `e2e/support/contract-schema.ts` (só a regeneração com o contrato da B275), `packages/react/src/executions/diff/` (`labels.ts`, `messages.ts`, `queries.ts`, `DeliveryDiff.tsx`, `ConfirmDelivery.tsx`), `packages/react/src/executions/reprocessing/` (`ReprocessDialog.tsx`, `messages.ts`, `queries.ts`), `packages/react/src/executions/failure-retry/`, `packages/react/src/states/cascade/CascadeRecords.tsx` e `format.ts`, `e2e/support/versions-simulation.ts`, os módulos `e2e/support/versions-simulation-*.ts` e `e2e/support/states-simulation.ts` (só os erros novos e o cast do evento de auditoria, se o tipo regenerado o dispensar), `packages/react/src/executions/dismissals/DismissedSection.tsx` e `packages/react/src/executions/records/labels.ts` (só a chave indisponível) e os testes deles; (D73) `packages/react/src/executions/detail/ExecutionPanel.tsx` (só passar `onOpenExecution` ao `<AwaitingConfirmation>` e ao `<FailureRetryDialog>`), `packages/react/src/executions/detail/ExecutionPanel.reprocess.test.tsx` e `ExecutionPanel.failure-retry.test.tsx` (só os testes novos), `e2e/support/contract.ts` (os exemplos da B275); e as fixtures de tipo e os testes novos já anotados no relatório da F228 (`StateSection.reprocessing.test.tsx`, `module/debugAndStateAddress.test.tsx`, `e2e/support/states-simulation.ts`, `e2e/support/reprocessing-module.spec.ts`, `executions/dismissals/DismissedSection.test.tsx`); (D74) `e2e/support/contract-schema.ts` também fora da regeneração (só a chave do cache de validadores) e `e2e/epic-11/diff-load-more-focus.spec.ts` (só a `result_key` da fixture).
- Fazer (itens que saíram da F200 em 2026-12-12, porque dependem do contrato da B275):
  - (D174 do back) o diff mostra no lado antigo, no lugar do "—", uma frase própria para cada `old_unavailable`: `trace_minimal` "Valor antigo indisponível: a execução anterior guardou só o trace mínimo."; `trace_expired` "Valor antigo indisponível: o trace da execução anterior expirou."; `trace_inconsistent` (novo, da B275) "Valor antigo indisponível: o trace da entrega está inconsistente."; os tipos são regenerados do contrato da B275 e o mapa dos motivos é exaustivo.
  - (D179 do back) o diálogo **Reprocessar** com registros escolhidos trata o `409 previous_values_unavailable` (da B275): mostra "Os valores anteriores dos outros registros deste período não estão mais disponíveis. Reprocesse o período inteiro." e oferece reprocessar todos os registros; os tipos regenerados trazem o código.
  - (D181 do back) a confirmação do reprocessamento também pode responder `409 previous_values_unavailable`: mostra o texto da API (há duas frases: a do **Reprocessar** e "Os dados deste reprocessamento não estão mais disponíveis. Cancele e reprocesse de novo.", da B316), a execução continua aguardando confirmação e a tela oferece **Cancelar**.
  - (D182 do back) `failure-retry/FailureRetryDialog.tsx` trata os dois `409` novos da B275: `previous_values_unavailable` e `reprocessing_pending` mostram o texto da API (são outros, diferentes dos do **Reprocessar**); o `reprocessing_pending` oferece **Abrir execução** com o `pending_execution`; teste dos dois.
  - (D183 do back) `states/cascade/CascadeRecords.tsx` e `format.ts`: o `CascadeRecord.original` pode vir nulo (registro que só existe no reprocessamento): a linha mostra só o valor novo, com "—" no lado original; teste.
  - (D183 do back) o diálogo **Reprocessar** com registros escolhidos trata o `422 invalid_data` de `fields.result_keys` ("Este cálculo usa Estado. Reprocesse o período inteiro."): mostra o texto da API e oferece reprocessar todos os registros, como no `previous_values_unavailable`; teste.
  - (D188 do back) a confirmação do reprocessamento também pode responder `409 reprocessing_pending`: mostra o texto da API, continua aguardando confirmação e oferece **Abrir execução** com o `pending_execution`; teste.
  - (D190 do back) o `old.status` e o `record_key` do diff, e o `record_key` da dispensa, podem vir nulos quando o trace de quem entregou não existe mais: no lugar da chave, a linha mostra "Chave indisponível" e os 8 primeiros caracteres do `result_key`, para as linhas não ficarem iguais; nada quebra com o status nulo; testes do diff e dos **Ignorados**.
  - (B275) o reprocessar falhas aceita até 20 arquivos por pedido: o `422` com o erro em `files` ("Envie até 20 arquivos.") aparece no diálogo com o texto da API, e os arquivos escolhidos continuam lá; teste.
  - (F230) `e2e/support/versions-simulation-reprocessing.ts`: reprocessar com uma versão que não é a publicada responde `409 version_not_published` com `published_version`, como o contrato e o back, e não `published_version_changed`; conferir também os outros erros desse módulo contra o contrato do `POST …/reprocessings`; um teste da simulação fixa o código e o corpo.
  - (D192, B316) **Confirmar entrega** pode levar dezenas de segundos num período grande. Se a resposta não chegar (conexão cortada) ou vier `502`, `503` ou `504` sem código do contrato, a tela busca a execução de novo antes de mostrar erro: se ela já saiu de `awaiting_confirmation` por uma confirmação, segue como confirmada, sem erro; se continua esperando, mostra o erro de hoje e deixa tentar de novo. Durante o envio o botão fica ocupado e um segundo clique não manda outro pedido. Com teste de unidade dos três casos;
  - (D73) o `ExecutionPanel` passa `onOpenExecution` ao `<AwaitingConfirmation>` e ao `<FailureRetryDialog>`, com um teste que mostra **Abrir execução** no painel de verdade, nos itens 4 e 7;
  - (D191) um teste de guarda: sem `executions.reprocess`, **Prosseguir** não aparece num `reprocessing` nem num `failure_retry` parado; com ela, aparece;
  - (D73) o `e2e/support/contract.ts` ganha os exemplos novos da B275, e o `pnpm e2e` com `FLUXO_BACKEND_DIR` volta a passar sem as 6 falhas. Se alguma falha não vier dos exemplos, pare e avise a global com a causa;
  - (D74) o cache de validadores do `contract-schema.ts` passa a usar o método na chave, com um teste que falha antes: o mesmo caminho com GET e POST valida cada um pelo seu schema;
  - (D74) a fixture de `diff-load-more-focus.spec.ts` usa uma `result_key` de 64 caracteres hexadecimais, como pede o contrato. O `pnpm e2e` com `FLUXO_BACKEND_DIR` fecha sem falha;
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e` e `pnpm build` verdes.

**F231 · Correção da integração do épico 11: o teto por cliente no modo real (D75, F227)**
- dep: F227, F230
- modelo: sonnet
- arquivos: `e2e/epic-11/state-reprocessing.spec.ts`, `e2e/support/states-fixtures.ts`, `e2e/support/fixtures.ts` (só o preparo do modo real do teto por cliente)
- Fazer (D215, integração do CK11: o plano global pede no modo real os 3 e2e do teto por cliente, com uma chave nascida por reprocessamento, e eles tinham `test.skip` no modo real):
  - tirar o `test.skip` do modo real dos testes `:137`, `:155` e `:176` de `state-reprocessing.spec.ts`;
  - no modo real, os dados vêm do teto por cliente da campanha de referência que o `prepare-local` do back carrega (`reference_campaign.py`). O teste cria pela API a versão que muda o teto e uma linha de um cliente que ainda não tem chave, e reprocessa. Isso faz nascer a chave sem valor. Nada de semente nova no back;
  - no modo real, os valores esperados (valor atual, valor pela simulação, diferença e versão da chave) vêm das respostas da API no próprio teste, e não de números fixos. Os números fixos ficam só no simulado;
  - o restante das conferências é igual nos dois modos: o corpo do `POST` da cascata (`from_execution_id` = o reprocessamento, sem valor de antes), o `expected_version` 0 da chave nova, a chave na lista depois do ajuste e o "Simular de novo" partindo do reprocessamento;
  - se faltar algo no back para isso (rota, dado da campanha), a frente abre dúvida bloqueante dizendo exatamente o que falta, sem pular o teste;
  - (D215) a expiração de 7 dias (`outdated-and-expired.spec.ts:66`) continua só no simulado; a integração do CK11 a aceita assim.
- Aceite: `pnpm e2e` no simulado verde. Contra o back real da main (`prepare-local`), os 3 testes rodam sem skip e passam. `pnpm typecheck`, `pnpm lint` e `pnpm test` verdes.

**F201 · Portão do épico 11**
- tipo: portao
- dep: F188, F189, F190, F191, F192, F193, F194, F195, F196, F197, F198, F199, F200, F204, F206, F208, F224, F225, F226, F227, F228, F229, F230, F231
- modelo: sonnet
- Também, no modo real (achados da F199): conferir em `debug.spec.ts:32,48,76` que a ordem dos registros do grupo e o "primeiro" seguem a ordem do back (senão, a spec lê a ordem da API); e que a gaveta do roteiro 13 confere também a data (a `emissao` da fonte do lote, "10/02/2026").
- Também, no modo real (F226): a comparação com o `expected_reprocessing.csv` da B277; o "Com erros" na spec da auditoria depois de ignorar 1 dos 2 registros com erro; e vigiar a captura `epic10-version-diff-light-1440`, que falhou uma vez por pixels com a máquina carregada.
  - (F227, D75) os 3 e2e do teto por cliente, que só rodam no simulado, têm a prova no modo real na integração do CK11: uma chave nascida por reprocessamento, com a cascata e o ajuste;
  - (D76) o portão fecha com o simulado, como no F184. A prova do modo real (`debug.spec.ts:32,48,76`, a data da gaveta, o `expected_reprocessing.csv` e o "Com erros" da auditoria) entra na integração do CK11, que sobe as duas frentes com o back final do épico;
- (D216) a posse do portão inclui `e2e/support/contract.ts`, só para copiar os exemplos novos do contrato do back. É o caso do `StorageUnavailable` (503, B279), que faz falhar o `contract-examples.spec.ts:28`. Nenhuma outra mudança nesse arquivo.
- Aceite: o mesmo da F184, com as telas do épico 11 provadas pelo `pnpm e2e:visual`.

### Épico 12 — Componentes (workflow função)

As decisões E12-1 a E12-21 estão no plano do back (`../backend/docs/plano.md`, épico 12, e Contratos, "Componentes: workflow função (épico 12)"). Elas cobrem o workflow função, o esquema 7, a instância com versão fixada, a interface tipada, a execução por expansão, o trace aninhado, a componentização, o aviso de versão nova, os nomes qualificados nos testes e as referências entre workflows. O contrato é o da B292. As decisões do front foram propostas pela sessão global em 2026-12-10. As marcadas "Qn" seguem as decisões Q1 a Q4 do épico 12, tomadas pela global (D127-global no plano global).

- **E12-22, onde fica cada coisa:**
  - `editor/component-instance/` (novo), com cinco subpastas:
    - `node/`: o nó do componente no canvas, recolhido e expandido;
    - `properties/`: as propriedades da instância;
    - `insert/`: o diálogo **Inserir componente**;
    - `componentize/`: o diálogo **Componentizar**;
    - `version-notice/`: o aviso de versão nova, com **Simular com a v2** e **Atualizar para a v2**.
  - `editor/canvas/`: o nó novo no grafo e na ordem (`graph.ts`, `nodes.tsx`, `WorkflowCanvas.tsx`), **Abrir componente** no `NodeMenu.tsx` e **Inserir componente** no `CanvasToolbar.tsx`.
  - `editor/canvas/run-values/`: os valores dentro do componente expandido.
  - `editor/groups/`: **Componentizar** no `GroupProperties.tsx` e no `actions.ts`.
  - `editor/layers/`: o item do componente.
  - `editor/properties/PropertiesPanel.tsx`: o roteamento para as propriedades da instância.
  - `editor/layout/`, `editor/preview/` e `editor/parameters/`: o editor da função.
  - `editor/unit-run/`: o trace aninhado do Calcular.
  - `workflows/list/`: o tipo no **Novo workflow**, o badge "Função" e o filtro.
  - `workflows/overview/`: a interface e o "Usado em" da função, e as ações de lote escondidas.
  - `workflows/tenant-functions/` (novo): a lista de componentes e a interface de uma versão. É usado pelo `editor` pelo `module/` (render prop, como a ADR 0062), ou pela API direto (`api/`), sem o `editor` importar `workflows`.
  - `workflows/versions/`: as ações de lote escondidas na tela da versão de uma função.
  - `executions/simulation/`: o `component_versions` do diálogo **Simular** do rascunho.
  - `executions/records/` e `executions/detail/`: o nó do componente e o `path` na gaveta e nos grupos de erro.
  - `executions/debug/`: o componente expansível na depuração.
  - `test-cases/cases/`: os nomes qualificados na linha e a contagem dos testes ajustados.
  - `workflows/description/`: o passo do componente e a seção das entradas.
  - Dependências entre verticais sem ciclo: `executions` não importa `editor` nem `workflows`; o `editor` não importa `workflows` (a lista de componentes e a interface vêm de consultas na `api/` ou por render prop do `module/`).
  - Motivo: ADR 0003 (a vertical nasce da tela) e a divisão da E11-15.
- **E12-23, o tipo do workflow** (design §9, "Dois tipos de workflow"; estilos §7):
  - o diálogo **Novo workflow** ganha o campo "Tipo", um controle segmentado com duas opções:
    - "Lote", o padrão: "Roda sozinho sobre uma fonte de registros.";
    - "Função": "Recebe entradas e devolve saídas. É usado como componente dentro de outros workflows.";
  - o tipo não muda depois de criado. A Visão geral mostra o tipo como texto, sem ação;
  - na lista e no card, o badge "Função" (neutro, com o ícone do componente) e, ao lado do filtro de busca, o filtro "Todos · Lote · Função" (o `?kind`).
- **E12-24, o editor da função** (design §9; §10, "Workflows função não têm parâmetros próprios"; E12-1, E12-12):
  - a barra do editor:
    - sem **Executar lote** e sem **Simular**;
    - **Calcular** e **Rodar testes** continuam;
    - no lugar do **Executar lote**, o texto secundário "Função · roda como componente";
  - o painel de parâmetros some;
  - a Prévia fica desabilitada com o motivo "Um workflow função não tem fonte de registros. Use Calcular com as entradas.";
  - o modo Filtro e o bloco de Estado não aparecem na criação de bloco;
  - o Input do grupo raiz vira "Entradas do componente", com o mesmo editor de entradas tipadas de hoje (`InputsProperties`, E4-12);
  - o Output vira "Saídas do componente", com a nota "Só saída linear.";
  - os problemas novos do back (`function_without_output` etc.) aparecem no painel de problemas com o texto da API.
  - Na Visão geral e na tela da versão de uma função: sem **Executar lote**, **Simular** nem **Agendamentos**. Um `409 function_not_runnable` que chegar mostra o texto da API.
- **E12-25, o nó do componente no canvas** (design §6 "Componentizar um grupo"; §9; estilos §8, `--fc-cat-group`):
  - **recolhido**:
    - um bloco com a cor `--fc-cat-group` e borda contínua, que o separa do grupo, cuja borda é tracejada;
    - o ícone do componente, o nome e, em mono, a referência `pontuacao@v1`, ou "sem versão" em âmbar;
    - as portas da interface, à esquerda as entradas e à direita as saídas, uma por ligação, com os nomes;
  - **Expandir** mostra dentro da caixa os nós da versão fixada (`GET …/versions/{n}/definition`) **só para leitura**, com o cadeado e a nota "Para mudar, abra o componente.". Com vários níveis, cada componente se expande à parte. Sem versão, não expande;
  - **Abrir componente** fica no menu do nó e na barra das propriedades. Ele leva à tela da versão fixada da função; sem versão, leva ao editor da função;
  - o problema de uma instância (`component_input_type_mismatch` etc.) marca o nó como os outros problemas (E4).
- **E12-26, as propriedades da instância e Inserir componente** (design §9, "o editor valida tipos e cardinalidade de entradas e saídas"):
  - **Inserir componente** fica na barra do canvas e no menu "Adicionar" das Camadas. Ele abre o diálogo com a lista `GET /v1/components`: busca por nome, e em cada item o objetivo, a versão publicada e "5 entradas · 2 saídas". Escolher cria a instância na última versão publicada, com as entradas ligadas pelo mesmo nome quando existe uma variável visível de tipo compatível, e todas as saídas com o mesmo nome;
  - o painel da instância tem três seções:
    - **Componente**: o workflow, um link que abre o componente; a versão, num seletor com as versões `published` e `superseded` (`?status`), mais a "v2 · publicada em 09/12"; o nome e a descrição do bloco;
    - **Entradas**: uma linha por entrada da interface, com o nome, o tipo ("decimal(2)", "lista") e a variável do workflow, num combobox com as variáveis visíveis e os `@parametros` escalares. Quando a variável é calculada e a entrada tem `feeds_source`, aparece a nota "Esta entrada busca dados numa fonte: use uma variável lida.". O erro de tipo aparece na linha com o texto da API;
    - **Saídas**: uma caixa de seleção por saída, com o tipo e o nome no workflow (editável, com o padrão igual). Pelo menos uma fica marcada; a última vem desabilitada com o motivo "O componente precisa entregar ao menos uma saída.".
- **E12-27, Componentizar** (design §6, "Componentizar um grupo"; Q1, Q2, Q3):
  - **Componentizar** (secundário) fica nas propriedades do grupo e no menu do nó do grupo, com `workflows.edit`. Ele vem desabilitado com o motivo:
    - "Salve o rascunho para componentizar." durante o salvamento;
    - "Resolva 1 problema para componentizar." com problema no rascunho;
  - o diálogo traz:
    - o título "Componentizar o grupo Pontuação";
    - o nome do workflow função, com o padrão igual ao nome do grupo, e o objetivo;
    - a prévia da interface, tirada do Input derivado que a análise já devolve: "Entradas: categoria (texto), quantidade (inteiro)…" e "Saídas: elegivel, pontos";
    - a nota "O grupo vira um workflow função novo. No lugar dele fica o componente, sem versão até você publicar a função.";
    - **Componentizar** (principal);
  - depois:
    - o grupo vira o nó do componente "sem versão", e o aviso no painel diz "Publique Pontuação da campanha e escolha a versão aqui.", com **Abrir componente**;
    - com `test_cases_renamed > 0`, aparece o toast "2 testes passaram a usar nomes como grp_pontuacao.fator.";
    - os `409` (`draft_conflict`, `draft_has_problems`, `group_uses_parameters`) mostram o texto da API. No `group_uses_parameters` aparecem os nomes dos parâmetros.
- **E12-28, o aviso de versão nova** (design §9, "Aviso de versão nova… com o impacto (simulação)"; E12-11):
  - quando `newer_available` é verdadeiro, o nó mostra o badge "v2 disponível" em azul (ícone + texto). As propriedades mostram a faixa "Há uma versão nova de Pontuação da campanha: v2, publicada em 09/12 por Ana. Mensagem: …", com dois botões:
    - **Simular com a v2** (secundário, com `simulations.run`): abre o diálogo **Simular** do rascunho (E11-16) com a troca já preenchida e a linha "Pontuação: v1 → v2 só nesta simulação". O painel da simulação mostra o diff contra as entregas (E11-17). O botão vem desabilitado com o motivo quando o rascunho tem problema;
    - **Atualizar para a v2** (principal): troca o `ref.version` no rascunho e salva como qualquer edição (o desfazer do editor volta a troca);
  - o aviso não bloqueia nada e não entra no painel de problemas. Ele aparece também na lista de Camadas, num ponto azul no item.
- **E12-29, a Visão geral da função** (design §9; E12-16):
  - a seção **Interface**, com a tabela das entradas (nome, tipo, lista, "busca em fonte") e das saídas, tirada da versão publicada. Sem versão publicada, a seção diz "Publique a primeira versão para usar este componente.";
  - a seção **Usado em** (`GET …/usages`): cada workflow que usa a função, com um link, o nome do bloco e a versão fixada no rascunho e na versão publicada. A versão abaixo da última ganha o badge "v1 · há uma mais nova" (âmbar). Quando a lista está vazia: "Nenhum workflow usa este componente ainda.".
- **E12-30, o trace aninhado** (design §12, "trace do grupo/componente, aninhado"; "grupos e componentes expansíveis"):
  - no resultado do **Calcular**, na gaveta do trace guardado e no **Salvar como teste**, o nó `component` aparece como o grupo de hoje: uma seção recolhível com o nome, "Pontuação da campanha · v1", as entradas, as saídas e os nós de dentro. As leituras de dentro aparecem nas entradas do registro com o nome qualificado (`grp_pontuacao.fator`) em mono;
  - um erro com `path` mostra o caminho ("Pontuação › calc_pontos"), e o grupo de erro do painel usa esse rótulo;
  - na **Depurar** (E11-22) e nos valores do canvas, o componente que falhou abre expandido com o nó que falhou selecionado. Os outros ficam recolhidos com o status (✓, contorno vermelho, 45% de opacidade).
- **E12-31, testes, descrição e diff** (E12-14, E12-15):
  - o autocomplete da linha do teste usa os `names.inputs` da análise da linha, com os nomes qualificados, e mostra o caminho do componente como detalhe. A sugestão do `test_unknown_input` vem como ação ("Usar grp_pontuacao.fator");
  - na descrição, o passo do componente e a seção "Entradas do componente" vêm da API, com o nome do componente como link (como os outros nomes da descrição). O diff só mostra as frases da API.
- **E12-32, módulo e interface pública:**
  - a render prop da lista de componentes e da interface, do `workflows` para o `editor`;
  - **Abrir componente** usa a navegação do `module/`, como as outras rotas, sem rota nova;
  - o evento `onEvent` `group_componentized` (`{workflow_id, function_workflow_id}`, design §3, "eventos").
- **E12-33, rótulos novos** (estilos §13; a global acrescenta ao `docs/estilos.md`): **Componentizar**, **Inserir componente**, **Abrir componente**, **Simular com a v2** e **Atualizar para a v2** (com o número da versão no rótulo), **Expandir** e **Recolher** (do componente; se o grupo já usa, reaproveitar). Os que já existem: **Simular**, **Calcular**, **Rodar testes**, **Novo workflow**.

**F210 · Tipos da API do épico 12**
- tipo: contrato
- dep: B292, F201
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/support/contract-schema.ts` e o spec dele. Pela D47, só para o ajuste mínimo de tipo do contrato novo, também os componentes e testes que o `pnpm typecheck` apontar: os mapas exaustivos dos tipos de nó do editor e do trace, dos códigos de problema e de `kind`, com rótulo provisório.
- Fazer:
  - gerar os tipos do contrato da B292 (`pnpm generate:api`);
  - acrescentar os exemplos do épico 12 ao contrato simulado do e2e;
  - não mascarar nada no componente com `?? []`.
  - (D47) Fora das pastas de tipos, o ajuste é só de tipo, sem comportamento novo. O nó `component` e o `TraceComponentNode` caem no ramo "desconhecido" de hoje até as tarefas deles.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; o `pnpm e2e` dos épicos 4 a 11 verde no simulado.

**F211 · Workflows: o tipo na criação, o badge "Função" e as ações de lote escondidas**
- dep: F210
- modelo: sonnet
- arquivos: `packages/react/src/workflows/list/`, `packages/react/src/workflows/overview/` (só o tipo e as ações de lote escondidas na função), `packages/react/src/workflows/versions/` (só as ações de lote escondidas na tela da versão de uma função), `packages/react/src/workflows/queries.ts` (só o `kind` na criação e o `?kind` da lista), `packages/react/src/workflows/Workflows.tsx` (só passar o `openEditor` à lista, para a criação de função abrir o editor)
- Fazer (E12-23 e a parte da E12-24 que fica fora do editor):
  - o campo "Tipo" no **Novo workflow**;
  - o badge e o filtro na lista;
  - o tipo na Visão geral;
  - na função, nem a Visão geral nem a tela da versão mostram **Executar lote**, **Simular** e **Agendamentos**;
  - o `function_not_runnable` mostra o texto da API.
  - (D231) o `Workflows.tsx` entra na posse só para passar o `openEditor` ao `WorkflowList`. A criação de função abre o editor, e a de lote continua abrindo a Visão geral;
- Aceite: testes:
  - da criação de função (o envio com `kind: "function"` e a navegação ao editor) e de lote (o padrão);
  - do badge no card (D231: a lista só tem cards, e "linha" não é outra tela);
  - do filtro (o `?kind`, e a volta a "Todos");
  - da Visão geral e da tela da versão de uma função sem as ações de lote;
  - do `409 function_not_runnable`;
  - da navegação por teclado no controle segmentado;
  - e os testes da lista, da Visão geral e da versão (épicos 2, 7 e 10) seguem verdes.

**F212 · Editor da função: entradas, saídas, Prévia e barra**
- dep: F210
- modelo: sonnet
- arquivos: `packages/react/src/editor/layout/` (só a barra da função), `packages/react/src/editor/preview/` (só o desabilitado com o motivo), `packages/react/src/editor/parameters/` (só esconder na função), `packages/react/src/editor/sources/` (só sem o modo Filtro na função), `packages/react/src/editor/states/` (só sem o bloco de Estado na função), `packages/react/src/editor/properties/InputsProperties.tsx` e `OutputProperties.tsx` (só os títulos e as notas da função), `packages/react/src/editor/problems/` (só os rótulos dos códigos novos do workflow função e da instância), `packages/react/src/editor/canvas/CanvasToolbar.tsx` (só esconder o botão Estado no editor da função; a F214 faz o rebase em cima), `packages/react/src/editor/properties/workflow/WorkflowProperties.tsx` (só esconder o fieldset Registros na função, D232)
- Fazer (E12-24): o editor lê o `kind` do rascunho e, na função:
  - a barra sem as ações de lote e com o texto "Função · roda como componente";
  - sem o painel de parâmetros;
  - a Prévia desabilitada com o motivo;
  - a criação de bloco sem o modo Filtro e sem o Estado;
  - "Entradas do componente" e "Saídas do componente";
  - os rótulos dos códigos novos.
  - (D232) no editor da função, o painel do workflow também esconde as seções Registros e Execução. Uma função não tem fonte de registros nem roda sozinha, pelo mesmo motivo da Prévia desabilitada. Testes das duas seções ausentes na função e presentes no lote;
- Aceite:
  - testes do editor de uma função: a barra, o painel de parâmetros ausente, a Prévia com o motivo, a criação de bloco sem Filtro e sem Estado, os títulos;
  - do **Calcular** com as entradas digitadas: o envio `{revision, inputs}` e o trace;
  - de cada código novo no painel de problemas;
  - do editor de um lote, que fica igual ao de hoje;
  - e os testes do editor dos épicos 4 a 11 seguem verdes.

**F213 · O nó do componente no canvas: recolhido, expandido e Abrir componente**
- dep: F210
- modelo: sonnet
- arquivos: `packages/react/src/editor/component-instance/node/` (novo), `packages/react/src/editor/component-instance/index.ts` (novo), `packages/react/src/editor/canvas/` (menos `run-values/` e `CanvasToolbar.tsx`; em `NodeMenu.tsx` só o **Abrir componente**), `packages/react/src/editor/definition/` (só ler e gravar o nó `component` e a ordem dele no grafo), `packages/react/src/editor/index.ts` (só exportar o que o `module/` precisa)
- Fazer (E12-25):
  - o nó no grafo e no layout, como um nó do tamanho de um bloco quando recolhido;
  - as portas da interface e as arestas para as variáveis ligadas e para quem usa as saídas;
  - a referência `nome@vN` e o "sem versão";
  - **Expandir**, com a consulta `['workflows', id, 'versions', n, 'definition']` e os nós só para leitura, sem seleção para editar nem arrastar para dentro;
  - **Abrir componente** no menu do nó, pela navegação do `module/`;
  - o nó marcado com problema.
  - (D229) a pasta das instâncias de componente é `packages/react/src/editor/component-instance/`, com as mesmas subpastas, porque a ADR 0003 proíbe pasta `components` em qualquer nível. Vale para a F213 até a F216 e para quem cita esse caminho;
- Aceite: testes:
  - do nó recolhido com o exemplo do contrato (o nome, `pontuacao@v1`, as 5 portas de entrada e as 2 de saída, a cor da categoria e a borda contínua);
  - do "sem versão";
  - de **Expandir** e **Recolher** (os 4 nós de dentro, o cadeado e a nota; nenhum deles editável; o arrastar para dentro recusado);
  - de dois níveis;
  - do **Abrir componente** (com versão, a tela da versão; sem versão, o editor da função);
  - do nó com problema;
  - dos quatro estados da expansão;
  - da navegação por teclado (Tab até o nó, Enter seleciona, a tecla do menu abre o menu);
  - e os testes do canvas e dos grupos (épicos 4, 5 e 9) seguem verdes.

**F214 · Propriedades da instância e Inserir componente**
- dep: F213
- modelo: sonnet
- arquivos: `packages/react/src/editor/component-instance/properties/` (novo), `packages/react/src/editor/component-instance/insert/` (novo), `packages/react/src/editor/component-instance/index.ts` (só exportar), `packages/react/src/editor/properties/PropertiesPanel.tsx` (só o roteamento para a instância), `packages/react/src/editor/canvas/CanvasToolbar.tsx` (só o **Inserir componente**), `packages/react/src/editor/layers/` (só o item do componente e o **Inserir componente** do menu "Adicionar"), `packages/react/src/editor/component-instance/componentize/ComponentizedNotice.tsx` e o teste dele (só a condição e a origem do nome, D245)
- Fazer (E12-26):
  - o diálogo **Inserir componente**, com a busca, os itens e a criação da instância (a ligação pelo mesmo nome quando o tipo é compatível, por uma função pura testada à parte);
  - o painel com as três seções;
  - o seletor de versão com `?status=published&status=superseded`;
  - o combobox das variáveis visíveis (a partir dos `symbols` da análise) e dos `@parametros` escalares;
  - a nota do `feeds_source`;
  - as saídas com o nome editável e a última desabilitada com o motivo;
  - o item nas Camadas;
  - (D239, da F215) o aviso "sem versão" no painel da instância: o texto da API ("Publique … e escolha a versão aqui.") e o **Abrir componente**. A F215 só deixa o nó "sem versão" selecionado depois da componentização.
  - (D245) há um aviso só, o `ComponentizedNotice`. Ele aparece para qualquer instância com `node.ref.version === null`. O nome vem do `componentized`, quando houver, e senão da leitura do workflow da instância (`useWorkflow`, ADR 0105). A cópia `NoVersionNotice` sai. Testes: o aviso numa instância sem versão inserida (não componentizada) e logo depois de componentizar;
- Aceite: testes:
  - do diálogo (a busca "pontuacao" com o envio do `?name`, a escolha criando a instância na v1 com as 5 ligações automáticas e as 2 saídas);
  - da ligação automática que não liga quando o tipo não bate;
  - da troca de versão;
  - da ligação de uma entrada a um `@periodo.inicio`;
  - do erro `component_input_type_mismatch` na linha com o texto da API;
  - da nota do `feeds_source`;
  - de renomear uma saída;
  - da última saída desabilitada com o motivo;
  - do item nas Camadas;
  - do aviso "sem versão" no painel, com o **Abrir componente** (D239);
  - dos quatro estados da lista de componentes;
  - da navegação por teclado no diálogo e no combobox;
  - e os testes do painel de propriedades e das Camadas (épicos 4, 5, 8 e 9) seguem verdes.

**F215 · Componentizar um grupo**
- dep: F213
- modelo: sonnet
- arquivos: `packages/react/src/editor/component-instance/componentize/` (novo), `packages/react/src/editor/groups/GroupProperties.tsx` e `packages/react/src/editor/groups/actions.ts` (só o **Componentizar**), `packages/react/src/editor/groups/messages.ts` (só os textos novos), `packages/react/src/editor/canvas/NodeMenu.tsx` (só o **Componentizar** no menu do grupo), `packages/react/src/editor/draft/` (só recarregar o rascunho depois da componentização com a revisão nova)
- Fazer (E12-27):
  - o botão nas propriedades e no menu, desabilitado com os motivos;
  - o diálogo, com a prévia da interface tirada do Input derivado que o editor já tem;
  - o POST com a revisão;
  - a troca do rascunho pela revisão nova, sem perder a seleção (o nó de mesmo id);
  - o aviso "sem versão" com **Abrir componente**;
  - o toast dos testes ajustados;
  - os `409` com o texto da API.
- Aceite: testes:
  - do diálogo com o grupo do exemplo (a prévia com as 5 entradas e as 2 saídas, o envio `{revision, group_id, name, objective}`);
  - do rascunho depois, com o nó do componente "sem versão" selecionado;
  - do toast com `test_cases_renamed` 2 e da ausência dele com 0;
  - do `draft_conflict` (recarregar);
  - do `group_uses_parameters` (os nomes dos parâmetros);
  - do botão desabilitado durante o salvamento e com problema;
  - do botão sem `workflows.edit` (não aparece);
  - da navegação por teclado;
  - e os testes dos grupos (épico 5) seguem verdes.

**F216 · O aviso de versão nova: Simular com a v2 e Atualizar para a v2**
- dep: F214
- modelo: sonnet
- arquivos: `packages/react/src/editor/component-instance/version-notice/` (novo), `packages/react/src/editor/component-instance/properties/` (só a faixa), `packages/react/src/editor/component-instance/node/` (só o badge), `packages/react/src/editor/layers/` (só o ponto azul), `packages/react/src/executions/simulation/` (só o `component_versions` e a linha da troca), `packages/react/src/executions/index.ts` (só exportar, se mudar), `packages/react/src/editor/draft/` (só expor os `components` da análise, D264), `packages/react/src/editor/component-instance/index.ts` e `packages/react/src/editor/index.ts` (só exportar, D264), `packages/react/src/editor/canvas/canvas.test-support.tsx` (só o `components` na resposta da análise, D267), `packages/react/src/editor/component-instance/properties/instance.test-support.ts` (só o apoio aos testes do aviso, D267)
- Fazer (E12-28):
  - o badge, a faixa (a versão nova com a data, o autor e a mensagem, pela lista de versões) e o ponto nas Camadas;
  - **Simular com a v2**, que abre o diálogo do E11-16 com o `component_versions` (o tipo da prop no `executions`, a abertura pelo `module/`);
  - **Atualizar para a v2**, que é uma edição normal do rascunho, com o desfazer.
  - (D264) o aviso vem do `newer_available` e do `latest_version` dos `components` da análise, que o `useDraftEditor()` passa a expor ao lado do `groups`. O badge e o ponto não buscam a lista de versões; só a faixa busca, para a data, o autor e a mensagem. Logo depois de **Atualizar**, o aviso some comparando o `latest_version` com a versão atual da instância, sem esperar a análise nova. Teste: o canvas e as Camadas sem nenhum pedido da lista de versões;
  - (D264) o ponto azul nas Camadas fica, com o nome acessível "v2 disponível". A exceção está no §12 do `docs/estilos.md`;
  - (D267) o mock da análise do canvas devolve `components`, como o contrato exige. Um teste espera a resposta da análise chegar com uma instância na tela, para uma resposta sem o campo falhar sempre, e não só sob carga; outro cobre a faixa enquanto a lista de versões carrega. O código não trata a ausência do campo;
- Aceite: testes:
  - da faixa e do badge com `newer_available` verdadeiro, e da ausência deles com falso;
  - de **Simular com a v2** (o envio `{revision, parameters, component_versions: [{node_id, version: 2}]}`, a linha da troca e a navegação ao painel);
  - do botão desabilitado com problema e sem `simulations.run` (não aparece);
  - de **Atualizar para a v2** (o salvamento com o `ref.version` 2 e o desfazer);
  - da navegação por teclado;
  - e os testes do diálogo **Simular** (épico 11) seguem verdes.

**F217 · Visão geral da função: Interface e Usado em**
- dep: F211
- modelo: sonnet
- arquivos: `packages/react/src/workflows/tenant-functions/` (novo: a interface, os usos e a lista de componentes usada pela render prop), `packages/react/src/workflows/overview/` (só as seções **Interface** e **Usado em** da função), `packages/react/src/workflows/index.ts` (só exportar), `packages/react/src/workflows/Workflows.tsx` (só passar o `onOpenWorkflow` ao `WorkflowOverview`, D237)
- Fazer (E12-29 e a lista da E12-26 pelo lado de `workflows`):
  - as consultas `['components', filtros]`, `['workflows', id, 'versions', n, 'interface']` e `['workflows', id, 'usages']`;
  - as seções da Visão geral;
  - os componentes exportados para o `module/` passar ao editor.
  - (D234) a pasta é `packages/react/src/workflows/tenant-functions/`, porque a ADR 0003 proíbe pasta `components` em qualquer nível, como na D229;
  - (D237) o `Workflows.tsx` passa `onOpenWorkflow` ao `WorkflowOverview`, para que os nomes do "Usado em" sejam links para a Visão geral do workflow que usa a função;
- Aceite: testes:
  - da **Interface** com o exemplo (5 entradas com os tipos e "busca em fonte" na `categoria`, e 2 saídas) e sem versão publicada;
  - do **Usado em** com a cópia na v1 e o badge da versão antiga quando a última é a 2, e do vazio;
  - dos quatro estados;
  - dos links;
  - e os testes da Visão geral (épicos 2, 7, 10 e 11) seguem verdes.

**F218 · Trace aninhado: Calcular, gaveta, grupos de erro e Depurar**
- dep: F213
- modelo: sonnet
- arquivos: `packages/react/src/editor/unit-run/` (só o nó `component` no resultado e os nomes qualificados), `packages/react/src/editor/canvas/run-values/` (só os valores dentro do componente expandido e o expandir automático do que falhou), `packages/react/src/executions/records/` (só o nó `component`, o `path` e os nomes qualificados na gaveta), `packages/react/src/executions/detail/` (só o rótulo do grupo de erro com o `path`), `packages/react/src/executions/debug/` (só o componente expansível e o nó que falhou dentro dele), `packages/react/src/test-cases/save-as-test/` (só os nomes qualificados, se a linha for montada no front), `packages/react/src/editor/canvas/WorkflowCanvas.tsx`, `packages/react/src/editor/canvas/nodes.tsx`, `packages/react/src/editor/component-instance/node/ComponentBoxNode.tsx` e `packages/react/src/editor/component-instance/node/VersionContent.tsx` (só os valores dentro do componente expandido e o status do componente recolhido, D249), `packages/react/src/editor/component-instance/node/component-node.css` (só a opacidade do componente que não rodou e o status) e `packages/react/src/editor/component-instance/index.ts` (só exportar, D249)
- Fazer (E12-30):
  - a seção recolhível do componente no resultado e na gaveta;
  - os nomes qualificados nas entradas do registro;
  - o caminho do erro;
  - no canvas da Depurar e no `RunValues`, os valores dentro do componente (pela definição congelada da execução, `components`), com o que falhou expandido e selecionado.
  - (D217, decisão do back na D194) o `ErrorGroup` continua agrupado por `(node_id, code)` da instância e traz `paths`: a lista dos caminhos internos distintos, vazia fora de componente. Com um caminho só, o rótulo do grupo é "Pontuação › calc_pontos". Com vários, é "Pontuação · N caminhos", e a gaveta de cada registro mostra o caminho exato dele. Teste dos dois casos;
  - (D246, da F219) o `SaveAsTestDialog.tsx` passa ao `TestLineEditor` o mapa de `component_path` para nome (D243), para que o autocomplete mostre "Pontuação" e não o id. Teste no diálogo;
  - (D249) o canvas usa as visões de valores por componente: valores dentro do componente expandido e status do recolhido. O repasse de `components` à gaveta em `module/screens.tsx` fica com a F220;
- Aceite: testes:
  - do Calcular do (10, 2) com o trace do exemplo (a seção "Pontuação da campanha · v1", as entradas, as saídas, o `fator` e a regra 4 dentro, e o `grp_pontuacao.fator` nas entradas do registro);
  - da gaveta com o mesmo registro guardado;
  - de um erro com `path` (o rótulo "Pontuação › calc_pontos" no grupo de erro e na gaveta);
  - da Depurar com o componente que falhou expandido e o nó selecionado, e com dois níveis;
  - do **Salvar como teste** com o nome qualificado;
  - e os testes do Calcular, da gaveta e da Depurar (épicos 5, 6, 9 e 11) seguem verdes.

**F219 · Testes e descrição com componentes**
- dep: F210
- modelo: sonnet
- arquivos: `packages/react/src/test-cases/cases/` (só o autocomplete com os nomes qualificados e a sugestão como ação), `packages/react/src/workflows/description/` (só o passo do componente e a seção das entradas da função), `packages/react/src/formula/test-line/` (`completions.ts`, `language.ts`, `TestLineEditor.tsx` e os testes deles: só o autocomplete qualificado, o mapa de nomes e a ação da sugestão), `packages/react/src/workflows/Workflows.tsx` (só o que a descrição precisar), `packages/react/src/workflows/description/index.ts` (só exportar)
- Fazer (E12-31): o autocomplete pelos `names.inputs` com o caminho do componente como detalhe; a ação da sugestão; o passo e a seção na descrição.
  - (D243) o `TestLineEditor` recebe um mapa de `component_path` (id) para nome, montado por quem o usa em `test-cases/cases/` a partir dos nós de instância da definição do rascunho. O `formula` não importa o `editor`. O detalhe do autocomplete mostra o nome ("Pontuação"), e sem nome no mapa mostra o id. Na descrição, o nome da função aparece em mono, sem link: o segmento `link` com `workflow_id` fica para o épico 13, porque muda o contrato;
- Aceite: testes:
  - do autocomplete ("grp_" sugere `grp_pontuacao.fator`, com "Pontuação" como detalhe);
  - da sugestão do `test_unknown_input` aplicada pela ação;
  - da descrição da "— componente" com o passo e o nome da função em mono, sem link (D243), e da função com "Entradas do componente";
  - do diff com a frase da versão;
  - e os testes dos testes em linha e da descrição (épico 10) seguem verdes.

**F220 · Integração do épico 12: módulo, interface pública, simulado e glossário**
- dep: F211, F212, F213, F214, F215, F216, F217, F218, F219
- modelo: sonnet
- arquivos:, `e2e/support/contract.ts`
  - `packages/react/src/module/`;
  - `packages/react/src/index.ts` (só o tipo do evento novo, se precisar);
  - `e2e/support/`: a API simulada responde a criação com `kind`, o `?kind`, a componentização, os componentes, a interface, os usos, a análise com `components`, a simulação com `component_versions`, o `function_not_runnable` e o trace com o componente, com os exemplos do contrato;
  - `docs/glossario.md`, `docs/incorporacao.md`, `README.md`, `.changeset/`;
  - `e2e/visual/__screenshots__/`, só para as telas que mudam pelo épico (o relatório lista as telas).
- Fazer (E12-32):
  - as render props (a lista de componentes e a interface para o editor; o diálogo **Simular** com a troca);
  - a navegação do **Abrir componente**;
  - o evento `group_componentized`;
  - a API simulada;
  - os nomes novos no glossário (workflow função, componente, componentizar, instância, versão fixada, interface, versão nova do componente, nome qualificado, usado em);
  - um changeset `minor`.
  - (D241, da B294) recopiar os exemplos do contrato do back que mudaram no épico 12 para `e2e/support/contract.ts` e os simulados. O primeiro é o `AnalysisComponentProblems`, que perdeu o `uf` dos `reads` pela D53. O segundo é o `UnitRunComponentError`, com a mensagem do motor (D251). O teste de paridade do contrato fica verde;
  - (D249, da F218) `module/screens.tsx` repassa `components` à gaveta de valores, e um teste do módulo mostra os valores do componente na gaveta;
  - (D258, da F214) antes de regravar as imagens de referência, a tarefa olha o diff de **cada** captura que mudou e anota no relatório o motivo (os botões "Inserir componente" e "Adicionar", a visão de componentes ou outra tarefa do épico). A F214 deixou 42 testes com diferença, e só 2 foram olhados. Uma diferença sem motivo conhecido não é regravada: vira achado, com a captura;
  - (D264, da F216) o `module/` envolve o `<Editor>` com o `ComponentSimulationProvider`, com o `openExecution` levando a `/executions/:id`. Sem ele, o botão **Simular com a v2** não aparece. Teste do módulo: o botão aparece, envia e leva ao painel da execução;
- Aceite:
  - um teste de ponta a ponta no módulo simulado: componentizar o grupo da campanha, publicar a função, escolher a v1 na instância, **Calcular** um registro com o trace aninhado, ver o aviso da v2, **Simular com a v2** e **Atualizar para a v2**;
  - `pnpm build` verde;
  - o Auditor vê o componente, a interface e o "Usado em" só para leitura.

**F221 · Testes ponta a ponta do épico 12**
- dep: F220, F232
- modelo: sonnet
- arquivos: `e2e/epic-12/` (nova), `e2e/support/`, `e2e/visual/`, `README.md`, `packages/react/src/audit/configuration/eventTypes.ts`, `detail.ts`, `detail.test.ts` e `ConfigurationEvents.test.tsx` (da mesma pasta, D307), `packages/react/src/api/generated/schema.ts` (só pelo `pnpm generate:api`, D310)
- Fazer: **todos** os fluxos do épico 12 do plano global ("Fluxos ponta a ponta" e "Roteiro de teste"), no modo simulado. A lista abaixo é o mínimo (D30):
  - criar um workflow função pelo **Novo workflow**, declarar as entradas e as saídas, **Calcular** com as entradas e ver a Prévia e o **Executar lote** ausentes ou desabilitados com o motivo;
  - **Componentizar** o grupo "Pontuação" da "— para componentizar": a função nova, o nó "sem versão" e o problema;
  - publicar a função (testes, envio, aprovação e publicação pelo fluxo do épico 10) e escolher a v1 na instância;
  - **Calcular** o (10, 2) com o trace aninhado, e **Expandir** e **Recolher** o componente;
  - **Inserir componente** num workflow novo, ligar as entradas (com o erro de tipo) e escolher as saídas;
  - publicar a v2 da função; o aviso na "— componente"; **Simular com a v2** com o diff da regra 4; **Atualizar para a v2** e enviar, com o diff "Pontuação: o componente passou da v1 para a v2.";
  - a Visão geral da função com a **Interface** e o **Usado em** (o badge da versão antiga);
  - o erro dentro do componente: a gaveta com o caminho e a **Depurar** com o componente expandido;
  - o teste em linha com o nome qualificado pelo autocomplete;
  - papéis: o Configurador componentiza, insere e atualiza; o Aprovador e o Operador leem; o Auditor só lê;
  - as telas do épico 12 no `pnpm e2e:visual`, nos dois temas e nas faixas de largura do estilos §15: o **Novo workflow** com o tipo; o editor da função; o nó recolhido, expandido e "sem versão"; o diálogo **Componentizar**; as propriedades da instância com a faixa da versão nova; o **Inserir componente**; a Visão geral com **Interface** e **Usado em**; o trace aninhado.
  - **No modo real:**
    - a componentização acontece numa cópia da "— para componentizar" criada pelo teste, para não mudar a do `prepare-local`;
    - a v2 da função é publicada numa cópia da "Pontuação da campanha", também criada pelo teste e com uma cópia da "— componente" apontando para ela, ou pelo helper de publicação do épico 10;
    - o `FLUXO_BACKEND_DIR` dá o `expected_reprocessing.csv` para conferir as chaves da regra 4.
  - (D288, da F222) o `README.md` deixa de mandar rodar `pnpm build` antes do e2e: o comando reconstrói sozinho quando o `dist` está mais velho que o código;
  - (D298, da F232) a barra do canvas pelo teclado, em `e2e/visual/canvas-toolbar.spec.ts`, nas três posições (à esquerda a 1440 px, no centro a 1280 px e acima da marca a 800 px): Tab chega à barra, as setas andam entre os blocos, Tab segue para **Agrupar** e **Inserir componente**, e o foco aparece inteiro, sem corte nem nada por cima. Só o teste: se ele achar um defeito, a frente avisa a global;
  - (D307, dúvida D93) em **Auditoria › Configuração**, o evento `workflow_group_componentized` aparece como "Grupo componentizado", em cinza. O teste que fixava 36 tipos passa a comparar a lista com os tipos do contrato, para um tipo novo não sumir calado;
  - (D307) o detalhe desses eventos sai em pt-BR: `kind` é "Tipo", com "Lote" ou "Função"; `componentized_from`, "Componentizado de"; `group_id`, "Id do grupo"; `node_id`, "Id do bloco"; `function_workflow_id`, "Id da função"; `function_name`, "Função"; `test_cases_renamed`, "Testes atualizados". Um valor de `kind` desconhecido aparece como veio. Um teste com cada um dos dois eventos;
  - (D310) com a B304 na `main` do back (`6d25f24`), gerar de novo a cópia dos exemplos (`e2e/support/contract.ts`) e o `schema.ts`. O exemplo `ComponentizationDraftHasProblems` mudou para o texto real do motor, e um teste que espera o texto antigo acompanha. O `contract-examples.spec.ts` passa contra o contrato do back. Se a geração mudar um tipo, e não só textos e exemplos, a frente avisa a global;
- Aceite: `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 11 verdes. O modo real é exercitado no teste de integração do CK12.

**F222 · Manutenção do épico 12: execuções, Estado e testes e2e (achados médios e baixos)**
- dep: F220
- modelo: sonnet
- arquivos: `packages/react/src/executions/reprocessing/`, `packages/react/src/executions/detail/`, `packages/react/src/executions/records/` (só o 503 do trace), `packages/react/src/executions/debug/` (só o 503 do trace), `packages/react/src/states/cascade/`, `packages/react/src/states/detail/`, `e2e/epic-6/preview-and-calculate.spec.ts`, `e2e/epic-11/` (só as esperas instáveis da F227), `package.json` e `scripts/` (só o `pnpm e2e` reconstruir o pacote), e os testes de todos eles, `packages/react/src/executions/failure-retry/messages.ts` e `FailureRetryDialog.test.tsx` (só o título "Arquivos demais", D288), `packages/react/src/states/adjustment/AdjustValueDialog.tsx` e `messages.ts`, com o teste (só o **Ajustar valor** desabilitado, D75, D288)
- Fazer (a global acrescenta itens aqui enquanto a tarefa estiver pendente): os achados médios e baixos dos verificadores e revisores das tarefas F210 a F221, um item por achado, com a tarefa de origem entre parênteses.
  - (F228, revisão de React) o título "só alguns registros" do 409 em `executions/reprocessing/messages.ts` não aparece quando o pedido já era do período inteiro; o título "Arquivos demais" só para o erro de quantidade em `files`. Teste em cada caso;
  - (F228) o `e2e/epic-6/preview-and-calculate.spec.ts:15` falhou uma vez por tempo, sob carga, e passou sozinho: tornar a espera dele estável, sem aumentar o tempo-limite geral.
  - (F227, D75) depois de um `409 execution_not_applied` no ajuste, o botão **Ajustar valor** fica desabilitado enquanto a condição durar, com o texto da API visível. Teste do caso.
  - (F227) os três médios da revisão de React (`relatorios/F227-verificacao.md`): o **Simular cascata** não leva de volta ao Estado depois que a pessoa saiu da página; dois cliques seguidos abrem a simulação da última chave clicada, e não a da última resposta; o foco não cai no começo da página quando o botão some depois de um 409. Cada um com teste que falha antes;
  - (F227) a falha de rede mostra a mensagem em pt-BR, nunca "Failed to fetch"; `aria-busy` no botão enquanto simula; o aviso de `kept_records` continua nas duas verticais, para não criar dependência nova entre elas (D288): as 4 frases são testadas por extenso nos dois lados, e um comentário em cada função aponta para a outra;
  - (F227) os testes instáveis sob carga listados em `relatorios/F227-verificacao.md`: tornar a espera de cada um estável, sem aumentar o tempo-limite geral.
  - (F201) o `pnpm e2e` rodou contra um `packages/react/dist` velho e deu 13 falhas falsas: o comando passa a reconstruir o pacote antes, ou para com uma mensagem clara quando o `dist` estiver mais velho que o código.
  - (D202 do back) o novo `503 storage_unavailable` das rotas que leem o trace mostra a mensagem do back em pt-BR, com um "Tentar de novo" que refaz a mesma chamada. A tela do reprocessamento continua no estado em que estava. Um teste por tela que lê o trace;
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes.

**F232 · Manutenção do épico 12: editor, componentes e módulo (achados médios e baixos)**
- dep: F220
- modelo: sonnet
- arquivos: `packages/react/src/editor/layers/` (só os nomes da raiz na função), `packages/react/src/editor/canvas/` (só os nomes da raiz na função e a barra, com o quadrado de **Inserir componente**), `packages/react/src/editor/component-instance/node/VersionContent.tsx` e o teste dele (só o expandir automático, D255), `packages/react/src/editor/component-instance/version-notice/` (só o botão sem `executions.view`, D277), `packages/react/src/module/` (só o provedor da simulação sem `executions.view`, D277, e a rota de execuções da função, D233), os arquivos de teste e de apoio de `packages/react/src/editor/`, `packages/react/src/module/` e `packages/react/src/workflows/` que simulam `POST …/draft/analysis` (só a resposta da análise, D267), `e2e/epic-4/draft-version.spec.ts` e `e2e/support/contract-schema.spec.ts` (só o texto "versão 6", D227), `packages/react/src/workflows/tenant-functions/FunctionUsages.tsx` e o teste dele (só o uso sem versão, D272), `e2e/visual/__screenshots__/` (só as telas do editor que mudarem, com o motivo de cada uma no relatório, como na D258), `docs/adr/0108-*.md` (só o complemento da D277), `e2e/visual/canvas-toolbar.spec.ts` (novo, só as medidas da barra e da marca em cada largura, D284)
- Fazer (dividida da F222 pela D277, para respeitar o limite de 15 itens; roda em paralelo com ela, sem arquivos em comum):
  - (D227, baixo da F210) os três títulos e comentários de teste que ainda dizem "versão 6" passam a dizer "versão 7", sem mudar asserção;
  - (D233, ressalva da conferência da F211) uma função aberta pela URL na rota de execuções do workflow não mostra as abas Execuções e Agendamentos: mostra o texto "Um workflow função não roda sozinho; ele roda como componente." e o link para a Visão geral. Teste da URL direta;
  - (D240, achado da verificação da F212) na função, as Camadas e o canvas chamam o Input e o Output da raiz de "Entradas do componente" e "Saídas do componente", como as propriedades já fazem. O lote continua com "Entradas" e "Saída". Testes dos dois tipos nas Camadas e no canvas;
  - (D255, da F218) o componente que falhou abre sozinho também quando outro registro muda o nó com falha, com o canvas já aberto, e não só quando o nó é montado. Quem fechou o componente à mão não o vê reabrir para a mesma falha. Primeiro, o teste que reproduz;
  - (D267, da F216) os outros mocks da análise do rascunho devolvem todos os campos obrigatórios do contrato, com `components: []` quando não há instância. A resposta vem de um único ajudante tipado pelo contrato, para um campo novo quebrar o typecheck, e não um teste sob carga. O teste da D267 que espera a análise ganha um limite de 5 s, porque a análise só é pedida 400 ms depois da edição;
  - (D272, da B301 do back) em **Usado em**, um uso com `draft_version` e `published_version` nulos é um rascunho com o componente ainda sem versão: a coluna "No rascunho" mostra "Sem versão escolhida", em vez do traço, que fica para quem não usa o componente ali. Teste dos dois casos;
  - (D277, da F220) a barra do canvas não encosta na marca "React Flow" em nenhuma faixa de largura do estilos §15: a 1440 px, a marca encobre hoje o fim de "Inserir componente". A barra deixa livre o espaço da marca, com os rótulos compactos a partir de uma largura maior, e a marca continua visível. Este item vem antes de regravar qualquer imagem. Prova no `e2e:visual`: as caixas da barra e da marca não se cruzam em cada largura, conferidas pelas medidas, e não só pela imagem;
  - (D277, da F220) **Simular com a v2** aparece para quem tem `simulations.run`, como o **Simular** da barra. Sem `executions.view`, a simulação é criada e aparece o mesmo aviso da barra, sem abrir o painel. Complemento na ADR 0108. Teste com e sem `executions.view`, e sem `simulations.run`, quando o botão não aparece;
  - (D293, completa a D277) a barra mostra os nomes a partir de 840 px de canvas, e a janela de 1440 px os mostra. Quando a barra com nomes não cabe no centro sem encostar na marca, ela encosta à esquerda, com a margem de sempre. Entre 1180 e 1439 px de janela, sem os nomes, ela fica no centro. Quando nem a barra sem nomes cabe ao lado da marca (canvas estreito, medido a 800 e 700 px), ela sobe para cima da marca, sem cobri-la e sem sair do canvas. Os tamanhos são do canvas, e não da janela. Prova pelas medidas, nas larguras 1440, 1439, 1280, 1180, 900, 800 e 700 px; as capturas de 1440 px são refeitas;
  - (D293) **Inserir componente** usa o quadrado da categoria em contorno (borda de 2 px, na cor `--fc-cat-group`), com ou sem nomes, e **Agrupar** continua com o quadrado cheio. Teste dos dois desenhos;
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm build` e `pnpm e2e:visual` verdes.

**F233 · Manutenção do épico 12: restos das telas e testes instáveis (achados médios e baixos)**
- dep: F222, F232
- modelo: sonnet
- arquivos: `packages/react/src/executions/debug/debug.test-support.tsx` e `packages/react/src/executions/debug/RecordDebug.navigation.test.tsx` (só a resposta da análise, D284), `packages/react/src/executions/debug/values.ts`, `packages/react/src/executions/debug/BlockPanel.tsx` e `packages/react/src/executions/debug/ComponentBlocks.tsx`, com os testes deles (só a lista nula na Entrada, D285), `packages/react/src/editor/component-instance/componentize/ComponentizeDialog.tsx` e o teste dele (só o erro do grupo, D287), `packages/react/src/executions/diff/`, `packages/react/src/executions/failure-retry/`, `packages/react/src/executions/dismissals/` e `packages/react/src/executions/comparison/` (só o 503 do trace, D288), `packages/react/src/module/sessionData.test.tsx` e `packages/react/src/states/statement/Statement.test.tsx` (só a espera instável, D288), `packages/react/src/editor/component-instance/componentize/interface.ts` e `messages.ts`, com os testes deles (só as saídas próprias e os problemas da recusa, D291)
- Fazer (dividida da F221 pela D288, para ela ficar só com os testes ponta a ponta; roda em paralelo com ela, sem arquivos em comum):
  - (D284, da F232; D293) os dois mocks da análise em `executions/debug/` devolvem uma resposta local tipada pelo contrato, com `components: []`, para um campo novo quebrar o typecheck. O ajudante da D267 fica no editor, e o lint não deixa esta vertical importá-lo;
  - (D285, da B320 do back) na **Depurar**, uma lista com o valor nulo na Entrada de um grupo ou de uma instância mostra "Os itens só ficam guardados no nível de trace completo.", o texto que a gaveta do registro já usa, e não um traço. Uma lista vazia continua como lista vazia, e uma variável comum nula continua com o traço. Teste dos três casos;
  - (D287, da B300 do back) no diálogo **Componentizar**, um `422 invalid_data` com erro no campo `group_id` mostra o texto desse campo ("O grupo tem 51 saídas, e um componente aceita até 50."), e não só a mensagem geral. Teste do caso;
  - (D288, da F222) o `503 storage_unavailable` em `executions/diff/`, `failure-retry/`, `dismissals/` e `comparison/`: primeiro, um teste por tela que mostra o que acontece hoje. Onde faltar, a tela mostra a mensagem da API com **Tentar de novo**, que refaz a mesma chamada, sem perder o que a pessoa preencheu. Onde já funciona, fica só o teste;
  - (D288, da F222) a espera de `module/sessionData.test.tsx` e de `states/statement/Statement.test.tsx` fica estável sob carga, sem aumentar o limite geral. O relatório diz a causa de cada uma, ou que ela não foi reproduzida;
  - (D291, da B300 do back) no diálogo **Componentizar**, o `409 componentization_breaks_draft` mostra a mensagem da API e, abaixo, a lista das mensagens de `problems`, na ordem recebida e sem repetir a mesma mensagem. O nome e o objetivo digitados continuam no formulário. O código é lido como texto, sem depender do tipo gerado. Teste com dois problemas;
  - (D291) a prévia do diálogo lista só as saídas produzidas dentro do grupo, cada uma uma vez, como a API faz. Sem nenhuma, aparece "O grupo não tem nenhuma saída própria para o componente." e o botão fica desabilitado com esse motivo. Teste da saída que repassa uma variável de fora, da repetida e do grupo sem saída própria;
- Aceite: um teste por item; `pnpm typecheck`, `pnpm lint`, `pnpm test` e `pnpm build` verdes.

**F234 · Manutenção do épico 12: telas estreitas, foco do Tentar de novo e testes que faltam (achados pequenos da F221 e da F233)**
- dep: F221
- modelo: sonnet
- arquivos: `packages/react/src/executions/diff/`, `packages/react/src/executions/failure-retry/`, `packages/react/src/executions/dismissals/`, `packages/react/src/executions/comparison/`, `packages/react/src/executions/debug/values.ts`, `packages/react/src/executions/records/MultipleItems.tsx` e `packages/react/src/executions/records/index.ts` (D302), `packages/react/src/editor/layout/EditorBar.tsx` e `editor-layout.css` (D307), `FunctionUsages.test.tsx`, o CSS das propriedades da instância do componente e `e2e/visual/` (D311), com os testes deles
- Fazer (D313: os itens saíram da F253, para entrar já na release 12):
  - (D302, da F233) nos três diálogos que ganharam **Tentar de novo** no `503 storage_unavailable`, o botão continua na tela durante o reenvio, ocupado, e o foco não sai dele. Se der certo, o foco vai para onde o diálogo já o levava. Primeiro, o teste que mostra o foco de hoje;
  - (D302) um teste por tela prova que **Tentar de novo** não aparece num erro que não seja o 503;
  - (D302) o texto da lista nula ("Os itens só ficam guardados no nível de trace completo.") fica num lugar só, exportado por `records/index.ts` e usado por `debug/values.ts`;
  - (D307, da F221) a barra superior do editor, quando os itens não cabem numa linha, quebra em duas: o nome e o estado em cima, as ações embaixo, alinhadas à direita. Nenhum botão fica cortado. Teste visual a 900 px, com "baseado na v2" e o estado do salvamento à vista, e a 1180 px, com "1 problema" (D313);
  - (D311, da F221) um teste em `FunctionUsages.test.tsx` com o `409 workflow_busy`: a mensagem da API e **Tentar de novo**;
  - (D311, da F221) a 900 px, com as propriedades da instância do componente abertas, a página não rola na horizontal (hoje, 957 px em 900). A causa provável é o rótulo oculto dos campos de variável (`.fc-label`, `position: absolute`), sem um contêiner com `position: relative`. O teste mede a largura da página, e as 6 imagens de 900 px retiradas na F221 voltam;
- Aceite: um teste por item de código, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes. Os nomes das 6 imagens estão no achado 5 do relatório da F221. Uma imagem existente só muda se mostrava o botão cortado, e o relatório diz qual e por quê.

**F235 · Manutenção do épico 12: a página do editor não rola e o nome longo encolhe**
- dep: F234
- modelo: sonnet
- arquivos: `packages/react/src/editor/layout/EditorBar.tsx`, `packages/react/src/editor/layout/editor-layout.css`, `packages/react/src/editor/properties/properties.css`, `packages/react/src/editor/parameters/parameters.css`, `packages/react/src/editor/component-instance/properties/component-properties.css`, `e2e/visual/`
- Fazer (D317, da F234; os dois defeitos são antigos):
  - com o editor aberto, o documento nunca é mais alto nem mais largo que a janela, e a roda do mouse não leva a uma área em branco (hoje, 3267 px numa janela de 900). A correção é na raiz: cada painel do editor que rola por dentro passa a ser a caixa posicionada dos rótulos ocultos (`position: relative` no contêiner de rolagem), em vez de uma correção por campo. A regra da F234 na linha da variável sai, se a da raiz já a cobrir;
  - o teste mede `scrollHeight` e `scrollWidth` do documento contra a janela, a 900 e a 1440 px de largura e com 900 px de altura, com as propriedades do workflow (com vários parâmetros), de um bloco, de um grupo e da instância de componente abertas, com as Camadas e com o painel do Calcular;
  - um nome de workflow muito longo (130 caracteres) encolhe na barra superior com reticências, com o nome inteiro no tooltip e para o leitor de tela. "Rascunho", "baseado na vN", o estado do salvamento e os botões ficam à vista a 900, 1180 e 1440 px;
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes. Nenhuma imagem existente muda, ou o relatório diz qual e por quê.

**F236 · Correções do ensaio do épico 12 com o back de verdade**
- dep: F235
- modelo: sonnet
- revisão: sim (react)
- arquivos: `scripts/generate-api.mjs`, `packages/react/src/api/generated/schema.ts` (só pela geração), `packages/react/src/editor/draft/`, `packages/react/src/executions/simulation/queries.ts`, `packages/react/src/executions/trigger/queries.ts`, `packages/react/src/module/TestTraceView.tsx`, `packages/react/src/workflows/versions/queries.ts`, `packages/react/src/editor/parameters/`, `packages/react/src/editor/unit-run/`, `packages/react/src/editor/preview/PreviewPanel.tsx`, `packages/react/src/editor/properties/CalculationProperties.tsx`, `packages/react/src/editor/component-instance/properties/ComponentInputs.tsx`, `packages/react/src/editor/sources/filters/`, `packages/react/src/editor/states/`, `packages/react/src/executions/schedules/ScheduleDialog.tsx` (só a leitura dos campos opcionais; se o `pnpm typecheck` acusar outro arquivo com os tipos novos, a frente o acrescenta e lista no relatório), `e2e/support/versions-simulation-*.ts`, `e2e/epic-12/`, com os testes deles, `packages/react/src/executions/api/definition.ts`, `packages/react/src/executions/debug/queries.ts` e `packages/react/src/test-cases/reference-files/queries.ts` (D327)
- Fazer (D324; as provas estão em `.claude/orquestracao/frontend/relatorios/ensaio-epico-12-resultado.md`, com a numeração de lá):
  - (item 1, grave) abrir no editor uma função recém-criada, ou nascida de Componentizar, deixa a página em branco, porque o rascunho de função vem sem `parameters`. A definição é completada num lugar só, na leitura, por uma função que o `toWrittenDefinition` também usa: `parameters` vira `[]`, `root.batch_source` vira `null`, e os três campos de `settings` recebem os padrões. Vale para todas as entradas do relatório: o rascunho, as respostas que devolvem o rascunho, a definição de uma versão e a congelada de uma execução, com as dos componentes dentro dela. Completar na leitura não muda o `schema_version`, não marca o rascunho como alterado e não dispara salvamento: um teste abre uma função nova, espera mais que o salvamento automático e confere que nenhum `PUT` saiu;
  - (item 1, causa) o gerador de tipos deixa de marcar como obrigatório o campo opcional com valor padrão (`defaultNonNullable` desligado no `openapi-typescript`; confirme o nome da opção na versão instalada). Assim o `pnpm typecheck` acusa toda leitura sem proteção. A definição completada tem um tipo próprio, com esses campos obrigatórios, e é ele que as telas recebem. Nenhum `as` nem `!` novo para calar o erro;
  - (item 1) `RelativeDateFields.tsx:51` trata o `anchor` ausente como o nulo, sem opção vazia na lista;
  - (itens 1, 3, 4 e 5) a simulação do e2e responde como o back nestes pontos: a função sem `parameters` e sem `batch_source`; a função nova com o problema `function_without_output`; "Divisão por zero em Pontos." com os `values` da conta; o componente sem versão sem `pontos` e `elegivel` nos `symbols`, e o `line-analysis` sem `grp_pontuacao.fator` e sem saídas; `409 draft_has_problems` no `POST …/draft/test-runs` de um rascunho com problema. Depois só disso, e antes da correção do item 1, os testes simulados do épico 12 ficam vermelhos pelo mesmo erro do ensaio: anote a prova;
  - (item 2) a limpeza do fim dos testes aceita o `409 function_in_use`, e apaga o workflow que usa a função antes da função, quando o teste criou os dois;
  - (item 3) `failure-inside` espera o texto real da divisão por zero;
  - (item 4) `qualified-tests` publica a função e fixa a v1 no componente antes de pedir a sugestão. É a regra da Q1: sem versão, o componente não tem interface para ler. A tela não muda aqui;
  - (item 5) `new-function` acha a camada pelo nome, com ou sem o problema;
  - (item 6) `publish-and-calculate` digita os decimais com vírgula e usa a categoria `CIM`, com `fator` 0,05 e `pontos` 16,50;
  - (D327) a leitura da definição congelada de uma execução, a do Depurar e a do Simular na tela Testes também completam a definição, com as dos componentes dentro dela. A definição mostrada guarda o `schema_version` de origem. A que o Depurar manda para a análise vai na versão atual, pela mesma função do salvamento, porque o back recusa uma definição antiga com campos novos. Teste do Depurar com uma execução de versão antiga e com uma que usa componente;
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm build` e o e2e simulado do épico 12 verdes. O modo real é provado no portão (F223).

**F237 · Um erro numa tela não apaga a página inteira**
- dep: F235
- modelo: sonnet
- revisão: sim (react)
- arquivos: `packages/react/src/module/FluxoCalculo.tsx`, `packages/react/src/module/error-boundary/` (novo), `packages/react/src/module/shell/` e `packages/react/src/module/screens.tsx` (só para ligar o limite de erro), `packages/react/src/design-system/` (só o componente novo), `packages/react/README.md` (se ele falar de erros), `e2e/visual/` (só a imagem nova), com os testes deles, `packages/react/src/module/standalone/` (D325)
- Fazer (D324, do ensaio do épico 12): o pacote não tem nenhum limite de erro do React. Um erro ao desenhar uma tela desmonta tudo, e, no módulo incorporado, leva junto a página do sistema que o hospeda.
  - um limite de erro em volta da área de conteúdo do módulo: o menu lateral continua, e no lugar da tela aparece "Não foi possível mostrar esta tela." com "Tente de novo. Se o erro continuar, fale com o suporte." e o botão **Tentar de novo**, que desenha a tela outra vez. Mudar de tela pelo menu também sai do erro;
  - um segundo limite em volta do módulo inteiro, com a mesma mensagem, para um erro fora da área de conteúdo nunca chegar ao hospedeiro;
  - o erro vai para o `console.error` uma vez, sem dado de registro nem corpo de resposta na mensagem da tela;
  - acessível: a mensagem tem `role="alert"` e recebe o foco; visual no padrão do estado de erro que as telas já usam, nos dois temas;
  - o que já foi digitado e ainda não foi salvo no editor não é prometido na mensagem, e o salvamento pendente sai como sai hoje ao fechar o editor;
  - (D325) as telas avulsas exportadas para o hospedeiro (`<Home>`, `<Admin>`, `<Audit>`, `<Catalog>`, `<Workflows>`, `<Executions>`, `<States>` e `<Reviews>`) têm a mesma proteção. Como não há menu em volta, um limite por tela basta. Teste que percorre todas as telas exportadas, para uma nova sem proteção deixar o teste vermelho;
  - (D325) **Tentar de novo** descarta as respostas do servidor guardadas em memória para as telas que já fecharam, e então busca tudo de novo. A sessão, o tenant escolhido e as respostas em uso por outra tela aberta (o sino, por exemplo) ficam. Se o salvamento do editor ainda está saindo, a busca espera ele terminar, para não abrir a revisão anterior. Teste com uma resposta ruim seguida de uma boa: a tela volta;
  - (D327) em tela cheia (editor e Depurar), a mensagem de erro tem também o botão **Voltar**, que leva ao mesmo lugar do voltar da barra superior. Sem ele, um erro que se repete prende a pessoa no módulo incorporado, que não tem menu nem barra de endereço;
- Aceite: testes com uma tela que falha ao desenhar: o menu continua, **Tentar de novo** funciona depois que a causa some, mudar de tela sai do erro, e um componente do hospedeiro ao lado do módulo continua na página. Uma imagem nova no `pnpm e2e:visual`, nos dois temas. `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes.

**F223 · Portão do épico 12**
- tipo: portao
- dep: F210, F211, F212, F213, F214, F215, F216, F217, F218, F219, F220, F221, F222, F232, F233, F234, F235, F236, F237, B323
- modelo: sonnet
- Aceite: o mesmo da F201, com as telas do épico 12 provadas pelo `pnpm e2e:visual`. Antes de rodar, repete a geração da D310 com a `main` do back: se só textos mudarem (a B323 ainda muda uma descrição, D309), a frente commita a geração e segue; se um tipo mudar, avisa a global. (D324) O portão também repete o ensaio do épico 12 no modo real contra a `main` do back, pela nota `ensaio-epico-12-modo-real.md`, num banco e num bucket próprios e numa janela combinada com a global: os 11 testes passam, com `--trace on`. Com os traces, completa a tabela de diferenças entre a simulação e o back para as rotas que faltaram, e manda o que sobrar para a global. (D329) O portão tem a posse de `e2e/visual/` só para: trocar as 8 imagens do componente sem versão, que mudaram porque a F236 deixou a simulação igual ao back; e, em `editor-bar.spec.ts`, aceitar no console só o `409` de `POST …/draft/test-runs`, e só no caso "1 problema". O verificador confere as 8 imagens uma a uma contra a tela do ensaio real: só mudam os tipos das saídas e as linhas até a Saída.

### Épico 13 — Dependências e execução composta

A especificação está no plano do back (`../backend/docs/plano.md`, Contratos, "Dependências e execução composta (épico 13)", blocos C1 a C11 e o roteiro da campanha). **A** é o workflow de origem e **B** o que usa o resultado dele. As decisões E13-1 a E13-30, em forma curta:

*Como B aponta para A*
- **E13-1, declarada uma vez, usada por apelido:** `dependencies[]` na definição (esquema 8); a fonte do lote e os blocos Fonte usam o resultado por `dependency`, no lugar do `dataset_id`.
- **E13-2, versão fixada (negócio):** B guarda o número da versão de A, `published` ou `superseded`. Publicar a v2 de A não muda B.
- **E13-3, colunas:** as saídas de A e as variáveis da chave do registro de A, com id UUID5 que não muda de uma versão para outra.
- **E13-4, a junção é a de hoje:** ligação, filtro, ordem, `no_match`, `no_items` e `row_limit`, com a semântica do `apply_query` do catálogo.
- **E13-5, parâmetros:** um `@parametro` de B ou um valor fixo; o obrigatório sem mapeamento é problema; o opcional usa o padrão de A, resolvido com o `now` de B; os valores permitidos de A são conferidos no disparo.

*Grafo e limites*
- **E13-6, ciclo:** "contém" e "depende" juntos, pelo id do workflow, sobre as versões fixadas.
- **E13-7, índice:** a relação `depends_on` em `workflow_references`, com `node_id` = `dep:<apelido>`.
- **E13-8, limites:** 10 dependências diretas, 5 níveis e 30 origens. As 30 são contadas por soma e sem expandir os caminhos, como os 100 componentes da D282.
- **E13-9, função não depende:** workflow função não declara dependência, e um grupo que usa uma não é componentizado.

*Disparo e reuso*
- **E13-10, mesmo escopo (negócio):** mesmo workflow, mesma versão e mesmos parâmetros, com o resultado na validade. Com data relativa ancorada em `now`, só no mesmo dia do negócio.
- **E13-11, o que serve (negócio):** lote terminado (com ou sem erros), reprocessamento confirmado, reprocessar falhas e a filha `dependency`. A simulação de uma versão só serve a outra simulação, ao Calcular e à Prévia.
- **E13-12, a filha entrega quando isso é o normal (negócio):** versão publicada e escopo ainda sem entrega → lote normal, com o CSV de A; senão, modo `dependency`, que só calcula.
- **E13-13, A com Estado (negócio):** não roda no modo `dependency` num lote real; o disparo é recusado com `409 dependency_needs_execution`.
- **E13-14, plano inteiro no disparo:** numa transação, com as travas de escopo em ordem fixa; reaproveita, se junta a uma igual em andamento ou cria a filha.

*Pai, filhas e falhas*
- **E13-15, `awaiting_dependencies`:** o pai espera fora do worker e é acordado quando a origem termina.
- **E13-16, A falha (negócio):** o pai fica `aborted` com `dependency_failed`, sem ler fonte, sem registros e sem entrega.
- **E13-17, cancelar:** cancela as filhas que ele disparou e que mais ninguém espera.
- **E13-18, registro `blocked` (negócio):** quando a fonte alcançaria um registro de A com erro; compara só pelas colunas da chave de A. `ignored`, `filtered` e dispensado contam como ausentes.
- **E13-19, limite de erro (negócio):** `blocked` soma com `error`.
- **E13-20, destravar (negócio):** primeiro se resolve A; depois **Reprocessar falhas** em B relê `error` e `blocked`.

*Área intermediária*
- **E13-21, o que é guardado:** Parquet por chunk, só quando alguém depende de A ou a execução é uma filha.
- **E13-22, prazo:** criptografado com a chave do tenant, 7 dias, com limpeza; um resultado em uso não é apagado.
- **E13-23, expirado:** antes do disparo, A roda de novo; arquivo que sumiu no meio aborta com `dependency_result_unavailable`.

*Simulação, Calcular, Prévia e agendamento*
- **E13-24, simulação (negócio):** a árvore inteira não entrega.
- **E13-25, Calcular e Prévia:** nunca disparam A; sem resultado, `409 dependency_result_missing`.
- **E13-26, agendamento:** igual ao disparo, sem usuário; uma recusa vira "Não disparou".

*Acesso e avisos*
- **E13-27, permissões:** as de hoje.
- **E13-28, auditoria:** sem evento novo; cada execução guarda a origem usada e como.
- **E13-29, tenants:** RLS forçado nas tabelas novas; id de outro tenant é "não existe".
- **E13-30, um alerta só:** a filha que falha com o pai esperando não toca o sino; a que espera decisão toca.

Decisões só do front, aceitas junto com as do back:

- **E13-40, onde fica cada coisa:**
  - `editor/dependencies/` (novo): a seção **Dependências** das propriedades do workflow, com as consultas dela (`queries.ts`), e as subpastas:
    - `parameters/`: como cada parâmetro de A é preenchido;
    - `origin/`: a escolha entre **Dataset** e **Resultado de workflow**, usada pela fonte do lote e pelos blocos Fonte;
    - `version-notice/`: o aviso de versão nova;
    - `missing-result/`: a falta de resultado no Calcular e na Prévia.
  - `executions/plan/` (novo): o plano das origens nos diálogos **Executar lote** e **Simular**.
  - `executions/dependency-tree/` (novo): a seção **Dependências** do painel da execução.
  - O resto entra nas pastas que já existem. O `editor` usa o `executions` e o `workflows` só pelo `index.ts` deles, como o aviso de versão nova do componente já faz. O `executions` não importa o `editor`. Motivo: ADR 0003.
- **E13-41, o painel Dependências:** é uma seção das propriedades do workflow, depois de "Parâmetros". Cada item mostra o apelido, o nome do workflow, a versão e os parâmetros. Sem nenhuma, o texto é "Nenhuma dependência. Adicione uma para usar o resultado de outro workflow." Na função, a seção não aparece (E13-9).
- **E13-42, Adicionar dependência:** um diálogo com a busca de workflows de lote com versão publicada (`GET /v1/workflows?kind=batch`). O próprio workflow aparece desabilitado, com o motivo "Um workflow não pode depender dele mesmo." A escolha usa a versão publicada. O apelido sugerido é a primeira palavra do nome, sem acento, em minúsculas e única; a pessoa pode trocar.
- **E13-43, parâmetros:** ao adicionar, cada parâmetro de A com um parâmetro de B de mesmo nome e de tipo compatível (C3) já vem ligado. O resto fica vazio, e o problema da API aponta o que falta.
- **E13-44, a origem de uma fonte:** um controle segmentado "Dataset" e "Resultado de workflow". Trocar com ligações, filtros, ordem ou saídas preenchidos pede a confirmação de hoje da troca de dataset. As colunas vêm em dois grupos, "Chave do registro" e "Saídas".
- **E13-45, versão nova:** o mesmo desenho do componente (E12-28): badge, faixa e **Atualizar para a v2**. Sem **Simular com a v2**: simule depois de atualizar o rascunho.
- **E13-46, o plano antes de disparar:** o diálogo mostra uma linha por origem. Se o plano falhar ou demorar, o disparo continua possível, porque o servidor resolve tudo de novo. Só um item `blocked` desabilita o botão.
- **E13-47, falta de resultado:** a tela mostra a mensagem da API e, para quem tem `simulations.run`, o botão **Simular**, que abre o diálogo da versão de A já com os parâmetros. Nada dispara sozinho.
- **E13-48, "Bloqueado":** a palavra "bloqueado" com o ponto `decision` (estilos §7.5). Conta no limite de erro, então entra na seleção de registros, no **Ignorar com justificativa** e no **Reprocessar falhas**, junto com o erro.
- **E13-49, o modo `dependency`:** na lista de execuções e no painel, o texto é "Cálculo para outro workflow". Terminada, a execução mostra "Sem entrega". Não tem **Baixar CSV**, **Reprocessar** nem **Reprocessar falhas**.
- **E13-50, mensagens:** os textos dos erros e dos problemas vêm da API, sem cópia no front. Os textos daqui são só os da própria tela.

**F240 · Tipos da API do épico 13**
- tipo: contrato
- dep: B340, F223
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/support/contract-schema.ts` e o spec dele. Pela D47, só para o ajuste mínimo de tipo do contrato novo, também os componentes e testes que o `pnpm typecheck` apontar: os mapas exaustivos de estado, modo e motivo da execução, de status do registro, de códigos de problema e de tipo de segmento, com rótulo provisório; e o `dataset_id` que pode ser nulo.
- Fazer:
  - gerar os tipos do contrato da B340 (`pnpm generate:api`);
  - recopiar os exemplos do contrato para o contrato simulado do e2e, com o `schema_version` 8, os `dependencies` e os exemplos novos;
  - um `dataset_id` nulo cai no ramo "sem dataset" de hoje até a F243 e a F244. Não mascarar nada com `?? []`;
  - (D47) fora das pastas de tipos, o ajuste é só de tipo, sem comportamento novo. O relatório lista os arquivos tocados e os rótulos provisórios.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; o `pnpm e2e` dos épicos 4 a 12 verde no simulado.

**F241 · Editor: painel Dependências e Adicionar dependência**
- dep: F240
- modelo: sonnet
- arquivos: `packages/react/src/editor/dependencies/` (novo: `DependenciesSection.tsx`, `DependencyItem.tsx`, `AddDependencyDialog.tsx`, `queries.ts`, `messages.ts`, `index.ts` e os testes; sem as subpastas das outras tarefas), `packages/react/src/editor/properties/workflow/WorkflowProperties.tsx` e o teste dele (só a seção), `packages/react/src/editor/problems/problemGroups.ts` e o teste dele (só os códigos novos e para onde cada um leva), `packages/react/src/editor/draft/` (só expor os `workflow_dependencies` da análise, D335; o `dependencies`, com as leituras dos nós, não muda), `packages/react/src/editor/definition/` (só o apelido e a dependência na definição), `packages/react/src/editor/index.ts` (só exportar, se precisar), e os ajudantes de teste do editor que montam a definição ou a análise (só os campos novos), `packages/react/src/api/definition.ts` e o teste dele, e os testes antigos que conferem a versão 7 gravada, no pacote e no `e2e/` (só o número da versão e o `dependencies`, D343), as 12 capturas `editor-canvas-*` e `epic6-parameters-*` de `e2e/visual/` (só atualizar pela seção Dependências, D356)
- Fazer (E13-41, E13-42, E13-50; C1 a C3):
  - a lista, o diálogo **Adicionar dependência**, a troca de versão (só `published` e `superseded`), o apelido editável e **Remover dependência**;
  - renomear o apelido troca também o `dependency` de toda fonte que o usa, dentro de grupos inclusive, numa edição só, com um desfazer só. Apelido inválido ou repetido não é gravado e mostra o motivo no campo: "Use de 1 a 59 caracteres: letras minúsculas sem acento, números e _, começando por letra." (o texto da API, D340) ou "Este apelido já foi usado.";
  - remover uma dependência em uso pede confirmação, com os nomes dos blocos que a usam. As fontes ficam com o apelido, e a análise acusa `unknown_dependency`;
  - com 10 dependências, o botão fica desabilitado com "O máximo é 10 dependências.";
  - `useResultInterface(workflowId, version)` e `useOriginWorkflows(search)`, com os erros e o **Tentar de novo**;
  - cada item mostra os problemas com `path` em `dependencies[n]`. No painel de problemas, o clique leva ao item. `dependency_cycle`, `dependency_depth_exceeded` e `dependency_total_exceeded` aparecem no item e uma vez só na lista;
  - sem `workflows.edit`, tudo fica só para leitura, com o motivo de hoje.
  - (D340) o problema `dependency_links_missing` (fonte Linear sobre um resultado, sem ligação) entra no `problemGroups.ts`, e o clique leva ao bloco, nas ligações.
  - (D343) o editor passa a gravar a versão 8: `DEFINITION_SCHEMA_VERSION` vira 8, e o `completeDefinition` preenche `dependencies: []` quando a definição lida não o traz, no mesmo lugar em que completa `parameters`. O que já veio continua o mesmo objeto, o `schema_version` lido não muda na leitura, e abrir um rascunho antigo não o marca como alterado nem salva sozinho. O `dependency` ausente na fonte do lote e nos blocos Fonte não é preenchido: quem lê trata ausente e nulo do mesmo jeito.
  - (D356) as 12 capturas `editor-canvas-*` e `epic6-parameters-*` (temas claro e escuro, 1440, 1180 e 900) são atualizadas só pela seção nova Dependências; o verificador abre as diferenças e confere que nada mais mudou. As outras imagens de `e2e/visual/` continuam da F255;
- Aceite: testes:
  - de adicionar a "— origem" (a busca, o item com o badge da versão, a definição salva com `alias` "campanha", `version` 1 e os parâmetros vazios nesta tarefa);
  - do próprio workflow desabilitado com o motivo, e dos quatro estados da lista (carregando, erro, vazia e cheia);
  - de renomear o apelido com uma fonte do lote e uma fonte dentro de um grupo usando, e um desfazer só;
  - de remover em uso e de remover sem uso;
  - de um problema de cada tipo de `path`, com o texto da API, e do clique no painel de problemas;
  - da função sem a seção;
  - da navegação por teclado no diálogo, com o foco de volta no botão;
  - e os testes das propriedades do workflow seguem verdes.
  - (D343) um rascunho da versão 7 aberto e não mexido não pede gravação; a primeira edição grava a 8, com `dependencies: []` e o resto igual; um rascunho da 8 com uma dependência lido e gravado fica igual; a definição de uma função nova e a vinda do Componentizar também saem na 8.


**F242 · Editor: os parâmetros da origem**
- dep: F241
- modelo: sonnet
- arquivos: `packages/react/src/editor/dependencies/parameters/` (novo), `packages/react/src/editor/dependencies/DependencyItem.tsx` e `packages/react/src/editor/dependencies/AddDependencyDialog.tsx`, com os testes deles (só o lugar da seção no item e a ligação automática ao adicionar), `editor/dependencies/DependenciesSection.test.tsx` (só o mock, D372)
- Fazer (E13-43; C1 a C3):
  - uma linha por parâmetro da interface de A, com o nome, o tipo e "obrigatório" ou "opcional"; o opcional vazio mostra "Usa o padrão de {workflow}.";
  - cada linha aceita um `@parametro` de B ou um valor digitado do tipo. Para data, também `@periodo.inicio` e `@periodo.fim`. A lista mostra só os compatíveis pela regra da C3, numa função pura testada à parte;
  - a ligação automática pelo mesmo nome, só ao adicionar e ao trocar de versão (nesta, só para o parâmetro que ainda não tem valor);
  - um parâmetro gravado que a versão não tem continua na lista, com o problema da API e o botão **Remover**;
  - usa o campo de valor que os filtros já têm (`editor/sources/filters/`, pelo que ele exporta), sem mudar essa pasta. Se faltar uma exportação, a tarefa cria o campo em `parameters/`.
  - (D371) (1) `scale` e `list` do parâmetro da origem vêm do `ResultParameter` (a B366 acrescenta ao contrato). A F242 faz o resto da tela já e liga a conferência de escala e lista quando a B366 estiver na main do back (gere a cópia do contrato antes); (2) parâmetro da origem do tipo lista ou período só aceita `＠parametro` de B (lista do mesmo tipo; período para período); texto, número e data aceitam também `@periodo.inicio`, `@periodo.fim` e literal; (3) um `＠parametro` opcional e sem padrão de B fica fora da lista e da ligação automática para um parâmetro obrigatório da origem, porque pode chegar vazio;
  - (D372) a conferência de escala e de lista sai da F242 e vai para a F258, que espera a B366. A F242 é verificada e integrada sem ela; o aceite de casas decimais e de lista passa para a F258;
- Aceite: testes:
  - adicionar a "— origem" num workflow com `@periodo` já liga `periodo` ← `@periodo`; com um `@periodo` de texto, não liga;
  - inteiro em decimal aparece; decimal de 3 casas em decimal de 2 não aparece;
  - limpar o `periodo` mostra "Preencha o parâmetro periodo de Campanha de referência — origem. Ele é obrigatório.", o texto da API;
  - digitar um valor de cada tipo e o envio na forma da C1;
  - trocar de versão mantém o que estava preenchido;
  - o teclado na lista de sugestões.

**F243 · Editor: o resultado de workflow nos blocos Fonte**
- dep: F241
- modelo: sonnet
- arquivos: `packages/react/src/editor/dependencies/origin/` (novo), `packages/react/src/editor/sources/source-block/`, `packages/react/src/editor/sources/filters/` (só aceitar as colunas do resultado e os dois grupos), `packages/react/src/editor/canvas/NewSourceDialog.tsx` e `packages/react/src/editor/canvas/blocks.ts`, com os testes deles (só criar a fonte com `dependency`), as 12 capturas `epic5-source-block-*` e `epic8-multiple-properties-*` de `e2e/visual/` (só o controle Origem e o que fica abaixo dele), `design-system/form/Select.tsx` e `select.css` (só a opção `group`), `editor/canvas/WorkflowCanvas.tsx` (só devolver a origem do diálogo) e `editor/sources/index.ts` (só exportar `freeOutputs` e `NO_PAIR_RESULT_MESSAGE`) (D365)
- Fazer (E13-44; C1, C2, C8):
  - o controle de origem, que recebe a fonte e devolve `{dataset_id}` ou `{dependency}`, nunca os dois. Em "Resultado de workflow", a lista traz os apelidos declarados, com o nome e a versão. Sem nenhum, o texto é "Nenhuma dependência declarada." com **Adicionar dependência**, que abre o diálogo da F241 e já escolhe a nova;
  - um hook único, `useSourceColumns(source)`, com as colunas do dataset ou da interface do resultado na mesma forma, para ligação, filtro, ordem e saída. As colunas do resultado vêm nos grupos "Chave do registro" e "Saídas", nessa ordem. Uma chave e uma saída de mesmo nome aparecem nos dois grupos;
  - vale nos três modos. Trocar de origem usa o `DatasetChangeDialog` de hoje, com o texto "As ligações, os filtros, a ordem e as saídas desta fonte serão apagados.";
  - trocar a versão da dependência não apaga nada, porque os ids das colunas não mudam. Uma coluna que sumiu mostra o nome gravado, se houver, ou "coluna removida", com o problema `unknown_result_column`;
  - os textos de ajuda que dizem "linha do dataset" dizem "linha do resultado" quando a origem é um resultado.
  - (D350, da F241) no bloco Fonte Linear sobre um resultado, a seção Ligações aparece, e o clique no problema `dependency_links_missing` leva até ela. Hoje a F241 só seleciona o bloco, porque a seção ainda não existe nesse caso;
  - (D365) trocar de origem no Filtro e no Múltiplo segue a D49 do bloco novo: o diálogo pede a primeira ligação com a origem nova (só pares do mesmo tipo, reaproveitando o `NewSourceLinkFields`) e, no Múltiplo, a ordenação; a saída recomeça com os padrões. Sem par possível, a troca não acontece e o diálogo diz por quê. No Linear, a troca apaga como o brief diz. O contrato não muda;
  - (D365) trocar de um apelido para outro do mesmo workflow não apaga ligações, filtros, ordem nem saídas, como a troca de versão: os ids das colunas são os mesmos. Uma coluna que não existir no resultado do outro apelido é acusada pela análise (`unknown_result_column`);
  - (D365) os textos novos ficam como estão: "Origem", "Dependência", "Trocar origem", "Carregando as colunas do resultado", "Não foi possível carregar as colunas do resultado. …", "As colunas do resultado ainda não foram carregadas.", "Nenhuma variável do registro combina com as colunas deste resultado.", "{apelido} · N colunas" e "sem versão". Confira contra o `docs/estilos.md` (reticências e pontuação dos textos de carregamento) e ajuste só a forma;
  - (D365) as 12 capturas são atualizadas só pelo controle Origem; o verificador abre ao menos 3 diferenças e confere que nada mais mudou;
- Aceite: testes:
  - montar o bloco `itens` do roteiro (Múltiplo, `nota_id` → `nota_id`, ordem `item_seq`, saída `pontos`), com a definição salva igual à da C1, e `dataset_id` nulo;
  - o mesmo pelo **Incluir bloco Fonte**, nos três modos;
  - trocar de Dataset para Resultado com e sem preenchimento, cancelar e desfazer;
  - dois apelidos para a mesma origem;
  - a interface que falha ao carregar, com **Tentar de novo**, sem perder o que está gravado;
  - e os testes das fontes com dataset seguem verdes.

**F244 · Editor: o resultado de workflow na fonte do lote**
- dep: F243
- modelo: sonnet
- arquivos: `packages/react/src/editor/sources/batch-source/`, `packages/react/src/editor/properties/workflow/WorkflowProperties.tsx` e o teste dele e `packages/react/src/editor/Editor.tsx` (só criar a fonte do lote sobre um resultado sem escolher dataset antes e os textos dos filtros que ainda dizem "dataset", D383), as 40 capturas do `e2e:visual` que o controle Origem muda (D383), `packages/react/src/editor/sources/filters/FilterList.tsx` e o teste dele (só o motivo do botão sobre um resultado, D392); em `WorkflowProperties.tsx`, também `BATCH_SOURCE_NOTE` e `CHOOSE_DATASET_NOTE` (D392)
- Fazer (E13-44; C1, C8): a mesma escolha na fonte do lote, pelo controle e pelo hook da F243. Escolher um resultado sugere como chave do lote as colunas "Chave do registro", na ordem delas. A barra da fonte do lote mostra "Resultado de {workflow} · v1". Os filtros que a fonte do lote já tem, a ordem e a chave trabalham com as colunas do resultado (D383: a fonte do lote não tem `last_days`, pelo contrato; o "data relativa" daqui era erro do plano).
  (D383) as 40 capturas são regravadas num commit só delas; o verificador abre cada diferença e confere que só mudou o controle Origem e o que desceu abaixo dele.
  (D392) os textos que dizem "dataset" sobre um resultado passam a falar do resultado; a captura `epic12-insert-component-dark-900.png` aceita o ícone de "Rótulo" roxo (`--fc-cat-decision`), que já era o certo na main.
- Aceite: testes: a fonte do lote pela dependência `campanha`, com a chave (`nota_id`, `item_seq`) sugerida e a definição salva; trocar de origem com confirmação; a barra com o nome e a versão; o problema `unknown_dependency` no campo; a fonte do lote com dataset igual a antes.

**F245 · Editor: versão nova da dependência, canvas e Camadas**
- dep: F242, F244
- modelo: sonnet
- arquivos: `packages/react/src/editor/dependencies/version-notice/` (novo), `packages/react/src/editor/dependencies/DependencyItem.tsx` e o teste dele (só a faixa e o badge), `packages/react/src/editor/canvas/graph.ts` e `packages/react/src/editor/canvas/nodes.tsx`, `packages/react/src/editor/canvas/graph.test.ts` e `nodes.test.tsx` (criar se faltar; só a origem no bloco Fonte), `packages/react/src/editor/sources/batch-source/BatchSourceBar.tsx` e o teste dele (só o ponto) e `packages/react/src/editor/layers/` (só a origem e o ponto), `packages/react/src/editor/canvas/WorkflowCanvas.tsx` e `packages/react/src/editor/canvas/messages.ts` (só o nome acessível do bloco Fonte, D404), `packages/react/src/editor/component-instance/version-notice/` (só extrair o badge e o ponto para `marks.tsx`, sem mudar o desenho, D404)
- Fazer (E13-45; C3):
  - o badge "v2 disponível" e a faixa no item da dependência, com a data, o autor e a mensagem da versão, pela lista de versões. Vem do `newer_available` e do `latest_version` da análise, sem buscar versões fora da faixa;
  - **Atualizar para a v2** é uma edição normal do rascunho, com o desfazer. O aviso some na hora, comparando com a versão gravada;
  - no canvas e nas Camadas, uma fonte que usa um resultado mostra "{apelido} · v1" depois do nome do bloco, e o ponto azul quando há versão nova, com o nome acessível "v2 disponível". (D332) Hoje o bloco Fonte e as Camadas mostram só o nome e o tipo do bloco, sem o dataset: uma fonte com dataset continua assim. Na barra da fonte do lote o nome já vem da F244, e aqui entra só o ponto. O ponto é o `NewerVersionDot` dos componentes, reaproveitado;
  - (D404) a origem "{apelido} · v1" depois do nome vale para os blocos Fonte do canvas e das Camadas. A linha "Fonte do lote" das Camadas ganha só o ponto, como a barra, sem repetir a origem;
- Aceite: testes: a faixa com `newer_available` verdadeiro e a ausência com falso; **Atualizar para a v2** com o salvamento e o desfazer; o canvas e as Camadas sem nenhum pedido da lista de versões; a fonte com dataset igual a antes; o leitor de tela lê a origem no nome do bloco.

**F246 · Calcular e Prévia: falta de resultado e registro bloqueado**
- dep: F241, F247
- modelo: sonnet
- arquivos: `packages/react/src/editor/dependencies/missing-result/` (novo), `packages/react/src/editor/unit-run/`, `packages/react/src/editor/preview/`, `packages/react/src/editor/canvas/run-values/messages.ts` (só a palavra "bloqueado")
- Fazer (E13-47, E13-48; C4, C5):
  - o `409 dependency_result_missing` no **Calcular** (do rascunho e da versão) e na **Prévia** mostra a mensagem da API, o nome da origem, a versão e os parâmetros;
  - o botão **Simular** abre o `SimulationDialog` na versão da origem, com `initialParameters` do corpo do erro. Sem `simulations.run`, o botão não aparece, e o texto completa "Peça a alguém com permissão para simular." Depois de simular, a pessoa vai ao painel da execução pelo provedor de hoje (`useComponentSimulation`); sem ele, o diálogo fecha e a tela mostra "Simulação criada. Calcule de novo quando ela terminar.";
  - o registro bloqueado: "bloqueado", a mensagem da API, sem saídas, com o texto "Sem saídas: um registro da origem falhou.". **Salvar como teste** fica desabilitado com o motivo de hoje para um registro com erro;
  - a Prévia conta os bloqueados e mostra a palavra na linha.
  - (D375) a Prévia conta os registros por status nos exemplos que recebe (o grupo raiz), do mesmo jeito que já conta os outros status, e mostra "N bloqueados" ao lado dos outros totais; com 20 registros contados, são todos. O contrato não muda. O teste do Calcular com `code: dependency_blocked` vai para a F258, porque o código só entra no contrato com a B366; até lá, o registro bloqueado mostra a mensagem do `error` que vier;
- Aceite: testes: o `409` nas três telas, com e sem permissão; o diálogo aberto com o período preenchido e a versão certa; o foco de volta ao botão ao cancelar; a nota 1 com 94.28 e a nota 5 bloqueada, com os exemplos do contrato; a Prévia com 18 certas e 2 bloqueadas; os outros erros do Calcular e da Prévia iguais a antes.

**F247 · Executar lote e Simular: o plano das origens**
- dep: F240
- modelo: sonnet
- arquivos: `packages/react/src/executions/plan/` (novo), `packages/react/src/executions/trigger/`, `packages/react/src/executions/simulation/`, `packages/react/src/executions/reprocessing/messages.ts` e `ReprocessDialog.test.tsx` (só os erros novos das origens, que já caem no texto da API: o teste prova isso), `packages/react/src/executions/index.ts` (só exportar, se mudar), `e2e/epic-6/support/simulation.ts` e `e2e/epic-7/support/simulation.ts` (só a rota do plano), `packages/react/src/test-cases/reference-files/SimulateDialog.tsx` e o teste dele (só o plano) (D351)
- Fazer (E13-46; C4):
  - `useExecutionPlan(workflowId, {mode, parameters, version})`: pede o plano quando os parâmetros estão válidos, 400 ms depois da última mudança, e descarta a resposta antiga. Na simulação com arquivo, usa o mesmo plano;
  - a seção "Origens" no diálogo, só quando `items` não é vazio. Cada linha tem o nome, a versão e o texto da ação:
    - `reuse`: "Reaproveita o resultado de {data e hora}." e, com falhas, "{n} registros com erro na origem.";
    - `join`: "Já está rodando. O resultado dela será usado.";
    - `run_and_deliver`: "Vai rodar e entregar o CSV dela.";
    - `run_only`: "Vai rodar sem entregar.";
    - `blocked`: a mensagem da API, como erro;
  - com algum `blocked`, o botão fica desabilitado com essa mensagem. Enquanto o plano carrega, ou se ele falhar, o botão continua ativo; a falha mostra "Não foi possível ver as origens. O disparo continua possível." com **Tentar de novo**;
  - os erros novos que vierem do próprio disparo, da simulação e do reprocessamento mostram o texto da API;
  - o `SimulationDialog` ganha `initialParameters`, usado só ao abrir.
  - (D351) as APIs simuladas do e2e dos épicos 6 e 7 respondem `POST /v1/workflows/{id}/execution-plan` com `{ "items": [] }` quando o workflow não tem dependência. O `versions-simulation*.ts` é da F255, que acrescenta a mesma rota. A F247 só vai à verificação depois que a F255 estiver na `main`;
  - (D351) o Simular por arquivo de referência (`SimulateDialog.tsx`) mostra o mesmo plano, com `mode: "simulation"`. Sem dependência, nada muda na tela;
- Aceite: testes: cada ação com o exemplo do contrato; a troca de período refaz o plano e ignora a resposta velha; `blocked` desabilita com o motivo; plano com falha não impede o disparo; um workflow sem dependência não mostra a seção; a nota de período já entregue e o **Executar mesmo assim** continuam iguais; o corpo do disparo não muda; `initialParameters` preenche o formulário; a seção é anunciada ao leitor de tela quando muda.

**F248 · Painel da execução: dependências, espera, falha e cancelamento**
- dep: F240
- modelo: sonnet
- arquivos: `packages/react/src/executions/dependency-tree/` (novo), `packages/react/src/executions/detail/` (só a seção, o modo novo, a espera e a falha), `packages/react/src/executions/list/` (só o modo e o estado), `packages/react/src/executions/api/status.ts` e `packages/react/src/executions/api/execution.ts`, com os testes deles (só os valores novos), `packages/react/src/module/standalone/StandaloneScreens.test.tsx` (só a fixture `EXECUTION` com `dependencies` e `parent_execution`, D363), `packages/react/src/executions/detail/StateSection.tsx` e o teste dele (só a `dependency` com aplicação de Estado como simulada, D364)
- Fazer (E13-15 a E13-17, E13-49; C5):
  - "Aguardando dependências", âmbar e sem pulso, no painel, na lista e no filtro de estado. O filtro de modo ganha "Cálculos para outro workflow";
  - a seção **Dependências**, só quando a execução tem origens ou faz parte de uma árvore:
    - uma linha por origem: o apelido, o nome, a versão, o estado e "Disparada por esta execução", "Resultado reaproveitado" ou "Já estava rodando", com o link para a execução dela;
    - com `unmatched_failed_records` acima de 0: "{n} registros com erro em {workflow} não puderam ser ligados a nenhum registro daqui.", como aviso;
    - numa filha, a linha "Disparada por {workflow}", com o link;
    - com mais de um nível, a árvore (`GET …/tree`), como lista aninhada com a execução atual marcada;
  - enquanto a execução espera, a seção se atualiza no mesmo intervalo do painel;
  - `dependency_failed` mostra a mensagem da API e o nome da origem que falhou, com o link; `dependency_result_unavailable`, só a mensagem;
  - o diálogo de cancelar, com alguma origem `triggered` que ainda não terminou, acrescenta "As execuções que esta disparou, e que ninguém mais espera, também serão canceladas.";
  - no modo `dependency`, "Sem entrega", sem **Baixar CSV**, **Reprocessar** nem **Reprocessar falhas**. **Ignorar com justificativa** continua.
  - (D363) os botões **Cancelar execução** e **Prosseguir** numa execução `dependency` pedem `executions.trigger`, como está; o texto "Só quem executa lotes pode decidir." fica;
  - (D363) na árvore, um nó concluído cujo modo não se conhece fica sem o estado de entrega, para nunca mostrar algo falso. A F253 passa a mostrar sempre, quando a B357 trouxer `mode` no nó;
  - (D364) toda execução `dependency` com `state_application` é tratada como simulada, como a `simulation`: aviso de que o estado real não muda, sem o selo "provisório" eterno. A regra vem da E13-13: num lote real, uma origem com Estado é recusada com `409 dependency_needs_execution`, então só uma simulação cria essa filha. Um comentário no código cita a E13-13;
- Aceite: testes: cada valor de `how`; a árvore de 3 níveis pedida pela folha; uma execução sem dependência sem a seção e sem pedido da árvore; a espera que passa para "Calculando" sem recarregar a página; a falha com o link da origem certa; o cancelamento com e sem filha viva; o modo `dependency` sem os três botões; os filtros da lista no endereço; a árvore lida como lista pelo leitor de tela; e os testes do painel e da lista seguem verdes.

**F249 · Registro bloqueado: totais, lista, gaveta, ignorar e reprocessar falhas**
- dep: F248
- modelo: sonnet
- arquivos: `packages/react/src/executions/records/`, `packages/react/src/executions/dismissals/`, `packages/react/src/executions/failure-retry/`, `packages/react/src/executions/debug/` (só o registro bloqueado), `packages/react/src/executions/api/records.ts` e `records.test.ts` (novo), `packages/react/src/executions/detail/ExecutionPanel.tsx` e o teste dele (só os totais, os grupos de erro e quando o **Reprocessar falhas** aparece)
- Fazer (E13-18 a E13-20, E13-48; C5):
  - o total "Bloqueados", só quando há algum, e o filtro "bloqueado", com `?status=blocked`;
  - a gaveta do bloqueado: a mensagem da API e "Falhou em {workflow}: nota_id 5 · item_seq 3", com o link para o registro naquela execução. Com `blocked_records` acima de 1, "e mais {n}". Sem o botão **Depurar**, com o motivo "O registro parou antes do cálculo.";
  - os bloqueados entram na seleção, no **Ignorar com justificativa** (por chave e por grupo) e no **Reprocessar falhas**, com a contagem dos dois: "2 registros: 1 com erro e 1 bloqueado";
  - o diálogo **Reprocessar falhas**, quando há bloqueado, diz "Os bloqueados só passam se o erro já foi resolvido na origem." com o link para a execução dela;
  - o grupo de erro `dependency_blocked` com o nome do bloco e o texto da API.
  - (D377) o grupo de erro `dependency_blocked` mostra o nome do bloco e o código, como os outros grupos (o `ErrorGroup` não traz mensagem, e o contrato não muda). Na gaveta, a mensagem da API vem do `trace` quando ele existe (`standard` e `full`); no `minimal`, a gaveta segue o registro com erro de hoje e mostra a linha "Falhou em {workflow}: …", que é texto da própria tela, montado do `blocked_by`. O front não escreve o texto do erro (E13-50);
- Aceite: testes: a execução com 18 e 2 do contrato; o filtro; a gaveta da nota 5, com o link que abre a execução de A no registro certo; **Reprocessar falhas** disponível só com bloqueados; ignorar 1 erro e 1 bloqueado juntos; o grupo; a mesma tela sem bloqueado igual a antes.

**F250 · Usado em do lote, link na descrição e dataset em uso**
- dep: F240
- modelo: sonnet
- arquivos: `packages/react/src/workflows/overview/` (só o **Usado em** do lote), `packages/react/src/workflows/tenant-functions/`, `packages/react/src/workflows/description/`, `packages/react/src/workflows/versions/` (só passar a navegação ao diff), `packages/react/src/workflows/Workflows.tsx` e `packages/react/src/workflows/index.ts` (só passar e exportar a navegação), `packages/react/src/catalog/datasets/DeleteDatasetDialog.tsx`, `packages/react/src/catalog/datasets/messages.ts` e `packages/react/src/catalog/datasets/queries.ts`, com os testes deles (só o `409`), as 6 simulações do e2e que ganham a rota `/usages` vazia (só essa rota, D385)
- Fazer (C9, C10):
  - a Visão geral do workflow de lote mostra **Usado em**, pelo mesmo componente da função, só quando há algum uso. A coluna do bloco diz "Componente {nome}" ou "Dependência {apelido}";
  - o segmento `link` vira um link para a Visão geral do workflow, na descrição e no diff. Sem `onOpenWorkflow`, é texto. O Markdown baixado vem da API e não muda;
  - o `409 dataset_in_use` no **Remover dataset**: a mensagem da API e a lista dos usos, com "rascunho", "versão" ou "valor inicial de estado" em cada um. Sem a linha "e mais {n}" (D385: o contrato manda no máximo 20 usos e não traz o total; o total já vem na mensagem da API, "é usado por N workflows"). O botão fica desabilitado com "O dataset está em uso".
- Aceite: testes: o **Usado em** da "— origem" com o fechamento e o badge da versão antiga; o lote sem uso sem a seção; a função igual a antes; o link por clique e por teclado, e como texto sem a navegação; o diff da dependência; a recusa com 1 e com 20 usos (o máximo do contrato, D385); os outros erros do apagar iguais.

**F251 · Integração do épico 13: módulo, interface pública, simulado e glossário**
- dep: F241, F242, F243, F244, F245, F246, F247, F248, F249, F250
- modelo: sonnet
- arquivos:, `packages/react/src/executions/detail/ExecutionPanel.tsx` e `PreValidation.tsx` (só os dois comentários provisórios, D420)
  - `packages/react/src/module/` (só a navegação e os provedores do épico 13; `screens.tsx` já tem 868 linhas: o que entrar vai num arquivo novo da pasta);
  - `packages/react/src/index.ts` (só o que mudar de público);
  - `e2e/support/`: a API simulada responde a interface do resultado, a análise e o rascunho com `workflow_dependencies` (D335), o plano, a execução com `dependencies` e `awaiting_dependencies`, a árvore, os registros `blocked`, o `dependency_result_missing`, os usos e o `dataset_in_use`, com os exemplos do contrato;
  - `docs/glossario.md`, `docs/incorporacao.md`, `README.md`, `.changeset/`;
  - `e2e/visual/__screenshots__/`, só para as telas que mudam pelo épico.
- Fazer:
  - ligar no módulo: abrir o workflow pelo link da descrição e do **Usado em**, abrir a execução da origem e o registro bloqueado dela pelo endereço, e o provedor que o **Simular** da falta de resultado usa;
  - na API simulada, o ciclo inteiro: disparar o fechamento, a espera, a origem que termina, o fechamento com 2 bloqueados, a dispensa na origem e o **Reprocessar falhas**;
  - trocar os rótulos provisórios da F240 que sobrarem; o relatório confirma que não ficou nenhum;
  - os nomes novos no glossário, os mesmos da B340, e um changeset `minor`;
  - (D258) antes de regravar uma imagem de referência, olhar o diff de **cada** captura que mudou e anotar o motivo no relatório. Uma diferença sem motivo conhecido não é regravada: vira achado, com a captura.
  - (D377, aviso da F249) o link do registro bloqueado já manda o `resultKey`: o módulo passa esse valor como `openRecordKey`, e o link abre a execução da origem já no registro certo, com teste;
- Aceite:
  - um teste de ponta a ponta no módulo simulado: adicionar a dependência, escolher o resultado no bloco Fonte, **Executar lote** com o plano, ver a espera e os bloqueados, e destravar;
  - as rotas novas pedidas pela URL direta, com e sem permissão;
  - `pnpm typecheck`, `pnpm lint`, `pnpm build` e o `pnpm e2e` dos épicos 4 a 12 verdes.

**F252 · Testes ponta a ponta do épico 13**
- dep: F251, F253, F257
- modelo: sonnet
- arquivos: `e2e/epic-13/` (nova), `e2e/support/`, `e2e/visual/`, `README.md`
- Fazer: **todos** os fluxos do épico 13 do plano global ("Fluxos ponta a ponta" e "Roteiro de teste"), no modo simulado. A lista abaixo é o mínimo (D30):
  - montar do zero um workflow que usa o resultado da "— origem", com o envio bloqueado enquanto falta o `periodo`;
  - o **Executar lote** do fechamento: o plano, a espera, os dois terminados, 18 certos e 2 bloqueados, e o CSV;
  - o segundo disparo com o resultado reaproveitado;
  - o bloqueado até o registro da origem, a dispensa lá e o **Reprocessar falhas**;
  - a v2 da origem: o aviso, **Atualizar para a v2**, o diff e o plano "Vai rodar sem entregar.";
  - a origem que aborta; o cancelamento na espera; a simulação sem entrega;
  - **Calcular** com e sem resultado, e o **Simular** da origem;
  - o ciclo entre workflows; o **Usado em**; o dataset em uso;
  - papéis: o Configurador declara; o Operador executa e vê a árvore; o Auditor vê tudo, sem **Executar lote**, **Adicionar dependência** nem **Reprocessar falhas**;
  - as telas no `pnpm e2e:visual`, nos dois temas e nas larguras do estilos §15: o painel **Dependências** com um problema e com a versão nova; **Adicionar dependência**; o bloco Fonte com "Resultado de workflow"; o **Executar lote** com as origens; o painel da execução esperando, terminada e com falha da origem; a gaveta do bloqueado; a falta de resultado no **Calcular**; o dataset em uso.
  - **No modo real:**
    - cada spec cria a própria dupla de cópias da "— origem" e da "— fechamento por nota", com a v1 publicada pelo ajudante do épico 10. Motivo: o reuso depende do que já rodou no período;
    - o `FLUXO_BACKEND_DIR` dá o `expected.csv` e o `expected_dependency.csv` para comparar os CSVs;
    - a espera é conferida pelo estado na API e pela seção **Dependências**, e não por ver "Aguardando dependências" na tela, que pode passar rápido. O cancelamento na espera e a expiração ficam só no simulado e nos testes do back;
    - o dataset em uso é só a recusa, que não muda dado.
  - (D422, da F251) o link da descrição para outro workflow, no módulo e no e2e, abre a tela daquele workflow na versão certa;
  - (D422) no editor, o Simular vai até o painel com o resultado, não só mostra o botão;
  - (D422) `calls` e `savedDefinition()` de `e2e/support/dependencies-simulation.ts` são usados por estes testes ou saem;
- Aceite: `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 12 verdes. O modo real é exercitado no teste de integração do CK13.

**F253 · Manutenção do épico 13 (achados médios e baixos)**
- dep: F251, B361
- modelo: sonnet
- arquivos: os arquivos dos itens (a global completa ao acrescentar cada item), `packages/react/src/editor/sources/SourceOutputs.tsx` e o teste dele (D380), o teste de `sourceNode` (D380), `packages/react/src/editor/imports.test.ts` (D380)
- Fazer (a global acrescenta itens aqui, até 15): a lista nasce vazia. Um item por achado, com a tarefa de origem entre parênteses e a decisão escrita. Passando de 15, a global abre outra tarefa. (D370) Os itens das telas de execução e da busca rápida foram para a F257.
  - (D324, do ensaio do épico 12) na tela Testes e no editor da linha, quando o rascunho tem `component_without_version`, um aviso só: "Publique {nome do componente} e escolha a versão para usar os testes.", com **Abrir componente**. Ele aparece no lugar dos erros de nome que vêm dessa falta ("grp_pontuacao.fator não é uma entrada deste workflow."); os outros problemas da linha continuam;
  - (D324) a lista de sugestões vazia do editor de fórmula diz "Nenhuma sugestão.", e não "No suggestions.". Confira os outros textos do Monaco que aparecem para a pessoa;
  - (D331, da F236) as duas leituras cruas do rascunho em `packages/react/src/test-cases/cases/queries.ts` (linhas 86 e 193) completam a definição, como as outras leituras. Os três mocks sem `components` (`ExecutionPanel.epic8.test.tsx`, `ExecutionPanel.state.test.tsx` e `RecordTraceDrawer.types.test.tsx`) passam a ter o campo, e o comentário do `saveDraft` deixa de citar a versão 6;
  - (D331, da F237) o **Tentar de novo** também busca de novo as respostas que a tela de fora ainda usa, sem apagá-las antes: a tela de fora não pisca, e a tela que caiu recebe o dado novo;
  - (D325, da F237) `<SignIn>` e `<ResetPassword>` ganham o mesmo limite de erro das telas avulsas, com a mensagem e o **Tentar de novo**;
  - (D326, da B327 do back) em **Reprocessar falhas**, o arquivo com `initial_value_only` mostra a ajuda "Vale só para as chaves que ainda não têm valor no Estado.". Os outros arquivos não mudam. Gere a cópia do contrato antes;
  - (D329, do portão F223) o editor não pede `POST …/draft/test-runs` quando o rascunho aberto já tem problema que bloqueia os testes, porque o back responde `409`. Quando o problema sai, o pedido sai. O `editor-bar.spec.ts` volta a exigir o console sem nenhum erro;
  - (D340) no detalhe da auditoria, o campo `dependency` do evento de aceitar a primeira linha aparece como "Dependência", e o `dataset_id` ausente não deixa linha vazia;
  - (D354, da conferência da F255) a API simulada do e2e (`e2e/support/versions-simulation*.ts`) age como o back em três pontos: os registros, o diff e a comparação de uma execução que ainda não terminou respondem como o back (sem o resultado final); cancelar um lote `pending` ou `calculating` é aceito, como no back; a listagem de execuções filtra pela fase gravada, sem avançar a fase antes. Rodar `pnpm e2e:visual` antes do merge;
  - (D361, da F241) o comentário de `editor/definition/index.ts` passa a dizer o que a ADR 0113 decidiu: a vertical aceita edições puras da definição, além das leituras;
  - (D361, da F241) com `editor/dependencies` como terceira subvertical no ciclo, as peças que as ADRs 0052 e 0068 mandam juntar vão para uma pasta comum do editor, sem mudar comportamento. A lista das peças movidas vai no relatório, e uma ADR nova registra a pasta. Os testes de hoje continuam verdes, e o `pnpm e2e:visual` roda antes do merge;
  - (D365) (D365, da F243) a descrição de **Incluir bloco Fonte** (`canvas/messages.ts`) deixa de falar só de dataset ("Escolha o dataset ou o resultado de um workflow…"), e os rótulos "Variável do dataset" viram "Variável do resultado" quando a fonte é um resultado;
  - (D380, da F243) marcar à mão uma segunda coluna homônima na saída não repete o nome: recebe o mesmo sufixo do `newSourceBlock` (`cod_prod_2`), e o aviso do campo continua; com teste;
  - (D380) o teste de `sourceNode` faz o `user.click` fora do `waitFor`; o `waitFor` só espera o resultado;
  - (D380) o `imports.test.ts` falha, com o caminho no texto, quando um import relativo não resolve, em vez de ignorá-lo; com um teste que prova isso;
  - (D479) a posse passa a ser todos os arquivos que a F253 já mudou; ela entra depois da F257, rebaseada na main, resolvendo os conflitos nos 10 arquivos em comum e mantendo as duas mudanças; depois roda de novo typecheck, vitest das pastas, `contract-examples`, `e2e` e `e2e:visual`; o verificador confere o diff inteiro, não só a posse declarada;
- Aceite: um teste por item de código, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes. Sem item nenhum, a tarefa é fechada como "nada a fazer".


**F257 · Manutenção do épico 13: telas de execução e busca rápida (achados médios e baixos)**
- dep: F251, B361
- modelo: sonnet
- arquivos: `packages/react/src/executions/`, `packages/react/src/module/shell/` (só a busca rápida), `e2e/support/` (só a rota `GET /v1/executions/{id}/tree` e o que os itens pedem), `e2e/visual/` (só as capturas novas da seção Dependências) e os testes desses arquivos, `packages/react/src/dependencies/missing-result/` (D381), `packages/react/src/editor/unit-run/RecordRunPanel.tsx` e `packages/react/src/module/screens.tsx` (só o texto repetido, D381), os testes da Prévia que abrem o Simular (D381), as capturas novas do 409 e do registro bloqueado em `e2e/visual/` (D381), `packages/react/src/executions/dismissals/` e `packages/react/src/executions/failure-retry/` (só os textos de motivo, D384), `packages/react/src/catalog/datasets/DeleteDatasetDialog.tsx`, `catalog/datasets/messages.ts` e os testes deles, `packages/react/src/workflows/description/description.css` (D393), `packages/react/src/editor/sources/batch-source/BatchSourceOrigin.tsx` e o teste dele (D407), a spec da captura `epic10-test-line-editor` (D413), `packages/react/src/workflows/queries.ts` e `packages/react/src/states/api/queries.ts` (só a releitura da página 1 da busca rápida, D368/D477), `packages/react/src/catalog/datasets/datasets.css` (só a classe da lista do `DeleteDatasetDialog`, D393/D477), `packages/react/src/api/generated/schema.ts` (regerado, D440/D477), `packages/react/src/test-cases/index.ts`, `save-as-test/index.ts` e `save-as-test/messages.ts` (só a constante `NOT_OK_TEST_REASON`, D381/D477), `.changeset/` (o changeset desta tarefa, D477)
- Fazer (D370, separada da F253 pela regra dos 15 itens; a global acrescenta itens desta área aqui, até 15):
  - (D360, da verificação da F247) no plano das origens (`executions/.../plan/`): o formatador de data e o bloco do plano que aparecem repetidos viram um só, usado pelos dois diálogos; o teste que anuncia o singular ("1 origem") passa a conferir o singular; a seção Origens entra numa captura do `e2e:visual` (Executar lote com uma origem reaproveitada e uma calculada);
  - (D363) (da F248) com o `mode` no `ExecutionTreeNode` (B357), todo nó concluído da árvore mostra "Entregue" ou "Sem entrega". Gere a cópia do contrato antes;
  - (D368, da F256) busca rápida (Ctrl K): (1) uma invalidação com a busca aberta relê só a primeira página, e não todas; (2) o teste "Enter abre o Estado achado" deixa de depender de tempo (espera pelo resultado, sem prazo fixo); (3) as setas rolam a lista até a opção marcada (`scrollIntoView` com `block: "nearest"`), com teste;
  - (D369, da F248) painel da execução com dependências: (a) o diálogo de cancelar uma execução `dependency` não fala em CSV nem em entrega, que esse modo não tem; (b) os links da árvore de execuções têm nomes acessíveis distintos (workflow, versão e estado); (c) teste do gate de permissão dos botões Cancelar execução e Prosseguir (com e sem `executions.trigger`); (d) a API simulada do e2e (`e2e/support/`) passa a servir `GET /v1/executions/{id}/tree`, e a seção Dependências ganha capturas no `e2e:visual` (claro e escuro, 1440), com `pnpm e2e:visual` antes do merge; (e) a seção Dependências passa pela revisão da skill `web-design-guidelines`, e os achados entram nesta tarefa;
  - (D381, da F246) teste da abertura do diálogo de Simular e da volta do foco a partir da Prévia, como já existe a partir do Calcular;
  - (D381) em `MissingResult.tsx`, a região `role="status"` existe vazia desde a montagem e recebe o texto depois, para os leitores de tela anunciarem; com teste;
  - (D381) "Só um registro calculado sem erro vira teste." fica numa constante só, na vertical `test-cases` (a regra é dela), importada pelas duas telas; se a fronteira das verticais não permitir, fica onde ela permite, com a decisão no relatório;
  - (D381) capturas no `e2e:visual` do 409 (falta de resultado da origem) e do registro bloqueado, no Calcular e na Prévia;
  - (D384, da F249) com só registros bloqueados escolhidos, os textos de motivo de ignorar e de reprocessar falhas dizem "registro bloqueado", e não "registro com erro"; com a seleção mista, a contagem dos dois, como a F249 já faz; com teste dos três casos;
  - (D393, da F250) a lista do `DeleteDatasetDialog` usa classe CSS com tokens, sem `style` inline;
  - (D393) `messages.ts` confere cada item de `body.usages` (campos e tipos) antes de usar, sem `as`; item inválido fica fora da lista, com teste;
  - (D393) o link de `description.css` reaproveita `.fc-function-usages-link` em vez de quase duplicá-lo, e o `border-radius: 4px` sai para o token do projeto (estilos.md, sem canto arredondado fora dos tokens);
  - (D407, da F259) depois do cancelamento sobre um resultado, um Ctrl Z que mude a dependência leva o campo de origem ao lado certo na hora; teste que falha antes;
  - (D407) o teste do `holdResult` prova que nada mudou sem `setTimeout` (com fake timers ou esperando o evento certo);
  - (D413, da F259) a captura `epic10-test-line-editor-*` espera a barra de rolagem das sugestões do Monaco sumir, ou a esconde, antes de comparar; duas rodadas seguidas sem a falha;
  - (D477, D112) a busca rápida, quando há invalidação, relê só a página 1 e mantém as páginas já lidas; o link da descrição mantém a classe própria com `--fc-radius-6` e não reusa `.fc-function-usages-link`, que tem raio fora dos tokens;
- Aceite: um teste por item de código, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` e `pnpm e2e:visual` verdes; nenhuma captura muda fora da seção Dependências.
**F255 · Simulação do e2e igual ao back (tabela do segundo ensaio do épico 12)**
- dep: F240
- modelo: sonnet
- arquivos: `e2e/support/versions-simulation*.ts`, `e2e/support/components-simulation-expand.ts`, `e2e/support/simulated-api.ts`, `e2e/support/contract-examples.spec.ts`, e, só para o que a correção mudar na tela, os specs do épico 12 e as imagens de `e2e/visual/`, `e2e/support/reprocessing-module.spec.ts` (só esperar o fim da execução depois do `202`, D352)
- Fazer (D331): as diferenças da lista de `ensaio-epico-12-rodada2.md`. Cada resposta vem dos traces guardados do ensaio, e não de suposição.
  - primeiro as três que enganam um teste: o trace de `POST …/draft/test-runs` de uma função traz só os blocos dela; a contagem `failed` do diff por versão não soma os ignorados nem os filtrados; e um cálculo de número com saída de texto dá o problema `output_type_mismatch`. O `insert-component` passa a usar um rascunho que o back aceita;
  - a execução recém-criada nasce `pending` e passa pelas fases pelo relógio da simulação, sem espera real; um teste prova a tela nas fases;
  - `GET …/executions/{id}` traz `pre_validation`, `files_read` e `derived_executions`, e os registros trazem o `error_path`;
  - a auditoria traz os corpos completos de `workflow_group_componentized`, `workflow_version_submitted` e `workflow_created`;
  - o aviso `multiple_rows` com o texto e os valores do back; o nó do componente recolhido; `anchor` ausente quando não há; sem `next_cursor` em `GET …/test-cases`; `new` sem `outputs` nem `warnings` no registro que falhou; e os 5 campos de `settings` na função nova.
  - a simulação continua sem apagar função em uso: é de propósito.
  - (D351) a API simulada responde `POST /v1/workflows/{id}/execution-plan`: `{ "items": [] }` para o workflow sem dependência e o exemplo do contrato para o que tem. A F247 precisa dessa rota para o e2e dela;
  - (D352) com a execução nascendo `pending` no `202`, como no back, o `copyWithBatch` de `e2e/support/reprocessing-module.spec.ts` espera o fim da execução antes de ler o resultado. Os testes dele não mudam o que conferem;
- Aceite: um teste por diferença das três primeiras, que falha antes e passa depois; as respostas simuladas passam no schema do contrato; `pnpm e2e` simulado e `pnpm e2e:visual` inteiros verdes, com a lista das imagens trocadas e o motivo de cada uma; nenhum arquivo de `packages/react/src/` muda. Se a tela quebrar com uma resposta igual à do back, é defeito do produto: pare e avise a global.

**F256 · Ctrl K acha também o que passa da primeira página (achado da integração do CK12)**
- dep: F240
- modelo: sonnet
- arquivos: `packages/react/src/module/shell/CommandPalette.tsx`, `packages/react/src/module/shell/commandSearch.ts` e `ShellLayout.test.tsx`, `packages/react/src/workflows/queries.ts` e `packages/react/src/states/` (só a consulta da lista, se precisar), `packages/react/src/module/shell/CommandPalette.test.tsx` (novo), `e2e/epic-11/needs-you-and-search.spec.ts`, `packages/react/src/module/shell/command-palette.css` (só `.fc-command-option-more` e `.fc-command-option-link`, D362)
- Fazer (D334, muda a E11-25): hoje a busca filtra só a primeira página (50 itens), e um workflow ou um Estado mais antigo não aparece, sem aviso nenhum.
  - ao digitar a primeira letra, a busca lê as páginas que faltam de workflows e de Estados pelo `next_cursor`, uma por vez, até 1.000 itens de cada. O filtro continua no navegador, e por isso continua sem diferenciar acentos: o filtro `name` da API diferencia. Os datasets já vêm inteiros;
  - os resultados aparecem conforme chegam, sem mudar a opção marcada. Enquanto faltar página, aparece o texto de carregando que já existe, e "Nenhum resultado" só depois da última;
  - fechar a busca cancela as leituras. Abrir sem digitar não lê nada além da primeira página;
  - com mais de 1.000, o grupo termina com "Há mais itens. Procure na lista de workflows." (ou "de Estados"), com o link para a lista;
  - a falha de uma página mostra o erro que já existe para o grupo e mantém o que já foi achado.
  - (D362) a última linha do grupo ("Há mais itens. Procure na lista de workflows.") é uma opção da lista (`role="option"`), que abre a lista de workflows com Enter ou clique, como as outras opções da busca; não é um `<a>` solto, para a seta e o Enter funcionarem do mesmo jeito. As duas classes novas usam os mesmos tamanhos das linhas vizinhas do arquivo;
- Aceite: testes: um workflow da segunda página e um Estado da segunda página achados pelo nome, também sem acento; nenhum "Nenhum resultado" antes da última página; a opção marcada não muda quando chega outra página; fechar cancela; o limite de 1.000 com o aviso; a falha da segunda página. No e2e simulado, a lista tem mais de 50 workflows e o "— falhas" fora da primeira página.


**F258 · Escala e lista no mapeamento dos parâmetros da dependência (D372)**
- dep: F242, F246, B366
- modelo: sonnet
- arquivos: `packages/react/src/editor/dependencies/parameters/` e os testes dele, e a cópia do contrato (`packages/react/src/api/` ou onde a cópia gerada fica), só pelo `ResultParameter`, `packages/react/src/editor/dependencies/` (só os itens da D376) e `e2e/visual/` (só as capturas novas dos parâmetros), `e2e/support/contract.ts` (só alinhar os exemplos ao contrato atual do back, D394)
- Fazer:
  - (D372) gerar a cópia do contrato com `list` e `scale` do `ResultParameter` (B366) e ligá-los em `targetOf` (`compatibility.ts`): só são oferecidos `＠parametro` de B com a mesma lista e, no `decimal`, com escala que cabe na da origem (escala de B menor ou igual à de A); o resto da regra da D371 continua;
  - (D375, da F246) com o `dependency_blocked` no `FailureCode` (B366), o teste do Calcular da nota bloqueada usa o exemplo do contrato e mostra a mensagem da API; arquivos: `packages/react/src/editor/unit-run/` (só esse teste e o mock);
  - (D376, da F242) (a) em `DependencyParameters.tsx`, o `role="group"` sai do `<li>` e vai para um `<div>` dentro dele, como no `DependencyItem`; (b) o parâmetro opcional sem ligação e com `has_default: false` mostra "Sem padrão em {workflow}: fica vazio.", e não "Usa o padrão de {workflow}."; (c) **Tentar de novo** depois de uma falha na leitura do resultado refaz a ligação automática, e a ligação automática não grava nada se a pessoa já saiu do editor (cancelar ao desmontar), com teste de cada caso; (d) a seção de parâmetros ganha capturas no `e2e:visual` (claro e escuro, 1440), com `pnpm e2e:visual` antes do merge;
  - (D394) `e2e/support/contract.ts` alinhado ao `openapi.yaml` atual, inclusive o que já estava atrás antes da B366, o `UnitRunBlocked` e o `ResultInterface`; o `contract-examples` passa com `FLUXO_BACKEND_DIR` e no repositório principal; como muda `e2e/support/`, roda `pnpm e2e:visual` antes do merge;
- Aceite: os aceites de casas decimais e de lista que eram da F242, com teste de cada caso (decimal com escala maior fica fora; lista para não lista fica fora); `pnpm typecheck`, `pnpm lint`, `pnpm test` e `pnpm e2e` verdes.
**F259 · Manutenção do épico 13, terceira parte: fonte do lote e tolerância das capturas (D400)**
- dep: F244
- modelo: sonnet
- arquivos: `packages/react/src/editor/properties/workflow/WorkflowProperties.tsx` e o teste dele (só a confirmação "Usar a fonte do lote"), `packages/react/src/editor/sources/batch-source/BatchSourceOrigin.tsx` e o teste dele, `playwright.config.ts` e a configuração do `e2e:visual` (só a tolerância), `docs/adr/` (se a tolerância ficar como está), `packages/react/src/editor/properties/workflow/RecordsOrigin.test.tsx` (só o teste da confirmação, D403), `e2e/**/__screenshots__/epic10-version-diff-*` (só regravar, D407)
- Fazer:
  - (D400, da F244) a confirmação "Usar a fonte do lote" diz "quando você escolher a origem dos registros", porque abre antes de a origem existir (D403);
  - (D400) voltar o controle para "Dataset" enquanto as colunas do resultado carregam ou deram erro cancela a escolha: quando as colunas chegarem, a fonte fica no dataset; com teste que falha antes;
  - (D400) o lado que está na tela vai ao pai sem efeito só para avisar (derivado no render ou no evento), e o `eslint-disable` comentado sai;
  - (D400) a tolerância do `toHaveScreenshot` (`threshold: 0.2`) deixa passar a troca da cor de um ícone. Medir `0.1` na `main`: se as 113 capturas passarem duas vezes seguidas sem regravar, adotar `0.1`; se não, ficar com `0.2` e registrar na ADR por que, com o caso do ícone de "Rótulo" como exemplo.
  - (D407) as capturas `epic10-version-diff-*` estão desatualizadas desde a F190 (o "Simular" virou menu e o botão andou): regravar só elas, conferir cada diferença, e medir `0.1` de novo em duas rodadas, sozinha na máquina. A ADR 0116 registra a causa certa: o `0.2` deixa passar até um botão deslocado;
  - (D413) adotar `threshold: 0.1`: nas três rodadas nenhuma falha veio dele (duas de tempo por carga e uma do Monaco que falha com qualquer valor). A ADR 0116 registra 0.1, as três rodadas e que nem 0.1 pega o botão deslocado no tema claro (diferença 113,7);
- Aceite: um teste por item de código; as duas rodadas do `e2e:visual` no relatório, com o valor escolhido.

**F268 · Manutenção do épico 13, quarta parte: bloco Fonte com origem (D418)**
- dep: F245
- modelo: sonnet
- arquivos: `packages/react/src/editor/canvas/` (só o layout automático com a altura do bloco Fonte com origem), `packages/react/src/editor/layers/` (só a largura do nome e da origem), `packages/react/src/editor/dependencies/version-notice/` e `packages/react/src/editor/component-instance/version-notice/` (só a faixa comum), `.changeset/` (novo)
- Fazer:
  - (D418, da F245) o layout automático usa a altura real do bloco Fonte com origem (18 px a mais): um bloco recém-criado não fica sobre o vizinho; teste do layout com a altura nova e a captura de antes e depois;
  - (D418) nas Camadas, o nome do bloco tem prioridade sobre a origem: o apelido longo leva as reticências, e o nome "Fonte 1" aparece inteiro; medido no Chromium;
  - (D418) a faixa e o `Updated` de `DependencyVersionNotice.tsx` e de `NewerVersionNotice.tsx` saem de um lugar só, sem mudar o desenho (capturas iguais, `imports.test.ts` verde);
  - (D418) o changeset da F245.
- Aceite: um teste por item de código; `pnpm e2e:visual` sozinho na máquina, com `FLUXO_BACKEND_DIR`.

**F269 · Manutenção do épico 13, quinta parte: posição do bloco novo no canvas (D424)**
- dep: F268
- modelo: sonnet
- arquivos: `packages/react/src/editor/component-instance/insert/autoLink.ts` e o teste dele, `packages/react/src/editor/canvas/` (só a regra de posição do bloco novo e as áreas ocupadas), uma pasta folha nova para a regra comum se o ciclo exigir (ADR 0105)
- Fazer:
  - (D424, da F268) "Inserir componente" usa a mesma regra de posição do bloco novo do canvas (a altura real, sem os 24 px fixos), sem cobrir um vizinho; a regra comum mora numa pasta folha, sem ciclo de imports (`imports.test.ts` verde);
  - (D424) as barras Entradas e Saída contam como ocupadas: num canvas cheio, o bloco novo não para sobre elas e fica na área visível (ou o canvas rola até ele);
- Aceite: um teste por item, com um canvas cheio; medido no Chromium a 1180 e 1440; `pnpm e2e:visual` sozinho na máquina, com `FLUXO_BACKEND_DIR`.

**F270 · Manutenção do épico 13, sexta parte: acabamento da posição do bloco novo (D432)**
- dep: F269
- modelo: sonnet
- arquivos: `.changeset/` (um arquivo novo), `packages/react/src/editor/canvas/WorkflowCanvas.test.tsx` e os testes de `packages/react/src/editor/placement/`
- Fazer (D432, da F269):
  - changeset da F268 e da F269 (posição do bloco novo e barras ocupadas), no tom dos changesets anteriores;
  - teste da rolagem quando o bloco novo fica sob um controle flutuante: o canvas rola até ele;
  - os ids de fixture `cheio_N` em `WorkflowCanvas.test.tsx` passam para inglês (`full_N`).
- Aceite: um teste por item de comportamento; `pnpm lint`, `typecheck` e o vitest de `src/editor` verdes; sem `e2e:visual`, porque nenhuma tela muda.

**F271 · Recusa de apagar um workflow usado como dependência (D433)**
- dep: B345
- modelo: sonnet
- arquivos: o lugar onde o front traduz os códigos de recusa de apagar workflow (`packages/react/src/workflows/` ou o catálogo de mensagens que ele usa) e o teste dele; `src/mocks/` ou `e2e/support/` só se o simulado precisar do código novo
- Fazer (D433, da D211 da B345):
  - o código `409 workflow_used_as_dependency` mostra o texto do back ("Outros workflows usam o resultado deste workflow. Tire as dependências antes de apagá-lo."), no mesmo lugar e tom do `function_in_use`;
  - a descrição das dependências na tela segue a ordem alfabética dos apelidos, como o contrato;
- Aceite: um teste por item; `pnpm lint`, `typecheck` e o vitest da vertical verdes; o `contract-examples` verde com o `FLUXO_BACKEND_DIR`.

**F272 · Manutenção do épico 13, sétima parte: consultas da busca rápida e seleção de registros (achados da F257, D483)**
- dep: F253
- modelo: sonnet
- arquivos: `packages/react/src/api/infinite-search.ts` (novo) e o teste dele, `packages/react/src/workflows/queries.ts` (só `searchPage` e `uniqueById`), `packages/react/src/states/api/queries.ts` (só `searchPage` e `uniqueById`), `packages/react/src/executions/records/RecordSelection.test.tsx`, `packages/react/src/api/index.ts` (só o export, D487), `packages/react/src/api/infinite-search.test.ts` (D487)
- Fazer (D483):
  - `searchPage` e `uniqueById`, hoje duplicados e idênticos em `workflows/queries.ts` e `states/api/queries.ts`, passam a `api/infinite-search.ts`, com teste próprio; as duas consultas importam de lá, sem mudar o comportamento;
  - teste de componente da passagem de `blocked` em `RecordSelection.tsx`, cobrindo os três casos da D384;
  - (não é item) na busca rápida, um item apagado nas páginas 2 em diante, ou empurrado da página 1 para a 2, só se ajusta ao reabrir a busca: é a consequência aceita da D477;
  - (não é item) dois links da árvore com o mesmo nome quando workflow, versão e estado coincidem: o item de origem aceita.
- Aceite: os testes novos passam; o teste de componente falha se a passagem de `blocked` for retirada; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes; o vitest das pastas de workflows, states, executions e api verde.

**F273 · Manutenção do épico 13, oitava parte: editor, testes e tela de erro (achados da F253, D485)**
- dep: F253
- modelo: sonnet
- arquivos: os dez arquivos de `packages/react/src/editor/properties/` e `packages/react/src/editor/component-instance/properties/` que importam por dentro de `editor/fields/` (só os imports), `packages/react/src/editor/fields/index.ts`, `packages/react/src/editor/fields/rules.ts` (só `SCALE_MIN` e `SCALE_MAX`), `packages/react/src/module/error-boundary/boundaries.tsx` e o teste dele, `packages/react/src/test-cases/cases/TestCaseEditorDialog.tsx` e os testes dele, `packages/react/src/test-cases/cases/missingVersion.ts` e o teste dele, `packages/react/src/test-cases/save-as-test/` (só o aviso e os testes dele), `packages/react/src/editor/layout/useDraftTests.ts` e o teste dele, `.changeset/`, `packages/react/src/test-cases/cases/MissingVersion.test.tsx`, `packages/react/src/test-cases/cases/missingVersion.test.ts` (novo, se não existir), `packages/react/src/module/error-boundary/ErrorBoundary.test.tsx`, o teste do `useDraftTests` em `packages/react/src/editor/layout/` (D486)
- Fazer (D485, cada item de código começa por um teste que falha):
  - os dez arquivos importam de `editor/fields` só pelo `index.ts`, como define a ADR 0120; o que faltar no `index.ts` é exportado lá; sem exceção na ADR;
  - `SCALE_MIN` e `SCALE_MAX` deixam de ser exportados, se ninguém os usar fora de `rules.ts`;
  - o "Tentar de novo" da tela de erro (`boundaries.tsx`) para de esperar depois de um prazo máximo, numa constante com nome (10 s), com `Promise.race`, e o `retrying` volta a falso quando o `pathname` muda; teste com uma consulta que nunca termina;
  - "Abrir componente" no editor da linha, com nome ou linha mudados, pede confirmação com o `Dialog` do design system ("Descartar as mudanças?", botões "Descartar e abrir" e "Continuar editando"); sem mudança, abre direto;
  - `missingVersion.ts` passa ao `outputNames` só as saídas que dependem dos `nodeIds` do problema, para não esconder um `test_unknown_output` de outra saída;
  - "Salvar como teste" mostra o mesmo aviso do editor de linha (item 1 da F253), com o mesmo texto;
  - `useDraftTests.ts` decide a rodada automática pelos problemas da revisão pedida, não pelos mais recentes;
  - teste próprio do filtro pela linha enviada em `TestCaseEditorDialog.tsx`: digitar com o salvamento pendente não esconde nem mostra erro de outra linha;
  - (não é item) "Rodar testes" com problema no rascunho segue pedindo e mostrando a resposta da API, como o relatório da F253 descreve.
- Aceite: um teste por item de código, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes; vitest das pastas `editor`, `test-cases`, `save-as-test` e `module` verde; sem mudança em `e2e/`.

**F274 · Manutenção do épico 13, nona parte: caixa Dependência cortada (achado da F252, D491 e D493)**
- dep: F252
- modelo: sonnet
- arquivos: `packages/react/src/editor/dependencies/origin/OriginField.tsx`, `packages/react/src/editor/dependencies/origin/origin.css`, `packages/react/src/editor/sources/batch-source/BatchSourceOrigin.tsx` (só o layout da caixa), `packages/react/src/editor/sources/batch-source/batch-source.css`, as capturas do bloco Fonte com "Resultado de workflow" em `e2e/visual/` (só as que mudarem), (D497) `packages/react/src/editor/dependencies/origin/OriginField.test.tsx` e `.changeset/f274-caixa-dependencia.md`
- Fazer (D491):
  - (D493) em todas as larguras das capturas (900 px e 1440 px, pelo menos), a caixa **Dependência** não passa da borda do painel; no bloco Fonte com "Resultado de workflow", o texto da caixa **Dependência** (apelido, nome e versão) não sai cortado: quebra em linha ou encurta com reticências e mostra o texto inteiro no `title` e no nome acessível, só com tokens de `docs/estilos.md`; teste de componente do nome acessível completo;
  - as capturas afetadas são regravadas e conferidas a olho, uma a uma, no relatório.
- Aceite: as capturas a 900 px e a 1440 px mostram a caixa dentro do painel e o texto inteiro ou com reticências e o nome completo acessível; `pnpm typecheck`, `pnpm lint`, `pnpm build` e `pnpm e2e:visual` verdes.

**F275 · Manutenção do épico 13, décima parte: aviso do Salvar como teste e Abrir componente (achados da F273, D492)**
- dep: F273
- modelo: sonnet
- arquivos: `packages/react/src/test-cases/save-as-test/` (o aviso, o `SaveAsTestDialog.tsx` e os testes deles), `packages/react/src/test-cases/cases/MissingVersionNotice.tsx`, `packages/react/src/test-cases/cases/TestCaseEditorDialog.tsx` (só o foco de volta), `packages/react/src/test-cases/cases/MissingVersion.test.tsx`, `packages/react/src/editor/unit-run/RecordRunPanel.tsx` (só a ligação do Abrir componente) e `RecordRunPanel.saveAsTest.test.tsx`, `packages/react/src/module/screens.tsx` (só a rota que o Abrir componente usa), `.changeset/`
- Fazer (D492, cada item começa por um teste que falha):
  - o aviso do "Salvar como teste" ganha o botão "Abrir componente", com o mesmo comportamento do editor de linha (item 1 da F253), inclusive a confirmação "Descartar as mudanças?" da F273;
  - "Abrir componente" fica desabilitado enquanto o teste é salvo, como manda a ADR 0064 para o diálogo travado; "Descartar e abrir" também não sai no meio do salvamento;
  - teste no `SaveAsTestDialog.tsx` que falha se `sentLine` for trocado por `line`;
  - o foco volta a "Abrir componente" por uma referência guardada ao abrir a confirmação, e não por `document.activeElement`, para funcionar no Safari;
  - (não é item) a intermitência de `editor/states/StateDialog.test.tsx` só vira item se falhar no portão.
- Aceite: um teste por item, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes; vitest de `test-cases`, `editor/unit-run` e `module` verde; sem mudança em `e2e/`.

**F276 · Manutenção do épico 13, 11ª parte: link da descrição na versão do trecho (achado da F252, D493)**
- dep: F275
- modelo: sonnet
- arquivos: `packages/react/src/workflows/description/Segments.tsx`, `packages/react/src/workflows/description/DescriptionView.tsx` e `packages/react/src/workflows/description/WorkflowDescription.tsx` (só a assinatura de `onOpenWorkflow`), `packages/react/src/workflows/description/WorkflowDescription.links.test.tsx`, `packages/react/src/module/screens.tsx` (só a abertura do workflow pelo link), (D495) `packages/react/src/workflows/Workflows.tsx` (a navegação pelo link até a tela da versão), `packages/react/src/workflows/description/WorkflowDiff.tsx` e `packages/react/src/workflows/versions/VersionScreen.tsx` (só o tipo de `onOpenWorkflow`), e os testes de `Workflows.tsx`, `.changeset/`
- Fazer (D493, começa por um teste que falha):
  - o link da descrição para outro workflow passa a versão do trecho junto com o `workflow_id`, e o módulo abre aquele workflow nessa versão, inclusive quando a versão fixada não é a publicada (rascunho ou `superseded`); sem versão no trecho, abre a publicada, como hoje;
  - teste com um trecho que aponta para uma versão `superseded`.
- Aceite: o teste novo falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes; vitest de `workflows/description` e `module` verde.

**F277 · Manutenção do épico 13, 12ª parte: classe do valor do Select no design system (achado da F274, D497)**
- dep: F274, F276
- modelo: sonnet
- arquivos: `packages/react/src/design-system/form/Select.tsx`, `packages/react/src/design-system/form/select.css`, o teste do `Select` em `packages/react/src/design-system/form/`, `packages/react/src/editor/fields/fields.css` e `packages/react/src/editor/sources/batch-source/batch-source.css` (só as regras de `.fc-select-value`), as capturas de `e2e/visual/` que mudarem, `.changeset/`, (D499) `packages/react/src/editor/dependencies/origin/origin.css` e `packages/react/src/editor/dependencies/origin/OriginField.tsx` (só o seletor do valor e o `title`) e `OriginField.test.tsx`
- Fazer (D497, começa por um teste que falha):
  - o Radix descarta o `className` passado ao `Select.Value`, então `.fc-select-value` não tem efeito em nenhum Select; a classe passa a ir num elemento que o Radix preserva (um `span` em volta do `Select.Value`, ou o `asChild`), só com tokens de `docs/estilos.md`;
  - teste de componente de que o elemento do valor tem a classe `.fc-select-value`;
  - (D499) `editor/dependencies/origin/origin.css:17` deixa de alcançar o valor pela posição (`> span:first-child`) e passa a usar a classe nova;
  - (D499) o `title` com o texto inteiro da caixa **Dependência** fica só no valor escolhido, não no `PathSelect` inteiro com as mensagens de erro; teste em `OriginField.test.tsx`;
  - as capturas que mudarem são regravadas e conferidas a olho, uma a uma, no relatório.
- Aceite: o teste novo falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm build` e `pnpm e2e:visual` verdes.

**F278 · Manutenção do épico 13, 13ª parte: specs e2e do link da descrição (quebrados pela F276, D499)**
- dep: F276
- modelo: sonnet
- arquivos: `e2e/epic-13/navigation.spec.ts`, `e2e/support/dependencies-module.spec.ts`
- Fazer (D499):
  - `e2e/epic-13/navigation.spec.ts:27` e `e2e/support/dependencies-module.spec.ts:113` passam a esperar `/workflows/<id>/versions/<n>` depois do link da descrição com versão, que é o comportamento da F276; se houver trecho sem versão no cenário, ele continua esperando `/workflows/<id>`;
  - nada muda fora desses dois specs.
- Aceite: `pnpm e2e` completo verde (só os pulados conhecidos) e `pnpm e2e:visual` verde, porque um dos arquivos fica em `e2e/support/`.

**F279 · Manutenção do épico 13, 14ª parte: versão da dependência cortada (achado da F277, D503)**
- dep: F277
- modelo: sonnet
- arquivos: `packages/react/src/editor/dependencies/DependencyItem.tsx` (só o Select da versão), `packages/react/src/editor/dependencies/DependencyItem.test.tsx`, `packages/react/src/editor/dependencies/dependencies.css`, `packages/react/src/editor/dependencies/origin/origin.css` (só a regra redundante das linhas 14 a 19), as capturas de `e2e/visual/` que mudarem, `.changeset/`
- Fazer (D503, começa por um teste que falha):
  - o Select da versão em `DependencyItem.tsx:197` passa `SelectOption.title` com o texto inteiro ("v1 · publicada em 01/03 · substituída…"), para que a 900 e a 1180 px o valor cortado com reticências mostre o texto inteiro ao passar o mouse e no nome acessível; teste de componente;
  - a regra redundante de `editor/dependencies/origin/origin.css:14-19` sai, sem mudar a aparência;
  - as capturas que mudarem são regravadas e conferidas a olho, uma a uma, no relatório.
- Aceite: o teste novo falha antes e passa depois; `pnpm typecheck`, `pnpm lint`, `pnpm build` e `pnpm e2e:visual` verdes.

**F280 · Manutenção do épico 13, 15ª parte: achados do ensaio no modo real (D508)**
- dep: F279
- modelo: sonnet
- arquivos: `e2e/epic-13/calculate.spec.ts`, `e2e/epic-13/navigation.spec.ts`, `e2e/epic-13/build.spec.ts` (só as asserções do passo 2), `e2e/epic-13/support/fixtures.ts`, `e2e/support/dependencies-simulation.ts` e `e2e/support/dependencies-simulation-runs.ts` (só a resposta do Calcular sem parâmetro obrigatório)
- Fazer (D508):
  - os dois "Calcular" de `e2e/epic-13/calculate.spec.ts` preenchem o `periodo` (fevereiro de 2026); a simulação passa a responder `422 missing_parameter` quando falta parâmetro obrigatório, como o back, e só responde 409 `dependency_result_missing` com o período preenchido; o fluxo esperado continua 409, Simular e 200 com 94,28 e 3 itens;
  - `e2e/epic-13/navigation.spec.ts` deixa de depender da ordem dos testes: a cópia da origem é achada no 409 `dataset_in_use` mesmo com mais de 20 usos no banco (busca pelo id da cópia ou um dataset próprio do teste), sem afrouxar asserção;
  - `e2e/epic-13/build.spec.ts` confere o passo 2 pela tela: a ligação `nota_id` com `nota_id`, a ordenação por `item_seq` e a marca `elegivel[]` desmarcada.
- Aceite: `pnpm e2e` completo e `pnpm e2e:visual` verdes, porque a tarefa mexe em `e2e/support/`; `pnpm e2e:real --no-deps e2e/epic-13` roda na integração do CK13.

**F281 · Correção da integração do CK13: isolamento do teste do "Precisa de você" (D528)**
- dep: F280
- modelo: sonnet
- arquivos: `e2e/epic-11/needs-you-and-search.spec.ts` (só o fim do primeiro teste, a espera de que o Início carregou)
- Fazer (D528):
  - o primeiro teste deixa de usar "a cópia aparece nos Workflows recentes" como sinal de que o Início carregou: o outro teste do mesmo arquivo cria 50 workflows no modo real e tira a cópia dos 6 recentes. Use um sinal que não dependa de outros testes (por exemplo, a resposta da leitura do "Precisa de você" depois do reload, ou a lista carregada sem o item), sem afrouxar a asserção de que o item da cópia sai da lista;
  - reproduza antes: rode os dois testes do arquivo juntos no modo real, com o Ctrl K primeiro (`--workers=1` e ordem invertida, ou `--repeat-each`), e mostre a falha da integração (`needs-you-and-search.spec.ts:73`) antes da correção.
- Aceite: a reprodução falha antes e passa depois; `pnpm e2e:real --no-deps e2e/epic-11/needs-you-and-search.spec.ts` passa 5 vezes seguidas num banco recém-preparado com `FLUXO_CONNECTIONS_ALLOW_LOOPBACK=true`; `pnpm e2e` completo verde.

**F282 · Correção da integração do CK13, rodada 2: regressão do modo real (D530)**
- dep: F281
- modelo: sonnet
- arquivos: `e2e/epic-5/group-visibility-and-run-values.spec.ts`, `e2e/epic-5/preview-and-calculate.spec.ts`, `e2e/epic-5/roles.spec.ts`, `e2e/epic-6/defects-and-abort.spec.ts`, `e2e/epic-7/allowed-values.spec.ts`, `e2e/epic-4/draft-version.spec.ts` (só o que cada item abaixo pede)
- Fazer (D530; relatório `.orquestracao/relatorios/integracao-E13-rodada2.md`):
  - os 5 testes do épico 5 (`group-visibility-and-run-values:52`, `preview-and-calculate:48`, `:72`, `:113`, `roles:42`) fixam o período em fevereiro de 2026 na Prévia e no Calcular, pelo `DATA_MONTH`, como o épico 6 (D105-global), em vez do padrão "Mês anterior", que depende da data de hoje;
  - `epic-6/defects-and-abort:97` e `epic-7/allowed-values:34` publicam pela API uma v2 com a mudança do rascunho antes de disparar o lote, porque desde o épico 10 o lote roda a versão publicada; o resto de cada teste (o aborto pelo limite de 0%; as UFs oferecidas no formulário do lote) continua com as asserções de hoje;
  - `epic-4/draft-version:9` aceita o `parameters` ausente como lista vazia no PUT e no GET seguinte (o back omite o campo não enviado desde a B133, e o teste do back aceita as duas formas; a redação do contrato é corrigida na B381), sem afrouxar as outras asserções da versão 8.
- Aceite: cada um dos 8 testes falha antes e passa depois no modo real, num banco recém-preparado com `FLUXO_CONNECTIONS_ALLOW_LOOPBACK=true`; `pnpm e2e:real --no-deps` dos arquivos mudados verde; `pnpm e2e` completo verde. Se a tarefa mexer em `e2e/support/`, também `pnpm e2e:visual`.

**F254 · Portão do épico 13**
- tipo: portao
- dep: F240, F241, F242, F243, F244, F245, F246, F247, F248, F249, F250, F251, F252, F253, F255, F256, F257, F258, F259, F268, F269, F270, F271, F272, F273, F274, F275, F276, F277, F278, F279, F280, F281, F282
- modelo: sonnet
- Aceite: o mesmo da F223, com as telas do épico 13 provadas pelo `pnpm e2e:visual`.

### Épico 14 — Propagação para os dependentes

A especificação está no plano do back (`../backend/docs/plano.md`, Contratos, "Propagação para os dependentes (épico 14)", blocos P1 a P8 e o roteiro da campanha). **A** é o workflow de origem, **B** usa o resultado de A, e **C** usa o de A e o de B. As decisões E14-1 a E14-22 e E14-29 a E14-31, em forma curta:

*Quem aparece na lista*
- **E14-1, um nível por vez (negócio):** a lista de A traz só quem usa A direto; C aparece na de B depois que B entregar.
- **E14-2, o dependente é um par:** workflow B e escopo de B; a base é a execução real terminada mais nova do par.
- **E14-3, de onde se propaga:** da execução real terminada mais nova que entregou o escopo; senão, `409 not_propagatable`.
- **E14-4, "em dia" (negócio):** só conta a execução de B que releu todos os registros.
- **E14-5 e E14-6, o estado de cada item:** `status`, `reason` e a mensagem vêm da API (P3); só `ready` pode ser escolhido.

*Cadeia, losango e pedido*
- **E14-7 e E14-8 (negócio):** com B pronto ou pendente, C espera; com B impedido, C segue e avisa. Nada dispara sozinho.
- **E14-9 a E14-11, o pedido:** até 20 itens; cada um é criado ou recusado sozinho; repetir é seguro.

*Confirmação, Estado e acesso*
- **E14-12 (negócio):** se A entregou de novo depois do cálculo, a confirmação de B é `409 reprocessing_outdated`, com `outdated_origin`.
- **E14-13 a E14-15:** a confirmação vence como hoje; a lista mostra as duas versões de B; o registro que falhou em A deixa o de B com a entrega anterior.
- **E14-16 a E14-18:** o agendamento não muda; B com Estado segue as regras de hoje; simulação não propaga.
- **E14-19 a E14-22:** `executions.view` para ver e `executions.reprocess` para pedir e confirmar; um evento de auditoria por reprocessamento; nenhum tipo novo no sino; outro tenant é `404`.

*Acabamentos*
- **E14-29 (D252):** a lista em `inputs` do Calcular vem cortada em 100, com o total em `inputs_truncated`.
- **E14-30 (D260):** só no back.
- **E14-31 (D271):** a cascata com uma lista lida depois do Estado é recusada no pedido, com `cascade_list_unavailable`.

*Decisões só do front*
- **E14-40, onde fica cada coisa:** `executions/propagation/` (novo) tem a seção, o diálogo, as consultas e os textos. O `ExecutionPanel.tsx`, que já tem 772 linhas, só monta a seção. O resto entra nas pastas que já existem.
- **E14-41, a seção Dependentes:** fica no painel da execução, logo depois de "Reprocessamentos". Só é pedida numa execução `batch`, `reprocessing` ou `failure_retry`, em `completed` ou `completed_with_errors`. Uma lista vazia não mostra a seção: a maioria dos workflows não tem dependente. Pelo mesmo motivo, a primeira busca não desenha esqueleto.
- **E14-42, quando a execução deixa de ser a mais nova:** na primeira busca, `409 not_propagatable` não mostra nada. Se a lista já estava na tela, ela dá lugar ao texto da API, com **Abrir execução** para a mais nova.
- **E14-43, a escolha é da pessoa:** nenhuma caixa vem marcada.
- **E14-44, o diálogo:** o pedido passa por um diálogo, que diz o que vai rodar e que nada é entregue sem confirmação. O resultado do pedido aparece no mesmo diálogo.
- **E14-45, mensagens:** o motivo de um item, o de uma recusa e o texto de um erro vêm da API, sem cópia no front. Os textos daqui são só os da própria tela.
- **E14-46, atualização:** a lista é pedida de novo ao voltar para a tela, depois de um pedido, e a cada 30 s enquanto houver item `pending` e a aba estiver visível. Não usa os 2 s do painel, porque cada busca calcula até 20 planos no servidor.

*Fica para depois:* o estado de um workflow usado por outro (épico 16) e propagar a cadeia inteira de uma vez.

**F260 · Tipos da API do épico 14**
- tipo: contrato
- dep: B370, F254
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/support/contract-schema.ts`, `e2e/support/contract-schema.spec.ts`. Pela D47, só para o ajuste mínimo de tipo do contrato novo, também os componentes e testes que o `pnpm typecheck` apontar: o mapa de tipos de evento da auditoria, com rótulo provisório; e os exemplos de execução e de trace dos testes, com `propagated_from` nulo e `inputs_truncated` vazio.
- Fazer:
  - gerar os tipos do contrato da B370 (`pnpm generate:api`);
  - recopiar os exemplos do contrato para o contrato simulado do e2e, com os da lista, os do pedido e os dos três erros da P5;
  - não mascarar nada com `?? null` nem `?? {}`: os dois campos são obrigatórios na resposta;
  - (D47) fora das pastas de tipos, o ajuste é só de tipo, sem comportamento novo. O relatório lista os arquivos tocados e os rótulos provisórios.
- Aceite: `pnpm typecheck` e o `contract-examples` verdes; o `pnpm e2e` dos épicos 4 a 13 verde no simulado.

**F261 · Dependentes no painel da execução**
- dep: F260
- modelo: sonnet
- arquivos: `packages/react/src/executions/propagation/` (novo), `packages/react/src/executions/detail/ExecutionPanel.tsx` (só montar a seção e receber `onOpenWorkflow`), `packages/react/src/executions/detail/ExecutionPanel.propagation.test.tsx` (novo), `packages/react/src/executions/index.ts`, (D538, D539) `e2e/support/propagation-stub.ts` (novo) e, só para registrar esse stub em uma linha, `e2e/epic-6/support/simulation.ts`, `e2e/epic-7/support/simulation.ts`, `e2e/support/versions-simulation.ts`, `e2e/support/states-simulation.ts` e `e2e/support/dependencies-simulation.ts`, (D542) `packages/react/src/executions/api/executions.test-support.tsx` (só o padrão de lista de dependentes vazia)
- Fazer (E14-1 a E14-11, E14-14, E14-15, E14-40 a E14-46; P2 a P5):
  - a seção **Dependentes**, depois de "Reprocessamentos" `[CONFERIR DEPOIS DO CK13]` (a ordem das seções, com a **Dependências** da F248). No topo, "O resultado fica guardado até {data e hora}.", quando `result_expires_at` não é nulo;
  - com `failed_records` acima de 0, o aviso "{n} registros de {A} falharam: os registros que dependem deles ficam com a entrega anterior."; com 1, "1 registro de {A} falhou: os registros que dependem dele ficam com a entrega anterior.";
  - com `removed_records` acima de 0, o aviso "{n} registros saíram do resultado de {A}. Nos dependentes, eles contam como não encontrados."; com 1, "1 registro saiu do resultado de {A}. Nos dependentes, ele conta como não encontrado.";
  - uma linha por item: o nome do workflow, os parâmetros (com o `parametersSummary` da lista), o estado e a mensagem da API. Os estados: `ready` é "Pronto", `pending` é "Pendente", `blocked` é "Impedido" e `up_to_date` é "Em dia", com o badge do estilos §7.4, e nunca só pela cor;
  - as versões: "Entregue com a v1; vai rodar a v2" quando são diferentes, e "Entregue com a v1" quando são iguais ou não há publicada. Com `delivered_version` nulo, só "Vai rodar a v2". Com `uses_state`, o texto "Usa Estado";
  - de um item `ready`: com `also_runs`, "Também vai calcular {D}, sem entregar."; com `stays_behind`, "{B} continua com o resultado anterior." com um nome e "{B} continuam com o resultado anterior." com dois ou mais (D543). Mais de um nome vai em lista, com vírgula e "e";
  - os links: com `related_execution`, **Abrir execução**. O nome do workflow é um link quando a tela recebe `onOpenWorkflow`, e texto quando não recebe. Os nomes acessíveis trazem o workflow ("Abrir execução de {B}");
  - a caixa de escolha só aparece nos itens `ready` e só para quem tem `executions.reprocess`. Nenhuma vem marcada. A escolha continua ao carregar mais, e um item que deixou de ser `ready` sai dela;
  - **Reprocessar dependentes**, com a contagem ao lado ("2 selecionados", "1 selecionado"). Sem nenhum, o botão fica desabilitado com o motivo "Selecione ao menos um dependente pronto."; com mais de 20, "Selecione até 20 por vez.". Quem não tem a permissão não vê o botão nem a contagem;
  - o diálogo "Reprocessar {n} dependentes?" (com 1, "Reprocessar 1 dependente?"): a lista dos selecionados, com as versões e os avisos de cada um, e o texto "O Fluxo simula primeiro. Nada é entregue sem a sua confirmação em cada um.". Botões **Voltar** e **Reprocessar dependentes**;
  - depois da resposta, o mesmo diálogo mostra "Reprocessamentos criados", cada um com **Abrir execução**, e "Não criados", cada um com a mensagem da API e o link quando houver `related_execution`. Um grupo vazio não aparece. Um botão **Fechar**. A escolha é limpa, e a lista, o painel e a lista de execuções são buscados de novo;
  - um erro do pedido inteiro fica no diálogo, com o texto da API, sem perder a escolha. `not_propagatable` fecha o diálogo e cai na E14-42. Uma falha de rede diz "Não foi possível concluir agora. Tente de novo em instantes.";
  - **Carregar mais dependentes**, pelo `next_cursor`. Na busca a cada 30 s, as páginas já carregadas são pedidas de novo, sem piscar;
  - um erro na primeira busca mostra a seção só com a nota de erro e **Tentar de novo**. Um erro numa atualização mantém a lista na tela, com a nota.
  - (D538 e D539, da D116 e da D117) um stub mínimo, no helper novo `e2e/support/propagation-stub.ts`, registrado em cada simulação que abre o painel da execução: a rota de dependentes responde lista vazia (pelo E14-11, sem seção), para os e2e do painel da execução não caírem em `unexpected`; a F264 troca o stub pelo ciclo completo. O verificador roda `pnpm e2e` e `e2e:visual`;
- Aceite: testes:
  - um por `reason` da P3, com a mensagem como veio da API, e os quatro estados; só os `ready` com caixa, e nenhuma marcada;
  - parte recusada, todas recusadas e todas criadas; um item recusado com o link do pendente;
  - os textos no singular e no plural; `also_runs` e `stays_behind` com um e com dois nomes; as versões iguais, diferentes e nula;
  - sem a permissão: a lista sem caixas e sem botão; zero e 21 selecionados, com o motivo ligado ao botão;
  - simulação, `dependency`, abortada e `awaiting_confirmation`: nenhuma busca; lista vazia e primeiro `409 not_propagatable`: nenhuma seção; o `409` com a lista na tela: o texto e o link;
  - a busca a cada 30 s só com item `pending`, e nenhuma com a aba escondida (relógio falso); ao voltar para a tela, uma busca;
  - pelo teclado, a escolha, o diálogo e o foco de volta ao botão; o leitor de tela recebe o resultado do pedido;
  - os testes do painel de hoje verdes, sem mudança de asserção.

**F262 · Reprocessamento propagado: origem, confirmação e auditoria**
- dep: F261
- modelo: sonnet
- arquivos: `packages/react/src/executions/detail/Lineage.tsx`, `packages/react/src/executions/detail/ExecutionPanel.tsx` (só montar a linha), `packages/react/src/executions/detail/Lineage.propagation.test.tsx` (novo), `packages/react/src/executions/diff/ConfirmDelivery.tsx`, `packages/react/src/executions/diff/messages.ts`, `packages/react/src/executions/diff/ConfirmDelivery.origin.test.tsx` (novo), `packages/react/src/audit/configuration/eventTypes.ts`, `packages/react/src/audit/configuration/detail.ts`, `packages/react/src/audit/configuration/detail.test.ts` e `packages/react/src/audit/configuration/ConfigurationEvents.test.tsx` (só acrescentar o evento novo)
- Fazer (E14-12, E14-14, E14-20; P4, P5, P8):
  - com `propagated_from`, o painel ganha a linha "Propagado de {A}, v{n}", abaixo de "Reprocessamento de …", com o link para a execução de A. A linha de hoje, da execução de origem, continua;
  - no `409 reprocessing_outdated` com `outdated_origin`, a faixa mostra o texto da API e os botões **Reprocessar**, **Abrir execução** (a de A) e **Cancelar**. Sem `outdated_origin`, a faixa é a de hoje;
  - um `outdated_origin` malformado cai no caso de hoje, sem o link. A leitura do corpo é conferida, como a de `cascade_needs_trace`;
  - **Reprocessar** faz o de hoje: cancela este e abre o diálogo do reprocessamento normal, que nasce sem `propagated_from`;
  - quem não pode confirmar vê o texto e **Abrir execução**, sem os outros dois botões;
  - na auditoria, o evento é "Reprocessamento propagado", em cinza, e entra no filtro de tipo. Os nomes do detalhe: `origin_workflow_id` "Id do workflow de origem", `origin_workflow_name` "Workflow de origem", `origin_version` "Versão da origem", `base_execution_id` "Execução refeita", `workflow_name` "Workflow" e `version` "Versão". O `origin_execution_id` já tem nome;
  - trocar o rótulo provisório da F260.
- Aceite: testes:
  - a linha com e sem o link, e ausente com `propagated_from` nulo;
  - a faixa nos dois casos do `reprocessing_outdated`, e o corpo malformado; o link abre A; **Cancelar** e **Reprocessar** seguem funcionando; o foco vai para a faixa, como hoje;
  - sem a permissão, só o texto e o link;
  - o evento na lista, no filtro e no detalhe, sem nenhum nome de campo cru;
  - `ConfirmDelivery.test.tsx` verde, sem mudança de asserção.

**F263 · Lista cortada no Calcular e a cascata recusada**
- dep: F260
- modelo: sonnet
- arquivos: `packages/react/src/editor/unit-run/UnitRunResult.tsx`, `packages/react/src/editor/unit-run/UnitRunResult.inputs-cut.test.tsx` (novo), `packages/react/src/editor/unit-run/unit-run.css`, `packages/react/src/states/cascade/CascadeDialog.tsx`, `packages/react/src/states/cascade/messages.ts`, `packages/react/src/states/cascade/messages.test.ts`, `packages/react/src/states/cascade/CascadeDialog.lists.test.tsx` (novo)
- Fazer (E14-29, E14-31; P5, P7):
  - no "Input" de um grupo e no de uma instância de componente, o valor cujo nome está em `inputs_truncated` ganha, embaixo, a nota "Mostrando 100 de 1.250 itens.", com o `itemsCutNote` que já existe. O número mostrado vem do valor: o tamanho da lista, ou o do texto JSON do campo `[]`. Se ele não abrir, a nota é "Lista cortada. O total é de 1.250 itens.";
  - sem nada cortado, o resultado é igual ao de hoje. O "Output" não muda;
  - a mesma tela mostra o trace guardado de um registro, em que `inputs_truncated` é sempre vazio: nenhuma nota;
  - `cascade_list_unavailable` entra no `isFinalSimulateError`: o diálogo mostra o texto da API e não oferece **Simular de novo**. Ele continua aberto, com o que foi preenchido;
  - ao mudar a execução de partida no diálogo, a recusa some e **Simular** volta, como nos outros dois erros finais;
  - a cascata que nasce `failed` com esse código já mostra `failure.message` na seção do Estado do painel. Só provar com teste, em `CascadeDialog.lists.test.tsx`, que a tela da cascata mostra a mensagem como veio.
- Aceite: testes:
  - a nota no grupo e na instância, com a lista declarada e com o campo `[]`; dois nomes cortados no mesmo bloco; um dentro do outro; o texto que não abre;
  - 0, 1 e 100 itens, sem nota;
  - a nota é lida junto com o valor pelo leitor de tela;
  - o `409 cascade_list_unavailable` com o texto da API e sem **Simular de novo**; outro erro segue com o botão;
  - os testes de `UnitRunResult` e de `CascadeDialog` de hoje verdes, sem mudança de asserção.

**F264 · Integração do épico 14: módulo, interface pública, simulado e glossário**
- dep: F261, F262, F263
- modelo: sonnet
- arquivos:
  - `packages/react/src/module/` (só a navegação do épico 14; `screens.tsx` já tem 868 linhas: o que entrar vai num arquivo novo da pasta);
  - `packages/react/src/index.ts` (só o que mudar de público);
  - `e2e/support/versions-simulation-propagation.ts` (novo), `e2e/support/simulated-api.ts` e `e2e/support/versions-simulation.ts` (só registrar), `e2e/support/versions-simulation-confirmation.ts` (só a conferência da origem), `e2e/support/versions-simulation-audit.ts` (só o evento);
  - `docs/glossario.md`, `docs/incorporacao.md`, `README.md`, `.changeset/`;
  - `e2e/visual/__screenshots__/`, só para as telas que mudam pelo épico.
  - (D547) `e2e/support/propagation-module.spec.ts` (novo), o spec ponta a ponta do módulo simulado pedido no aceite, como a F251 fez em `dependencies-module.spec.ts`.
- Fazer:
  - ligar no módulo: **Abrir execução** de B e de A pelo endereço, e o nome do workflow de um dependente, que abre o workflow pela mesma navegação do link da descrição `[CONFERIR DEPOIS DO CK13]` (o nome do que a F251 criou);
  - na API simulada, o ciclo inteiro, sobre as dependências simuladas da F251 `[CONFERIR DEPOIS DO CK13]` (a classe que guarda as origens de cada execução): a lista com a ordem da P3, o pedido com criados e recusados, a confirmação de B e a lista depois dela, a origem que entregou de novo e o resultado vencido pelo relógio da simulação;
  - na simulação, o Calcular corta `inputs` em 100, e o pedido da cascata responde `cascade_list_unavailable`, com os exemplos do contrato;
  - trocar os rótulos provisórios da F260 que sobrarem; o relatório confirma que não ficou nenhum;
  - os nomes novos no glossário, os mesmos da B370; no `incorporacao.md`, o que muda na interface pública; um changeset `minor`;
  - (D258) antes de regravar uma imagem de referência, olhar o diff de **cada** captura que mudou e anotar o motivo no relatório. Uma diferença sem motivo conhecido não é regravada: vira achado, com a captura.
- Aceite:
  - um teste de ponta a ponta no módulo simulado: reprocessar A, confirmar, escolher B em **Dependentes**, pedir, abrir o reprocessamento de B, confirmar, e ver B "Em dia" e C "Pronto" na lista de A;
  - as respostas simuladas passam no schema do contrato;
  - a execução de A e a de B pela URL direta, com e sem `executions.reprocess`;
  - `pnpm typecheck`, `pnpm lint`, `pnpm build` e o `pnpm e2e` dos épicos 4 a 13 verdes.

**F265 · Testes ponta a ponta do épico 14**
- dep: F264, F266
- modelo: sonnet
- arquivos: `e2e/epic-14/` (nova), `e2e/support/`, `e2e/visual/`, `README.md`
- Fazer: os passos 1 a 14 e 16 a 18 do roteiro da propagação, pela tela, no modo simulado. A lista abaixo é o mínimo (D30):
  - corrigir A e ver a lista: Rede "Impedido" com o motivo, B "Pronto" com as duas versões, e C "Impedido" à espera de B;
  - pedir B pelo diálogo, ver que nada foi entregue, o diff com 5 mudados, 13 iguais e 2 com falha, e a nota 7 de 38.70 para 43.98;
  - outra pessoa pede o mesmo B com a lista antiga na tela: "Não criados", com o link do pendente;
  - confirmar B e seguir a cadeia até C, pela lista de B;
  - A entrega de novo com B à espera: a recusa na faixa, **Abrir execução**, e **Reprocessar**;
  - o resultado vencido e a confirmação vencida, pelo relógio da simulação;
  - reprocessar só a nota 7 de B: B continua "Pronto";
  - papéis: o Operador pede e confirma; o Auditor vê a lista sem caixas e sem botão;
  - a auditoria com "Reprocessamento propagado" e o detalhe; o Calcular com 101 itens num grupo; a cascata recusada;
  - as telas no `pnpm e2e:visual`, nos dois temas e nas larguras do estilos §15, inclusive incorporado: a seção **Dependentes** com os quatro estados; o diálogo antes e depois do pedido, com uma parte recusada; o reprocessamento propagado com a recusa da origem; a nota do corte no Calcular; a cascata recusada;
  - **no modo real:** cada spec cria as próprias cópias da "— origem", do "— fechamento por nota" e, quando usa, dos outros dois, com as versões publicadas pelo ajudante do épico 10. Motivo: o que a lista mostra depende de tudo o que já rodou no período;
  - **no modo real:** os números são comparados com o `expected_propagation.py` pelo `FLUXO_BACKEND_DIR`. Os passos 12 e 13 (o que vence) e a cascata recusada ficam só no simulado e nos testes do back.
  - (D548, da F264) o **Reprocessar** da API simulada respeita `result_keys`: reprocessar só a nota 7 de B deixa B "Pronto" depois de confirmar (E14-4), e não "Em dia"; prova: o passo no spec do épico 14;
  - (D549, da F264) a conferência da origem e a busca da execução mais nova na API simulada contam também `failure_retry` (E14-12); prova: um caso com a origem entregue por um `failure_retry`;
  - (D550, da F264) a rota de cascata simulada só responde `cascade_list_unavailable` para os ids semeados por `seedPropagation()`; os outros seguem o comportamento anterior; prova: um teste com um id não semeado;
  - (D551, da F264) o Calcular cortado e a cascata recusada também são provados pela tela (o texto e o estado do botão), não só por `fetch`;
  - (D552, da F264) o stub de `e2e/support/propagation-stub.ts` fica de vez nas simulações dos épicos 6 e 7, em `states` e em `dependencies`, que abrem o painel e não têm propagação; o cabeçalho do arquivo passa a dizer isso, sem citar a F264;
- Aceite:
  - `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 13 verdes;
  - **o ensaio no modo real é feito aqui, antes do portão:** os testes de `e2e/epic-14/` rodam com `pnpm e2e:real` (2 workers, `--trace on`) contra a `main` do back, já com a B380, num banco e num bucket próprios e numa janela combinada com a global;
  - o relatório traz a tabela de diferenças entre a simulação e o back, rota por rota, tirada dos traces. A diferença da simulação é corrigida aqui. A falha que é do produto não é contornada no teste: vai para a global, com o trace, e ela decide a tarefa;
  - a tarefa fecha com cada teste do ensaio verde, ou com a causa e o dono da falha registrados pela global.

**F266 · Manutenção do épico 14 (achados médios e baixos)**
- dep: F264, B381
- modelo: sonnet
- arquivos: (D510) `packages/react/package.json` e `pnpm-lock.yaml` (só o provedor de cobertura do vitest), `packages/react/vite.config.ts` (só o bloco `coverage`), `README.md` da raiz, (D511) `e2e/epic-13/navigation.spec.ts` (só a limpeza), (D513) `e2e/visual/dependencies-screens.spec.ts` (só a captura da gaveta do bloqueado), (D529) `e2e/epic-11/needs-you-and-search.spec.ts` (só a asserção final do primeiro teste), (D530) os specs dos épicos 4, 5 e 6 que procuram os workflows do `prepare-local` na lista (só a busca do workflow), (D540) `packages/react/src/executions/detail/StateSection.tsx` (só o `FINAL_CASCADE_CODES`) e o teste dele, (D544 a D546) `packages/react/src/executions/propagation/` e `packages/react/src/executions/detail/ExecutionPanel.propagation.test.tsx`
- Fazer (a global acrescenta itens aqui, até 15): a lista nasce vazia. Um item por achado, com a tarefa de origem entre parênteses e a decisão escrita. Passando de 15, a global abre outra tarefa.
  - (D510, do portão F254) o vitest ganha o provedor de cobertura (`@vitest/coverage-v8`), e `pnpm --filter @fluxo/react test --coverage` mede a porcentagem por linhas; os portões seguintes passam a registrar o número;
  - (D510, do portão F254) o `README.md` da raiz deixa de dizer "só scaffold" e descreve em poucas linhas o que o front já entrega e como rodar (`pnpm dev`, `pnpm e2e`, `pnpm e2e:visual`, `pnpm e2e:real`), em pt-BR;
  - (D511, da F280) em `e2e/epic-13/navigation.spec.ts:42`, o `release()` roda num `finally` (ou `afterEach`), para que uma falha no modo real não deixe o dataset "Dataset em uso e2e …" nem os rascunhos das cópias;
  - (D513, do portão F254) a captura da gaveta do registro bloqueado em `e2e/visual/dependencies-screens.spec.ts` deixa de ser instável: espera os blocos de cima terminarem de carregar antes do clique e fixa a rolagem do fundo, sem aumentar a tolerância da comparação; prova: o arquivo roda 10 vezes seguidas no `e2e:visual` sem falha;
  - (D529, da F281) a asserção de que a cópia saiu do "Precisa de você" passa a valer mesmo com mais de 10 alertas pendentes (a lista corta em 10, `home/NeedsYou.tsx:121`): conferir também pela leitura dos alertas na API que não há alerta da cópia, sem afrouxar a asserção da tela;
  - (D530, da integração do CK13) os specs dos épicos 4 a 6 acham os workflows do `prepare-local` mesmo quando eles saem da primeira página da lista (busca pelo nome ou carregando as páginas seguintes), para um `pnpm e2e:real` único num banco só passar; casos vistos: `epic-4/auditor-read-only`, `epic-5/accept-first-row`, `group-visibility:24`, `roles:71` e sete testes do épico 6;
  - (D540, da F263) `cascade_list_unavailable` entra no `FINAL_CASCADE_CODES` de `StateSection.tsx`: o painel deixa de oferecer "tentar de novo" para essa recusa; prova: um teste que falha antes (o botão aparece) e passa depois;
  - (D544, da F261) em `useKeptFocus`, o alvo do "Carregar mais" é limpo também quando a página carregada não é a última; se uma releitura tirar o botão com o foco nele, o foco vai para o título da seção; prova: teste que falha antes (o foco cai num item) e passa depois;
  - (D545, da F261) a lógica de `useKeptFocus.ts` volta para `DependentsSection.tsx` (a regra pede dois usos reais para um hook); o arquivo some e os testes continuam passando sem mudar asserção;
  - (D546, da F261) com o diálogo de confirmação aberto, se uma atualização tirar itens da escolha, uma região viva diz "{n} dependentes saíram da escolha porque deixaram de estar prontos." (com 1, "1 dependente saiu da escolha porque deixou de estar pronto."); se a escolha ficar vazia, o título vira "Nenhum dependente para reprocessar", o botão de confirmar fica desabilitado e só **Voltar** age; nunca aparece "Reprocessar 0 dependentes?"; prova: testes do singular, do plural e da escolha vazia;
- Aceite: um teste por item de código, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes. Sem item nenhum, a tarefa é fechada como "nada a fazer".

**F267 · Portão do épico 14**
- tipo: portao
- dep: F260, F261, F262, F263, F264, F265, F266
- modelo: sonnet
- Aceite: o mesmo da F254, com as telas do épico 14 provadas pelo `pnpm e2e:visual`. O ensaio da F265 é repetido no modo real contra a `main` do back, num banco e num bucket próprios e numa janela combinada com a global: todos os testes de `e2e/epic-14/` passam.

### Épico 15 — Assistência e observabilidade

A especificação está no plano do back (`../backend/docs/plano.md`, Contratos, "Assistência e observabilidade (épico 15)", blocos R1 a R5, O1, T1 a T4, A1, S1, E1, B1, U1 e o roteiro da campanha). Um checkpoint só para o épico 15. As decisões que chegam ao front, em forma curta:

*Sugestão de relacionamentos*
- **E15-1 (negócio):** um relacionamento liga dois datasets da mesma conexão por 1 a 4 pares de variáveis; só pré-preenche as ligações no editor.
- **E15-2 e E15-10:** a sugestão roda a pedido, numa fila no back; a rodada vai de `pending` a `completed` ou `failed`, com o motivo e o texto da API. Dataset de Excel é `422 dataset_not_suggestible`.
- **E15-4 a E15-6:** a origem é "Chave estrangeira declarada" (`foreign_key`, sem amostra) ou "Nomes parecidos" (`name_match`, com a amostra); a amostra é `verified`, `weak` ou `not_verified`.
- **E15-8 e D533 (negócio):** Confirmar (trocando só a cardinalidade), Descartar e Remover, com `datasets.manage`; a leitura com `connections.view`. A sugestão `weak` ou `not_verified` pode ser confirmada, com um aviso.
- **E15-9 (negócio):** ao escolher o dataset de um bloco de Fonte novo, o editor preenche a ligação pelo relacionamento confirmado que servir.
- **E15-11 e E15-12:** a seção **Relacionamentos** no detalhe do dataset, com páginas de 50.

*SQL livre, retenção e agendamentos*
- **E15-13:** o SQL livre está pronto desde o épico 3; entra só o e2e do DML recusado, com o texto do back.
- **E15-21, E15-25 a E15-27, D531 e D532 (negócio):** o trace fica 365 dias por padrão; expirado, as rotas da T2 respondem `410 trace_expired`; com trace `minimal`, os valores do diff duram o prazo do CSV.
- **E15-33 e E15-35 (negócio):** a `ScheduleList` traz `timezone`; o `PUT` do agendamento exige `revision`, e a diferente é `409 schedule_conflict`.

*Acabamentos do front*
- **E15-48:** cada `<dl>` ganha um título visível ligado por `aria-labelledby`.
- **E15-49:** depois de abrir um alerta do sino, o foco vai para o `h1` da tela de destino.
- **E15-50:** os filtros das execuções do workflow não zeram ao trocar de aba.
- **E15-51:** o sino trata o `409 notifications_busy` com o texto do back.
- **E15-52:** as sugestões da fórmula abrem depois de um espaço.
- **E15-53:** as saídas dos nós na gaveta usam o tipo declarado.
- **E15-54:** o `e2ePorts` pula as portas que o Chromium bloqueia.
- **E15-55:** o `docs/incorporacao.md` cita agendamentos, `TestCases` e `NotificationBell`.

*Decisões só do front*
- **E15-60, onde fica cada coisa:** `catalog/datasets/relationships/` (novo) tem a seção, as consultas e os textos. O `DatasetDetail.tsx` só monta a seção. O editor importa o que precisa pelo `catalog/index.ts`, como já faz com `useDatasetList`. A escolha da ligação é uma função pura, `editor/sources/source-block/relationshipLinks.ts`.
- **E15-61, acompanhar a rodada:** com `latest_run` `pending` ou `running`, a seção pede a rodada (`GET /v1/relationship-suggestion-runs/{id}`) a cada 2 s, só com a aba visível, até `completed` ou `failed`; no fim, a lista é pedida de novo.
- **E15-62, os avisos de confirmar (D533):** com `weak`, "Só {n}% dos valores foram encontrados do outro lado. Confirme só se tem certeza."; com `not_verified`, "Esta ligação não foi conferida nos dados. Confirme só se tem certeza." O botão Confirmar continua habilitado.
- **E15-63, mensagens:** o motivo da falha da rodada, o texto de um erro e o do `410` vêm da API, sem cópia no front. Os textos daqui são só os da própria tela.

*Fica para depois:* tela de administração do prazo do trace; relacionamento entre conexões ou com Excel; ver os spans da telemetria dentro do Fluxo.

**F283 · Tipos da API do épico 15**
- tipo: contrato
- dep: B394, F267
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/support/contract-schema.ts`, `e2e/support/contract-schema.spec.ts`. Pela D47, só para o ajuste mínimo de tipo do contrato novo: `packages/react/src/executions/schedules/queries.ts` e `packages/react/src/executions/schedules/ScheduleList.tsx` (só mandar a `revision` que o agendamento já traz), `packages/react/src/executions/schedules/schedules.test-support.tsx` (só `timezone` e `revision` nos exemplos), `packages/react/src/executions/api/executions.test-support.tsx` (só os três campos novos da `Execution`), `packages/react/src/executions/diff/DeliveryDiff.test.tsx` e `packages/react/src/executions/diff/DeliveryDiff.storage.test.tsx` (só `values_expired_at` nulo), `packages/react/src/audit/configuration/eventTypes.ts` e `packages/react/src/audit/configuration/detail.ts` (só os quatro eventos novos, com rótulo provisório), `e2e/support/history-simulation.ts` (só `timezone` e `revision` dos agendamentos simulados) e `e2e/support/versions-simulation-executions.ts` (só os três campos novos da `Execution` simulada)
- Fazer:
  - gerar os tipos do contrato da B394 (`pnpm generate:api`);
  - recopiar os exemplos do contrato para o contrato simulado do e2e, com os das rotas de relacionamento, o `410 trace_expired` (os dois textos), o `409 schedule_conflict` e os quatro eventos;
  - não mascarar nada com `?? null` nem `?? false`: os campos novos são obrigatórios na resposta;
  - o `PUT` do agendamento passa a mandar a `revision` que a lista ou o diálogo já têm. O `409 schedule_conflict` e o texto são da F287;
  - (D47) fora das pastas de tipos, o ajuste é só de tipo, sem comportamento novo. O relatório lista os arquivos tocados e os rótulos provisórios.
- Aceite:
  - `pnpm typecheck` e o `contract-examples` verdes;
  - as respostas simuladas passam no schema do contrato, com `FLUXO_BACKEND_DIR=C:/dev/fluxo-calculo/backend`;
  - mudou `e2e/support/`: o `pnpm e2e` dos épicos 4 a 14 e o `pnpm e2e:visual` verdes no simulado.

**F284 · Catálogo: seção Relacionamentos**
- dep: F283
- modelo: sonnet
- arquivos: `packages/react/src/catalog/datasets/relationships/` (novo), `packages/react/src/catalog/datasets/DatasetDetail.tsx` (só montar a seção), `packages/react/src/catalog/datasets/DatasetDetail.relationships.test.tsx` (novo), `packages/react/src/catalog/datasets/index.ts` e `packages/react/src/catalog/index.ts` (só exportar `useConfirmedRelationships` e o tipo), `packages/react/src/audit/configuration/eventTypes.ts`, `packages/react/src/audit/configuration/detail.ts`, `packages/react/src/audit/configuration/detail.test.ts` e `packages/react/src/audit/configuration/ConfigurationEvents.test.tsx` (só os quatro eventos novos)
- Fazer (E15-8, E15-10 a E15-12, D533, E15-60 a E15-63; R1 a R5, U1):
  - a seção **Relacionamentos** no detalhe do dataset de tabela, view ou SQL. Em dataset de Excel, a seção não aparece;
  - **Sugerir relacionamentos** (sem nenhuma rodada) ou **Sugerir de novo** (com `force: true`), só para quem tem `datasets.manage`;
  - com a rodada em andamento: "Procurando relacionamentos…" e "{n} candidatos conferidos." (com 1, "1 candidato conferido."), com `aria-live="polite"`. O botão fica desabilitado com o motivo "Já há uma busca em andamento.";
  - a rodada `failed` mostra o `message` da API, com **Sugerir de novo**;
  - duas abas: **Sugeridos e confirmados** (sem `status`) e **Descartados** (`status=dismissed`), com **Carregar mais** pelo `next_cursor`;
  - cada item: "{variáveis do lado N} → {dataset do lado 1} ({variáveis do lado 1})", a origem ("Chave estrangeira declarada" ou "Nomes parecidos"), a confiança ("Alta" ou "Média"), a cardinalidade ("Muitos para um" ou "Um para um") e a amostra:
    - `verified` e `weak`: "98% encontrados, 2% nulos, 3,2 linhas por chave, até 12", com os números da API em pt-BR;
    - `not_verified`: "Não verificado: a consulta passou de 5 s ou falhou.";
    - `not_needed`: nada;
  - um item confirmado tem o badge "Confirmado" (estilos §7.4, nunca só pela cor) e **Remover**; um sugerido, **Confirmar** e **Descartar**; quem não tem `datasets.manage` não vê nenhum botão;
  - **Confirmar** abre um diálogo com a escolha da cardinalidade (a da sugestão vem marcada) e o aviso da E15-62 quando a amostra é `weak` ou `not_verified`. Botões **Voltar** e **Confirmar**;
  - **Remover** pede confirmação: "Remover este relacionamento? Uma nova busca pode sugeri-lo de novo.";
  - depois de cada decisão, a lista é pedida de novo; o item sai de uma aba e aparece na outra;
  - `409 relationship_already_decided` e `409 relationship_not_confirmed` mostram o texto da API e pedem a lista de novo; uma falha de rede diz "Não foi possível concluir agora. Tente de novo em instantes.";
  - `useConfirmedRelationships(datasetId)` exportado para o editor (F285): `status=confirmed`, todas as páginas;
  - na auditoria, os rótulos finais (trocando os provisórios da F283): `relationship_confirmed` "Relacionamento confirmado", `relationship_dismissed` "Relacionamento descartado", `relationship_removed` "Relacionamento removido" e `trace_retention_changed` "Prazo do trace alterado", em cinza, no filtro de tipo. Os nomes do detalhe: `relationship_id` "Id do relacionamento", `many_dataset_id` "Dataset do lado N", `one_dataset_id` "Dataset do lado 1", `cardinality` "Cardinalidade", `origin` "Origem" e `days` "Prazo (dias)", com nulo como "Padrão do ambiente".
- Aceite: testes:
  - um por estado da rodada (`pending`, `running`, `completed`, `failed` com cada motivo), com o texto da API;
  - a busca a cada 2 s até terminar, e nenhuma com a aba escondida (relógio falso);
  - cada `sample.status`, com os números em pt-BR;
  - Confirmar e Descartar tiram o item da lista e o põem na outra; a cardinalidade trocada vai no corpo;
  - o aviso da E15-62 com `weak` e com `not_verified`, e nenhum com `verified` ou FK;
  - cada código de erro com o texto da API;
  - sem `datasets.manage`: só leitura, sem botões; dataset de Excel: sem seção;
  - os quatro eventos na lista, no filtro e no detalhe, sem nenhum nome de campo cru;
  - os testes de `DatasetDetail` e da auditoria de hoje verdes, sem mudança de asserção.

**F285 · Editor: fonte nova com a ligação preenchida**
- dep: F284
- modelo: sonnet
- arquivos: `packages/react/src/editor/canvas/NewSourceDialog.tsx`, `packages/react/src/editor/canvas/messages.ts` (só os textos novos), `packages/react/src/editor/sources/source-block/newSource.ts`, `packages/react/src/editor/sources/source-block/NewSourceFields.tsx`, `packages/react/src/editor/sources/source-block/relationshipLinks.ts` (novo), `packages/react/src/editor/sources/source-block/relationshipLinks.test.ts` (novo), `packages/react/src/editor/canvas/NewSourceDialog.relationships.test.tsx` (novo), `packages/react/src/editor/sources/index.ts` (só exportar)
- Fazer (E15-9, E15-60):
  - `relationshipLinks(draft, newDatasetId, confirmed) -> RelationshipProposal[]`: função pura. Serve o relacionamento cujo outro lado é um dataset já lido no rascunho (fonte do lote ou outra fonte) e cuja variável de cada par já é uma saída exposta daquela fonte;
  - a proposta traz os `links` (variável do workflow → `column_variable_id` do dataset novo) e o modo: dataset novo do lado 1 → Linear; do lado N → Múltiplo;
  - com mais de uma que sirva, a primeira é a de maior confiança (FK primeiro, depois pontuação); as outras ficam numa lista "Outros relacionamentos que servem", para escolher;
  - no diálogo "Incluir bloco Fonte", ao escolher o dataset, a busca dos confirmados (`useConfirmedRelationships`); com proposta, o modo e a ligação vêm preenchidos e a nota "Ligação preenchida pelo relacionamento confirmado `{lado N} → {lado 1}`." aparece;
  - a pessoa pode mudar tudo; nada é salvo até ela salvar o rascunho;
  - sem proposta, ou com a busca falhando, o diálogo é o de hoje, sem nota e sem erro.
- Aceite: testes:
  - os casos da E15-9 um a um: lado 1 → Linear; lado N → Múltiplo; dois que servem, com a lista dos outros; nenhum que sirva; variável não exposta; o outro lado fora do rascunho;
  - trocar o modo ou a ligação depois do preenchimento vale, e a nota some;
  - o rascunho salvo não muda até salvar (o fake da API não recebe gravação);
  - a nota é lida pelo leitor de tela;
  - os testes do `NewSourceDialog` e do `newSource` de hoje verdes, sem mudança de asserção.

**F286 · Trace expirado e diff sem valores**
- dep: F283
- modelo: sonnet
- arquivos: `packages/react/src/executions/records/ExecutionRecords.tsx`, `packages/react/src/executions/records/RecordSelection.tsx` (só esconder Ignorar), `packages/react/src/executions/records/RecordTraceDrawer.tsx` (só o `410`), `packages/react/src/executions/records/messages.ts`, `packages/react/src/executions/diff/DeliveryDiff.tsx`, `packages/react/src/executions/diff/messages.ts`, `packages/react/src/executions/comparison/ReferenceComparison.tsx` (só o `410`), `packages/react/src/executions/comparison/messages.ts`, `packages/react/src/executions/dismissals/DismissDialog.tsx` (só o `410`), `packages/react/src/states/cascade/CascadeRecords.tsx`, `packages/react/src/states/cascade/messages.ts`, `packages/react/src/executions/detail/ExecutionPanel.tsx` (só esconder Reprocessar falhas e a linha do prazo), `packages/react/src/executions/detail/messages.ts`, `packages/react/src/executions/records/ExecutionRecords.expired.test.tsx`, `packages/react/src/executions/diff/DeliveryDiff.values-expired.test.tsx`, `packages/react/src/states/cascade/CascadeRecords.expired.test.tsx` e `packages/react/src/executions/detail/ExecutionPanel.trace-expiry.test.tsx` (novos)
- Fazer (E15-25 a E15-27, D532, E15-63; T2 a T4):
  - no painel, com a execução final e `trace_expired` falso: "Trace guardado até {data}."; com `trace_expired`: "O trace desta execução expirou em {data}.";
  - com `trace_expired`, a aba de registros troca a lista por "O trace desta execução expirou em {data}." e esconde **Ignorar** e **Reprocessar falhas**. O CSV segue com o prazo próprio;
  - um `410 trace_expired` recebido de qualquer rota da T2 (registros, registro, ignorar, diff, registros do diff, comparação, registros da cascata) mostra o `detail` da API no lugar do conteúdo, sem **Tentar de novo**, e esconde as ações daquele bloco;
  - o diff com `values_expired_at`: as contagens e a lista de chaves com a classe, sem a coluna de valores, e o aviso "Os valores desta comparação não ficam guardados com o trace mínimo depois de {n} dias.", com `n` = os dias entre o fim da execução e `values_expired_at`;
  - sem `values_expired_at`, o diff é o de hoje.
- Aceite: testes:
  - cada rota com `410` mostra o texto da API e esconde as ações;
  - a execução não final sem linha do prazo; a final com "Trace guardado até"; a expirada sem Ignorar nem Reprocessar falhas;
  - o diff com `values_expired_at` mostra as contagens, as chaves e o aviso, sem nenhum valor;
  - os testes dos registros, do diff, da comparação, de ignorar, da cascata e do painel de hoje verdes, sem mudança de asserção.
- Série com a F288 (`RecordTraceDrawer.tsx` e `ReferenceComparison.tsx`).

**F287 · Agendamentos: fuso e versão**
- dep: F283
- modelo: sonnet
- arquivos: `packages/react/src/executions/schedules/ScheduleList.tsx`, `packages/react/src/executions/schedules/ScheduleDialog.tsx`, `packages/react/src/executions/schedules/queries.ts`, `packages/react/src/executions/schedules/format.ts`, `packages/react/src/executions/schedules/messages.ts`, `packages/react/src/executions/schedules/ScheduleConflicts.test.tsx`, `packages/react/src/executions/schedules/ScheduleList.test.tsx`, `packages/react/src/executions/schedules/ScheduleDialog.test.tsx`, `packages/react/src/executions/schedules/schedules.test-support.tsx`
- Fazer (E15-33, E15-35; A1):
  - o fuso vem do `timezone` da `ScheduleList`, também com a lista vazia; sai o uso do primeiro item (`ScheduleList.tsx:76-77`) e o texto "Horário do fuso configurado no sistema";
  - o diálogo de criar e o de editar mostram o fuso da lista;
  - o switch **Ativo** manda o corpo com a `revision` que a lista mostrou;
  - `409 schedule_conflict`, no switch e no diálogo: mostra o texto da API e pede a lista de novo, como o `draft_conflict` (F128). O switch volta ao valor do servidor; o diálogo continua aberto com o que foi preenchido;
  - os testes de hoje que mudam: os de `ScheduleConflicts.test.tsx`, `ScheduleList.test.tsx` e `ScheduleDialog.test.tsx` que conferem o fuso do primeiro item ou o corpo do `PUT` (passam a esperar o `timezone` da lista e a `revision` no corpo).
- Aceite: testes:
  - lista vazia mostra o fuso do contrato;
  - o switch com `revision` velha mostra o texto e não desfaz a edição da outra pessoa (a lista nova mostra o horário dela);
  - o diálogo com `revision` velha mostra o texto e mantém o preenchido;
  - o `PUT` leva a `revision` certa nos dois caminhos.

**F288 · Acabamentos do front**
- dep: F286
- modelo: sonnet
- arquivos: (E15-48) `packages/react/src/editor/unit-run/UnitRunResult.tsx`, `packages/react/src/executions/comparison/ReferenceComparison.tsx`, `packages/react/src/executions/debug/ComponentBlocks.tsx`, `packages/react/src/executions/records/MultipleItems.tsx`, `packages/react/src/executions/records/RecordTraceDrawer.tsx`; (E15-49) `packages/react/src/notifications/NotificationBell.tsx`, `packages/react/src/module/NotificationBellSlot.tsx`, `packages/react/src/module/screens.tsx` (só o foco de chegada), `packages/react/src/module/focusOnArrival.ts` (novo); (E15-50) `packages/react/src/workflows/overview/WorkflowExecutions.tsx`; (E15-51) `packages/react/src/notifications/queries.ts`, `packages/react/src/notifications/presentation.ts`; (E15-52) `packages/react/src/formula/language.ts`, `packages/react/src/formula/FormulaEditor.parameters.test.tsx`; (E15-53) `packages/react/src/editor/unit-run/UnitRunResult.tsx` (só o tipo das saídas), `packages/react/src/executions/records/RecordTraceDrawer.tsx` (só o fallback); (E15-54) `scripts/e2e-ports.mjs`, `e2e/support/e2e-ports.spec.ts`; (E15-55) `docs/incorporacao.md`; e os testes novos de cada item, ao lado do arquivo
- Itens (8):
  - (E15-48) os 6 `<dl>` (`UnitRunResult.tsx:210` e `:305`, `ReferenceComparison.tsx:100`, `ComponentBlocks.tsx:186`, `MultipleItems.tsx:62`, `RecordTraceDrawer.tsx:380`) ganham um título visível (`h3` ou `h4`, conforme a hierarquia da tela) com `id`, ligado por `aria-labelledby`; o `aria-label` sai. Onde já há um título visível acima, ele ganha o `id`. Teste: cada `<dl>` tem nome acessível vindo do título, e nenhum `aria-label`;
  - (E15-49) a navegação que sai do sino passa `focusOnArrival`; a tela de destino foca o seu `h1` (com `tabIndex={-1}`) ao montar com esse sinal, pelo `focusOnArrival.ts`, chamado no `screens.tsx`. Teste por tela de destino (execução, versão, reprocessamento, agendamentos): o foco no `h1`; sem o sinal, o foco não muda;
  - (E15-50) o estado dos filtros sobe para o `WorkflowExecutions` (o `choices` da `ExecutionList`); trocar para Agendamentos e voltar mantém os filtros; trocar de workflow zera. Teste dos dois casos;
  - (E15-51) "Marcar como lido" e "Marcar todos" com `409 notifications_busy` mostram o texto da API ("Os alertas estão sendo atualizados. Tente de novo em instantes."), sem fechar o sino. Teste dos dois botões;
  - (E15-52) os gatilhos passam a `['@', '.', ' ']`. Depois de um espaço, a lista abre só com o que cabe ali: depois de `onde`, as variáveis do item; depois de um operando, os operadores (`=`, `<>`, `>`, `>=`, `<`, `<=`, `e`, `ou`). Lista vazia não abre. O teste `FormulaEditor.parameters.test.tsx:64` passa a esperar `['@', '.', ' ']`;
  - (E15-53) as saídas dos nós no `UnitRunResult` usam o tipo declarado da saída do nó, Tabela de Decisão incluída: "fator 0.05" sai "0,05". O fallback da gaveta (`RecordTraceDrawer.tsx:365`) recebe os tipos por propriedade; sem eles, continua cru. Teste dos dois;
  - (E15-54) o `e2ePorts` pula 6566, 6665 a 6669 e 6697. Teste: nenhuma dessas sai para 5.000 nomes de worktree;
  - (E15-55) uma seção em `docs/incorporacao.md` para agendamentos, `TestCases` e `NotificationBell`, com propriedades e exemplo, no formato das outras.
- Aceite: um teste por item de código, que falha antes e passa depois; `pnpm typecheck`, `pnpm lint` e `pnpm build` verdes. Muda a navegação (E15-49): só entra na `main` depois de um `pnpm e2e` completo sobre o código final (D499).

**F289 · Integração e testes ponta a ponta do épico 15**
- dep: F284, F285, F286, F287, F288
- modelo: sonnet
- arquivos: `e2e/epic-15/` (nova), `e2e/support/relationships-simulation.ts` (novo), `e2e/support/epic-15-simulation.ts` (novo: trace expirado, diff sem valores e revisão do agendamento), `e2e/support/simulated-api.ts` e `e2e/support/versions-simulation.ts` (só registrar), `e2e/visual/`, `docs/glossario.md`, `README.md`, `.changeset/`
- Fazer: os fluxos do plano global e os passos da campanha que têm tela, no modo simulado. A lista abaixo é o mínimo (D30):
  - pedir sugestões em "Campanha: itens", ver "Procurando relacionamentos…", confirmar a FK e a de nome igual, e descartar uma (fluxo do plano global);
  - confirmar uma `not_verified` com o aviso (D533);
  - montar uma fonte nova com "Campanha: notas" num rascunho com "Campanha: itens" no lote: modo Linear, ligação `nota_id` → `id` e a nota; calcular a nota 1 de fevereiro de 2026 (objetivo do épico);
  - criar um dataset de SQL livre com `DELETE FROM campanha.itens` e ver a recusa no campo, "O SQL não pode alterar dados nem estrutura.", sem dataset criado; trocar por um `SELECT` válido e criar (fluxo do plano global);
  - abrir os registros de uma execução com o trace expirado: o texto, sem Ignorar nem Reprocessar falhas; o diff com valores expirados;
  - desligar um agendamento com a revisão velha e ver o conflito; a lista vazia com o fuso;
  - abrir um alerta do sino e chegar com o foco no `h1` da tela;
  - papéis: o Auditor vê os relacionamentos sem Sugerir, Confirmar nem Descartar;
  - na simulação: a rodada que passa de `pending` a `completed` pelo relógio da simulação, o cache, o `410` dos dois textos e o `409 schedule_conflict`, com os exemplos do contrato;
  - as telas no `pnpm e2e:visual`, nos dois temas e nas larguras do estilos §15, inclusive incorporado: a seção Relacionamentos (procurando, com itens, vazia, só leitura); o diálogo de confirmar com o aviso; o diálogo da fonte nova com a nota; os registros expirados; o diff sem valores; o conflito do agendamento;
  - no glossário, os nomes novos, os mesmos da B394; um changeset `minor`;
  - (D258) antes de regravar uma imagem de referência, olhar o diff de **cada** captura que mudou e anotar o motivo no relatório. Uma diferença sem motivo conhecido não é regravada: vira achado, com a captura;
  - **no modo real:** o SQL livre com DML roda contra o back de verdade, e o texto é o dele (`catalog/domain/free_sql.py:53`); os relacionamentos usam um dataset próprio criado pelo spec; a expiração do trace fica só no simulado e nos testes do back.
- Aceite:
  - `pnpm e2e` e `pnpm e2e:visual` passam, com os épicos 4 a 14 verdes; as respostas simuladas passam no schema do contrato (`FLUXO_BACKEND_DIR=C:/dev/fluxo-calculo/backend`);
  - **o ensaio no modo real é feito aqui, antes do portão:** os testes de `e2e/epic-15/` rodam com `pnpm e2e:real` (2 workers, `--trace on`) contra a `main` do back, já com a B411, num banco e num bucket próprios e numa janela combinada com a global;
  - o relatório traz a tabela de diferenças entre a simulação e o back, rota por rota, tirada dos traces. A diferença da simulação é corrigida aqui. A falha que é do produto não é contornada no teste: vai para a global, com o trace, e ela decide a tarefa;
  - a tarefa fecha com cada teste do ensaio verde, ou com a causa e o dono da falha registrados pela global.

**F290 · Portão do épico 15**
- tipo: portao
- dep: F283, F284, F285, F286, F287, F288, F289
- modelo: sonnet
- Aceite: o mesmo da F267, com as telas do épico 15 provadas pelo `pnpm e2e:visual` e a revisão de interface pelo `estilos.md` (`../docs/estilos.md`, na raiz). O ensaio da F289 é repetido no modo real contra a `main` do back, num banco e num bucket próprios e numa janela combinada com a global: todos os testes de `e2e/epic-15/` passam.

### Épico 16 — Estado compartilhado

A especificação está no plano do back: `../backend/docs/plano.md`, "## Contratos", "Estado compartilhado (épico 16)" (blocos S1 a S8 e o roteiro da campanha). As tarefas daqui não repetem o contrato; citam o bloco. **A** é o workflow dono do estado; **B** depende de A e usa o estado de A. Um checkpoint só.

Decisões do épico 16 que chegam à tela ("(negócio)" marca o que muda o que a pessoa vê):
- **E16-1 (negócio):** B usa o estado de A quando A é origem de B; senão, o problema `state_from_other_workflow` com o texto novo, que a tela mostra como vem da API.
- **E16-3:** o editor de B não edita o estado de A.
- **E16-4:** `GET /v1/workflows/{id}/states?scope=usable`.
- **E16-5 (negócio):** `State.used_by`.
- **E16-8 (negócio):** `StatementOrigin.workflow`.
- **E16-9 a E16-12 (negócio):** a simulação de B parte do que a de A deixou; duas origens sem ordem dão `409 shared_state_without_order`, e o plano traz o item `blocked`.
- **E16-14 (negócio):** a cascata atravessa os workflows; os passos já trazem `workflow_name`.
- **E16-16 (negócio):** o motivo `shared_state` na lista de dependentes.
- **E16-17:** nenhuma permissão, rota nova de tela, sino nem evento.

Decisões só do front:
- **E16-30, fronteira:** o `editor/states` não importa a vertical `states`. Tudo o que o editor precisa vem do `queries.ts` dele.
- **E16-31, a escolha do estado (negócio):** o diálogo "Novo bloco de Estado" lista os estados com `useUsableStates(workflowId)`, chave `[...workflowStatesKey(id), 'usable', revision]`, com o `revision` do contexto do editor (`DraftEditor.tsx`). Os próprios aparecem como hoje; os de uma origem, como "{estado} · de {workflow}". "Novo estado…" continua criando no workflow aberto.
- **E16-32, propriedades do bloco (negócio):** com um estado de outro workflow, o painel mostra "Estado de {workflow}. Nome, tipo e valor inicial se mudam lá." e esconde "Editar estado". "Abrir estado" continua.
- **E16-33, tela do estado (negócio):** linha nova "Usado também por {B}, {C}", cada nome um link pelo `onOpenWorkflow` que a tela já recebe. Só aparece com `used_by` não vazio.
- **E16-34, extrato (negócio):** a origem vira "Execução 3f2a1c · {workflow}" só quando `origin.workflow.id` é diferente do dono do estado. Sem mudança nas linhas do próprio dono.
- **E16-35, cascata (negócio):** com dois ou mais `workflow_name` diferentes nos passos, o título de cada passo de execução ganha o nome do workflow, e a cascata mostra a nota "Os passos de {B} usam os valores que ele leu na época." (um `{B}` por workflow que não é o dono, em ordem de aparição). Com um nome só, nada muda.
- **E16-36, textos da API:** o `409 shared_state_without_order`, o item `blocked` e o motivo `shared_state` aparecem com o `message` da API, pelos caminhos genéricos de hoje (`SimulationDialog`, `executions/plan/messages.ts`, a lista da propagação da F261). Nenhum texto novo no front para eles.

*Fica para depois:* filtrar o extrato por workflow; mostrar no editor de B o valor atual do estado de A.

**F291 · Tipos da API do épico 16**
- tipo: contrato
- dep: B413, F290
- modelo: sonnet
- arquivos: `packages/react/src/api/generated/`, `e2e/support/contract.ts`, `e2e/support/contract-schema.ts`, `e2e/support/states-fixtures.ts` e `e2e/support/states-simulation.ts` (só `used_by: []` e `workflow` nos estados e nas linhas de hoje), (D47) os arquivos que o `pnpm typecheck` apontar, só com o ajuste de tipo
- Fazer:
  - `pnpm generate:api` contra o `contracts/openapi.yaml` da B413;
  - (D47) os campos obrigatórios novos (`State.used_by`, `StatementOrigin.workflow`) entram nos objetos de teste e nas respostas simuladas de hoje com `[]` e com o workflow dono (ou nulo no `adjustment`), sem mudar asserção;
  - o tipo do problema `SharedStateWithoutOrderProblem` e o motivo `shared_state` ficam disponíveis no `api`, sem uso na tela ainda.
- Aceite:
  - `pnpm typecheck` verde;
  - `pnpm test contract-examples` verde com os exemplos novos;
  - as respostas simuladas passam no esquema, com `FLUXO_BACKEND_DIR=C:/dev/fluxo-calculo/backend`;
  - mudou `e2e/support/`: `pnpm e2e` dos épicos 4 a 15 e `pnpm e2e:visual` verdes.

**F292 · Editor: estados das origens**
- dep: F291
- modelo: sonnet
- arquivos: `packages/react/src/editor/states/queries.ts`, `packages/react/src/editor/states/NewStateBlockDialog.tsx`, `packages/react/src/editor/states/StateBlockProperties.tsx`, `packages/react/src/editor/states/labels.ts`, `packages/react/src/editor/states/index.ts` (só exportar o hook), `packages/react/src/editor/states/states.test-support.tsx` (só os estados de origem), `packages/react/src/editor/states/NewStateBlockDialog.shared.test.tsx` (novo), `packages/react/src/editor/states/StateBlockProperties.shared.test.tsx` (novo)
- Fazer (E16-30 a E16-32; S1, S2):
  - `useUsableStates(workflowId)` com a chave da E16-31, que pede `scope=usable`; o `useWorkflowStates` de hoje não muda;
  - o diálogo usa o hook novo; o rótulo de um estado de origem é "{estado} · de {workflow}"; a ordem é a da API;
  - salvar o rascunho muda o `revision`, e a lista se refaz (uma dependência nova já traz os estados dela);
  - o painel de propriedades com um estado de outro workflow: a nota da E16-32, sem "Editar estado", com "Abrir estado";
  - os problemas do bloco aparecem como hoje, com o texto da API.
- Aceite:
  - o diálogo lista um próprio e um de origem, com os dois rótulos, e escolher o de origem grava o `state_id` dele no bloco;
  - sem dependência, só os próprios (a resposta simulada da API decide);
  - o `revision` novo faz um pedido novo; o mesmo `revision` não;
  - o painel: com estado próprio, igual a hoje (os testes de `StateBlockProperties.test.tsx` intactos); com estado de origem, a nota inteira e sem "Editar estado";
  - nenhum import de `states/` dentro de `editor/states/` (`pnpm lint` com as fronteiras);
  - os testes de `editor/states/` de hoje verdes, sem mudança de asserção.

**F293 · Tela do estado, extrato e cascata com dois workflows**
- dep: F291
- modelo: sonnet
- arquivos: `packages/react/src/states/detail/StateDetail.tsx`, `packages/react/src/states/detail/state-detail.css`, `packages/react/src/states/statement/Statement.tsx`, `packages/react/src/states/cascade/CascadeSteps.tsx`, `packages/react/src/states/cascade/CascadeResult.tsx`, `packages/react/src/states/cascade/format.ts`, `packages/react/src/states/cascade/messages.ts`, `packages/react/src/states/api/states.test-support.tsx` (só `used_by` e `workflow` com valores), `packages/react/src/states/cascade/cascade.test-support.ts` (só passos de dois workflows), `packages/react/src/states/detail/StateDetail.usedBy.test.tsx` (novo), `packages/react/src/states/statement/Statement.workflow.test.tsx` (novo), `packages/react/src/states/cascade/CascadeSteps.twoWorkflows.test.tsx` (novo), `packages/react/src/executions/simulation/SimulationDialog.sharedState.test.tsx` (novo), `packages/react/src/executions/propagation/` (da F261; só um teste novo do item `shared_state`)
- Fazer (E16-33 a E16-36; S2, S3, S5, S6, S7):
  - a linha "Usado também por" na tela do estado, com os links;
  - a origem do extrato com o workflow, pela regra da E16-34;
  - o nome do workflow no título do passo e a nota da E16-35;
  - nenhum código novo para o `409`, o item `blocked` e o `shared_state`: só os testes que provam que o texto da API aparece.
- Aceite:
  - "Usado também por" com um e com dois nomes; clicar num nome chama `onOpenWorkflow` com o `id` dele; com `used_by` vazio, a linha não existe;
  - o extrato com linhas do dono (texto de hoje) e de B ("Execução 3f2a1c · {B}"); o `adjustment` igual a hoje;
  - a cascata com passos de A e de B: os nomes nos títulos e a nota com {B}; com um workflow só, igual a hoje (os testes de `states/cascade/` intactos);
  - o `SimulationDialog` com o `409 shared_state_without_order` mostra o `message` inteiro da API e não cria nada;
  - a lista de dependentes com um item `shared_state` mostra o `message` da API e o item não pode ser escolhido;
  - os testes de `states/` e de `executions/` de hoje verdes, sem mudança de asserção;
  - muda a navegação (os links para o workflow): só entra na `main` depois de um `pnpm e2e` completo sobre o código final (D499).

**F294 · Integração do épico 16 e testes ponta a ponta**
- dep: F292, F293
- modelo: sonnet
- arquivos: `e2e/epic-16/` (nova), `e2e/support/shared-state-simulation.ts` (novo), `e2e/support/simulated-api.ts` e `e2e/support/states-simulation.ts` (só registrar o módulo novo), `e2e/visual/` (só as telas novas), `docs/glossario.md`, `README.md`, `.changeset/`
- Fazer:
  - o módulo simulado com os dois workflows da campanha ("— orçamento compartilhado" e "— bônus por nota"), o estado "Orçamento compartilhado", o `scope=usable`, o `used_by`, o extrato de 67 linhas, a simulação de B, o `409` e a cascata de dois passos, com os números do roteiro do back;
  - os fluxos do `plano-global.md` (épico 16): "A e B consomem o mesmo orçamento; um ajuste no estado mostra a cascata com os dois; a simulação de B parte do valor que a simulação de A deixou";
  - (D30) a lista mínima de `e2e/epic-16/`:
    1. no editor de B, o diálogo do bloco de Estado mostra "Orçamento compartilhado · de {A}", e o bloco grava sem problema;
    2. o painel do bloco mostra a nota da E16-32;
    3. simular B mostra 422,51 no resultado do estado, e a tela do estado continua sem valor;
    4. o extrato depois do lote mostra as linhas de B com o nome dele;
    5. a tela do estado mostra "Usado também por {B}", e o link abre B;
    6. a cascata manual com 2.600,00 mostra os dois passos com os nomes e a nota;
    7. simular Z (duas origens sem ordem) mostra o texto do `409`;
    8. a lista de dependentes do reprocessamento de A mostra B com o texto do `shared_state`;
  - (D258) as telas novas no `e2e/visual/`: o diálogo com um estado de origem, a tela do estado com "Usado também por" e a cascata de dois workflows;
  - glossário: estado compartilhado, usado também por;
  - o ensaio no modo real (`pnpm e2e:real`, 2 workers, `--trace on`) dos passos 1, 3, 4, 5 e 6 contra o back local, com a tabela das diferenças entre o simulado e o real no relatório.
- Aceite:
  - `pnpm e2e` com `epic-16/` verde, e os épicos 4 a 15 verdes;
  - `pnpm e2e:visual` verde com as telas novas;
  - o ensaio real sem diferença de número ou de texto; uma diferença vira item na F295 ou volta à global;
  - `pnpm typecheck`, `pnpm lint`, `pnpm test` e `pnpm build` verdes.

**F295 · Manutenção do épico 16 (achados médios e baixos)**
- dep: F294
- modelo: sonnet
- arquivos: (nasce vazia; a global escreve no `- arquivos:` os caminhos de cada item ao acrescentá-lo, D479)
- Fazer (a global acrescenta itens aqui, até 15): a lista nasce vazia. Um item por achado, com a tarefa de origem entre parênteses e a decisão escrita. Passando de 15, a global abre outra tarefa, por área.
- Aceite: um teste por item de código, que falha antes e passa depois. Sem item nenhum, a tarefa é fechada como "nada a fazer".

**F296 · Portão do épico 16**
- tipo: portao
- dep: F291, F292, F293, F294, F295, B422
- modelo: sonnet
- Aceite:
  - o mesmo da F290, com as telas do épico 16 provadas pelo `pnpm e2e:visual` e a revisão de interface pelo `estilos.md` (`../docs/estilos.md`, na raiz);
  - o ensaio da F294 é repetido no modo real contra a `main` do back, depois do portão B422.
