import { prisma } from "@/lib/prisma";
import {
  capacidade,
  crescimentoAnualPct,
  estimativaPorUnidade,
  PREMISSAS_PADRAO,
  potencial,
  situacao,
  vagasLivres,
  type PremissasMercado,
  type SituacaoTerritorio,
} from "./capacidade";
import { vinculosDaUnidade, type MuniRef } from "./vinculo";

export interface LinhaMunicipio {
  codigoIbge: string;
  nome: string;
  uf: string;
  populacao: number | null;
  empresas: number | null;
  pibMil: number | null;
  crescimentoPct: number | null;
  capacidade: number;
  ocupadas: number;
  vagas: number;
  situacao: SituacaoTerritorio;
  potencial: "ALTO" | "MEDIO" | "BAIXO";
  estimativa: ReturnType<typeof estimativaPorUnidade>;
}

type MuniDb = {
  codigoIbge: string;
  nome: string;
  uf: string;
  populacao: number | null;
  populacao2010: number | null;
  empresas: number | null;
  pibMil: number | null;
};

function linha(m: MuniDb, ocupadas: number, p: PremissasMercado): LinhaMunicipio {
  const cresc = crescimentoAnualPct(m.populacao2010, m.populacao);
  return {
    codigoIbge: m.codigoIbge,
    nome: m.nome,
    uf: m.uf,
    populacao: m.populacao,
    empresas: m.empresas,
    pibMil: m.pibMil,
    crescimentoPct: cresc === null ? null : Math.round(cresc * 100) / 100,
    capacidade: capacidade(m.populacao),
    ocupadas,
    vagas: vagasLivres(m.populacao, ocupadas),
    situacao: situacao(m.populacao, ocupadas),
    potencial: potencial(m.empresas, cresc),
    estimativa: estimativaPorUnidade(m.empresas, m.populacao, p),
  };
}

export async function ocupadasPorMunicipio(): Promise<Map<string, number>> {
  const g = await prisma.territorioOcupacao.groupBy({ by: ["codigoIbge"], _count: { _all: true } });
  return new Map(g.map((x) => [x.codigoIbge, x._count._all]));
}

export interface ResumoUF {
  uf: string;
  municipios: number;
  populacao: number;
  empresas: number;
  capacidade: number;
  ocupadas: number;
  vagas: number;
  /** % da capacidade ainda livre */
  livrePct: number;
}

export async function resumoPorUF(): Promise<{ ufs: ResumoUF[]; total: Omit<ResumoUF, "uf" | "livrePct"> & { livrePct: number } }> {
  const [munis, oc] = await Promise.all([
    prisma.territorioMunicipio.findMany({ select: { codigoIbge: true, uf: true, populacao: true, empresas: true } }),
    ocupadasPorMunicipio(),
  ]);
  const por = new Map<string, ResumoUF>();
  for (const m of munis) {
    const r = por.get(m.uf) ?? { uf: m.uf, municipios: 0, populacao: 0, empresas: 0, capacidade: 0, ocupadas: 0, vagas: 0, livrePct: 0 };
    const o = oc.get(m.codigoIbge) ?? 0;
    r.municipios += 1;
    r.populacao += m.populacao ?? 0;
    r.empresas += m.empresas ?? 0;
    r.capacidade += capacidade(m.populacao);
    r.ocupadas += o;
    r.vagas += vagasLivres(m.populacao, o);
    por.set(m.uf, r);
  }
  const ufs = Array.from(por.values()).map((r) => ({ ...r, livrePct: r.capacidade ? Math.round((r.vagas / r.capacidade) * 1000) / 10 : 0 }));
  const total = ufs.reduce(
    (a, r) => ({
      municipios: a.municipios + r.municipios,
      populacao: a.populacao + r.populacao,
      empresas: a.empresas + r.empresas,
      capacidade: a.capacidade + r.capacidade,
      ocupadas: a.ocupadas + r.ocupadas,
      vagas: a.vagas + r.vagas,
      livrePct: 0,
    }),
    { municipios: 0, populacao: 0, empresas: 0, capacidade: 0, ocupadas: 0, vagas: 0, livrePct: 0 },
  );
  total.livrePct = total.capacidade ? Math.round((total.vagas / total.capacidade) * 1000) / 10 : 0;
  return { ufs: ufs.sort((a, b) => a.uf.localeCompare(b.uf)), total };
}

