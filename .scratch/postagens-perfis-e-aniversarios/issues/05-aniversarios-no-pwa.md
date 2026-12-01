# 05 — Aniversários no PWA

Status: ready-for-agent

Blocked by: nenhum

[Especificação](../spec.md)

## O que entregar

Avisar a Liderança ativa sobre aniversários de Líderes e Adolescentes ativos.

## Critérios de aceite

- [ ] Às 8h de São Paulo, no dia do aniversário, a central registra um aviso genérico para a Liderança ativa. Quem habilitou push também recebe o aviso no PWA.
- [ ] O aviso é agregado por dia e não inclui nomes nem outros dados de Adolescentes. Ao abrir, leva à lista no app com as permissões atuais do calendário.
- [ ] Dias sem aniversariantes não geram aviso. Rodadas repetidas não duplicam o aviso para a mesma pessoa e dia.
- [ ] O cálculo segue a regra de aniversários do calendário, inclusive para quem nasceu em 29 de fevereiro.
