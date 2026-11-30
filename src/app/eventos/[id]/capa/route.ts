import { MAXIMO_DA_CAPA } from "@/dominio/capas";
import { driveDeCapas, PASTA_DE_CAPAS } from "@/lib/eventos/capas";
import { supabaseDoServidor } from "@/lib/supabase/servidor";

export async function GET(_pedido: Request, contexto: RouteContext<"/eventos/[id]/capa">) {
  const { id } = await contexto.params;
  const supabase = await supabaseDoServidor();
  // A política de leitura do Evento também protege a imagem.
  const { data } = await supabase.from("eventos").select("capa_drive_id").eq("id", id).maybeSingle();
  const naoEncontrada = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (!data?.capa_drive_id) return naoEncontrada();

  try {
    const drive = driveDeCapas();
    const { data: raiz } = await supabase.rpc("raiz_da_capa", { evento: id });
    if (!drive || !raiz) return naoEncontrada();
    const arquivo = await drive.obterItem(data.capa_drive_id);
    if (arquivo.mime !== "image/webp" || !/^[a-f0-9]{64}\.webp$/.test(arquivo.nome) ||
        !arquivo.tamanho || arquivo.tamanho > MAXIMO_DA_CAPA || arquivo.pais.length !== 1) return naoEncontrada();
    const pasta = await drive.obterItem(arquivo.pais[0]);
    if (!pasta.pasta || pasta.nome !== PASTA_DE_CAPAS || !pasta.pais.includes(raiz)) return naoEncontrada();

    const bytes = await drive.baixar(arquivo.id);
    if (bytes.byteLength > MAXIMO_DA_CAPA) return naoEncontrada();
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return naoEncontrada();
  }
}
