/**
 * Funil SDR do CRM de Franquias: fila do dia, registro de contato, qualificação,
 * reunião, perda e normalização dos leads. Camada com banco.
 */
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/email";
import { getFranquiaEmailTemplate, resolveFranquiaSubject } from "@/lib/crm/franquia-email-templates";
import { vagasLivres, capacidade } from "@/lib/territorio/capacidade";
import { resolverLocal } from "./local";
import { calcularScore, podeQualificar, type Qualificacao, type Temperatura } from "./score";
import {
  CADENCIAS, devidoAgora, escolherCadencia, inicioDoDiaBR, passo as passoDe, proximoPassoEm, totalDePassos,
  type Canal, type TipoCadencia,
} from "./cadencia";
import { mensagemWhatsApp, primeiroNome, roteiroLigacao, trechoRegiaoEmail } from "./mensagens";

export class ErroSdr extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/** Etapas em que a cadência automática conduz o lead. Depois disso a conversa é humana. */
const ETAPAS_CADENCIA = ["novo_lead", "primeiro_contato"];
/** Quantos leads novos entram na fila por dia (evita despejar o estoque de uma vez). */
export const LIMITE_INICIOS_POR_DIA = 25;

export interface LocalLead {
  codigoIbge: string;
  nome: string;
  uf: string;
  populacao: number | null;
  empresas: number | null;
  capacidade: number;
  vagas: number;
}

export interface ItemFila {
  leadId: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  cidadeInformada: string | null;
  local: LocalLead | null;
  score: number | null;
  temperatura: Temperatura | null;
  etapa: string;
  origem: string | null;
  criadoEm: string;
  cadencia: { tipo: TipoCadencia; passo: number; total: number; inicio: boolean };
  canal: Canal;
  descricao: string;
  chave: string;
  /** texto do WhatsApp, roteiro da ligação ou resumo do e-mail */
  mensagem: string;
  atrasoHoras: number;
  motivo: string;
}

export async function territorioDosCodigos(codigos: string[]): Promise<Map<string, LocalLead>> {
  const unicos = Array.from(new Set(codigos.filter(Boolean)));
  const mapa = new Map<string, LocalLead>();
  if (!unicos.length) return mapa;
  const [munis, ocup] = await Promise.all([
    prisma.territorioMunicipio.findMany({ where: { codigoIbge: { in: unicos } }, select: { codigoIbge: true, nome: true, uf: true, populacao: true, empresas: true } }),
    prisma.territorioOcupacao.groupBy({ by: ["codigoIbge"], where: { codigoIbge: { in: unicos } }, _count: { _all: true } }),
  ]);
  const ocupadas = new Map(ocup.map((o) => [o.codigoIbge, o._count._all]));
  for (const m of munis) {
    const o = ocupadas.get(m.codigoIbge) ?? 0;
    mapa.set(m.codigoIbge, {
      codigoIbge: m.codigoIbge, nome: m.nome, uf: m.uf, populacao: m.populacao, empresas: m.empresas,
      capacidade: capacidade(m.populacao), vagas: vagasLivres(m.populacao, o),
    });
  }
  return mapa;
}

function contextoMensagem(nome: string, cidadeInformada: string | null, local: LocalLead | null) {
  return {
    nome,
    cidade: local?.nome ?? (cidadeInformada && !/^\d+$/.test(cidadeInformada) ? cidadeInformada : null),
    vagas: local ? local.vagas : null,
    populacao: local?.populacao ?? null,
    empresas: local?.empresas ?? null,
  };
}

function textoDoPasso(canal: Canal, chave: string, ctx: ReturnType<typeof contextoMensagem>): string {
  if (canal === "whatsapp") return mensagemWhatsApp(chave, ctx);
  if (canal === "ligacao") return roteiroLigacao(ctx);
  const tpl = getFranquiaEmailTemplate(chave);
  return tpl ? `E-mail: ${resolveFranquiaSubject(tpl, primeiroNome(ctx.nome))}` : "";
}

