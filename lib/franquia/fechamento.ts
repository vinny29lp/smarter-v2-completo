/**
 * Fechamento automático (Projeto de Expansão): a Alizo pede, a Lia confere e envia o contrato.
 * Só o caso sem nenhuma pendência é enviado; o resto vira revisão humana. Nada é dado como feito sem confirmação no banco.
 */
import { ESPERA_ATIVACAO_MS } from "./jornada";
import { prisma } from "@/lib/prisma";
import { sendMail, baseInterno } from "@/lib/email";
import { autentiqueConectado } from "@/lib/autentique";
import { capacidade } from "@/lib/territorio/capacidade";
import { CONTRATO_APROVADO, faltandoParaContrato } from "./contratoTemplate";
import { validarCadastro, semUf, type CadastroFranquia } from "./cadastro";
import { contractIdDe } from "./estados";
import { pixDoContrato } from "./estados-db";
import { enviarContratoFranquia, lerTrava } from "./contrato-envio";
import { conferirCof, conferirCondicao, conferirTerritorio, leadLiberado, lerCondicoes, PROJETO_EXPANSAO } from "./fechamento-regras";

export const TIPO_COF = "FRANQUIA_COF_ENTREGUE";
const TIPO_REVISAO = "FRANQUIA_REVISAO";
export const versaoCof = () => (process.env.FRANQUIA_COF_VERSAO || "07/2026").trim();
export const fechamentoLigado = () => process.env.FRANQUIA_FECHAMENTO_AUTO_ATIVO === "true";

/** Guarda a PRIMEIRA entrega de cada versão da COF (download pelo link pessoal). */
export async function registrarEntregaCof(leadId: string, versao = versaoCof()) {
  const ja = await prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_COF, refId: leadId, destinatario: versao }, select: { id: true } });
  if (!ja) await prisma.automacaoEnvio.create({ data: { tipo: TIPO_COF, refId: leadId, destinatario: versao, canal: "interno" } });
}

async function revisar(leadId: string, motivos: string[]) {
  const detalhe = JSON.stringify(motivos);
  const ultimo = await prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_REVISAO, refId: leadId }, orderBy: { createdAt: "desc" } });
  if (ultimo?.detalhe === detalhe) return; // mesma pendência: não avisa de novo
  await prisma.automacaoEnvio.create({ data: { tipo: TIPO_REVISAO, refId: leadId, destinatario: "matriz", canal: "interno", detalhe } });
  const texto = `Fechamento parado para revisão: ${motivos.join(", ")}.`;
  await prisma.franquiaNota.create({ data: { leadId, tipo: "alerta", texto: `⚠️ Lia: ${texto}` } }).catch(() => {});
  const us = await prisma.user.findMany({ where: { role: "FRANQUEADORA", active: true }, select: { id: true, email: true } });
  if (us.length) await prisma.notification.createMany({ data: us.map((u) => ({ userId: u.id, titulo: "⚠️ Franquia: revisar fechamento", mensagem: texto, tipo: "franquia_jornada", link: `/dashboard/franquia-crm/${leadId}` })) }).catch(() => {});
  for (const u of us) await sendMail(u.email, "Franquia: revisar fechamento", baseInterno("Franquia: revisar fechamento", `<p>${texto}</p>`)).catch(() => false);
}

export interface StatusFechamento {
  leadId: string;
  status: "aguardando_cadastro" | "pronto_para_pedido" | "enviando" | "aguardando_assinatura" | "aguardando_liberacao" | "unidade_ativada" | "revisao_humana";
  reviewReasons: string[];
  contractId: string | null;
  contractSentAt: string | null;
  signatureValidatedAt: string | null;
  unitActivatedAt: string | null;
  pixReconciledAt: string | null;
}

