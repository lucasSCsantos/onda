import type { Aniversario } from "@/dominio/aniversarios";
import { eventosPorDia } from "@/dominio/calendario";
import { diaDe, NOMES_DOS_STATUS } from "@/dominio/eventos";
import { horaLocal } from "@/dominio/fuso";
import type { EventoListado } from "@/lib/eventos/consultas";

export const colunas = ["Data", "Horário", "Evento", "Categoria", "Status", "Local"];

export function linhasDoCalendario(dias: string[], eventos: EventoListado[], aniversarios: Record<string, Aniversario[]>) {
  const porDia = eventosPorDia(eventos, dias);
  return dias.flatMap((dia) => {
    const data = dia.split("-").reverse().join("/");
    return [
      ...(aniversarios[dia] ?? []).map(({ nome }) => [data, "Dia inteiro", nome, "Aniversário", "", ""]),
      ...porDia[dia].map((evento) => {
        let horario = "Dia inteiro";
        if (!evento.diaInteiro) {
          const inicio = diaDe(evento.inicio) === dia ? horaLocal(evento.inicio) : "";
          const fim = evento.fim && diaDe(evento.fim) === dia ? horaLocal(evento.fim) : "";
          horario = inicio && fim ? `${inicio} – ${fim}` : inicio || (fim ? `Até ${fim}` : "Em andamento");
        }
        const titulo = evento.plataformas ? `${evento.titulo} · ${evento.plataformas}` : evento.titulo;
        return [data, horario, titulo, evento.categoria.nome, NOMES_DOS_STATUS[evento.status], evento.local];
      }),
    ];
  });
}
