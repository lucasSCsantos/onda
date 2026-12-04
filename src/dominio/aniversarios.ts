import type { Pessoa } from "./acesso";
import { diaDoAniversario } from "./adolescentes";
import { diaDe, podeVerTodosOsEventos } from "./eventos";
import { somarDias } from "./fuso";
import { semanaDe } from "./semana";

/** Quem faz anos: o nome e a data de nascimento `AAAA-MM-DD`. */
export type Aniversariavel = { nome: string; nascimento: string };

/** O que o calendário mostra de um aniversário: só o nome e o dia da comemoração, sem ano de nascimento nem idade. */
export type Aniversario = { nome: string; dia: string };

const porDiaENome = (a: Aniversario, b: Aniversario) => a.dia.localeCompare(b.dia) || a.nome.localeCompare(b.nome, "pt-BR");

/**
 * Os aniversários de cada dia da grade. Nunca são Eventos: saem da data de nascimento, no ano de cada dia.
 * Quem nasceu em 29/02 comemora em 28/02 nos anos não bissextos.
 */
export function aniversariosPorDia(pessoas: Aniversariavel[], dias: string[]): Record<string, Aniversario[]> {
  const anos = [...new Set(dias.map((dia) => Number(dia.slice(0, 4))))];
  const festas = pessoas.flatMap(({ nome, nascimento }) => anos.map((ano) => ({ nome, dia: diaDoAniversario(nascimento, ano) })));
  return Object.fromEntries(dias.map((dia) => [dia, festas.filter((festa) => festa.dia === dia).sort(porDiaENome)]));
}

/** Os aniversariantes do mês de um dia de referência (`AAAA-MM-DD`), por dia e depois por nome. */
export function aniversariantesDoMes(pessoas: Aniversariavel[], dia: string): Aniversario[] {
  const ano = Number(dia.slice(0, 4));
  return pessoas
    .map(({ nome, nascimento }) => ({ nome, dia: diaDoAniversario(nascimento, ano) }))
    .filter((festa) => festa.dia.slice(0, 7) === dia.slice(0, 7))
    .sort(porDiaENome);
}

/** Os aniversariantes da semana (segunda a domingo) de um instante, por dia e depois por nome. */
export function aniversariantesDaSemana(pessoas: Aniversariavel[], agora: Date): Aniversario[] {
  const { inicio } = semanaDe(agora);
  const dias = Array.from({ length: 7 }, (_, i) => diaDe(somarDias(inicio, i)));
  const porDia = aniversariosPorDia(pessoas, dias);
  return dias.flatMap((dia) => porDia[dia]);
}

/** Quem entra nos aniversários: Adolescentes e líderes ativos, e só quem tem data de nascimento. */
export function pessoasDoAniversario(
  adolescentes: { nome: string; nascimento: string; ativo: boolean }[],
  lideres: { nome: string; nascimento: string | null; ativo: boolean }[],
): Aniversariavel[] {
  const pessoas: Aniversariavel[] = [];
  for (const { nome, nascimento, ativo } of [...adolescentes, ...lideres]) {
    if (ativo && nascimento) pessoas.push({ nome, nascimento });
  }
  return pessoas;
}

/** Há ao menos uma pessoa ativa que faz aniversário hoje, usando o dia civil do Mural. */
export function haAniversariantesHoje(
  adolescentes: { nascimento: string; ativo: boolean }[],
  lideres: { nascimento: string | null; ativo: boolean }[],
  hoje: string,
): boolean {
  const ano = Number(hoje.slice(0, 4));
  return [...adolescentes, ...lideres].some(
    (pessoa) => pessoa.ativo && pessoa.nascimento !== null && diaDoAniversario(pessoa.nascimento, ano) === hoje,
  );
}

/** Só a Liderança ativa vê aniversários: Professor, Pendente e desativado não veem nenhum. */
export const podeVerAniversarios = (quem: Pessoa): boolean => podeVerTodosOsEventos(quem);

/** Os aniversários que `quem` pode ver: todos, ou nenhum. */
export function aniversariosVisiveis<T>(quem: Pessoa, aniversarios: T[]): T[] {
  return podeVerAniversarios(quem) ? aniversarios : [];
}