export async function montarFila(opts: { limiteInicios?: number; agora?: Date } = {}) {
  const agora = opts.agora ?? new Date();
  const leads = await prisma.franquiaLead.findMany({
    where: { situacao: "ativo", optIn: true, cadenciaPausada: false, etapa: { in: ETAPAS_CADENCIA } },
    select: {
      id: true, nomeCompleto: true, telefone: true, email: true, cidade: true, etapa: true, origem: true, createdAt: true,
      codigoIbge: true, scoreSdr: true, temperatura: true, situacao: true, optIn: true, cadenciaPausada: true,
      cadenciaTipo: true, cadenciaPasso: true, cadenciaProximoEm: true,
    },
  });
  const locais = await territorioDosCodigos(leads.map((l) => l.codigoIbge ?? ""));

  const iniciosHoje = await prisma.franquiaNota.count({
    where: { texto: { startsWith: "🎯 SDR · passo 1/" }, createdAt: { gte: inicioDoDiaBR(agora) } },
  });
  const restante = Math.max(0, (opts.limiteInicios ?? LIMITE_INICIOS_POR_DIA) - iniciosHoje);

  const continuacoes: ItemFila[] = [];
  const iniciosNovos: ItemFila[] = [];
  const iniciosResgate: ItemFila[] = [];

  for (const l of leads) {
    const devido = devidoAgora(
      { situacao: l.situacao, optIn: l.optIn, cadenciaPausada: l.cadenciaPausada, cadenciaTipo: l.cadenciaTipo, cadenciaPasso: l.cadenciaPasso, cadenciaProximoEm: l.cadenciaProximoEm, criadoEm: l.createdAt },
      agora,
    );
    if (!devido) continue;
    const local = l.codigoIbge ? locais.get(l.codigoIbge) ?? null : null;
    const ctx = contextoMensagem(l.nomeCompleto, l.cidade, local);
    const item: ItemFila = {
      leadId: l.id, nome: l.nomeCompleto, telefone: l.telefone, email: l.email, cidadeInformada: l.cidade, local,
      score: l.scoreSdr, temperatura: (l.temperatura as Temperatura | null) ?? null, etapa: l.etapa, origem: l.origem,
      criadoEm: l.createdAt.toISOString(),
      cadencia: { tipo: devido.tipo, passo: devido.passo.n, total: totalDePassos(devido.tipo), inicio: devido.inicio },
      canal: devido.passo.canal, descricao: devido.passo.descricao, chave: devido.passo.chave,
      mensagem: textoDoPasso(devido.passo.canal, devido.passo.chave, ctx),
      atrasoHoras: devido.atrasoHoras,
      motivo: devido.inicio
        ? devido.tipo === "NOVO" ? "Lead novo sem nenhum contato. Responda rápido." : "Lead parado há semanas, nunca contatado."
        : `Passo ${devido.passo.n} da cadência${devido.atrasoHoras >= 24 ? `, atrasado ${Math.floor(devido.atrasoHoras / 24)} dia(s)` : ""}.`,
    };
    if (!devido.inicio) continuacoes.push(item);
    else if (devido.tipo === "NOVO") iniciosNovos.push(item);
    else iniciosResgate.push(item);
  }

  const porScore = (a: ItemFila, b: ItemFila) => (b.score ?? 0) - (a.score ?? 0) || b.criadoEm.localeCompare(a.criadoEm);
  continuacoes.sort((a, b) => b.atrasoHoras - a.atrasoHoras);
  iniciosNovos.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  iniciosResgate.sort(porScore);

  // leads novos sempre entram; o limite diário vale para o resgate do estoque
  const resgateDoDia = iniciosResgate.slice(0, Math.max(0, restante - iniciosNovos.length));
  const itens = [...iniciosNovos, ...continuacoes, ...resgateDoDia];

  const [ativosPorEtapa, quentes, emCadencia, concluidas, perdidosMes, novosSemContato] = await Promise.all([
    prisma.franquiaLead.groupBy({ by: ["etapa"], where: { situacao: "ativo" }, _count: { _all: true } }),
    prisma.franquiaLead.count({ where: { situacao: "ativo", temperatura: "QUENTE" } }),
    prisma.franquiaLead.count({ where: { situacao: "ativo", cadenciaPasso: { gt: 0 }, cadenciaPausada: false, cadenciaProximoEm: { not: null } } }),
    prisma.franquiaLead.count({ where: { situacao: "ativo", cadenciaPasso: { gt: 0 }, cadenciaProximoEm: null, cadenciaPausada: false, leadFrio: true } }),
    prisma.franquiaLead.count({ where: { situacao: "perdido", updatedAt: { gte: new Date(agora.getTime() - 30 * 86_400_000) } } }),
    prisma.franquiaLead.count({ where: { situacao: "ativo", cadenciaPasso: 0, etapa: "novo_lead" } }),
  ]);
  const etapa = (e: string) => ativosPorEtapa.find((x) => x.etapa === e)?._count._all ?? 0;

  return {
    itens,
    kpis: {
      novosSemContato, naFilaHoje: itens.length, estoqueAguardando: Math.max(0, iniciosResgate.length - resgateDoDia.length),
      iniciosHoje, limiteDiario: opts.limiteInicios ?? LIMITE_INICIOS_POR_DIA, quentes, emCadencia,
      semResposta: concluidas, qualificados: etapa("qualificado"), reunioes: etapa("reuniao_agendada"), perdidosMes,
    },
    pipeline: ativosPorEtapa.map((x) => ({ etapa: x.etapa, total: x._count._all })),
  };
}

