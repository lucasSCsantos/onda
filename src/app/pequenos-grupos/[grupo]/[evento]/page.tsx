import Link from "next/link";
import { notFound } from "next/navigation";
import { Cabecalho } from "@/components/cabecalho";
import { FUSO } from "@/dominio/fuso";
import { exigirLideranca } from "@/lib/contas/perfil";
import { salvarChamada } from "@/lib/pequenos-grupos/acoes";
import { supabaseDoServidor } from "@/lib/supabase/servidor";

export default async function ChamadaDoGrupo({ params }: { params: Promise<{ grupo: string; evento: string }> }) {
  const eu = await exigirLideranca();
  const { grupo, evento } = await params;
  const db = await supabaseDoServidor();
  const [{ data: g }, { data: e }] = await Promise.all([
    db.from("pequenos_grupos").select("nome, criado_em").eq("id", grupo).eq("lider_id", eu.id).maybeSingle(),
    db.from("eventos").select("titulo, inicio, categorias!inner(nome)").eq("id", evento)
      .eq("categorias.nome", "Pequeno grupo").not("status", "in", "(cancelado,adiado,rascunho)").maybeSingle(),
  ]);
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: FUSO });
  if (!g || !e || new Date(e.inicio) < new Date(g.criado_em)
    || new Date(e.inicio).toLocaleDateString("sv-SE", { timeZone: FUSO }) > hoje) notFound();

  const [{ data: listaDoBanco }, { data: chamada }] = await Promise.all([
    db.rpc("lista_da_chamada_de_pequeno_grupo", { grupo, evento }).throwOnError(),
    db.from("chamadas_de_pequeno_grupo").select("presentes").eq("grupo_id", grupo).eq("evento_id", evento).maybeSingle().throwOnError(),
  ]);
  const lista = (listaDoBanco ?? []) as { id: string; nome: string }[];
  return (
    <>
      <Cabecalho admin={eu.nivel === "admin"} lideranca />
      <main className="mx-auto grid w-full max-w-xl content-start gap-4 px-4 py-8">
        <Link href="/pequenos-grupos" className="text-marca underline">Pequenos grupos</Link>
        <h1 className="text-2xl font-semibold">Chamada · {g.nome}</h1>
        <p>{e.titulo} · {new Date(e.inicio).toLocaleDateString("pt-BR", { timeZone: FUSO })}</p>
        {chamada && <p>Chamada concluída · {chamada.presentes.length} presentes</p>}
        <form key={chamada?.presentes.join(",") ?? "pendente"} action={salvarChamada.bind(null, grupo, evento)} className="grid gap-3">
          {!lista?.length && <p>Nenhum adolescente vinculado no início da reunião.</p>}
          {lista?.map((a) => (
            <label key={a.id} className="toque flex items-center gap-3 rounded-xl border border-borda bg-superficie p-3">
              <input type="checkbox" name="presente" value={a.id} defaultChecked={chamada?.presentes.includes(a.id)} />
              {a.nome}
            </label>
          ))}
          <button className="toque rounded-lg bg-marca px-4 py-2 font-semibold text-white">
            {chamada ? "Salvar correção" : "Concluir chamada"}
          </button>
        </form>
      </main>
    </>
  );
}
