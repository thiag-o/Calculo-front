# 0107. O painel da instância importa as peças de `properties/` por arquivo, e o `PropertiesPanel` importa `component-instance/properties`

- **Status:** aceita, revisar no checkpoint (complementada por [0117](0117-versao-nova-da-dependencia-em-dependencies-version-notice.md): `dependencies/version-notice` também importa por arquivo, de `component-instance/version-notice`)
- **Data:** 2026-12-18
- **Quem decidiu:** orquestração (tarefa F214)
- **Relacionadas:** ADRs 0003, 0042, 0047, 0105, 0106 (complementa 0105 e 0047); plano E12-26; `editor/component-instance/properties/`, `editor/properties/PropertiesPanel.tsx`

## Contexto

Na F214 o painel de propriedades da instância de componente mora em `editor/component-instance/properties/`. Ele reaproveita peças de `editor/properties/` (campos com confirmação, rótulos, caminhos de problema, regra de nome). Ao mesmo tempo, o `PropertiesPanel` (em `properties/`) precisa montar esse painel quando o nó é `component`.

- A 0047 deixa outras sub-verticais importarem de `properties/index.ts`. Mas o `index.ts` reexporta o `PropertiesPanel`, que agora importa `component-instance/properties`. Se o painel da instância importasse o `index.ts`, haveria ciclo.
- A 0105 e a 0106 tratam o canvas e `groups`, não o `PropertiesPanel`. A 0059 manda as peças de fontes e grupos por render prop, mas o `Editor.tsx` não era da F214, e a F215 já tinha ligado `componentize/` por import direto (0106).

## Decisão

- **`component-instance/properties/` importa as peças de `editor/properties/` por arquivo** (`fields`, `labels`, `problemPaths`, `definition`), nunca pelo `index.ts` de `properties/`. É um sentido só: `component-instance/properties` → arquivos de `properties`.
- **`properties/PropertiesPanel.tsx` importa `editor/component-instance/properties`**, pela sub-pasta e não pelo `index.ts` de `component-instance`, e roteia `node.type === 'component'` para `ComponentProperties`. Sem render prop.
- Esses arquivos de `properties/` que o painel da instância usa ficam sem importar `component-instance`. Quem os mudar mantém essa folha.
- O painel da instância lê de `workflows` só pelo `index.ts` e só `useWorkflow` (0105), e a lista e a interface do componente vêm de consulta própria em `component-instance/properties|insert/queries.ts`, direto na `api/`, chave `['components', …]` (0105, E12-22).
- Mesma regra vale para as próximas peças de `component-instance` que precisem de algo de `properties/`.

## Alternativas consideradas

- **Importar `properties/index.ts` a partir do painel da instância:** cria ciclo `properties` → `component-instance` → `properties`.
- **Render prop para o painel da instância (como na 0059):** exigiria mexer em `Editor.tsx` e `WorkflowCanvas.tsx`, fora da posse da tarefa, e só moveria o import. A F215 já seguiu o import direto (0106).
- **Mover as peças comuns para uma pasta folha nova (como a 0061):** resolveria de vez, mas é refatoração grande de `properties/`, `parameters/`, `sources/` e `states/`, que importam o `index.ts`.

## Consequências

- **Bom:** sem ciclo; sem mexer em `Editor.tsx`; o eslint de fronteiras aceita (mesma vertical `editor`).
- **Ruim:** o painel da instância depende dos nomes dos arquivos de `properties/`, e não da interface pública; renomear esses arquivos quebra a instância. `PropertiesPanel` passa a ter dois imports de interior de sub-vertical (`componentize` não, mas `component-instance/properties` sim).
- **A fazer:** no checkpoint, avaliar extrair `fields`, `labels`, `problemPaths` e `definition` para uma pasta folha comum, o que tira a exceção e a dependência por arquivo.
