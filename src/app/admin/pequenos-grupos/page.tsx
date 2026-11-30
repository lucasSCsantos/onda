import { salvarGrupo, vincularAdolescente } from "@/lib/pequenos-grupos/acoes";
import { exigirAdmin } from "@/lib/contas/perfil";
import { supabaseDoServidor } from "@/lib/supabase/servidor";

const campo = "toque rounded-lg border border-borda bg-fundo px-3 py-2";
const botao = "toque rounded-lg bg-marca px-4 py-2 font-semibold text-white";

export default async function AdministrarPequenosGrupos() {
  await exigirAdmin();
  const db = await supabaseDoServidor();
  const [{ data: grupos }, { data: lideres }, { data: adolescentes }, { data: vinculos }] = await Promise.all([
    db.from("pequenos_grupos").select("id, nome, lider_id").order("nome").throwOnError(),
    db.from("perfis").select("id, nome").eq("ativo", true).in("nivel", ["admin", "lider"]).order("nome").throwOnError(),
    db.from("adolescentes").select("id, nome, ativo").order("nome").throwOnError(),
    db.from("vinculos_de_pequeno_grupo").select("grupo_id, adolescente_id").is("ate", null).throwOnError(),
  ]);
  const grupoPorAdolescente = new Map(vinculos.map((v) => [v.adolescente_id, v.grupo_id]));

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <h1 className="text-2xl font-semibold">Pequenos grupos</h1>
      {[{ id: "", nome: "", lider_id: "" }, ...grupos].map((grupo) => (
        <form key={grupo.id} action={salvarGrupo} className="grid gap-3 rounded-xl border border-borda bg-superficie p-4 sm:grid-cols-3">
          <input type="hidden" name="grupo" value={grupo.id} />
          <label className="grid gap-1">
            Nome
            <input name="nome" defaultValue={grupo.nome} required maxLength={100} className={campo} />
          </label>
          <label className="grid gap-1">
            Líder responsável
            <select name="lider" required defaultValue={lideres.some((l) => l.id === grupo.lider_id) ? grupo.lider_id : ""} className={campo}>
              <option value="">Selecione</option>
              {lideres.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          </label>
          <button className={`${botao} self-end`}>{grupo.id ? "Salvar grupo" : "Criar grupo"}</button>
        </form>
      ))}
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold">Adolescentes</h2>
        {adolescentes.filter((a) => a.ativo || grupoPorAdolescente.has(a.id)).map((a) => (
          <form key={a.id} action={vincularAdolescente} className="flex flex-wrap items-end gap-3 rounded-xl border border-borda bg-superficie p-3">
            <input type="hidden" name="adolescente" value={a.id} />
            <label className="grid flex-1 gap-1">
              {a.nome}{a.ativo ? "" : " (inativo)"}
              <select name="grupo" defaultValue={grupoPorAdolescente.get(a.id) ?? ""} className={campo}>
                <option value="">Sem grupo</option>
                {grupos.filter((g) => a.ativo || g.id === grupoPorAdolescente.get(a.id)).map((g) => (
                  <option key={g.id} value={g.id} disabled={!a.ativo}>{g.nome}</option>
                ))}
              </select>
            </label>
            <button className={botao}>Salvar vínculo</button>
          </form>
        ))}
      </section>
    </main>
  );
}
