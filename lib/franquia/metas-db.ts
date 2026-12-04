/** Metas de venda de franquia por região (camada com banco) e painel de acompanhamento. */
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { ErroSdr } from "@/lib/franquia/sdr/fila";
import { ocupadasPorMunicipio } from "@/lib/territorio/consulta";
import { vagasLivres } from "@/lib/territorio/capacidade";
import { normalizarUF } from "@/lib/franquia/sdr/local";
import {
  alvosDeTrafego, necessidadeParaMeta, progressoMeta, regioesSemVagaComLeads, taxasDoFunil,
  type ContagensFunil, type RegiaoTrafego, type TaxasFunil,
} from "@/lib/franquia/metas";

const ETAPAS_QUALIFICADO_OU_ALEM = ["qualificado", "reuniao_agendada", "apresentacao", "due_diligence", "proposta", "fechado"];
const ETAPAS_REUNIAO_OU_ALEM = ["reuniao_agendada", "apresentacao", "due_diligence", "proposta", "fechado"];

export async function salvarMeta(escopo: "BRASIL" | "UF", chave: string | null, ano: number, metaVendas: number, observacao?: string | null) {
  if (!Number.isInteger(ano) || ano < 2026 || ano > 2040) throw new ErroSdr("Ano inválido.", 400);
  if (!Number.isInteger(metaVendas) || metaVendas < 0 || metaVendas > 5000) throw new ErroSdr("A meta deve ser um número inteiro entre 0 e 5000.", 400);
  let k = "BR";
  if (escopo === "UF") {
    const uf = normalizarUF(chave);
    if (!uf) throw new ErroSdr("UF inválida.", 400);
    k = uf;
  }
  const obs = observacao ? observacao.trim().slice(0, 300) : null;
  return prisma.franquiaMeta.upsert({
    where: { escopo_chave_ano: { escopo, chave: k, ano } },
    create: { id: nanoid(), escopo, chave: k, ano, metaVendas, observacao: obs },
    update: { metaVendas, observacao: obs },
  });
}

export async function removerMeta(id: string) {
  const m = await prisma.franquiaMeta.findUnique({ where: { id } });
  if (!m) throw new ErroSdr("Meta não encontrada.", 404);
  await prisma.franquiaMeta.delete({ where: { id } });
}

