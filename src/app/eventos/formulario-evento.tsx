"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { BotaoEnviar, CaixaDeMarcar, Campo, CampoDeData, CampoDeDataEHora, CampoDeHora, CampoDeTextoLongo, GrupoDeRadio, Mensagens, Selecao, type Opcao } from "@/components/formulario";
import { nativosDe } from "@/dominio/campos-nativos";
import { TIPOS_DE_CAPA } from "@/dominio/capas";
import type { CampoCadastrado } from "@/dominio/catalogo";
import { formatarHora, lerHora, somarDiasA } from "@/dominio/datas-e-horas";
import { camposDaCriacao, NOMES_DOS_STATUS, type Status } from "@/dominio/eventos";
import { plataformaOpcional } from "@/dominio/lembretes";
import { eCampoDeAula } from "@/dominio/professores";
import { NOMES_DOS_ESCOPOS, type EscopoDeEdicao } from "@/dominio/series";
import { nomeDoCampoEspecifico } from "@/lib/campos";
import type { EstadoDoEvento } from "@/lib/eventos/acoes";
import type { CategoriaComArea } from "@/lib/eventos/consultas";
import { Repeticao } from "./repeticao";
import { CapaDoEvento } from "./capa-do-evento";
import { Lembretes } from "./lembretes";

/**
 * Campos comuns e os específicos da Categoria, para criar e para editar. `iniciais` vai do nome do campo no
 * formulário ao valor com que ele começa; `status` são os Status que quem preenche pode escolher.
 */
