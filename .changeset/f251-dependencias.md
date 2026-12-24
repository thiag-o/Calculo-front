---
"@fluxo/react": minor
---

Dependências e execução composta (F240 a F251, épico 13). Um workflow de lote pode usar o resultado de outro como fonte.

- No editor, o painel **Dependências** declara as origens (versão, apelido e parâmetros), a fonte do lote e os blocos Fonte escolhem **Dataset** ou **Resultado de workflow**, e uma versão nova da origem é avisada. O Calcular e a Prévia dizem quando falta o resultado da origem, com **Simular**.
- **Executar lote** e **Simular** mostram o plano das origens. O painel da execução mostra a espera das dependências, a árvore de execuções e os registros bloqueados, que podem ser ignorados na origem e reprocessados.
- O link de um registro bloqueado abre a execução de origem já no registro (`/executions/:id?record=…`).
- O **Usado em** inclui quem depende do resultado, a descrição liga ao outro workflow e um dataset em uso não é removido.