export async function municipiosDaUF(
  uf: string,
  opts: { q?: string; situacao?: string; ordem?: string; premissas?: PremissasMercado } = {},
): Promise<LinhaMunicipio[]> {
  const p = opts.premissas ?? PREMISSAS_PADRAO;
  const [munis, oc] = await Promise.all([
    prisma.territorioMunicipio.findMany({ where: { uf }, orderBy: { nome: "asc" } }),
    ocupadasPorMunicipio(),
  ]);
  const q = (opts.q || "").trim().toLowerCase();
  let linhas = munis.map((m) => linha(m, oc.get(m.codigoIbge) ?? 0, p));
  if (q) linhas = linhas.filter((l) => l.nome.toLowerCase().includes(q));
  if (opts.situacao) linhas = linhas.filter((l) => l.situacao === opts.situacao);
  const ordem = opts.ordem || "populacao";
  const chave: Record<string, (l: LinhaMunicipio) => number> = {
    populacao: (l) => l.populacao ?? 0,
    empresas: (l) => l.empresas ?? 0,
    vagas: (l) => l.vagas,
    resultado: (l) => l.estimativa.resultadoMensal,
  };
  if (ordem === "nome") linhas.sort((a, b) => a.nome.localeCompare(b.nome));
  else linhas.sort((a, b) => (chave[ordem] ?? chave.populacao)(b) - (chave[ordem] ?? chave.populacao)(a));
  return linhas;
}

export async function detalheMunicipio(codigo: string, premissas: PremissasMercado = PREMISSAS_PADRAO) {
  const m = await prisma.territorioMunicipio.findUnique({ where: { codigoIbge: codigo } });
  if (!m) return null;
  const ocup = await prisma.territorioOcupacao.findMany({ where: { codigoIbge: codigo }, orderBy: { createdAt: "asc" } });
  const frIds = Array.from(new Set(ocup.map((o) => o.franchiseId).filter(Boolean))) as string[];
  const ldIds = Array.from(new Set(ocup.map((o) => o.leadId).filter(Boolean))) as string[];
  const [frs, lds] = await Promise.all([
    frIds.length ? prisma.franchise.findMany({ where: { id: { in: frIds } }, select: { id: true, name: true } }) : [],
    ldIds.length ? prisma.franquiaLead.findMany({ where: { id: { in: ldIds } }, select: { id: true, nomeCompleto: true, etapa: true } }) : [],
  ]);
  const nomeFr = new Map(frs.map((f) => [f.id, f.name]));
  const nomeLd = new Map(lds.map((l) => [l.id, l.nomeCompleto]));
  return {
    ...linha(m, ocup.length, premissas),
    ocupacoes: ocup.map((o) => ({
      id: o.id,
      tipo: o.tipo,
      bairro: o.bairro,
      observacao: o.observacao,
      franchiseId: o.franchiseId,
      leadId: o.leadId,
      quem: o.franchiseId ? nomeFr.get(o.franchiseId) ?? "Unidade" : o.leadId ? `Reservada: ${nomeLd.get(o.leadId) ?? "lead"}` : "Reservada",
    })),
  };
}

/** Liga as unidades ao município pelo texto cadastrado. Só cria o que ainda não existe; nunca apaga vínculo. */
export async function sincronizarUnidades(): Promise<{ criados: number; semMunicipio: string[] }> {
  const [munis, unidades, existentes] = await Promise.all([
    prisma.territorioMunicipio.findMany({ select: { codigoIbge: true, nome: true, uf: true } }),
    prisma.franchise.findMany({ where: { status: "ATIVO" }, select: { id: true, name: true, cidade: true, uf: true, regioesAtuacao: true } }),
    prisma.territorioOcupacao.findMany({ where: { franchiseId: { not: null } }, select: { franchiseId: true } }),
  ]);
  const jaVinculadas = new Set(existentes.map((e) => e.franchiseId));
  const refs: MuniRef[] = munis;
  let criados = 0;
  const semMunicipio: string[] = [];
  for (const u of unidades) {
    if (jaVinculadas.has(u.id)) continue;
    const v = vinculosDaUnidade(u, refs);
    if (!v.length) {
      if (!/ensaio|teste/i.test(u.name)) semMunicipio.push(u.name);
      continue;
    }
    for (const x of v) {
      await prisma.territorioOcupacao.create({ data: { codigoIbge: x.codigoIbge, franchiseId: u.id, bairro: x.bairro, tipo: "ATIVA", observacao: "Vínculo automático pelo cadastro" } });
      criados++;
    }
  }
  return { criados, semMunicipio };
}

