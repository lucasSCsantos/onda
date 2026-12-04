"use client";

import { useRef, useState } from "react";
import { Campo, CampoDeHora } from "@/components/formulario";
import { MAXIMO_DE_DIAS_ANTES, MAXIMO_DE_LEMBRETES, type CamposDeLembrete } from "@/dominio/lembretes";

export function Lembretes({ iniciais = [], visivel }: { iniciais?: CamposDeLembrete[]; visivel: boolean }) {
  const proximaChave = useRef(iniciais.length);
  const [linhas, setLinhas] = useState(() => iniciais.map((campos, chave) => ({ ...campos, chave })));

  return (
    <fieldset disabled={!visivel} hidden={!visivel} className="rounded-lg border border-borda p-3">
      <legend className="px-1 text-sm font-medium">Postagens de Lembrete</legend>
      <div className="flex flex-col gap-3">
        {linhas.map(({ chave, dias, hora }, i) => (
          <div key={chave} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Campo rotulo="Dias antes" name="lembrete_dias" type="number" min={1} max={MAXIMO_DE_DIAS_ANTES} step={1} defaultValue={dias} required />
            <CampoDeHora rotulo="Hora da postagem" name="lembrete_hora" defaultValue={hora} required />
            <button type="button" aria-label={`Remover lembrete ${i + 1}`} className="min-h-11 justify-self-start text-sm text-texto-suave underline" onClick={() => setLinhas(linhas.filter((linha) => linha.chave !== chave))}>
              Remover
            </button>
          </div>
        ))}
        <button type="button" className="min-h-11 self-start text-sm font-medium text-marca underline disabled:opacity-50" disabled={linhas.length >= MAXIMO_DE_LEMBRETES} onClick={() => {
          const chave = proximaChave.current++;
          setLinhas([...linhas, { chave, dias: "1", hora: "" }]);
        }}>
          Adicionar lembrete
        </button>
      </div>
    </fieldset>
  );
}
