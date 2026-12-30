---
"@fluxo/react": minor
---

Propagação para os dependentes (F260 a F264, épico 14). Um reprocessamento pode ser levado aos workflows que usam o resultado.

- O painel da execução ganha **Dependentes**: quem usa o resultado, o estado de cada um e **Reprocessar dependentes**. Nada é entregue sem a confirmação de cada um.
- O painel do dependente mostra de quem veio a propagação, e a confirmação é recusada se a origem entregou de novo o mesmo período. A Auditoria registra **Reprocessamento propagado**.
- O nome de um dependente abre o workflow.
- O **Calcular** avisa quando uma lista de entrada vem cortada em 100 itens, e o diálogo **Simular cascata** não oferece tentar de novo depois de uma recusa definitiva.