/** Sempre derivado do que está gravado. */
export async function statusFechamento(leadId: string): Promise<(StatusFechamento & { availableAt?: string }) | null> {
  const l = await prisma.franquiaLead.findUnique({ where: { id: leadId } });
  if (!l) return null;
  const trava = await lerTrava(leadId);
  const unidade = l.franchiseId ? await prisma.franchise.findUnique({ where: { id: l.franchiseId }, select: { createdAt: true } }) : null;
  const pix = await pixDoContrato(l.id, l.contratoDocId);
  const base = {
    leadId: l.id,
    contractId: l.contratoDocId ? contractIdDe(l.id, l.contratoDocId) : null,
    contractSentAt: l.contratoEnviadoEm?.toISOString() ?? null,
    signatureValidatedAt: l.contratoAssinadoEm?.toISOString() ?? null,
    unitActivatedAt: unidade?.createdAt?.toISOString() ?? null,
    pixReconciledAt: pix?.em.toISOString() ?? null,
  };
  const r = (status: StatusFechamento["status"], reviewReasons: string[] = []) => ({ ...base, status, reviewReasons });

  if (l.contratoAssinadoEm) {
    const liberaEm = l.contratoAssinadoEm.getTime() + ESPERA_ATIVACAO_MS;
    if (!unidade && Date.now() < liberaEm) return { ...r("aguardando_liberacao"), availableAt: new Date(liberaEm).toISOString() };
    if (!unidade) return r("revisao_humana", ["ativacao_da_unidade_nao_confirmada"]);
    return r("unidade_ativada", l.manualEnviadoEm ? [] : ["email_de_acesso_nao_confirmado"]);
  }
  if (l.contratoDocId) return r("aguardando_assinatura");
  if (trava) {
    if (trava.status === "falha") return r("revisao_humana", ["falha_no_envio"]);
    return trava.parada || trava.status === "enviado" ? r("revisao_humana", ["envio_sem_confirmacao"]) : r("enviando");
  }
  const rev = await prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_REVISAO, refId: leadId }, orderBy: { createdAt: "desc" } });
  if (rev) return r("revisao_humana", JSON.parse(rev.detalhe || "[]"));
  return r(l.cadastro ? "pronto_para_pedido" : "aguardando_cadastro");
}

export interface PedidoFechamento {
  requestId?: string;
  condicao: { projeto: string; codigo: string; valor: number };
  territorio: { codigoIbge: string; bairro?: string };
}

export type RespostaFechamento = Omit<StatusFechamento, "status"> & {
  status: StatusFechamento["status"] | "aguardando_prazo_cof" | "automacao_desligada";
  availableAt?: string;
};

