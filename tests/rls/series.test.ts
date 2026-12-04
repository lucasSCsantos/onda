import { describe, expect, it } from "vitest";
import { admin, categoria, comFuncoes, eventoDe } from "./ambiente";

const HORA_MS = 60 * 60 * 1000;
const daqui = (horas: number) => new Date(Date.now() + horas * HORA_MS).toISOString();

const REGRA = { frequencia: "semanal", dias: [0], termino: { ocorrencias: 3 } };

/** As colunas de uma Ocorrência como `criar_serie` as recebe. */
const ocorrencia = (responsavel: string | null, mudancas: Record<string, unknown> = {}) => {
  const colunas: Record<string, unknown> = eventoDe("", responsavel, mudancas);
  delete colunas.categoria_id;
  return colunas;
};

const tresDomingos = (responsavel: string | null) =>
  [0, 7, 14].map((dias) => ocorrencia(responsavel, { inicio: daqui(24 * (dias + 1)), fim: null }));

async function ocorrenciasDa(serie: string) {
  const { data } = await admin.from("eventos").select("*").eq("serie_id", serie).order("inicio").throwOnError();
  return data;
}

/** A Ocorrência gravada como `editar_eventos` a recebe, com as mudanças por cima. */
const alteracao = (o: Record<string, unknown>, mudancas: Record<string, unknown> = {}) => {
  const { id, titulo, inicio, fim, dia_inteiro, local, responsavel_id, status, observacoes, link, campos } = o;
  return { id, titulo, inicio, fim, dia_inteiro, local, responsavel_id, status, observacoes, link, campos, ...mudancas };
};

const MARIANA = "Líder de integração e programação";

/** Uma Série de Culto com três Ocorrências, criada pela Mariana. */
async function umaSerie() {
  const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
  const culto = await categoria("Culto");
  const { data } = await mariana.cliente
    .rpc("criar_serie", { categoria: culto.id, regra: REGRA, primeiro_dia: daqui(24).slice(0, 10), ocorrencias: tresDomingos(mariana.id) })
    .throwOnError();
  const id = data as string;
  return { mariana, culto, id, ocorrencias: await ocorrenciasDa(id) };
}

