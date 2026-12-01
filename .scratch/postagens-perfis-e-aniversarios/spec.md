# Postagens, fotos de perfil, aniversários e Tema da EBD

Status: ready-for-agent

## Problema

A Liderança precisa representar publicações em várias plataformas, reconhecer pessoas pelas fotos e receber avisos de aniversário no PWA. Uma EBD também precisa poder ser registrada antes de o Tema ser definido.

## Solução

Permitir várias plataformas por Postagem, oferecer fotos de conta e de Adolescentes com o acesso apropriado, avisar a Liderança ativa sobre aniversários no dia e tornar o Tema da EBD opcional.

## Histórias de usuário

1. Como pessoa que organiza as Postagens, quero selecionar várias plataformas para registrar uma publicação uma vez.
2. Como pessoa que edita uma Postagem antiga, quero manter a plataforma cadastrada e poder acrescentar outras.
3. Como pessoa com conta, quero adicionar, trocar e remover minha foto em Minha conta.
4. Como usuário do Onda, quero reconhecer pela foto o responsável por um Evento e as demais pessoas que já posso ver pelo nome.
5. Como Admin ou Líder com Função da Área Geral, quero consultar o cadastro do Adolescente e gerenciar sua foto.
6. Como Professor ou Auxiliar autorizado a fazer a Chamada, quero continuar vendo os nomes necessários para registrar a presença.
7. Como integrante da Liderança ativa, quero receber um aviso no dia em que há aniversariantes para poder cumprimentá-los.
8. Como integrante da Liderança ativa, quero consultar o aviso na central e abrir a lista de aniversariantes com as permissões que já tenho.
9. Como pessoa que organiza EBDs, quero cadastrar e editar aulas mesmo com o Tema em branco.

## Decisões de implementação

- Uma Postagem mantém uma única data e precisa de pelo menos uma plataforma válida. Os dados anteriores preservam a plataforma cadastrada.
- As fotos são opcionais e ficam em armazenamento privado no Supabase. A própria pessoa gerencia a foto da conta, e sua visualização segue a autorização existente para ver o nome.
- A autorização do cadastro e da foto do Adolescente vale também para acesso direto a dados e arquivos. A visibilidade atual dos nomes na Chamada e no calendário é preservada.
- O agendador considera o dia em São Paulo e registra um aviso genérico por destinatário às 8h quando há aniversariantes ativos. O push segue a opção de cada destinatário. O aviso abre a lista protegida no app e não contém dados de Adolescentes.
- A configuração padrão de EBD passa a permitir Tema em branco, preservando o conteúdo das aulas existentes.

## Validação

- Exercitar os formulários normais de criação e edição de Postagem e EBD, inclusive com dados existentes.
- Verificar a autorização com contas de diferentes níveis nos fluxos de cadastro, leitura e armazenamento de fotos. Cobrir o acesso aos nomes na Chamada e no calendário.
- Exercitar o agendador com e sem aniversariantes ativos, antes e depois das 8h, repetindo a rodada para confirmar a ausência de duplicatas. Verificar a central, o destinatário e o conteúdo do push.

## Fora do escopo

Publicar conteúdo automaticamente nas plataformas externas e mudar as permissões dos nomes na Chamada ou no calendário.

## Tickets

- [01 — Tema opcional na EBD](issues/01-tema-opcional-na-ebd.md)
- [02 — Várias plataformas por postagem](issues/02-multiplas-plataformas-por-postagem.md)
- [03 — Foto da conta](issues/03-foto-da-conta.md)
- [04 — Cadastro e foto dos adolescentes](issues/04-cadastro-e-foto-dos-adolescentes.md)
- [05 — Aniversários no PWA](issues/05-aniversarios-no-pwa.md)