async function carregarLead(leadId: string) {
  const lead = await prisma.franquiaLead.findUnique({ where: { id: leadId } });
  if (!lead) throw new ErroSdr("Lead não encontrado.", 404);
  return lead;
}

/** Registra que o passo da cadência foi feito (ou que o parceiro contatou) e agenda o seguinte. */
export async function registrarContato(leadId: string, canal: Canal, agora: Date = new Date()) {
  const lead = await carregarLead(leadId);
  if (lead.situacao !== "ativo") throw new ErroSdr("Este lead não está ativo.", 409);
  if (!lead.optIn) throw new ErroSdr("Este lead não autorizou contato.", 422);
  const tipo: TipoCadencia = lead.cadenciaTipo === "NOVO" || lead.cadenciaTipo === "RESGATE" ? lead.cadenciaTipo : escolherCadencia(lead.createdAt, agora);
  const n = lead.cadenciaPasso + 1;
  const p = passoDe(tipo, n);
  if (!p) throw new ErroSdr("A cadência deste lead já foi concluída.", 409);
  const proximo = proximoPassoEm(tipo, n, agora);
  const terminou = proximo === null;

  await prisma.franquiaLead.update({
    where: { id: leadId },
    data: {
      cadenciaTipo: tipo, cadenciaPasso: n, cadenciaProximoEm: proximo, ultimoContato: agora,
      ...(lead.etapa === "novo_lead" ? { etapa: "primeiro_contato", etapaChangedAt: agora } : {}),
      ...(terminou ? { leadFrio: true } : {}),
      updatedAt: agora,
    },
  });
  const rotulo = canal === "whatsapp" ? "WhatsApp" : canal === "email" ? "e-mail" : "ligação";
  await prisma.franquiaNota.create({
    data: { id: nanoid(), leadId, texto: `🎯 SDR · passo ${n}/${totalDePassos(tipo)} · ${rotulo} (${p.descricao})`, tipo: canal === "ligacao" ? "anotacao" : canal },
  });
  if (terminou) {
    await prisma.franquiaNota.create({
      data: { id: nanoid(), leadId, texto: "🧊 Cadência concluída sem resposta. Lead movido para nutrição (frio).", tipo: "alerta" },
    });
  }
  return { passo: n, total: totalDePassos(tipo), proximoEm: proximo, concluida: terminou };
}

/** O lead respondeu: a cadência para e a conversa passa a ser humana. */
export async function marcarRespondeu(leadId: string, observacao?: string | null, agora: Date = new Date()) {
  const lead = await carregarLead(leadId);
  if (lead.situacao !== "ativo") throw new ErroSdr("Este lead não está ativo.", 409);
  await prisma.franquiaLead.update({
    where: { id: leadId },
    data: {
      cadenciaPausada: true, cadenciaProximoEm: null, ultimoContato: agora, leadFrio: false,
      ...(lead.etapa === "novo_lead" ? { etapa: "primeiro_contato", etapaChangedAt: agora } : {}),
      updatedAt: agora,
    },
  });
  await prisma.franquiaNota.create({
    data: { id: nanoid(), leadId, texto: `💬 Lead respondeu. Cadência pausada${observacao ? `: ${observacao}` : "."} Próximo passo: qualificar e agendar a reunião.`, tipo: "whatsapp" },
  });
}