export async function painelMetas(ano: number, taxasEscolhidas?: Partial<TaxasFunil>, agora: Date = new Date()) {
  const inicioAno = new Date(Date.UTC(ano, 0, 1) + 3 * 3_600_000);
  const fimAno = new Date(Date.UTC(ano + 1, 0, 1) + 3 * 3_600_000);

  const [metas, munis, oc, leads, reunioesLeads] = await Promise.all([
    prisma.franquiaMeta.findMany({ where: { ano }, orderBy: [{ escopo: "asc" }, { chave: "asc" }] }),
    prisma.territorioMunicipio.findMany({ select: { codigoIbge: true, nome: true, uf: true, populacao: true, empresas: true } }),
    ocupadasPorMunicipio(),
    prisma.franquiaLead.findMany({ select: { id: true, situacao: true, etapa: true, codigoIbge: true, estado: true, contratoAssinadoEm: true, etapaChangedAt: true, updatedAt: true, cadenciaPasso: true, ultimoContato: true } }),
    prisma.franquiaReuniao.findMany({ where: { status: { not: "cancelada" } }, select: { leadId: true }, distinct: ["leadId"] }),
  ]);

  const ufDoMunicipio = new Map(munis.map((m) => [m.codigoIbge, m.uf]));
  const ufDoLead = (l: { codigoIbge: string | null; estado: string | null }) => (l.codigoIbge ? ufDoMunicipio.get(l.codigoIbge) : null) ?? normalizarUF(l.estado);

  // vendas do ano: lead vendido, datado pela assinatura do contrato (ou pela última mudança de etapa)
  const vendidosNoAno = leads.filter((l) => {
    if (l.situacao !== "vendido") return false;
    const d = l.contratoAssinadoEm ?? l.etapaChangedAt ?? l.updatedAt;
    return d >= inicioAno && d < fimAno;
  });
  const vendasPorUF = new Map<string, number>();
  for (const l of vendidosNoAno) { const u = ufDoLead(l); if (u) vendasPorUF.set(u, (vendasPorUF.get(u) ?? 0) + 1); }

  const ativos = leads.filter((l) => l.situacao === "ativo");
  const leadsAtivosPorMuni = new Map<string, number>();
  const leadsAtivosPorUF = new Map<string, number>();
  const qualificadosPorUF = new Map<string, number>();
  const reunioesPorUF = new Map<string, number>();
  for (const l of ativos) {
    if (l.codigoIbge) leadsAtivosPorMuni.set(l.codigoIbge, (leadsAtivosPorMuni.get(l.codigoIbge) ?? 0) + 1);
    const u = ufDoLead(l);
    if (!u) continue;
    leadsAtivosPorUF.set(u, (leadsAtivosPorUF.get(u) ?? 0) + 1);
    if (l.etapa === "qualificado") qualificadosPorUF.set(u, (qualificadosPorUF.get(u) ?? 0) + 1);
    if (l.etapa === "reuniao_agendada") reunioesPorUF.set(u, (reunioesPorUF.get(u) ?? 0) + 1);
  }

  // funil observado (histórico completo)
  const comReuniao = new Set(reunioesLeads.map((r) => r.leadId));
  // base do funil = leads que alguém realmente trabalhou; leads parados sem nenhum contato não medem conversão
  const trabalhados = leads.filter((l) => l.cadenciaPasso > 0 || !!l.ultimoContato || l.etapa !== "novo_lead" || l.situacao === "vendido");
  const contagens: ContagensFunil = {
    leads: trabalhados.length,
    qualificados: trabalhados.filter((l) => l.situacao === "vendido" || ETAPAS_QUALIFICADO_OU_ALEM.includes(l.etapa)).length,
    reunioes: trabalhados.filter((l) => l.situacao === "vendido" || ETAPAS_REUNIAO_OU_ALEM.includes(l.etapa) || comReuniao.has(l.id)).length,
    vendidos: trabalhados.filter((l) => l.situacao === "vendido").length,
  };
  const { taxas: observadas, origem } = taxasDoFunil(contagens);
  const taxas: TaxasFunil = {
    leadParaQualificado: clamp(taxasEscolhidas?.leadParaQualificado) ?? observadas.leadParaQualificado,
    qualificadoParaReuniao: clamp(taxasEscolhidas?.qualificadoParaReuniao) ?? observadas.qualificadoParaReuniao,
    reuniaoParaVenda: clamp(taxasEscolhidas?.reuniaoParaVenda) ?? observadas.reuniaoParaVenda,
  };

  // vagas por UF e regiões para tráfego
  const vagasPorUF = new Map<string, number>();
  const regioes: RegiaoTrafego[] = munis.map((m) => {
    const vagas = vagasLivres(m.populacao, oc.get(m.codigoIbge) ?? 0);
    vagasPorUF.set(m.uf, (vagasPorUF.get(m.uf) ?? 0) + vagas);
    return { codigoIbge: m.codigoIbge, nome: m.nome, uf: m.uf, empresas: m.empresas, vagas, leadsAtivos: leadsAtivosPorMuni.get(m.codigoIbge) ?? 0 };
  });

  const linha = (m: { id: string; escopo: string; chave: string; metaVendas: number; observacao: string | null }) => {
    const vendidas = m.escopo === "BRASIL" ? vendidosNoAno.length : vendasPorUF.get(m.chave) ?? 0;
    const prog = progressoMeta(m.metaVendas, vendidas, ano, agora);
    return {
      id: m.id, escopo: m.escopo, chave: m.chave, observacao: m.observacao, ...prog,
      necessidade: necessidadeParaMeta(prog.restante, taxas),
      leadsAtivos: m.escopo === "BRASIL" ? ativos.length : leadsAtivosPorUF.get(m.chave) ?? 0,
      qualificados: m.escopo === "BRASIL" ? [...qualificadosPorUF.values()].reduce((a, b) => a + b, 0) : qualificadosPorUF.get(m.chave) ?? 0,
      reunioesMarcadas: m.escopo === "BRASIL" ? [...reunioesPorUF.values()].reduce((a, b) => a + b, 0) : reunioesPorUF.get(m.chave) ?? 0,
      vagasLivres: m.escopo === "BRASIL" ? [...vagasPorUF.values()].reduce((a, b) => a + b, 0) : vagasPorUF.get(m.chave) ?? 0,
    };
  };
  const linhas = metas.map(linha);
  const somaUF = metas.filter((m) => m.escopo === "UF").reduce((a, m) => a + m.metaVendas, 0);
  const metaBrasil = metas.find((m) => m.escopo === "BRASIL")?.metaVendas ?? 0;

  return {
    ano,
    brasil: linhas.find((l) => l.escopo === "BRASIL") ?? null,
    ufs: linhas.filter((l) => l.escopo === "UF").sort((a, b) => b.meta - a.meta),
    avisos: metaBrasil > 0 && somaUF > metaBrasil ? [`A soma das metas por UF (${somaUF}) passa da meta do Brasil (${metaBrasil}).`] : [],
    funil: { contagens, taxas, origem },
    vendasNoAno: vendidosNoAno.length,
    ufsDisponiveis: [...vagasPorUF.keys()].sort(),
    trafego: {
      anunciar: alvosDeTrafego(regioes, { limite: 20 }),
      naoAnunciar: regioesSemVagaComLeads(regioes, 15),
    },
  };
}

function clamp(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 1 ? n : undefined;
}
