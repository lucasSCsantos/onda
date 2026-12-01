import "server-only";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { BUCKET_DAS_CAPAS, MAXIMO_DA_CAPA, TIPOS_DE_CAPA } from "@/dominio/capas";
import { supabaseDeServico } from "@/lib/supabase/servico";

export async function enviarCapa(arquivo: File): Promise<{ caminho: string } | { erro: string }> {
  if (arquivo.size > MAXIMO_DA_CAPA || !TIPOS_DE_CAPA.includes(arquivo.type)) {
    return { erro: "Selecione uma imagem JPG, PNG ou WebP de até 3 MB." };
  }
  let imagem: Buffer;
  try {
    const origem = sharp(Buffer.from(await arquivo.arrayBuffer()), { limitInputPixels: 24_000_000 });
    const { format } = await origem.metadata();
    if (!format || !TIPOS_DE_CAPA.includes(`image/${format}`)) return { erro: "O arquivo não é uma imagem JPG, PNG ou WebP válida." };
    imagem = await origem.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
  } catch {
    return { erro: "Não foi possível ler a imagem. Escolha outro arquivo." };
  }
  const caminho = `${randomUUID()}.webp`;
  const { error } = await supabaseDeServico().storage.from(BUCKET_DAS_CAPAS).upload(caminho, imagem, {
    contentType: "image/webp",
    upsert: false,
  });
  if (error) {
    console.error("Não foi possível enviar capa ao Supabase Storage:", error.message);
    return { erro: "Não foi possível enviar a capa ao Supabase. Tente novamente." };
  }
  return { caminho };
}