export function FormularioEvento({
  acao: enviar,
  categoria,
  lideranca,
  professores = [],
  status,
  iniciais,
  rotuloDaData,
  botao,
  repete = false,
  escopos,
  capaAtual,
  postagemDeLembrete = false,
  statusAntesDoAdiamento,
}: {
  acao: (anterior: EstadoDoEvento, dados: FormData) => Promise<EstadoDoEvento>;
  categoria: CategoriaComArea;
  lideranca: Opcao[];
  /** Os Professores que também podem ser escolhidos nos campos Professor e Auxiliar. */
  professores?: Opcao[];
  status: readonly Status[];
  iniciais: Record<string, string>;
  rotuloDaData: string;
  botao: { texto: string; pendente: string };
  /** Um Evento novo pode repetir, virando uma Série. */
  repete?: boolean;
  /** Ao editar uma Ocorrência, os escopos que quem edita pode escolher; "só esta" é o primeiro. */
  escopos?: EscopoDeEdicao[];
  capaAtual?: string;
  postagemDeLembrete?: boolean;
  statusAntesDoAdiamento?: Status | null;
}) {
  const [estado, acao] = useActionState<EstadoDoEvento, FormData>(enviar, {});
  const [frequencia, setFrequencia] = useState(iniciais.repeticao ?? "");
  const [statusSelecionado, setStatusSelecionado] = useState(iniciais.status ?? "");
  // Depois de um erro, o formulário volta com o que foi digitado.
  const valor = (nome: string) => estado.valores?.[nome] ?? iniciais[nome] ?? "";
  // Cada Categoria oculta, mostra ou exige os campos comuns que quiser (ADR 0008).
  const nativos = nativosDe(categoria);
  const exige = (campo: keyof typeof nativos) => nativos[campo] === "obrigatorio";

  if (estado.criado) {
    return (
      <div className="flex flex-col gap-3">
        <Mensagens estado={estado} />
        <Link href="/calendario" className="self-start text-sm font-medium text-marca underline">Voltar ao calendário</Link>
      </div>
    );
  }

  return (
    <form key={estado.tentativa ?? 0} action={acao} className="flex flex-col gap-4">
      {escopos && <EscopoDaEdicao escopos={escopos} valor={valor("escopo")} />}

      <Campo rotulo="Título" name="titulo" defaultValue={valor("titulo")} required />
      {capaAtual && <CapaDoEvento evento={capaAtual} />}
      <label className="flex flex-col gap-1 text-sm font-medium">
        {capaAtual ? "Trocar capa do Evento" : "Capa do Evento (opcional)"}
        <input
          type="file"
          name="capa"
          accept={TIPOS_DE_CAPA.join(",")}
          className="rounded-lg border border-borda bg-superficie px-3 py-2"
        />
        <span className="text-texto-suave">
          JPG, PNG ou WebP, até 3 MB.
          {repete ? " Ao criar uma Série, todas as Ocorrências recebem a mesma capa." : escopos ? " A troca se aplica só a esta Ocorrência." : ""}
        </span>
      </label>

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-1.5 text-sm text-texto-suave">
          {nativos.fim === "oculto"
            ? "Sem hora, o Evento é de dia inteiro."
            : `Sem hora, o Evento é de dia inteiro. O fim é ${exige("fim") ? "obrigatório" : "opcional"}.`}
        </legend>
        {repete && categoria.nome === "Pequeno grupo" && nativos.fim !== "oculto" ? (
          <HorarioDoPequenoGrupo rotuloDaData={rotuloDaData} valor={valor} duracao={categoria.horarioPadrao?.duracaoMinutos} />
        ) : (
          <>
            <CampoDeData rotulo={rotuloDaData} name="data" defaultValue={valor("data")} required />
            <CampoDeHora rotulo="Hora" name="hora" defaultValue={valor("hora")} />
            {nativos.fim !== "oculto" && (
              <>
                <CampoDeData rotulo="Fim (data)" name="data_fim" defaultValue={valor("data_fim")} />
                <CampoDeHora rotulo="Fim (hora)" name="hora_fim" defaultValue={valor("hora_fim")} />
              </>
            )}
          </>
        )}
      </fieldset>

      {repete && (
        <>
          <Repeticao valor={valor} frequencia={frequencia} aoMudar={setFrequencia} />
          <Lembretes iniciais={estado.lembretes} />
        </>
      )}

      {nativos.local !== "oculto" && <Campo rotulo="Local" name="local" defaultValue={valor("local")} required={exige("local")} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Selecao
          rotulo="Responsável"
          name="responsavel"
          opcoes={lideranca}
          vazia="Ninguém ainda (só Rascunho)"
          defaultValue={valor("responsavel")}
        />
        <Selecao
          rotulo="Status"
          name="status"
          opcoes={status.map((s) => ({ valor: s, texto: NOMES_DOS_STATUS[s] }))}
          value={statusSelecionado}
          onChange={setStatusSelecionado}
          required
        />
      </div>

      {camposDaCriacao(categoria).map((c) => (
        <CampoEspecifico
          key={c.id}
          campo={plataformaOpcional(postagemDeLembrete, statusSelecionado, c.nome, statusAntesDoAdiamento) ? { ...c, obrigatorio: false } : c}
          pessoas={eCampoDeAula(c) ? [...lideranca, ...professores] : lideranca}
          valor={valor(nomeDoCampoEspecifico(c.id))}
        />
      ))}

      {nativos.link !== "oculto" && (
        <Campo rotulo="Link" name="link" type="url" placeholder="https://" defaultValue={valor("link")} required={exige("link")} />
      )}
      {nativos.observacoes !== "oculto" && (
        <CampoDeTextoLongo rotulo="Observações" name="observacoes" rows={3} defaultValue={valor("observacoes")} required={exige("observacoes")} />
      )}

      <Mensagens estado={estado} />
      <BotaoEnviar pendente={botao.pendente}>{botao.texto}</BotaoEnviar>
    </form>
  );
}

/** O que a edição de uma Ocorrência altera: só ela, as daqui em diante ou todas as que ainda podem mudar. */
function HorarioDoPequenoGrupo({ rotuloDaData, valor, duracao }: {
  rotuloDaData: string;
  valor: (nome: string) => string;
  duracao?: number | null;
}) {
  const [data, setData] = useState(() => valor("data"));
  const [hora, setHora] = useState(() => valor("hora"));
  const [fimManual, setFimManual] = useState<{ data: string; hora: string } | null>(null);
  const minutos = lerHora(hora);
  const fimEmMinutos = minutos !== null && duracao ? minutos + duracao : null;
  const fimPadrao = fimEmMinutos === null ? { data: "", hora: "" } : {
    data: fimEmMinutos >= 1440 ? somarDiasA(data, 1) : "",
    hora: formatarHora(fimEmMinutos % 1440),
  };
  const inicioOriginal = data === valor("data") && hora === valor("hora");
  const fim = fimManual ?? (inicioOriginal && (valor("data_fim") || valor("hora_fim"))
    ? { data: valor("data_fim"), hora: valor("hora_fim") }
    : fimPadrao);

  return (
    <>
      <CampoDeData rotulo={rotuloDaData} name="data" value={data} onChange={setData} required />
      <CampoDeHora rotulo="Hora" name="hora" value={hora} onChange={setHora} />
      <CampoDeData rotulo="Fim (data)" name="data_fim" value={fim.data}
        onChange={(novaData) => setFimManual({ ...fim, data: novaData })} />
      <CampoDeHora rotulo="Fim (hora)" name="hora_fim" value={fim.hora}
        onChange={(novaHora) => setFimManual({ ...fim, hora: novaHora })} />
    </>
  );
}

function EscopoDaEdicao({ escopos, valor }: { escopos: EscopoDeEdicao[]; valor: string }) {
  const escolhido = escopos.find((e) => e === valor) ?? "esta";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-borda p-3">
      <GrupoDeRadio
        legenda="Este Evento é uma Ocorrência de uma Série. Alterar"
        name="escopo"
        defaultValue={escolhido}
        opcoes={escopos.map((escopo) => ({ valor: escopo, texto: NOMES_DOS_ESCOPOS[escopo] }))}
      />
      {escopos.length > 1 && (
        <p className="text-sm text-texto-suave">
          Para as seguintes ou toda a série, valem o horário e os campos que você mudou, não a data nem o Status. Ocorrências editadas à
          parte, Realizadas e Canceladas não são tocadas.
        </p>
      )}
    </div>
  );
}