describe("criar Série", () => {
  it("grava e numera só os domingos fora da exceção mensal", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const datas = ["2031-02-09", "2031-02-16", "2031-02-23", "2031-03-09"];
    const args = {
      categoria: culto.id,
      regra: { frequencia: "semanal", dias: [0], excecoesMensais: [1], termino: { ocorrencias: 4 } },
      primeiro_dia: "2031-02-02",
    };
    const colunas = (dias: string[]) => dias.map((dia) => ocorrencia(mariana.id, { inicio: `${dia}T18:00:00Z`, fim: null }));
    const foraDaRegra = await mariana.cliente.rpc("criar_serie", {
      ...args, ocorrencias: colunas(["2031-02-02", ...datas.slice(0, 3)]),
    });
    expect(foraDaRegra.error?.message).toContain("exceções");

    const { data } = await mariana.cliente.rpc("criar_serie", { ...args, ocorrencias: colunas(datas) }).throwOnError();
    const criadas = await ocorrenciasDa(data as string);
    expect(criadas.map((o) => o.inicio.slice(0, 10))).toEqual(datas);
    expect(criadas.map((o) => o.numero_da_ocorrencia)).toEqual([1, 2, 3, 4]);
  });

  it.each([
    {
      frequencia: "semanal",
      regra: { frequencia: "semanal", dias: [6], termino: { ocorrencias: 3 } },
      datas: ["2031-02-01", "2031-02-08", "2031-02-15"],
    },
    {
      frequencia: "mensal",
      regra: { frequencia: "mensal", posicao: 2, diaDaSemana: 6, termino: { ocorrencias: 3 } },
      datas: ["2031-02-01", "2031-03-08", "2031-04-12"],
    },
  ])("cria Pequeno grupo $frequencia com horário de fim em todas as Ocorrências", async ({ regra, datas }) => {
    const lider = await comFuncoes("Líder do ensino", "lider", ["Líder do ensino"]);
    const pequenoGrupo = await categoria("Pequeno grupo");
    const { data } = await lider.cliente.rpc("criar_serie", {
      categoria: pequenoGrupo.id,
      regra,
      primeiro_dia: datas[0],
      ocorrencias: datas.map((dia) => ocorrencia(lider.id, {
        inicio: `${dia}T18:00:00Z`,
        fim: `${dia}T21:00:00Z`,
        local: "",
      })),
    }).throwOnError();

    const criadas = await ocorrenciasDa(data as string);
    expect(criadas.map((o) => o.fim.slice(0, 16))).toEqual(datas.map((dia) => `${dia}T21:00`));
    expect(criadas.map((o) => o.numero_da_ocorrencia)).toEqual([1, 2, 3]);
  });

  it.each(["capa_comum", "e6fc2dc7-6f75-4501-9ba9-04580224a5a0.webp"])("guarda a capa comum %s e troca a capa de uma única Ocorrência", async (capaComum) => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const { data } = await mariana.cliente.rpc("criar_serie", {
      categoria: culto.id,
      regra: REGRA,
      primeiro_dia: daqui(24).slice(0, 10),
      ocorrencias: tresDomingos(mariana.id).map((o) => ({ ...o, capa_drive_id: capaComum })),
    }).throwOnError();
    const serie = data as string;
    const criadas = await ocorrenciasDa(serie);
    expect(criadas.map((o) => o.capa_drive_id)).toEqual([capaComum, capaComum, capaComum]);

    const capaIndividual = "a3cea65b-a8c7-47cf-9ec4-a110b1d15827.webp";
    await mariana.cliente.rpc("editar_serie", {
      serie,
      escopo: "esta",
      alteracoes: [alteracao(criadas[1], { capa_drive_id: capaIndividual })],
    }).throwOnError();
    expect((await ocorrenciasDa(serie)).map((o) => o.capa_drive_id)).toEqual([capaComum, capaIndividual, capaComum]);
  });

  it("cria Culto mensal com uma primeira data excepcional e rejeita duas Ocorrências no mês inicial", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const argumento = {
      categoria: culto.id,
      regra: { frequencia: "mensal", posicao: 2, diaDaSemana: 6, termino: { ocorrencias: 3 } },
      primeiro_dia: "2031-02-01",
    };
    const paraDatas = (datas: string[]) =>
      datas.map((data) => ocorrencia(mariana.id, { inicio: `${data}T12:00:00Z`, fim: null }));
    const invalida = await mariana.cliente.rpc("criar_serie", {
      ...argumento,
      ocorrencias: paraDatas(["2031-02-01", "2031-02-08", "2031-03-08"]),
    });
    expect(invalida.error?.message).toMatch(/regra mensal/);

    const datas = ["2031-02-01", "2031-03-08", "2031-04-12"];
    const { data } = await mariana.cliente.rpc("criar_serie", {
      ...argumento,
      ocorrencias: paraDatas(datas),
    }).throwOnError();
    const criadas = await ocorrenciasDa(data as string);
    expect(criadas.map((o) => o.inicio.slice(0, 10))).toEqual(datas);
    expect(criadas.map((o) => o.numero_da_ocorrencia)).toEqual([1, 2, 3]);
  });

  it("quem tem Função na Área da Categoria cria a Série com todas as Ocorrências", async () => {
    const beythel = await comFuncoes("Beythel", "lider", ["Líder do louvor"]);
    const ensaio = await categoria("Ensaio de louvor");

    const { data: id, error } = await beythel.cliente.rpc("criar_serie", {
      categoria: ensaio.id,
      regra: REGRA,
      primeiro_dia: daqui(24).slice(0, 10),
      ocorrencias: tresDomingos(beythel.id),
    });
    expect(error).toBeNull();

    const criadas = await ocorrenciasDa(id);
    expect(criadas).toHaveLength(3);
    expect(criadas.every((o) => o.categoria_id === ensaio.id && o.editada === false && o.criado_por === beythel.id)).toBe(true);
  });

  it("quem não tem Função na Área não cria, e nada fica gravado", async () => {
    const beythel = await comFuncoes("Beythel", "lider", ["Líder do louvor"]);
    const culto = await categoria("Culto");
    const titulo = `Série ${crypto.randomUUID()}`;

    const { error } = await beythel.cliente.rpc("criar_serie", {
      categoria: culto.id,
      regra: REGRA,
      primeiro_dia: daqui(24).slice(0, 10),
      ocorrencias: tresDomingos(beythel.id).map((o) => ({ ...o, titulo })),
    });
    expect(error).not.toBeNull();

    const { data } = await admin.from("eventos").select("id").eq("titulo", titulo).throwOnError();
    expect(data).toHaveLength(0);
  });

  it("uma Ocorrência inválida desfaz a Série inteira", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const titulo = `Série ${crypto.randomUUID()}`;
    const ocorrencias: Record<string, unknown>[] = tresDomingos(mariana.id).map((o) => ({ ...o, titulo }));
    ocorrencias[2] = { ...ocorrencias[2], status: "realizado" }; // um Evento novo não nasce Realizado

    const { error } = await mariana.cliente.rpc("criar_serie", {
      categoria: culto.id,
      regra: REGRA,
      primeiro_dia: daqui(24).slice(0, 10),
      ocorrencias,
    });
    expect(error).not.toBeNull();
    const { data } = await admin.from("eventos").select("id").eq("titulo", titulo).throwOnError();
    expect(data).toHaveLength(0);
  });

  it("um Evento não entra na Série de outra Categoria", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const reuniao = await categoria("Reunião de liderança");
    const { data: serie } = await admin
      .from("series")
      .insert({ categoria_id: culto.id, regra: REGRA, primeiro_dia: daqui(24).slice(0, 10), criado_por: mariana.id })
      .select("id")
      .single()
      .throwOnError();

    const { error } = await admin.from("eventos").insert({ ...eventoDe(reuniao.id, mariana.id), serie_id: serie.id, criado_por: mariana.id });
    expect(error).not.toBeNull();
  });
});

