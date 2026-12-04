/**
 * Resolve o local de um lead de franquia para um município do IBGE.
 * A base real tem cidade como código do IBGE ("3549904"), como nome ("Rio de Janeiro")
 * e estado como sigla ou por extenso. Funções puras (sem "@/").
 */
import { acharMunicipio, chaveNome, type MuniRef } from "@/lib/territorio/vinculo";

const UF_POR_NOME: Record<string, string> = {
  acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA", ceara: "CE", "distrito federal": "DF",
  "espirito santo": "ES", goias: "GO", maranhao: "MA", "mato grosso": "MT", "mato grosso do sul": "MS",
  "minas gerais": "MG", para: "PA", paraiba: "PB", parana: "PR", pernambuco: "PE", piaui: "PI",
  "rio de janeiro": "RJ", "rio grande do norte": "RN", "rio grande do sul": "RS", rondonia: "RO", roraima: "RR",
  "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE", tocantins: "TO",
};
const SIGLAS = new Set(Object.values(UF_POR_NOME));

/** "RJ", "rj", "Rio de Janeiro" → "RJ". Null se não der para saber. */
export function normalizarUF(v?: string | null): string | null {
  const t = (v || "").trim();
  if (!t) return null;
  const sigla = t.toUpperCase();
  if (sigla.length === 2 && SIGLAS.has(sigla)) return sigla;
  return UF_POR_NOME[chaveNome(t)] ?? null;
}

export function resolverLocal(cidade: string | null | undefined, estado: string | null | undefined, munis: MuniRef[]): MuniRef | null {
  const c = (cidade || "").trim();
  if (!c) return null;
  if (/^\d{7}$/.test(c)) return munis.find((m) => m.codigoIbge === c) ?? null;
  // "Niterói/RJ" → cidade + UF embutida
  const [nome, ufEmbutida] = c.split("/");
  const uf = normalizarUF(estado) ?? normalizarUF(ufEmbutida);
  if (uf) return acharMunicipio(nome, uf, munis);
  // sem UF: só aceita se o nome for único no Brasil
  const k = chaveNome(nome);
  const achados = munis.filter((m) => chaveNome(m.nome) === k);
  return achados.length === 1 ? achados[0] : null;
}