export async function qualificar(leadId: string, q: Qualificacao, agora: Date = new Date()) {
  const lead = await carregarLead(leadId);
  if (lead.situacao !== "ativo") throw new ErroSdr("Este lead não está ativo.", 409);
  const atual = (lead.qualificacao as Qualificacao | null) ?? {};
  const novo: Qualificacao = { ...atual, ...Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "")) };
  const local = lead.codigoIbge ? (await territorioDosCodigos([lead.codigoIbge])).get(lead.codigoIbge) ?? null : null;
  const vagas = local ? local.vagas : null;
  const res = calcularScore({
    temTelefone: !!lead.telefone && lead.telefone.replace(/\D/g, "").length >= 10, temEmail: !!lead.email, localResolvido: !!local,
    vagasNaCidade: vagas, origem: lead.origem, optIn: lead.optIn, qualificacao: novo,
    apresentacaoAberta: !!lead.apresentacaoAbertaEm, cofBaixada: !!lead.cofBaixadaEm, visualizacoes: lead.visualizacoes,
  });
  const decisao = podeQualificar(novo, vagas);
  const promover = decisao.ok && ["novo_lead", "primeiro_contato"].includes(lead.etapa);
  await prisma.franquiaLead.update({
    where: { id: leadId },
    data: {
      qualificacao: novo as object, qualificadoEm: agora, scoreSdr: res.score, temperatura: res.temperatura, updatedAt: agora,
      ...(promover ? { etapa: "qualificado", etapaChangedAt: agora, cadenciaPausada: true, cadenciaProximoEm: null, ultimoContato: agora } : {}),
    },
  });
  await prisma.franquiaNota.create({
    data: {
      id: nanoid(), leadId, tipo: promover ? "etapa" : "anotacao",
      texto: promover
        ? `✅ Qualificado (score ${res.score}, ${res.temperatura}). ${res.motivos.join("; ")}`
        : `📝 Qualificação registrada (score ${res.score}, ${res.temperatura}). Ainda não qualificado: ${decisao.motivo ?? "já estava além desta etapa"}`,
    },
  });
  return { qualificado: promover, motivo: decisao.ok ? undefined : decisao.motivo, score: res.score, temperatura: res.temperatura, motivos: res.motivos };
}

export async function agendarReuniao(leadId: string, quando: Date, agora: Date = new Date()) {
  const lead = await carregarLead(leadId);
  if (lead.situacao !== "ativo") throw new ErroSdr("Este lead não está ativo.", 409);
  if (Number.isNaN(quando.getTime()) || quando.getTime() < agora.getTime() - 60_000) throw new ErroSdr("Escolha uma data e hora futuras.", 400);
  await prisma.franquiaLead.update({
    where: { id: leadId },
    data: { reuniaoEm: quando, etapa: "reuniao_agendada", etapaChangedAt: agora, cadenciaPausada: true, cadenciaProximoEm: null, ultimoContato: agora, updatedAt: agora },
  });
  await prisma.franquiaTarefa.create({
    data: { id: nanoid(), leadId, descricao: `Reunião de apresentação com ${lead.nomeCompleto}`, dueAt: quando },
  });
  await prisma.franquiaNota.create({
    data: { id: nanoid(), leadId, tipo: "etapa", texto: `📅 Reunião agendada para ${quando.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}.` },
  });
}

export async function marcarPerdido(leadId: string, motivo: string, agora: Date = new Date()) {
  const m = motivo.trim().slice(0, 300);
  if (!m) throw new ErroSdr("Informe o motivo.", 400);
  const lead = await carregarLead(leadId);
  if (lead.situacao === "vendido") throw new ErroSdr("Este lead já foi vendido.", 409);
  await prisma.franquiaLead.update({
    where: { id: leadId },
    data: { situacao: "perdido", motivoPerda: m, cadenciaPausada: true, cadenciaProximoEm: null, updatedAt: agora },
  });
  await prisma.franquiaNota.create({ data: { id: nanoid(), leadId, tipo: "alerta", texto: `Lead marcado como PERDIDO. Motivo: ${m}` } });
}

