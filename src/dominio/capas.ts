export const MAXIMO_DA_CAPA = 3 * 1024 * 1024;
export const TIPOS_DE_CAPA = ["image/jpeg", "image/png", "image/webp"];
export const BUCKET_DAS_CAPAS = "capas-de-eventos";
export const enderecoDaCapa = (evento: string) => `/eventos/${evento}/capa`;
