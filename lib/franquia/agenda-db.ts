/**
 * Agenda de reuniões de venda de franquia (camada com banco).
 * Uma reunião agendada por lead por vez: remarcar substitui a anterior (que fica como "remarcada").
 */
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { ErroSdr, territorioDosCodigos } from "@/lib/franquia/sdr/fila";
import {
  DURACAO_PADRAO_MIN, conflita, lembreteDevido, mensagemReuniao, sugerirHorarios, taxaComparecimento,
  type Formato, type TipoLembrete,
} from "@/lib/franquia/agenda";

const dataBR = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export interface OpcoesReuniao {
  duracaoMin?: number;
  formato?: Formato;
  link?: string | null;
}

export async function agendarReuniao(leadId: string, quando: Date, op: OpcoesReuniao = {}, agora: Date = new Date()) {
  const lead = await prisma.franquiaLead.findUnique({ where: { id: leadId } });
  if (!lead) throw new ErroSdr("Lead não encontrado.", 404);
  if (lead.situacao !== "ativo") throw new ErroSdr("Este lead não está ativo.", 409);
  if (Number.isNaN(quando.getTime()) || quando.getTime() < agora.getTime() - 60_000) throw new ErroSdr("Escolha uma data e hora futuras.", 400);
  const duracaoMin = Math.min(Math.max(Math.round(op.duracaoMin ?? DURACAO_PADRAO_MIN), 15), 180);
  const formato: Formato = op.formato === "presencial" ? "presencial" : "online";
  const link = op.link ? String(op.link).trim().slice(0, 300) : null;
  if (link && !/^https?:\/\//i.test(link)) throw new ErroSdr("O link precisa começar com http:// ou https://.", 400);

  const outras = await prisma.franquiaReuniao.findMany({ where: { status: "agendada", leadId: { not: leadId } }, select: { inicio: true, duracaoMin: true, lead: { select: { nomeCompleto: true } } } });
  const choque = outras.find((o) => conflita({ inicio: quando, duracaoMin }, o));
  if (choque) throw new ErroSdr(`Horário ocupado: reunião com ${choque.lead.nomeCompleto.split(" ")[0]} às ${dataBR(choque.inicio)}.`, 409);

  const id = nanoid();
  const anteriores = await prisma.franquiaReuniao.findMany({ where: { leadId, status: "agendada" }, select: { id: true } });
  await prisma.$transaction([
    prisma.franquiaReuniao.updateMany({ where: { leadId, status: "agendada" }, data: { status: "remarcada" } }),
    prisma.franquiaReuniao.create({ data: { id, leadId, inicio: quando, duracaoMin, formato, link } }),
    prisma.franquiaLead.update({
      where: { id: leadId },
      data: { reuniaoEm: quando, etapa: "reuniao_agendada", etapaChangedAt: agora, cadenciaPausada: true, cadenciaProximoEm: null, ultimoContato: agora, updatedAt: agora },
    }),
    prisma.franquiaTarefa.create({ data: { id: nanoid(), leadId, descricao: `Reunião de apresentação com ${lead.nomeCompleto}`, dueAt: quando } }),
    prisma.franquiaNota.create({
      data: { id: nanoid(), leadId, tipo: "etapa", texto: `📅 Reunião ${anteriores.length ? "remarcada" : "agendada"} para ${dataBR(quando)} (${formato}).` },
    }),
  ]);
  return { id, mensagem: mensagemReuniao("confirmacao", { nome: lead.nomeCompleto, inicio: quando, formato, link }) };
}

export type Resultado = "realizada" | "nao_compareceu" | "cancelada";

export async function registrarResultado(reuniaoId: string, resultado: Resultado, observacao?: string | null, agora: Date = new Date()) {
  const r = await prisma.franquiaReuniao.findUnique({ where: { id: reuniaoId }, include: { lead: true } });
  if (!r) throw new ErroSdr("Reunião não encontrada.", 404);
  if (r.status !== "agendada") throw new ErroSdr("Esta reunião já foi encerrada ou remarcada.", 409);
  const obs = observacao ? observacao.trim().slice(0, 300) : null;
  const ops: any[] = [prisma.franquiaReuniao.update({ where: { id: reuniaoId }, data: { status: resultado, observacao: obs } })];
  let mensagem: string | null = null;
  if (resultado === "realizada") {
    ops.push(prisma.franquiaLead.update({ where: { id: r.leadId }, data: { etapa: "apresentacao", etapaChangedAt: agora, ultimoContato: agora } }));
    ops.push(prisma.franquiaNota.create({ data: { id: nanoid(), leadId: r.leadId, tipo: "etapa", texto: `✅ Reunião realizada${obs ? `: ${obs}` : "."}` } }));
  } else if (resultado === "nao_compareceu") {
    ops.push(prisma.franquiaTarefa.create({ data: { id: nanoid(), leadId: r.leadId, descricao: `Reagendar reunião com ${r.lead.nomeCompleto} (faltou)`, dueAt: new Date(agora.getTime() + 24 * 3_600_000) } }));
    ops.push(prisma.franquiaNota.create({ data: { id: nanoid(), leadId: r.leadId, tipo: "alerta", texto: `⚠️ Não compareceu à reunião de ${dataBR(r.inicio)}.${obs ? ` ${obs}` : ""}` } }));
    mensagem = mensagemReuniao("nao_compareceu", { nome: r.lead.nomeCompleto, inicio: r.inicio, formato: r.formato, link: r.link });
  } else {
    ops.push(prisma.franquiaLead.update({ where: { id: r.leadId }, data: { etapa: "qualificado", etapaChangedAt: agora, reuniaoEm: null } }));
    ops.push(prisma.franquiaNota.create({ data: { id: nanoid(), leadId: r.leadId, tipo: "etapa", texto: `Reunião de ${dataBR(r.inicio)} cancelada${obs ? `: ${obs}` : "."} Lead voltou para Qualificado.` } }));
  }
  await prisma.$transaction(ops);
  return { ok: true, mensagem };
}

export async function confirmarPresenca(reuniaoId: string, agora: Date = new Date()) {
  const r = await prisma.franquiaReuniao.findUnique({ where: { id: reuniaoId } });
  if (!r) throw new ErroSdr("Reunião não encontrada.", 404);
  if (r.status !== "agendada") throw new ErroSdr("Esta reunião não está agendada.", 409);
  await prisma.franquiaReuniao.update({ where: { id: reuniaoId }, data: { confirmadaEm: agora } });
  await prisma.franquiaNota.create({ data: { id: nanoid(), leadId: r.leadId, tipo: "etapa", texto: "👍 Presença confirmada pelo lead." } });
}

export async function marcarLembreteEnviado(reuniaoId: string, tipo: TipoLembrete, agora: Date = new Date()) {
  const r = await prisma.franquiaReuniao.findUnique({ where: { id: reuniaoId } });
  if (!r) throw new ErroSdr("Reunião não encontrada.", 404);
  await prisma.franquiaReuniao.update({ where: { id: reuniaoId }, data: tipo === "lembrete_24h" ? { lembrete24hEm: agora } : { lembrete2hEm: agora } });
}

export async function horariosLivres(quantidade = 8, agora: Date = new Date()) {
  const ocupados = await prisma.franquiaReuniao.findMany({ where: { status: "agendada", inicio: { gte: agora } }, select: { inicio: true, duracaoMin: true } });
  return sugerirHorarios(ocupados, agora, { quantidade });
}

/** Reuniões a partir de `de` (padrão: início de hoje em Brasília menos 1 dia) com dados do lead e da região. */
export async function listarAgenda(opts: { de?: Date; dias?: number; agora?: Date } = {}) {
  const agora = opts.agora ?? new Date();
  const de = opts.de ?? new Date(agora.getTime() - 24 * 3_600_000);
  const ate = new Date(de.getTime() + (opts.dias ?? 45) * 86_400_000);
  const reunioes = await prisma.franquiaReuniao.findMany({
    where: { inicio: { gte: de, lt: ate }, status: { not: "remarcada" } },
    orderBy: { inicio: "asc" },
    include: { lead: { select: { id: true, nomeCompleto: true, telefone: true, email: true, cidade: true, codigoIbge: true, temperatura: true, scoreSdr: true } } },
  });
  const locais = await territorioDosCodigos(reunioes.map((r) => r.lead.codigoIbge ?? ""));
  const [realizadas, faltas] = await Promise.all([
    prisma.franquiaReuniao.count({ where: { status: "realizada" } }),
    prisma.franquiaReuniao.count({ where: { status: "nao_compareceu" } }),
  ]);
  const candidatos = await prisma.franquiaLead.findMany({
    where: { situacao: "ativo", etapa: "qualificado" },
    orderBy: [{ scoreSdr: "desc" }, { updatedAt: "desc" }],
    take: 50,
    select: { id: true, nomeCompleto: true, cidade: true, temperatura: true, scoreSdr: true },
  });
  const itens = reunioes.map((r) => {
    const local = r.lead.codigoIbge ? locais.get(r.lead.codigoIbge) ?? null : null;
    return {
      id: r.id, leadId: r.leadId, inicio: r.inicio, duracaoMin: r.duracaoMin, formato: r.formato, link: r.link, status: r.status,
      observacao: r.observacao, confirmadaEm: r.confirmadaEm, nome: r.lead.nomeCompleto, telefone: r.lead.telefone, email: r.lead.email,
      cidade: local ? `${local.nome}/${local.uf}` : r.lead.cidade, vagasNaCidade: local ? local.vagas : null,
      temperatura: r.lead.temperatura, score: r.lead.scoreSdr,
      lembreteDevido: lembreteDevido(r, agora),
      mensagemConfirmacao: mensagemReuniao("confirmacao", { nome: r.lead.nomeCompleto, inicio: r.inicio, formato: r.formato, link: r.link }),
    };
  });
  const agendadas = itens.filter((i) => i.status === "agendada");
  return {
    itens,
    candidatos,
    kpis: {
      proximas: agendadas.filter((i) => i.inicio >= agora).length,
      aguardandoConfirmacao: agendadas.filter((i) => i.inicio >= agora && !i.confirmadaEm).length,
      atrasadasSemResultado: agendadas.filter((i) => i.inicio.getTime() + i.duracaoMin * 60_000 < agora.getTime()).length,
      realizadas, faltas, comparecimentoPct: taxaComparecimento(realizadas, faltas),
    },
  };
}