describe("limites e numeração da Série", () => {
  const LIMITE = /no máximo toda semana, por até 12 meses/;

  /** `n` Ocorrências semanais a partir de amanhã. */
  const semanais = (responsavel: string | null, n: number) =>
    Array.from({ length: n }, (_, i) => ocorrencia(responsavel, { inicio: daqui(24 * (1 + 7 * i)), fim: null }));

  const criarComo = async (n: number, regra: Record<string, unknown> = REGRA, primeiroDia = daqui(24).slice(0, 10)) => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    return mariana.cliente.rpc("criar_serie", {
      categoria: culto.id,
      regra,
      primeiro_dia: primeiroDia,
      ocorrencias: semanais(mariana.id, n),
    });
  };

  it("numera as Ocorrências na ordem das datas, mesmo se chegarem fora de ordem", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const { data } = await mariana.cliente
      .rpc("criar_serie", {
        categoria: culto.id,
        regra: REGRA,
        primeiro_dia: daqui(24).slice(0, 10),
        ocorrencias: [...semanais(mariana.id, 3)].reverse().map((o) => ({ ...o, numero_da_ocorrencia: 99 })),
      })
      .throwOnError();
    const criadas = await ocorrenciasDa(data as string);
    expect(criadas.map((o) => o.numero_da_ocorrencia)).toEqual([1, 2, 3]);
  });

  it("cancelar uma Ocorrência não renumera as outras", async () => {
    const { mariana, ocorrencias } = await umaSerie();
    await mariana.cliente.rpc("editar_eventos", { alteracoes: [alteracao(ocorrencias[1], { status: "cancelado" })] }).throwOnError();
    const { data } = await admin.from("eventos").select("numero_da_ocorrencia").eq("serie_id", ocorrencias[0].serie_id).order("inicio").throwOnError();
    expect(data.map((o) => o.numero_da_ocorrencia)).toEqual([1, 2, 3]);
  });

  it("Evento avulso fica sem número", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const { data } = await admin.from("eventos").insert({ ...eventoDe(culto.id, mariana.id), criado_por: mariana.id }).select("numero_da_ocorrencia").single().throwOnError();
    expect(data.numero_da_ocorrencia).toBeNull();
  });

  it("só uma Ocorrência de Série leva número", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const { error } = await admin.from("eventos").insert({ ...eventoDe(culto.id, mariana.id), criado_por: mariana.id, numero_da_ocorrencia: 1 });
    expect(error).not.toBeNull();
  });

  it("aceita 53 Ocorrências semanais dentro de 12 meses", async () => {
    const { error } = await criarComo(53);
    expect(error).toBeNull();
  });

  it("recusa Ocorrência além de 12 meses", async () => {
    const { error } = await criarComo(3, REGRA, "2000-01-01");
    expect(error?.message).toMatch(LIMITE);
  });

  it("recusa mais de 53 Ocorrências", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const mesmoDia = Array.from({ length: 54 }, (_, i) => ocorrencia(mariana.id, { inicio: daqui(24 + i), fim: null }));
    const { error } = await mariana.cliente.rpc("criar_serie", { categoria: culto.id, regra: REGRA, primeiro_dia: daqui(24).slice(0, 10), ocorrencias: mesmoDia });
    expect(error?.message).toMatch(LIMITE);
  });

  it("recusa repetição mais frequente que semanal", async () => {
    for (const regra of [
      { frequencia: "quinzenal", dias: [0], termino: { ocorrencias: 3 } },
      { frequencia: "mensal", posicao: 5, diaDaSemana: 0, termino: { ocorrencias: 3 } },
      { frequencia: "semanal", dias: [0, 3], termino: { ocorrencias: 3 } },
    ]) {
      const { error } = await criarComo(3, regra);
      expect(error, JSON.stringify(regra)).not.toBeNull();
    }
  });
});

