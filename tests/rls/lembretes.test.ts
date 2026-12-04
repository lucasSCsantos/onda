import { expect, it } from "vitest";
import { admin, categoria, comFuncoes, eventoDe, funcao } from "./ambiente";

it("cria os lembretes futuros vinculados e atribui a mídia ao reenviar a mesma criação", async () => {
  const ensino = await comFuncoes("Ensino", "lider", ["Líder do ensino"]);
  const midia = await comFuncoes("Mídia", "lider", ["Líder de comunicação e mídia"]);
  const pequenoGrupo = await categoria("Pequeno grupo");
  const postagem = await categoria("Postagem");
  const dia = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const id = crypto.randomUUID();
  const args = {
    evento_id: id,
    categoria: pequenoGrupo.id,
    evento: eventoDe(pequenoGrupo.id, ensino.id, {
      titulo: "Rede",
      inicio: `${dia}T22:00:00Z`,
      fim: `${dia}T23:00:00Z`,
    }),
    lembretes: [{ dias: 1, hora: "18:00" }, { dias: 3, hora: "12:00" }, { dias: 20, hora: "09:00" }],
  };

  const { data } = await ensino.cliente.rpc("criar_evento_com_lembretes", args).throwOnError();
  expect(data).toEqual([3]);
  const reenvio = await ensino.cliente.rpc("criar_evento_com_lembretes", args).throwOnError();
  expect(reenvio.data).toEqual([3]);
  const { data: postagens } = await midia.cliente.from("eventos")
    .select("titulo,categoria_id,status,responsavel_id,campos,inicio")
    .eq("evento_divulgado_id", id).order("inicio").throwOnError();

  expect(postagens).toMatchObject([
    { titulo: "Lembrete — Rede", categoria_id: postagem.id, status: "rascunho",
      campos: {}, inicio: new Date(Date.parse(`${dia}T15:00:00Z`) - 3 * 86_400_000).toISOString().replace(".000Z", "+00:00") },
    { titulo: "Lembrete — Rede", categoria_id: postagem.id, status: "rascunho",
      campos: {}, inicio: new Date(Date.parse(`${dia}T21:00:00Z`) - 86_400_000).toISOString().replace(".000Z", "+00:00") },
  ]);
  const responsavel = postagens[0].responsavel_id;
  expect(postagens[1].responsavel_id).toBe(responsavel);
  const { data: atribuicao } = await admin.from("funcoes_das_pessoas").select("pessoa_id,perfis(ativo)")
    .eq("pessoa_id", responsavel).eq("funcao_id", await funcao("Líder de comunicação e mídia")).single().throwOnError();
  expect(atribuicao.perfis).toEqual({ ativo: true });

  const lembretes = midia.cliente.from("eventos");
  await lembretes.update({ observacoes: "Preparar arte" }).eq("evento_divulgado_id", id).throwOnError();
  const semPlataforma = await lembretes.update({ status: "planejado" }).eq("evento_divulgado_id", id);
  expect(semPlataforma.error?.message).toContain("Plataforma");

  const { error } = await ensino.cliente.rpc("criar_evento_com_lembretes", {
    ...args, categoria: postagem.id, evento_id: crypto.randomUUID(),
  });
  expect(error?.code).toBe("42501");
});
