"use client";

import { useState } from "react";
import { CaixaDeMarcar, Campo, CampoDeData, Radio, Selecao } from "@/components/formulario";
import { MAXIMO_DE_MESES, MAXIMO_DE_OCORRENCIAS, NOMES_DOS_DIAS, POSICOES_DA_EXCECAO, POSICOES_MENSAIS, ROTULOS_DAS_POSICOES } from "@/dominio/series";
import { nomeDaExcecaoMensal } from "@/lib/campos";

/** A repetição de um Evento novo: com ela, o Evento vira uma Série. `valor` devolve o que foi digitado, depois de um erro. */
export function Repeticao({ valor, frequencia, aoMudar }: { valor: (nome: string) => string; frequencia: string; aoMudar: (frequencia: string) => void }) {
  const [terminoPor, setTerminoPor] = useState(valor("termino_por") || "contagem");
  const mensal = frequencia === "mensal";
  const maximo = mensal ? MAXIMO_DE_MESES + 1 : MAXIMO_DE_OCORRENCIAS;

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-borda p-3">
      <legend className="px-1 text-sm font-medium">Repetição</legend>
      <Selecao
        rotulo="Repetir"
        name="repeticao"
        value={frequencia}
        onChange={aoMudar}
        opcoes={[
          { valor: "", texto: "Não repete" },
          { valor: "semanal", texto: "Toda semana" },
          { valor: "mensal", texto: "Todo mês" },
        ]}
      />

      {frequencia && (
        <>
          {mensal && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Selecao
                rotulo="Posição no mês"
                name="repeticao_posicao"
                defaultValue={valor("repeticao_posicao")}
                opcoes={POSICOES_MENSAIS.map((p) => ({ valor: String(p), texto: ROTULOS_DAS_POSICOES[p] }))}
                required
              />
              <Selecao
                rotulo="Dia da semana"
                name="repeticao_dia"
                defaultValue={valor("repeticao_dia")}
                opcoes={NOMES_DOS_DIAS.map((dia, i) => ({ valor: String(i), texto: dia }))}
                required
              />
            </div>
          )}
          <p className="text-sm text-texto-suave">
            {mensal
              ? "A primeira Ocorrência fica na data acima. A regra mensal vale a partir do mês seguinte."
              : "A Série repete no dia da semana da data acima."}{" "}
            Cada Ocorrência é numerada e pode ser editada à parte.
          </p>

          {!mensal && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-sm font-medium">Repetir, exceto</legend>
              <p className="text-sm text-texto-suave">Escolha quais posições desse dia da semana serão puladas em cada mês.</p>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                {POSICOES_DA_EXCECAO.map((posicao) => {
                  const nome = nomeDaExcecaoMensal(posicao);
                  return <CaixaDeMarcar key={posicao} name={nome} rotulo={ROTULOS_DAS_POSICOES[posicao]} defaultChecked={valor(nome) === "on"} />;
                })}
              </div>
            </fieldset>
          )}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm text-texto-suave">Termina</legend>
            <div className="grid grid-cols-[auto_1fr] items-end gap-x-3 gap-y-2">
              <div className="-mb-0.5">
                <Radio
                  name="termino_por"
                  value="contagem"
                  aria-label="Termina por número de Ocorrências"
                  checked={terminoPor === "contagem"}
                  onChange={() => setTerminoPor("contagem")}
                />
              </div>
              <Campo
                rotulo={`Depois de quantas Ocorrências (até ${maximo}, dentro de ${MAXIMO_DE_MESES} meses)`}
                name="termino_ocorrencias"
                type="number"
                min={1}
                max={maximo}
                defaultValue={valor("termino_ocorrencias") || "8"}
                onFocus={() => setTerminoPor("contagem")}
              />
              <div className="-mb-0.5">
                <Radio
                  name="termino_por"
                  value="data"
                  aria-label="Termina numa data"
                  checked={terminoPor === "data"}
                  onChange={() => setTerminoPor("data")}
                />
              </div>
              <CampoDeData
                rotulo="Ou até a data (inclusive)"
                name="termino_data"
                defaultValue={valor("termino_data")}
                aoFocar={() => setTerminoPor("data")}
              />
            </div>
          </fieldset>
        </>
      )}
    </fieldset>
  );
}
