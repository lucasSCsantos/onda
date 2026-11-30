import { describe, expect, it } from "vitest";
import { admin, categoria, contaNova, eventoDe } from "./ambiente";

describe("Pequenos grupos", () => {
  it("mantém a lista da reunião após transferência e dá acesso somente ao responsável atual", async () => {
    const gestor = await contaNova("Admin dos grupos", "admin");
    const lider = await contaNova("Líder do grupo", "lider");
    const sucessor = await contaNova("Líder sucessor", "lider");
    const nome = `Grupo ${crypto.randomUUID()}`;
    const novoGrupo = { grupo: null, nome_do_grupo: nome, lider: lider.id };
    expect((await lider.cliente.rpc("salvar_pequeno_grupo", novoGrupo)).error?.code).toBe("42501");
    await gestor.cliente.rpc("salvar_pequeno_grupo", novoGrupo).throwOnError();
    const { data: grupo } = await gestor.cliente.from("pequenos_grupos").select("id").eq("nome", nome).single().throwOnError();
    const { data: ana } = await admin.from("adolescentes")
      .insert({ nome: "Ana do grupo", nascimento: "2011-05-10", genero: "feminino" }).select("id").single().throwOnError();
    await gestor.cliente.rpc("vincular_a_pequeno_grupo", { adolescente: ana.id, grupo: grupo.id }).throwOnError();

    const pg = await categoria("Pequeno grupo");
    const inicio = new Date();
    const fim = new Date(inicio.getTime() + 3 * 60 * 60_000);
    const { data: reuniao } = await admin.from("eventos").insert({
      ...eventoDe(pg.id, gestor.id, { inicio: inicio.toISOString(), fim: fim.toISOString() }),
      criado_por: gestor.id,
    }).select("id").single().throwOnError();
    await gestor.cliente.rpc("vincular_a_pequeno_grupo", { adolescente: ana.id, grupo: null }).throwOnError();

    const chamada = { grupo: grupo.id, evento: reuniao.id };
    const pendentesEm = (instante: Date) => admin.rpc("chamadas_pendentes_de_pequenos_grupos", {
      instante: instante.toISOString(),
    }).eq("grupo_id", grupo.id).eq("evento_id", reuniao.id).throwOnError();
    expect((await pendentesEm(new Date(fim.getTime() - 1000))).data).toEqual([]);
    expect((await pendentesEm(fim)).data).toEqual([expect.objectContaining({ lider_id: lider.id })]);
    expect((await lider.cliente.rpc("lista_da_chamada_de_pequeno_grupo", chamada).throwOnError()).data)
      .toEqual([{ id: ana.id, nome: "Ana do grupo" }]);
    expect((await gestor.cliente.rpc("salvar_chamada_de_pequeno_grupo", { ...chamada, presentes_na_reuniao: [] })).error?.code)
      .toBe("42501");
    expect((await lider.cliente.rpc("salvar_chamada_de_pequeno_grupo", {
      ...chamada, presentes_na_reuniao: [crypto.randomUUID()],
    })).error).toBeTruthy();
    await lider.cliente.rpc("salvar_chamada_de_pequeno_grupo", { ...chamada, presentes_na_reuniao: [] }).throwOnError();

    await gestor.cliente.rpc("salvar_pequeno_grupo", { ...novoGrupo, grupo: grupo.id, lider: sucessor.id }).throwOnError();
    expect((await lider.cliente.rpc("lista_da_chamada_de_pequeno_grupo", chamada).throwOnError()).data).toEqual([]);
    const { data: concluida } = await sucessor.cliente.from("chamadas_de_pequeno_grupo")
      .select("presentes").eq("grupo_id", grupo.id).eq("evento_id", reuniao.id).single().throwOnError();
    expect(concluida.presentes).toEqual([]);
    await sucessor.cliente.rpc("salvar_chamada_de_pequeno_grupo", { ...chamada, presentes_na_reuniao: [ana.id] }).throwOnError();
    expect((await pendentesEm(fim)).data).toEqual([]);
  });
});
