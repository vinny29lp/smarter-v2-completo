/** Regras puras do fechamento automático de franquia (Alizo → Lia). Sem "@/", testável. */

export const PROJETO_EXPANSAO = "PROJETO_EXPANSAO";
export const PRAZO_COF_DIAS = 10; // Lei 13.966/2019: COF entregue ao menos 10 dias antes de assinar ou pagar

/** Envio automático só para os leads listados em FRANQUIA_FECHAMENTO_LEADS (ids separados por vírgula; "*" = todos). Vazio = nenhum. */
export function leadLiberado(lista: string | undefined | null, leadId: string): boolean {
  const ids = (lista || "").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes("*") || ids.includes(leadId);
}

export interface CondicaoAprovada { codigo: string; valor: number; formaPagamento: string; validaAte?: string; isencaoPrimeiroMesSistema?: boolean }

/** FRANQUIA_CONDICOES_APROVADAS (JSON). Vazio ou inválido = nenhuma condição aprovada (tudo vai para revisão). */
export function lerCondicoes(json: string | undefined | null): CondicaoAprovada[] {
  try {
    const l = JSON.parse(json || "[]");
    return (Array.isArray(l) ? l : []).filter((c) => c && typeof c.codigo === "string" && Number(c.valor) > 0 && String(c.formaPagamento || "").trim());
  } catch { return []; }
}

export function conferirCondicao(
  lista: CondicaoAprovada[],
  pedido: { codigo?: unknown; valor?: unknown },
  noCrm: { valor?: number | null; formaPagamento?: string | null },
  agora: Date,
): { condicao?: CondicaoAprovada; motivos: string[] } {
  const c = lista.find((x) => x.codigo === pedido.codigo);
  if (!c) return { motivos: ["condicao_nao_aprovada"] };
  const motivos: string[] = [];
  if (c.validaAte && agora.getTime() > new Date(`${c.validaAte}T23:59:59-03:00`).getTime()) motivos.push("condicao_vencida");
  if (Number(pedido.valor) !== Number(c.valor)) motivos.push("valor_diferente_da_condicao");
  if (noCrm.valor && Number(noCrm.valor) !== Number(c.valor)) motivos.push("valor_diferente_do_crm");
  if (noCrm.formaPagamento?.trim() && noCrm.formaPagamento.trim() !== c.formaPagamento.trim()) motivos.push("pagamento_diferente_do_crm");
  return { condicao: c, motivos };
}

export type SituacaoCof = { ok: true } | { ok: false; motivo: "cof_sem_registro" | "cof_versao_divergente" } | { ok: false; motivo: "aguardando_prazo_cof"; liberadoEm: Date };

/** `entregas` = downloads registrados pelo sistema (versão e primeira data). Declaração externa não conta. */
export function conferirCof(entregas: { versao: string; em: Date }[], versaoAprovada: string, agora: Date): SituacaoCof {
  if (!entregas.length) return { ok: false, motivo: "cof_sem_registro" };
  const datas = entregas.filter((e) => e.versao === versaoAprovada).map((e) => e.em.getTime());
  if (!datas.length) return { ok: false, motivo: "cof_versao_divergente" };
  const liberadoEm = new Date(Math.min(...datas) + PRAZO_COF_DIAS * 86_400_000);
  return agora >= liberadoEm ? { ok: true } : { ok: false, motivo: "aguardando_prazo_cof", liberadoEm };
}

const chave = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** `ocupacoes` = unidades e reservas do município, SEM as deste lead. */
export function conferirTerritorio(t: {
  capacidade: number;
  ocupacoes: { bairro: string | null }[];
  bairro?: string | null;
  bairrosConhecidos: string[];
}): string[] {
  if (t.capacidade <= 0 || t.ocupacoes.length >= t.capacidade) return ["territorio_sem_vaga"];
  const bairro = t.bairro ? chave(t.bairro) : "";
  if (bairro && t.bairrosConhecidos.length && !t.bairrosConhecidos.some((b) => chave(b) === bairro)) return ["bairro_desconhecido"];
  if (bairro && t.ocupacoes.some((o) => o.bairro && chave(o.bairro) === bairro)) return ["territorio_bairro_ocupado"];
  if (t.capacidade > 1) {
    if (!bairro) return ["bairro_obrigatorio"];
    // Alguém na cidade sem bairro definido: não dá para garantir que não há sobreposição.
    if (t.ocupacoes.some((o) => !o.bairro)) return ["territorio_demarcacao_indefinida"];
  }
  return [];
}
