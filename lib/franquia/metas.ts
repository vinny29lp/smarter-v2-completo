/**
 * Metas de venda de franquia por região. Funções puras (sem "@/").
 * Meta = nº de unidades vendidas no ano, para o Brasil ou para uma UF.
 */

export interface ProgressoMeta {
  meta: number;
  vendidas: number;
  restante: number;
  pct: number;
  /** quanto já deveria ter sido vendido se o ritmo fosse uniforme no ano */
  esperadoAteHoje: number;
  status: "batida" | "no_ritmo" | "atrasada" | "futura";
}

/** Fração do ano já decorrida (0 para ano futuro, 1 para ano passado). */
export function fracaoDoAno(ano: number, agora: Date): number {
  const ini = Date.UTC(ano, 0, 1), fim = Date.UTC(ano + 1, 0, 1);
  if (agora.getTime() <= ini) return 0;
  if (agora.getTime() >= fim) return 1;
  return (agora.getTime() - ini) / (fim - ini);
}

export function progressoMeta(meta: number, vendidas: number, ano: number, agora: Date): ProgressoMeta {
  const m = Math.max(0, Math.round(meta));
  const f = fracaoDoAno(ano, agora);
  const esperado = Math.round(m * f * 10) / 10;
  const restante = Math.max(0, m - vendidas);
  const status: ProgressoMeta["status"] = vendidas >= m && m > 0 ? "batida" : f === 0 ? "futura" : vendidas + 0.5 >= esperado ? "no_ritmo" : "atrasada";
  return { meta: m, vendidas, restante, pct: m ? Math.min(100, Math.round((vendidas / m) * 100)) : 0, esperadoAteHoje: esperado, status };
}

export interface ContagensFunil {
  leads: number;          // todos os leads que já entraram
  qualificados: number;   // chegaram a qualificado ou além (ou foram vendidos)
  reunioes: number;       // chegaram a reunião ou além (ou tiveram reunião registrada)
  vendidos: number;
}
export interface TaxasFunil {
  leadParaQualificado: number;
  qualificadoParaReuniao: number;
  reuniaoParaVenda: number;
}
export const TAXAS_PADRAO: TaxasFunil = { leadParaQualificado: 0.1, qualificadoParaReuniao: 0.6, reuniaoParaVenda: 0.2 };
export const AMOSTRA_MINIMA = 20;

export interface TaxasComOrigem {
  taxas: TaxasFunil;
  origem: Record<keyof TaxasFunil, "observado" | "premissa">;
}

/** Usa a taxa observada quando a base do passo tem ao menos AMOSTRA_MINIMA e algum resultado; senão a premissa. */
export function taxasDoFunil(c: ContagensFunil, padrao: TaxasFunil = TAXAS_PADRAO): TaxasComOrigem {
  const passo = (num: number, den: number, pad: number): [number, "observado" | "premissa"] =>
    den >= AMOSTRA_MINIMA && num > 0 ? [Math.min(1, num / den), "observado"] : [pad, "premissa"];
  const [a, oa] = passo(c.qualificados, c.leads, padrao.leadParaQualificado);
  const [b, ob] = passo(c.reunioes, c.qualificados, padrao.qualificadoParaReuniao);
  const [d, od] = passo(c.vendidos, c.reunioes, padrao.reuniaoParaVenda);
  return { taxas: { leadParaQualificado: a, qualificadoParaReuniao: b, reuniaoParaVenda: d }, origem: { leadParaQualificado: oa, qualificadoParaReuniao: ob, reuniaoParaVenda: od } };
}

/** Quantos leads novos, quantos qualificados e quantas reuniões são preciso gerar para vender `vendasRestantes`. */
export function necessidadeParaMeta(vendasRestantes: number, t: TaxasFunil) {
  const v = Math.max(0, vendasRestantes);
  const reunioes = Math.ceil(v / t.reuniaoParaVenda);
  const qualificados = Math.ceil(reunioes / t.qualificadoParaReuniao);
  const leads = Math.ceil(qualificados / t.leadParaQualificado);
  return { reunioes, qualificados, leads };
}

export interface RegiaoTrafego {
  codigoIbge: string;
  nome: string;
  uf: string;
  empresas: number | null;
  vagas: number;
  leadsAtivos: number;
}
export interface AlvoTrafego extends RegiaoTrafego {
  score: number;
  motivo: string;
}
export const MIN_EMPRESAS_TRAFEGO = 1000;

/**
 * Onde vale anunciar: município com vaga livre e mercado de empresas relevante, descontando
 * a quem já tem muitos leads ativos (já há gente para atender). Só dados do Território e do CRM.
 */
export function alvosDeTrafego(regs: RegiaoTrafego[], opts: { minEmpresas?: number; limite?: number } = {}): AlvoTrafego[] {
  const min = opts.minEmpresas ?? MIN_EMPRESAS_TRAFEGO;
  return regs
    .filter((r) => r.vagas > 0 && (r.empresas ?? 0) >= min)
    .map((r) => {
      const score = Math.round((((r.empresas ?? 0) / 1000) * Math.min(r.vagas, 5)) / (1 + r.leadsAtivos) * 10) / 10;
      const motivo = `${(r.empresas ?? 0).toLocaleString("pt-BR")} empresas, ${r.vagas} vaga${r.vagas === 1 ? "" : "s"} livre${r.vagas === 1 ? "" : "s"}, ${r.leadsAtivos === 0 ? "nenhum lead ativo" : `${r.leadsAtivos} lead${r.leadsAtivos === 1 ? "" : "s"} ativo${r.leadsAtivos === 1 ? "" : "s"}`}`;
      return { ...r, score, motivo };
    })
    .sort((a, b) => b.score - a.score || (b.empresas ?? 0) - (a.empresas ?? 0))
    .slice(0, opts.limite ?? 20);
}

/** Cidades com leads ativos mas sem vaga: não anunciar ali; avisar o lead e oferecer outra região. */
export function regioesSemVagaComLeads(regs: RegiaoTrafego[], limite = 15): RegiaoTrafego[] {
  return regs.filter((r) => r.vagas === 0 && r.leadsAtivos > 0).sort((a, b) => b.leadsAtivos - a.leadsAtivos).slice(0, limite);
}
