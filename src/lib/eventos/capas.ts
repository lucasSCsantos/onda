import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { MAXIMO_DA_CAPA, TIPOS_DE_CAPA } from "@/dominio/capas";
import { criarClienteDoGoogle, lerCredenciais } from "@/lib/drive/google";
import { ErroDoDrive } from "@/dominio/drive";

export const PASTA_DE_CAPAS = "Capas de Eventos";

let clienteDeCapas: ReturnType<typeof criarClienteDoGoogle> | null | undefined;

export function driveDeCapas() {
  if (clienteDeCapas !== undefined) return clienteDeCapas;
  const clientId = process.env.GOOGLE_CAPAS_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CAPAS_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_CAPAS_REFRESH_TOKEN;
  const credenciais = clientId && clientSecret && refreshToken
    ? { clientId, clientSecret, refreshToken }
    : lerCredenciais(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  clienteDeCapas = credenciais ? criarClienteDoGoogle({ credenciais }) : null;
  return clienteDeCapas;
}

export async function enviarCapa(arquivo: File, raiz: string | null): Promise<{ id: string } | { erro: string }> {
  if (arquivo.size > MAXIMO_DA_CAPA || !TIPOS_DE_CAPA.includes(arquivo.type)) {
    return { erro: "Selecione uma imagem JPG, PNG ou WebP de até 3 MB." };
  }
  const drive = driveDeCapas();
  if (!raiz || !drive) return { erro: "O Drive para capas precisa ser configurado pela administração." };

  let imagem: Buffer;
  try {
    const origem = sharp(Buffer.from(await arquivo.arrayBuffer()), { limitInputPixels: 24_000_000 });
    const { format } = await origem.metadata();
    if (!format || !TIPOS_DE_CAPA.includes(`image/${format}`)) return { erro: "O arquivo não é uma imagem JPG, PNG ou WebP válida." };
    imagem = await origem.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
  } catch {
    return { erro: "Não foi possível ler a imagem. Escolha outro arquivo." };
  }
  try {
    const pasta = await drive.buscarPasta(PASTA_DE_CAPAS, raiz) ?? await drive.criarPasta(PASTA_DE_CAPAS, raiz);
    const nome = `${createHash("sha256").update(imagem).digest("hex")}.webp`;
    return { id: await drive.enviarCapa(pasta.id, nome, imagem) };
  } catch (erro) {
    const detalhe = erro instanceof ErroDoDrive ? erro.message : "erro inesperado no envio da capa";
    console.error("Não foi possível enviar capa ao Drive:", detalhe);
    return { erro: `Não foi possível enviar a capa ao Drive. ${detalhe}` };
  }
}
