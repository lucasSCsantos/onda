"use client";

import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useRef, useState } from "react";
import { gerarCsv } from "@/dominio/csv";
import { colunas } from "./dados-da-exportacao";

export function ExportarCalendario({ periodo, arquivo, linhas }: { periodo: string; arquivo: string; linhas: string[][] }) {
  const detalhes = useRef<HTMLDetailsElement>(null);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");

  async function baixar(formato: "pdf" | "csv") {
    detalhes.current?.removeAttribute("open");
    detalhes.current?.querySelector("summary")?.focus();
    setErro("");
    setGerando(true);
    try {
      if (formato === "pdf") {
        const { pdfDoCalendario } = await import("./pdf");
        pdfDoCalendario(periodo, linhas).save(`${arquivo}.pdf`);
      } else {
        const blob = new Blob([gerarCsv(colunas, linhas)], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${arquivo}.csv`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch {
      setErro("Falha ao gerar o arquivo. Tente exportar novamente.");
    } finally {
      setGerando(false);
    }
  }

  return (
    <div>
      <details ref={detalhes} className="relative" onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }} onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary")?.focus();
        }
      }}>
        <summary className="botao-secundario cursor-pointer list-none">
          <Download aria-hidden className="size-4" /> {gerando ? "Exportando…" : "Exportar"}
        </summary>
        <div className="absolute left-0 z-20 sm:left-auto sm:right-0 mt-1 grid w-44 rounded-lg border border-borda bg-superficie p-1 shadow-lg">
          <button type="button" disabled={gerando} onClick={() => baixar("pdf")} className="flex items-center gap-2 rounded px-3 py-2 text-left hover:bg-fundo">
            <FileText aria-hidden className="size-4" /> PDF
          </button>
          <button type="button" disabled={gerando} onClick={() => baixar("csv")} className="flex items-center gap-2 rounded px-3 py-2 text-left hover:bg-fundo">
            <FileSpreadsheet aria-hidden className="size-4" /> Planilha (CSV)
          </button>
        </div>
      </details>
      {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
    </div>
  );
}
