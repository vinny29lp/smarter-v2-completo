/**
 * Território: quantas unidades cabem em cada município e o que ainda está livre.
 * Funções puras (sem "@/") para serem testadas fora do Next.
 *
 * Regra do contrato: a cada 200 mil habitantes cabe uma unidade. A demarcação
 * pode ser por bairro, cidade ou região, desde que respeite o limite.
 * Município com menos de 200 mil habitantes comporta 1 unidade (uma unidade
 * pode cobrir vários municípios pequenos vizinhos: cada um fica vinculado a ela).
 */

export const HABITANTES_POR_UNIDADE = 200_000;

/** Premissas da estimativa de mercado. Todas ajustáveis na tela. */
export interface PremissasMercado {
  /** % das empresas do município que contratam estagiário por meio de um agente de integração */
  penetracaoPct: number;
  /** estagiários por empresa que contrata */
  estagiariosPorEmpresa: number;
  /** valor mensal cobrado por estagiário (R$) */
  valorMensal: number;
  /** custo mensal por estagiário repassado à Smarter (R$) */
  custoPorEstagiario: number;
}

/** Mesmos números do simulador da página de franquia (R$140 de valor, R$13 de custo). */
export const PREMISSAS_PADRAO: PremissasMercado = {
  penetracaoPct: 2,
  estagiariosPorEmpresa: 2,
  valorMensal: 140,
  custoPorEstagiario: 13,
};

export type SituacaoTerritorio = "LIVRE" | "PARCIAL" | "LOTADO" | "SEM_DADOS";

/** Quantas unidades cabem no município. */
export function capacidade(populacao: number | null | undefined, habPorUnidade = HABITANTES_POR_UNIDADE): number {
  if (!populacao || populacao <= 0) return 0;
  return Math.max(1, Math.floor(populacao / habPorUnidade));
}

/** Vagas de unidade ainda livres (nunca negativo). */
export function vagasLivres(populacao: number | null | undefined, ocupadas: number, habPorUnidade = HABITANTES_POR_UNIDADE): number {
  return Math.max(0, capacidade(populacao, habPorUnidade) - Math.max(0, ocupadas));
}

export function situacao(populacao: number | null | undefined, ocupadas: number, habPorUnidade = HABITANTES_POR_UNIDADE): SituacaoTerritorio {
  const cap = capacidade(populacao, habPorUnidade);
  if (cap === 0) return "SEM_DADOS";
  if (ocupadas <= 0) return "LIVRE";
  return ocupadas >= cap ? "LOTADO" : "PARCIAL";
}

/** Crescimento anual composto entre dois censos, em %. Null se faltar dado. */
export function crescimentoAnualPct(pop2010: number | null | undefined, pop2022: number | null | undefined): number | null {
  if (!pop2010 || !pop2022 || pop2010 <= 0 || pop2022 <= 0) return null;
  return (Math.pow(pop2022 / pop2010, 1 / 12) - 1) * 100;
}

/** Faixa de potencial para o Sales conversar: considera tamanho do mercado e crescimento. */
export function potencial(empresas: number | null | undefined, crescPct: number | null): "ALTO" | "MEDIO" | "BAIXO" {
  const e = empresas ?? 0;
  const bonus = crescPct !== null && crescPct >= 1 ? 1.25 : crescPct !== null && crescPct < 0 ? 0.8 : 1;
  const v = e * bonus;
  if (v >= 8_000) return "ALTO";
  if (v >= 2_500) return "MEDIO";
  return "BAIXO";
}

export interface EstimativaMercado {
  empresasQueContratam: number;
  estagiarios: number;
  receitaMensal: number;
  resultadoMensal: number;
}

/**
 * Estimativa de mercado POR UNIDADE: divide o mercado do município pela
 * quantidade de unidades que cabem nele. É um exemplo condicionado às premissas,
 * nunca uma promessa de faturamento.
 */
export function estimativaPorUnidade(
  empresas: number | null | undefined,
  populacao: number | null | undefined,
  p: PremissasMercado = PREMISSAS_PADRAO,
): EstimativaMercado {
  const cap = Math.max(1, capacidade(populacao));
  const empresasQueContratam = ((empresas ?? 0) * p.penetracaoPct) / 100 / cap;
  const estagiarios = empresasQueContratam * p.estagiariosPorEmpresa;
  return {
    empresasQueContratam: Math.round(empresasQueContratam),
    estagiarios: Math.round(estagiarios),
    receitaMensal: Math.round(estagiarios * p.valorMensal),
    resultadoMensal: Math.round(estagiarios * (p.valorMensal - p.custoPorEstagiario)),
  };
}

// ─── Projeção de vendas de franquia e LTV (visão da Smarter como franqueadora) ───

/** Mesmos valores do simulador da página de franquia (COF 07/2026). */
export const TAXA_SISTEMA_MENSAL = 250;
export const CUSTO_POR_ESTAGIARIO = 13;

export interface PremissasRede {
  /** unidades de franquia vendidas por ano */
  vendasAno: number;
  /** taxa de franquia média cobrada por unidade (R$) */
  taxaFranquia: number;
  /** contratos de estágio ativos por unidade, em média */
  contratosPorUnidade: number;
  /** quantos meses uma unidade permanece na rede, para o LTV */
  mesesVida: number;
}

export interface ProjecaoRede {
  receitaTaxasAno: number;
  recorrenciaMensalPorUnidade: number;
  /** vendas distribuídas ao longo do ano: cada unidade rende em média 6 meses de recorrência no ano 1 */
  receitaAno1: number;
  /** receita anual quando todas as unidades vendidas no ano já estiverem rodando */
  receitaAnualRegime: number;
  ltvUnidade: number;
  /** anos para ocupar as vagas livres no ritmo informado; null se não houver ritmo */
  anosParaPreencher: number | null;
}

export function projecaoRede(p: PremissasRede, vagasLivresBrasil: number): ProjecaoRede {
  const recMensal = TAXA_SISTEMA_MENSAL + CUSTO_POR_ESTAGIARIO * Math.max(0, p.contratosPorUnidade);
  const vendas = Math.max(0, p.vendasAno);
  const taxas = vendas * Math.max(0, p.taxaFranquia);
  return {
    receitaTaxasAno: Math.round(taxas),
    recorrenciaMensalPorUnidade: Math.round(recMensal),
    receitaAno1: Math.round(taxas + vendas * recMensal * 6),
    receitaAnualRegime: Math.round(taxas + vendas * recMensal * 12),
    ltvUnidade: Math.round(Math.max(0, p.taxaFranquia) + recMensal * Math.max(0, p.mesesVida)),
    anosParaPreencher: vendas > 0 ? Math.round((vagasLivresBrasil / vendas) * 10) / 10 : null,
  };
}

/** LTV de um contrato de estágio (receita da unidade): valor mensal médio × meses médios de duração. */
export function ltvContrato(valorMensalMedio: number, mesesMedios: number): number {
  return Math.round(Math.max(0, valorMensalMedio) * Math.max(0, mesesMedios));
}