// ─── Mapa com pinos, indicadores do negócio, busca e ficha da região ───

import { chaveNome } from "./vinculo";
import { statusDasSubareas } from "./subareas";
export type { StatusSubarea, SubareaLinha } from "./subareas";
import { ltvContrato } from "./capacidade";

export interface Pino {
  codigoIbge: string;
  nome: string;
  uf: string;
  latitude: number;
  longitude: number;
  unidades: string[];
  reservas: string[];
}

/** Um pino por município que tem unidade ativa ou reserva de lead. */
export async function pinosDoMapa(): Promise<Pino[]> {
  const ocup = await prisma.territorioOcupacao.findMany({ include: { municipio: { select: { nome: true, uf: true, latitude: true, longitude: true } } } });
  const frIds = Array.from(new Set(ocup.map((o) => o.franchiseId).filter(Boolean))) as string[];
  const ldIds = Array.from(new Set(ocup.map((o) => o.leadId).filter(Boolean))) as string[];
  const [frs, lds] = await Promise.all([
    frIds.length ? prisma.franchise.findMany({ where: { id: { in: frIds } }, select: { id: true, name: true } }) : [],
    ldIds.length ? prisma.franquiaLead.findMany({ where: { id: { in: ldIds } }, select: { id: true, nomeCompleto: true } }) : [],
  ]);
  const nomeFr = new Map(frs.map((f) => [f.id, f.name]));
  const nomeLd = new Map(lds.map((l) => [l.id, l.nomeCompleto]));
  const por = new Map<string, Pino>();
  for (const o of ocup) {
    const m = o.municipio;
    if (m.latitude === null || m.longitude === null) continue;
    const p = por.get(o.codigoIbge) ?? { codigoIbge: o.codigoIbge, nome: m.nome, uf: m.uf, latitude: m.latitude, longitude: m.longitude, unidades: [], reservas: [] };
    if (o.franchiseId) {
      const nome = nomeFr.get(o.franchiseId) ?? "Unidade";
      if (!p.unidades.includes(nome)) p.unidades.push(nome);
    } else if (o.leadId) {
      const nome = nomeLd.get(o.leadId) ?? "Lead";
      if (!p.reservas.includes(nome)) p.reservas.push(nome);
    }
    por.set(o.codigoIbge, p);
  }
  return Array.from(por.values());
}

export interface IndicadoresNegocio {
  /** média real do valor mensal cobrado das empresas nos contratos do sistema */
  valorMensalMedio: number;
  /** duração média prevista dos contratos (meses) */
  mesesMedios: number;
  ltvContrato: number;
  contratosAtivos: number;
  unidadesAtivas: number;
  contratosPorUnidade: number;
  franquiasVendidas: number;
  /** taxa média das franquias vendidas, ou null se não houver valor registrado */
  taxaMediaVendida: number | null;
}