/** Um campo específico, conforme o tipo. */
function CampoEspecifico({
  campo,
  pessoas,
  valor,
}: {
  campo: CampoCadastrado;
  pessoas: Opcao[];
  valor: string;
}) {
  const comum = { name: nomeDoCampoEspecifico(campo.id), defaultValue: valor, required: campo.obrigatorio };
  const rotulo = campo.obrigatorio ? campo.nome : `${campo.nome} (opcional)`;
  switch (campo.tipo) {
    case "texto_longo":
      return <CampoDeTextoLongo rotulo={rotulo} rows={3} {...comum} />;
    case "lista":
      return <CampoDeTextoLongo rotulo={`${rotulo}: um item por linha`} rows={3} {...comum} />;
    case "link":
      return <Campo rotulo={rotulo} type="url" placeholder="https://" {...comum} />;
    case "valor":
      return <Campo rotulo={`${rotulo}, em reais`} inputMode="decimal" placeholder="35,00" {...comum} />;
    case "data":
      return <CampoDeData rotulo={rotulo} {...comum} />;
    case "data_hora":
      return <CampoDeDataEHora rotulo={rotulo} {...comum} />;
    case "escolha_multipla": {
      const marcadas = new Set(valor.split("\n"));
      return (
        <fieldset>
          <legend className="text-sm font-medium">{rotulo}</legend>
          <input type="hidden" name={comum.name} value="" />
          {campo.opcoes.map((opcao) => (
            <CaixaDeMarcar key={opcao} name={comum.name} value={opcao} rotulo={opcao} defaultChecked={marcadas.has(opcao)} />
          ))}
        </fieldset>
      );
    }
    case "escolha":
      return (
        <Selecao rotulo={rotulo} opcoes={campo.opcoes.map((o) => ({ valor: o, texto: o }))} vazia="Escolha" {...comum} />
      );
    case "pessoa":
      return <Selecao rotulo={rotulo} opcoes={pessoas} vazia="Ninguém" {...comum} />;
    default:
      return <Campo rotulo={rotulo} {...comum} />;
  }
}