describe("editar Ocorrências", () => {
  it("quem edita a Categoria grava várias de uma vez e marca a editada", async () => {
    const { mariana, ocorrencias } = await umaSerie();
    const { error } = await mariana.cliente.rpc("editar_eventos", {
      alteracoes: [alteracao(ocorrencias[0], { local: "Quadra", editada: true }), alteracao(ocorrencias[1], { local: "Quadra" })],
    });
    expect(error).toBeNull();

    const depois = await Promise.all(ocorrencias.map((o) => admin.from("eventos").select("local, editada").eq("id", o.id).single()));
    expect(depois.map((r) => r.data)).toEqual([
      { local: "Quadra", editada: true },
      { local: "Quadra", editada: false },
      { local: "Templo", editada: false },
    ]);
  });

  it("o Responsável de uma Ocorrência não altera as outras, e nada é gravado", async () => {
    const { id, ocorrencias } = await umaSerie();
    const beythel = await comFuncoes("Beythel", "lider", ["Líder do louvor"]);
    await admin.from("eventos").update({ responsavel_id: beythel.id }).eq("id", ocorrencias[0].id).throwOnError();

    const { error } = await beythel.cliente.rpc("editar_eventos", {
      alteracoes: [
        alteracao({ ...ocorrencias[0], responsavel_id: beythel.id }, { local: "Quadra" }),
        alteracao(ocorrencias[1], { local: "Quadra" }),
      ],
    });
    expect(error?.code).toBe("42501");
    expect((await ocorrenciasDa(id)).map((o) => o.local)).toEqual(["Templo", "Templo", "Templo"]);
  });

  it("uma Ocorrência Cancelada só o Admin edita", async () => {
    const { mariana, ocorrencias } = await umaSerie();
    await admin.from("eventos").update({ status: "cancelado" }).eq("id", ocorrencias[0].id).throwOnError();
    const edicao = { alteracoes: [alteracao(ocorrencias[0], { status: "cancelado", local: "Quadra" })] };

    const deLider = await mariana.cliente.rpc("editar_eventos", edicao);
    expect(deLider.error?.code).toBe("42501");

    const lucas = await comFuncoes("Admin", "admin", []);
    const doAdmin = await lucas.cliente.rpc("editar_eventos", edicao);
    expect(doAdmin.error).toBeNull();
  });

  it("um Evento fora de Série continua editável como antes, mesmo Cancelado", async () => {
    const mariana = await comFuncoes("Mariana", "lider", [MARIANA]);
    const culto = await categoria("Culto");
    const { data } = await admin
      .from("eventos")
      .insert({ ...eventoDe(culto.id, mariana.id, { status: "cancelado" }), criado_por: mariana.id })
      .select("id")
      .single()
      .throwOnError();
    const { data: editado } = await mariana.cliente.from("eventos").update({ local: "Quadra" }).eq("id", data.id).select("id");
    expect(editado).toHaveLength(1);
  });
});