export async function indicadoresNegocio(): Promise<IndicadoresNegocio> {
  const [contratos, unidades, vendidos] = await Promise.all([
    prisma.contract.findMany({
      where: { status: { in: ["ATIVO", "INATIVO", "FINALIZADO"] }, valorEmpresa: { gt: 0 } },
      select: { valorEmpresa: true, dataInicio: true, dataFim: true, status: true, franchiseId: true },
    }),
    prisma.franchise.findMany({ where: { status: "ATIVO" }, select: { id: true, name: true } }),
    prisma.franquiaLead.findMany({ where: { situacao: "vendido" }, select: { valorInvestimento: true } }),
  ]);
  const reais = new Set(unidades.filter((u) => !/ensaio|teste/i.test(u.name)).map((u) => u.id));
  const doNegocio = contratos.filter((c) => reais.has(c.franchiseId));
  const valorMensalMedio = doNegocio.length ? doNegocio.reduce((a, c) => a + (c.valorEmpresa ?? 0), 0) / doNegocio.length : 0;
  const meses = doNegocio
    .map((c) => (c.dataFim.getTime() - c.dataInicio.getTime()) / (1000 * 60 * 60 * 24 * 30.4375))
    .filter((m) => m > 0 && m <= 36);
  const mesesMedios = meses.length ? meses.reduce((a, m) => a + m, 0) / meses.length : 0;
  const contratosAtivos = doNegocio.filter((c) => c.status === "ATIVO").length;
  const comValor = vendidos.map((v) => v.valorInvestimento ?? 0).filter((v) => v > 0);
  return {
    valorMensalMedio: Math.round(valorMensalMedio * 100) / 100,
    mesesMedios: Math.round(mesesMedios * 10) / 10,
    ltvContrato: ltvContrato(valorMensalMedio, mesesMedios),
    contratosAtivos,
    unidadesAtivas: reais.size,
    contratosPorUnidade: reais.size ? Math.round((contratosAtivos / reais.size) * 10) / 10 : 0,
    franquiasVendidas: vendidos.length,
    taxaMediaVendida: comValor.length ? Math.round(comValor.reduce((a, v) => a + v, 0) / comValor.length) : null,
  };
}

export interface ResultadoBusca {
  tipo: "MUNICIPIO" | "SUBAREA";
  codigoIbge: string;
  subareaId?: string;
  nome: string;
  municipio: string;
  uf: string;
  populacao: number | null;
  subtipo?: string;
}

/** Busca por cidade ou bairro, sem acento e sem diferenciar maiúsculas. */
export async function buscarRegiao(texto: string): Promise<ResultadoBusca[]> {
  const k = chaveNome(texto);
  if (k.length < 2) return [];
  const [munis, subs] = await Promise.all([
    prisma.territorioMunicipio.findMany({
      where: { chave: { contains: k } },
      orderBy: { populacao: "desc" },
      take: 8,
      select: { codigoIbge: true, nome: true, uf: true, populacao: true, chave: true },
    }),
    prisma.territorioSubarea.findMany({
      where: { chave: { contains: k } },
      orderBy: { populacao: "desc" },
      take: 14,
      select: { id: true, nome: true, populacao: true, tipo: true, codigoIbge: true, municipio: { select: { nome: true, uf: true } } },
    }),
  ]);
  const itens: (ResultadoBusca & { chave: string })[] = [
    ...munis.map((m) => ({ tipo: "MUNICIPIO" as const, codigoIbge: m.codigoIbge, nome: m.nome, municipio: m.nome, uf: m.uf, populacao: m.populacao, chave: m.chave })),
    ...subs.map((x) => ({
      tipo: "SUBAREA" as const,
      codigoIbge: x.codigoIbge,
      subareaId: x.id,
      nome: x.nome,
      municipio: x.municipio.nome,
      uf: x.municipio.uf,
      populacao: x.populacao,
      subtipo: x.tipo,
      chave: chaveNome(x.nome),
    })),
  ];
  // nome exato primeiro, depois começa com o texto, depois o mais populoso
  const peso = (r: { chave: string }) => (r.chave === k ? 0 : r.chave.startsWith(k) ? 1 : 2);
  itens.sort((a, b) => peso(a) - peso(b) || (b.populacao ?? 0) - (a.populacao ?? 0));
  return itens.map(({ chave: _c, ...r }) => r);
}

/** Ficha completa da região para a negociação: município + bairros/distritos com status. */
export async function fichaRegiao(codigo: string, premissas: PremissasMercado = PREMISSAS_PADRAO) {
  const det = await detalheMunicipio(codigo, premissas);
  if (!det) return null;
  const subs = await prisma.territorioSubarea.findMany({
    where: { codigoIbge: codigo },
    orderBy: { populacao: "desc" },
    select: { id: true, nome: true, tipo: true, populacao: true },
  });
  const somaSub = subs.reduce((a, s) => a + (s.populacao ?? 0), 0);
  const subareas = statusDasSubareas(subs, det.populacao, det.ocupacoes, det.situacao === "LOTADO");
  return {
    ...det,
    subareasTipo: subs[0]?.tipo ?? null,
    subareasCoberturaPct: det.populacao && subs.length ? Math.min(100, Math.round((somaSub / det.populacao) * 1000) / 10) : null,
    subareas,
  };
}
