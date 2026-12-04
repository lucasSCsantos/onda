export const MAXIMO_DE_LEMBRETES = 100;
export const MAXIMO_DE_DIAS_ANTES = 9_999_999;

export type RegraDeLembrete = { dias: number; hora: string };
export type CamposDeLembrete = { dias: string; hora: string };

export function lembretePodeFicarIncompleto(lembrete: boolean, status: string, statusAntesDoAdiamento?: string | null): boolean {
  return lembrete && (status === "rascunho" || status === "cancelado" || (status === "adiado" && statusAntesDoAdiamento === "rascunho"));
}

export function plataformaOpcional(lembrete: boolean, status: string, campo: string, statusAntesDoAdiamento?: string | null): boolean {
  return campo === "Plataforma" && lembretePodeFicarIncompleto(lembrete, status, statusAntesDoAdiamento);
}

export function lerLembretes(dias: FormDataEntryValue[], horas: FormDataEntryValue[]): RegraDeLembrete[] | null {
  if (dias.length !== horas.length || dias.length > MAXIMO_DE_LEMBRETES) return null;

  const regras: RegraDeLembrete[] = [];
  for (const [i, antecedencia] of dias.entries()) {
    const hora = horas[i];
    if (typeof antecedencia !== "string" || !/^[1-9][0-9]{0,6}$/.test(antecedencia)) return null;
    if (typeof hora !== "string" || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(hora)) return null;
    regras.push({ dias: Number(antecedencia), hora });
  }
  return regras;
}
