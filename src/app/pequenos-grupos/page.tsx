import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { FUSO } from "@/dominio/fuso";
import { exigirLideranca } from "@/lib/contas/perfil";
import { supabaseDoServidor } from "@/lib/supabase/servidor";

export default async function PequenosGrupos() {
  const eu = await exigirLideranca();
  const db = await supabaseDoServidor();
  const [{ data: grupos }, { data: reunioes }, { data: chamadas }] = await Promise.all([
    db.from("pequenos_grupos").select("id, nome, criado_em").eq("lider_id", eu.id).order("nome").throwOnError(),
    db.from("eventos").select("id, titulo, inicio, categorias!inner(nome)")
      .eq("categorias.nome", "Pequeno grupo").not("status", "in", "(cancelado,adiado,rascunho)")
      .order("inicio", { ascending: false }).throwOnError(),
    db.from("chamadas_de_pequeno_grupo").select("grupo_id, evento_id, presentes").throwOnError(),
  ]);
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: FUSO });
  const feitas = new Map(chamadas.map((c) => [`${c.grupo_id}/${c.evento_id}`, c.presentes.length]));

  return (
    <>
      <Cabecalho admin={eu.nivel === "admin"} lideranca />
      <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
        <h1 className="text-2xl font-semibold">Pequenos grupos</h1>
        {!grupos.length && <p>Você ainda não é responsável por um Pequeno grupo.</p>}
        {grupos.map((grupo) => {
          const doGrupo = reunioes.filter((e) => new Date(e.inicio) >= new Date(grupo.criado_em)
            && new Date(e.inicio).toLocaleDateString("sv-SE", { timeZone: FUSO }) <= hoje);
          return (
            <section key={grupo.id} className="grid gap-3">
              <h2 className="text-xl font-semibold">{grupo.nome}</h2>
              {!doGrupo.length && <p>Nenhuma reunião disponível para chamada.</p>}
              {doGrupo.map((e) => {
                const total = feitas.get(`${grupo.id}/${e.id}`);
                return (
                  <Link className="toque flex flex-wrap justify-between gap-2 rounded-xl border border-borda bg-superficie p-4" key={e.id} href={`/pequenos-grupos/${grupo.id}/${e.id}`}>
                    <span>{e.titulo} · {new Date(e.inicio).toLocaleDateString("pt-BR", { timeZone: FUSO })}</span>
                    <span>{total === undefined ? "Fazer chamada" : `${total} presentes`}</span>
                  </Link>
                );
              })}
            </section>
          );
        })}
      </main>
    </>
  );
}
