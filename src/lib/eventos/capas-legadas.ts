import "server-only";
import { criarClienteDoGoogle, lerCredenciais } from "@/lib/drive/google";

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
