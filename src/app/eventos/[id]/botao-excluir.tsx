"use client";

import { useActionState, useState } from "react";
import { BotaoEnviar, Mensagens, type EstadoFormulario } from "@/components/formulario";
import { excluirEvento } from "@/lib/eventos/acoes";

/** Excluir pede uma segunda confirmação, sem diálogo do navegador. Só aparece para o Admin. */
export function BotaoExcluir({ id, emSerie }: { id: string; emSerie: boolean }) {
  const [estado, acao] = useActionState<EstadoFormulario, FormData>(excluirEvento.bind(null, id), {});
  const [escopo, setEscopo] = useState("este");
  return (
    <details className="group">
      <summary className="cursor-pointer list-none rounded-lg border border-erro px-4 py-2 font-semibold text-erro group-open:hidden">
        Excluir
      </summary>
      <form action={acao} className="flex flex-col gap-2">
        <p className="text-sm">Excluir apaga o Evento para todos.</p>
        {emSerie && (
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend>Quais eventos você quer excluir?</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="escopo" value="este" checked={escopo === "este"} onChange={() => setEscopo("este")} />
              Só este
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="escopo" value="este_e_os_proximos" checked={escopo === "este_e_os_proximos"} onChange={() => setEscopo("este_e_os_proximos")} />
              Este e os próximos
            </label>
            <p className="text-texto-suave">Para este e os próximos, entram Rascunhos, Planejados e Confirmados que ainda vão começar. Ocorrências com chamada são preservadas.</p>
          </fieldset>
        )}
        <BotaoEnviar pendente="Excluindo…">Excluir de vez</BotaoEnviar>
        <Mensagens estado={estado} />
      </form>
    </details>
  );
}
