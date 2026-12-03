/**
 * Liga unidade da rede → município do IBGE. Função pura (sem "@/").
 * A base de unidades tem cidade escrita à mão ("Cuiabá/MT", "Sertanzinho",
 * "Vila Adyana"), então a ligação automática é só um ponto de partida:
 * o admin corrige no mapa quando o texto não bate.
 */
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

export function chaveNome(c?: string | null): string {
  return semAcento((c || "").split("/")[0])
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface MuniRef {
  codigoIbge: string;
  nome: string;
  uf: string;
}

/** Município que casa com cidade+UF, ou null quando não há correspondência exata. */
export function acharMunicipio(cidade: string | null | undefined, uf: string | null | undefined, munis: MuniRef[]): MuniRef | null {
  const k = chaveNome(cidade);
  const u = (uf || "").trim().toUpperCase();
  if (!k || !u) return null;
  return munis.find((m) => m.uf === u && chaveNome(m.nome) === k) ?? null;
}

export interface RegiaoAtuacao {
  cidade?: string;
  uf?: string;
  bairro?: string;
}

export interface UnidadeRef {
  id: string;
  name: string;
  cidade: string;
  uf: string;
  regioesAtuacao: unknown;
}

/** Unidades de ensaio/teste não ocupam território. */
export function unidadeDeTeste(nome: string): boolean {
  return /ensaio|teste/i.test(nome);
}

/** Vínculos sugeridos para uma unidade: pelas regiões de atuação; sem elas, pela cidade/UF do cadastro. */
export function vinculosDaUnidade(u: UnidadeRef, munis: MuniRef[]): { codigoIbge: string; bairro: string | null }[] {
  if (unidadeDeTeste(u.name)) return [];
  const regioes = Array.isArray(u.regioesAtuacao) ? (u.regioesAtuacao as RegiaoAtuacao[]) : [];
  const alvos: RegiaoAtuacao[] = regioes.length ? regioes : [{ cidade: u.cidade, uf: u.uf }];
  const out: { codigoIbge: string; bairro: string | null }[] = [];
  const vistos = new Set<string>();
  for (const r of alvos) {
    const m = acharMunicipio(r.cidade, r.uf || u.uf, munis);
    if (!m) continue;
    const bairro = r.bairro?.trim() || null;
    const chave = `${m.codigoIbge}|${bairro ?? ""}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({ codigoIbge: m.codigoIbge, bairro });
  }
  return out;
}