/** Envia o e-mail do passo atual e registra o contato. */
export async function enviarEmailDoPasso(leadId: string, agora: Date = new Date()) {
  const lead = await carregarLead(leadId);
  if (!lead.email) throw new ErroSdr("Lead sem e-mail cadastrado.", 422);
  const devido = devidoAgora(
    { situacao: lead.situacao, optIn: lead.optIn, cadenciaPausada: lead.cadenciaPausada, cadenciaTipo: lead.cadenciaTipo, cadenciaPasso: lead.cadenciaPasso, cadenciaProximoEm: lead.cadenciaProximoEm, criadoEm: lead.createdAt },
    agora,
  );
  if (!devido) throw new ErroSdr("Não há passo de cadência pendente para este lead.", 409);
  if (devido.passo.canal !== "email") throw new ErroSdr("O passo atual deste lead não é um e-mail.", 409);
  const tpl = getFranquiaEmailTemplate(devido.passo.chave);
  if (!tpl) throw new ErroSdr("Modelo de e-mail não encontrado.", 500);
  const local = lead.codigoIbge ? (await territorioDosCodigos([lead.codigoIbge])).get(lead.codigoIbge) ?? null : null;
  const ctx = contextoMensagem(lead.nomeCompleto, lead.cidade, local);
  const nome = primeiroNome(lead.nomeCompleto);
  const assunto = resolveFranquiaSubject(tpl, nome);
  const html = tpl.html({ nome, cidade: ctx.cidade, estado: null, extra: trechoRegiaoEmail(ctx) || null });
  const ok = await sendMail(lead.email, assunto, html);
  if (!ok) throw new ErroSdr("Falha ao enviar o e-mail.", 502);
  await prisma.franquiaNota.create({ data: { id: nanoid(), leadId, tipo: "email", texto: `✉️ E-mail enviado: "${assunto}"` } });
  return registrarContato(leadId, "email", agora);
}

/** Resolve o município de cada lead ativo e recalcula score e temperatura. Não altera cidade/estado digitados. */
export async function normalizarLeads() {
  const [munis, leads] = await Promise.all([
    prisma.territorioMunicipio.findMany({ select: { codigoIbge: true, nome: true, uf: true } }),
    prisma.franquiaLead.findMany({
      where: { situacao: "ativo" },
      select: {
        id: true, cidade: true, estado: true, codigoIbge: true, telefone: true, email: true, origem: true, optIn: true, qualificacao: true,
        apresentacaoAbertaEm: true, cofBaixadaEm: true, visualizacoes: true, scoreSdr: true, temperatura: true,
      },
    }),
  ]);
  const resolvidos = leads.map((l) => ({ l, m: resolverLocal(l.cidade, l.estado, munis) }));
  const locais = await territorioDosCodigos(resolvidos.map((r) => r.m?.codigoIbge ?? ""));
  let atualizados = 0;
  let semLocal = 0;
  const lote: Promise<unknown>[] = [];
  for (const { l, m } of resolvidos) {
    if (!m) semLocal++;
    const local = m ? locais.get(m.codigoIbge) ?? null : null;
    const res = calcularScore({
      temTelefone: !!l.telefone && l.telefone.replace(/\D/g, "").length >= 10, temEmail: !!l.email, localResolvido: !!m,
      vagasNaCidade: local ? local.vagas : null, origem: l.origem, optIn: l.optIn, qualificacao: (l.qualificacao as Qualificacao | null) ?? null,
      apresentacaoAberta: !!l.apresentacaoAbertaEm, cofBaixada: !!l.cofBaixadaEm, visualizacoes: l.visualizacoes,
    });
    const codigo = m?.codigoIbge ?? null;
    if (codigo === l.codigoIbge && res.score === l.scoreSdr && res.temperatura === l.temperatura) continue;
    atualizados++;
    lote.push(prisma.franquiaLead.update({ where: { id: l.id }, data: { codigoIbge: codigo, scoreSdr: res.score, temperatura: res.temperatura } }));
    if (lote.length >= 40) await Promise.all(lote.splice(0));
  }
  await Promise.all(lote);
  return { total: leads.length, comLocal: leads.length - semLocal, semLocal, atualizados };
}

export { CADENCIAS };