describe("encerrar e excluir Série", () => {
  it("exclui a partir da ocorrência escolhida, incluindo um Confirmado futuro, só para o Admin", async () => {
    const { mariana, id, ocorrencias } = await umaSerie();
    const lucas = await comFuncoes("Admin", "admin", []);
    await mariana.cliente.rpc("editar_eventos", {
      alteracoes: [alteracao(ocorrencias[2], { status: "confirmado" })],
    }).throwOnError();

    const args = { alvo: ocorrencias[1].id };
    const deLider = await mariana.cliente.rpc("excluir_ocorrencias_seguintes", args);
    expect(deLider.error?.code).toBe("42501");
    expect(await ocorrenciasDa(id)).toHaveLength(3);

    const doAdmin = await lucas.cliente.rpc("excluir_ocorrencias_seguintes", args).throwOnError();
    expect(doAdmin.data).toEqual({ excluidas: 2, preservadas: 0 });
    expect((await ocorrenciasDa(id)).map((o) => o.id)).toEqual([ocorrencias[0].id]);
  });

  it("usa a data remarcada e preserva um Confirmado passado e uma ocorrência com chamada", async () => {
    const { id, ocorrencias } = await umaSerie();
    const lucas = await comFuncoes("Admin", "admin", []);
    await lucas.cliente.rpc("editar_eventos", {
      alteracoes: [
        alteracao(ocorrencias[1], { inicio: daqui(-72) }),
        alteracao(ocorrencias[2], { inicio: daqui(-48), status: "confirmado" }),
      ],
    }).throwOnError();
    const { data: aluno } = await admin.from("adolescentes")
      .insert({ nome: "Ana da Série", nascimento: "2011-05-10", genero: "feminino" })
      .select("id").single().throwOnError();
    await admin.from("presencas").insert({
      evento_id: ocorrencias[0].id,
      adolescente_id: aluno.id,
      registrado_por: lucas.id,
    }).throwOnError();

    const { data } = await lucas.cliente.rpc("excluir_ocorrencias_seguintes", {
      alvo: ocorrencias[1].id,
    }).throwOnError();
    expect(data).toEqual({ excluidas: 1, preservadas: 2 });
    expect((await ocorrenciasDa(id)).map((o) => o.id)).toEqual([ocorrencias[2].id, ocorrencias[0].id]);
  });

  it("encerrar guarda o dia final e cancela as indicadas", async () => {
    const { mariana, id, ocorrencias } = await umaSerie();

    const { error } = await mariana.cliente.rpc("encerrar_serie", {
      serie: id,
      ate: "2026-11-10",
      alteracoes: [alteracao(ocorrencias[2], { status: "cancelado" })],
    });
    expect(error).toBeNull();

    const { data: serie } = await admin.from("series").select("encerrada_em").eq("id", id).single();
    expect(serie?.encerrada_em).toBe("2026-11-10");
    expect((await ocorrenciasDa(id)).map((o) => o.status)).toEqual(["planejado", "planejado", "cancelado"]);
  });

  it("quem não tem Função na Área não encerra, e nada é cancelado", async () => {
    const { id, ocorrencias } = await umaSerie();
    const beythel = await comFuncoes("Beythel", "lider", ["Líder do louvor"]);

    const { error } = await beythel.cliente.rpc("encerrar_serie", {
      serie: id,
      ate: "2026-11-10",
      alteracoes: [alteracao(ocorrencias[2], { status: "cancelado" })],
    });
    expect(error?.code).toBe("42501");
    expect((await ocorrenciasDa(id)).map((o) => o.status)).toEqual(["planejado", "planejado", "planejado"]);
  });

  it("só o Admin exclui a Série, que leva as Ocorrências junto", async () => {
    const { mariana, id } = await umaSerie();
    const lucas = await comFuncoes("Admin", "admin", []);

    const deLider = await mariana.cliente.from("series").delete().eq("id", id).select("id");
    expect(deLider.data).toHaveLength(0);
    expect(await ocorrenciasDa(id)).toHaveLength(3);

    const doAdmin = await lucas.cliente.from("series").delete().eq("id", id).select("id");
    expect(doAdmin.data).toHaveLength(1);
    expect(await ocorrenciasDa(id)).toHaveLength(0);
  });
});
