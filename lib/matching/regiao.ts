/** Região do estudante × vaga: independe da unidade de origem do estudante. Funções puras (sem "@/"). */
const UFS = new Set(["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"]);

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** "Cuiabá/MT" → "Cuiabá"; tira espaços repetidos. */
export function limparCidade(c?: string | null): string {
  return (c || "").split("/")[0].replace(/\s+/g, " ").trim();
}

/** Chave de comparação: sem acento, minúscula, sem pontuação. */
export function chaveCidade(c?: string | null): string {
  return semAcento(limparCidade(c)).toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

/** UF válida em maiúsculas, ou null (a base tem lixo como "GU", "LO", "SÃ"). */
export function ufValida(uf?: string | null): string | null {
  const u = (uf || "").trim().toUpperCase();
  return UFS.has(u) ? u : null;
}

/** Grafias a consultar no banco (a comparação com maiúsculas/minúsculas é feita pelo Prisma). */
export function variantesCidade(c?: string | null): string[] {
  const a = limparCidade(c);
  if (!a) return [];
  return Array.from(new Set([a, semAcento(a)]));
}

export function mesmaCidade(a?: string | null, b?: string | null): boolean {
  const x = chaveCidade(a);
  return x !== "" && x === chaveCidade(b);
}
