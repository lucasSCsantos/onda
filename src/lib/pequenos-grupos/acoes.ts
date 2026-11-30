"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin, exigirLideranca } from "@/lib/contas/perfil";
import { supabaseDoServidor } from "@/lib/supabase/servidor";

export async function salvarGrupo(dados: FormData) {
  await exigirAdmin();
  const db = await supabaseDoServidor();
  await db.rpc("salvar_pequeno_grupo", {
    grupo: dados.get("grupo") || null,
    nome_do_grupo: dados.get("nome"),
    lider: dados.get("lider"),
  }).throwOnError();
  revalidatePath("/admin/pequenos-grupos");
}

export async function vincularAdolescente(dados: FormData) {
  await exigirAdmin();
  const db = await supabaseDoServidor();
  await db.rpc("vincular_a_pequeno_grupo", {
    adolescente: dados.get("adolescente"),
    grupo: dados.get("grupo") || null,
  }).throwOnError();
  revalidatePath("/admin/pequenos-grupos");
}

export async function salvarChamada(grupo: string, evento: string, dados: FormData) {
  await exigirLideranca();
  const db = await supabaseDoServidor();
  await db.rpc("salvar_chamada_de_pequeno_grupo", {
    grupo,
    evento,
    presentes_na_reuniao: dados.getAll("presente"),
  }).throwOnError();
  revalidatePath("/pequenos-grupos");
  revalidatePath(`/pequenos-grupos/${grupo}/${evento}`);
}