export async function pedirFechamento(leadId: string, p: PedidoFechamento, agora = new Date()): Promise<RespostaFechamento> {
  const atual = (await statusFechamento(leadId))!;
  // Já enviado, em envio ou travado por falha: repetir o pedido nunca refaz nada.
  if (atual.contractId || atual.status === "enviando" || (await lerTrava(leadId))) {
    if (atual.status === "revisao_humana") await revisar(leadId, atual.reviewReasons);
    return atual;
  }
  if (!fechamentoLigado() || !leadLiberado(process.env.FRANQUIA_FECHAMENTO_LEADS, leadId) || !CONTRATO_APROVADO || !(await autentiqueConectado())) return { ...atual, status: "automacao_desligada" };

  const lead = (await prisma.franquiaLead.findUnique({ where: { id: leadId } }))!;
  if (!lead.cadastro) return { ...atual, status: "aguardando_cadastro", reviewReasons: [] };
  const parar = async (motivos: string[]) => { await revisar(leadId, motivos); return { ...atual, status: "revisao_humana" as const, reviewReasons: motivos }; };

  const motivos: string[] = [];
  if (p.condicao.projeto !== PROJETO_EXPANSAO) motivos.push("projeto_nao_reconhecido");
  if (lead.situacao === "perdido") motivos.push("lead_marcado_como_perdido");

  const v = validarCadastro(lead.cadastro);
  if (!v.ok) return parar([...motivos, "cadastro_incompleto"]);
  const c: CadastroFranquia = v.dados;
  if (await prisma.user.findFirst({ where: { email: { equals: c.email, mode: "insensitive" } }, select: { id: true } })) motivos.push("email_ja_usado_no_sistema");
  if (c.cnpj && (await prisma.franchise.findFirst({ where: { cnpj: c.cnpj }, select: { id: true } }))) motivos.push("cnpj_ja_usado_no_sistema");

  const cond = conferirCondicao(lerCondicoes(process.env.FRANQUIA_CONDICOES_APROVADAS), p.condicao, { valor: lead.valorInvestimento, formaPagamento: lead.contratoFormaPagamento }, agora);
  motivos.push(...cond.motivos);

  const entregas = await prisma.automacaoEnvio.findMany({ where: { tipo: TIPO_COF, refId: leadId }, select: { destinatario: true, createdAt: true } });
  const cof = conferirCof(entregas.map((e) => ({ versao: e.destinatario, em: e.createdAt })), versaoCof(), agora);
  if (!cof.ok && cof.motivo !== "aguardando_prazo_cof") motivos.push(cof.motivo);

  const muni = await prisma.territorioMunicipio.findUnique({ where: { codigoIbge: p.territorio.codigoIbge } });
  if (!muni) return parar([...motivos, "municipio_inexistente"]);
  const chave = (s: string) => semUf(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (muni.uf !== c.uf || chave(muni.nome) !== chave(c.cidade)) motivos.push("cidade_diferente_do_cadastro");

  const ocup = await prisma.territorioOcupacao.findMany({ where: { OR: [{ codigoIbge: muni.codigoIbge }, { leadId }] } });
  if (ocup.some((o) => o.leadId === leadId && o.codigoIbge !== muni.codigoIbge)) motivos.push("reserva_em_outra_regiao");
  const bairros = await prisma.territorioSubarea.findMany({ where: { codigoIbge: muni.codigoIbge }, select: { nome: true } });
  motivos.push(...conferirTerritorio({
    capacidade: capacidade(muni.populacao), ocupacoes: ocup.filter((o) => o.codigoIbge === muni.codigoIbge && o.leadId !== leadId),
    bairro: p.territorio.bairro, bairrosConhecidos: bairros.map((b) => b.nome),
  }));

  if (cond.condicao && faltandoParaContrato({ cadastro: c, valor: cond.condicao.valor, formaPagamento: cond.condicao.formaPagamento }).length) motivos.push("condicao_com_data_vencida");
  if (motivos.length) return parar(motivos);
  // Só o prazo da COF falta: não é exceção, é esperar e repetir o pedido.
  if (!cof.ok && cof.motivo === "aguardando_prazo_cof") return { ...atual, status: "aguardando_prazo_cof", reviewReasons: [], availableAt: cof.liberadoEm.toISOString() };

  // Reserva a região antes de enviar. O id fixo por lead impede que pedidos repetidos e simultâneos reservem duas vezes.
  const reservaId = `frq_res_${leadId}`;
  if (!ocup.some((o) => o.leadId === leadId)) {
    try {
      await prisma.territorioOcupacao.create({ data: { id: reservaId, codigoIbge: muni.codigoIbge, leadId, bairro: p.territorio.bairro || null, tipo: "RESERVADA", observacao: "Contrato de franquia em assinatura (Lia)" } });
    } catch (e: any) {
      if (e?.code !== "P2002") throw e;
      return { ...atual, status: "enviando", reviewReasons: [] }; // outro pedido do mesmo lead está em curso
    }
  }
  // Em disputa simultânea entre leads, fica quem reservou primeiro.
  const fila = await prisma.territorioOcupacao.findMany({ where: { codigoIbge: muni.codigoIbge }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const antesDeMim = fila.slice(0, Math.max(0, fila.findIndex((o) => o.leadId === leadId))).filter((o) => o.leadId !== leadId);
  const mesmoBairro = !!p.territorio.bairro && antesDeMim.some((o) => o.bairro && chave(o.bairro) === chave(p.territorio.bairro!));
  if (antesDeMim.length >= capacidade(muni.populacao) || mesmoBairro) {
    await prisma.territorioOcupacao.deleteMany({ where: { id: reservaId } });
    return parar([mesmoBairro ? "territorio_bairro_ocupado" : "territorio_sem_vaga"]);
  }

  const regiao = `${p.territorio.bairro ? `${p.territorio.bairro}, ` : ""}${muni.nome} - ${muni.uf}`;
  await prisma.franquiaLead.update({ where: { id: leadId }, data: { cadastro: { ...(lead.cadastro as any), isencaoSistema: cond.condicao!.isencaoPrimeiroMesSistema === true }, valorInvestimento: cond.condicao!.valor, contratoFormaPagamento: cond.condicao!.formaPagamento, contratoRegiao: regiao, codigoIbge: muni.codigoIbge } });

  const r = await enviarContratoFranquia(leadId, { origem: "alizo", condicao: p.condicao.codigo, requestId: p.requestId });
  const depois = (await statusFechamento(leadId))!;
  if (depois.status === "revisao_humana") await revisar(leadId, depois.reviewReasons);
  else if (r.resultado === "enviado") await prisma.automacaoEnvio.deleteMany({ where: { tipo: TIPO_REVISAO, refId: leadId } });
  return depois;
}
