/**
 * Candidatos a franqueado que chamam a Matriz no WhatsApp (anúncio → Sales).
 * O Sales (Alizo) atende; a Lia registra no CRM de Franquias, guarda a conversa e avisa a Matriz.
 */
import { prisma } from "@/lib/prisma";
import { sendMail, baseInterno } from "@/lib/email";
import { criarAlizoClient, type AlizoClient, type AlizoLead } from "@/lib/alizo/client";
import { normalizarWhatsapp } from "@/lib/alizo/whatsappRegras";
import { ingerirLeadFranquia } from "./entrada-lead";
import { codigoDoAnuncio, ehInteresseEmFranquia } from "./whatsapp-entrada-regras";

/** Vínculo conversa da Alizo ↔ lead de franquia (tabela de envios, sem migration). */
const TIPO_VINCULO = "FRANQUIA_SALES";
const TIPO_ALERTA = "MATRIZ_WHATSAPP_ALERTA";
const PREFIXO = "alizo:";

export async function leadFranquiaDoSales(alizoLeadId: string): Promise<string | null> {
  const v = await prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_VINCULO, destinatario: `${PREFIXO}${alizoLeadId}` }, select: { refId: true } });
  return v?.refId ?? null;
}

/** Tira do CRM de empresas o contato que na verdade quer a franquia (só se ninguém mexeu nele). */
async function retirarDoCrmDeEmpresas(alizoLeadId: string) {
  const lead = await prisma.crmLead.findFirst({
    where: { alizoLeadId, franchiseId: null, origem: "whatsapp", etapa: "novo_lead", situacao: "ativo" }, select: { id: true },
  });
  if (!lead) return;
  await prisma.crmLead.update({ where: { id: lead.id }, data: { situacao: "perdido", proximaAcao: null, retornoAt: null } });
  await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "nota", texto: "↪️ Não é empresa: é candidato a franqueado. Movido para o CRM de Franquias." } }).catch(() => {});
}

/**
 * Se a conversa é sobre comprar a franquia, registra no CRM de Franquias e devolve o id do lead.
 * null = não é (o chamador segue o fluxo de empresa).
 */
export async function capturarSeForFranquia(
  client: AlizoClient,
  l: Pick<AlizoLead, "id" | "name" | "phone" | "email" | "notes">,
  textosExtras: string[] = [],
): Promise<string | null> {
  const ja = await leadFranquiaDoSales(l.id);
  if (ja) return ja;

  const recebidas = await client.mensagens(l.id, { limit: 30 })
    .then((r) => r.messages.filter((m) => m.direction === "inbound").sort((a, b) => a.sent_at.localeCompare(b.sent_at)).map((m) => m.content))
    .catch((e: any) => { console.error("[franquia-sales] mensagens:", e?.status, e?.message); return [] as string[]; });
  const textos = [...recebidas, ...textosExtras, l.notes || ""].filter(Boolean);
  if (!ehInteresseEmFranquia(textos)) return null;

  const codigo = codigoDoAnuncio(textos);
  const final = String(l.phone || "").replace(/\D/g, "").slice(-4);
  const r = await ingerirLeadFranquia(
    {
      nome: l.name?.trim() || `Contato WhatsApp (${final})`, telefone: l.phone, email: l.email, cidade: null, estado: null,
      extras: textos.length ? [{ pergunta: "Mensagens do candidato", resposta: textos.slice(0, 4).join(" / ").slice(0, 600) }] : [],
    },
    { origem: "whatsapp_sales", referencia: codigo ? `anúncio ${codigo}` : undefined, atendidoPeloSales: true },
  );
  if (!r.leadId) return null;

  await prisma.automacaoEnvio.create({ data: { tipo: TIPO_VINCULO, refId: r.leadId, destinatario: `${PREFIXO}${l.id}`, canal: "whatsapp", detalhe: codigo ? `anúncio ${codigo}` : "conversa com o Sales" } });
  await retirarDoCrmDeEmpresas(l.id);
  return r.leadId;
}

/** Eventos de mensagem da Matriz. null = não é candidato a franqueado. */
export async function tratarEventoSales(tipo: string, alizoLeadId: string, texto: string): Promise<Record<string, unknown> | null> {
  let leadId = await leadFranquiaDoSales(alizoLeadId);
  if (!leadId) {
    if (tipo !== "lead.message.received" || !ehInteresseEmFranquia([texto])) return null;
    const client = criarAlizoClient();
    if (!client) return null;
    const { lead } = await client.lead(alizoLeadId);
    leadId = await capturarSeForFranquia(client, lead, [texto]);
    if (!leadId) return null;
  }

  const nota = (t: string, tp = "whatsapp") => prisma.franquiaNota.create({ data: { leadId: leadId!, tipo: tp, texto: t } }).catch(() => {});
  if (tipo === "lead.message.received" && texto) {
    await nota(`💬 Candidato: ${texto.slice(0, 400)}`);
    await prisma.franquiaLead.update({ where: { id: leadId }, data: { ultimoContato: new Date() } }).catch(() => {});
  } else if (tipo === "lead.message.sent" && texto) {
    await nota(`🤖 Sales: ${texto.slice(0, 400)}`);
  } else if (tipo === "lead.opted_out") {
    await prisma.franquiaLead.update({ where: { id: leadId }, data: { optIn: false, cadenciaPausada: true, cadenciaProximoEm: null } });
    await nota("🚫 O contato pediu para não receber mais mensagens (opt-out).", "alerta");
  } else if (tipo === "lead.invalid_number") {
    await nota("⚠️ A Alizo informou que o número deste lead é inválido.", "alerta");
  }
  return { acao: "franquia_sales" };
}

const TIPO_SEM_RESPOSTA = "MATRIZ_WHATSAPP_SEM_RESPOSTA";
/** Buscas seguidas sem conseguir consultar o número até avisar (a rotina roda a cada 30 min). */
const FALHAS_PARA_AVISAR = 3;

/** Avisa a Matriz (sino + e-mail), no máximo 1x por dia. */
async function alertarMatriz(unitId: string, detalhe: string, titulo: string, msg: string) {
  const hoje = await prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_ALERTA, createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } }, select: { id: true } });
  if (hoje) return;
  await prisma.automacaoEnvio.create({ data: { tipo: TIPO_ALERTA, refId: unitId, destinatario: "sistema", canal: "interno", detalhe } });
  const us = await prisma.user.findMany({ where: { role: "FRANQUEADORA", active: true }, select: { id: true, email: true } });
  if (us.length) await prisma.notification.createMany({ data: us.map((u) => ({ userId: u.id, titulo, mensagem: msg, tipo: "franquia_lead", link: "/dashboard/alizo" })) });
  for (const u of us) await sendMail(u.email, titulo, baseInterno(titulo, `<p>${msg}</p>`)).catch(() => false);
}

/**
 * Número da Matriz fora do ar = anúncio gastando sem ninguém responder.
 * Consulta uma vez, com espera curta: a rotina tem 60s e não pode parar por causa disso.
 */
export async function vigiarWhatsappMatriz(unitId: string): Promise<string> {
  const client = criarAlizoClient({ timeoutMs: 5_000, maxTentativas: 1 });
  if (!client) return "nao_configurado";

  let estado: string;
  try {
    estado = normalizarWhatsapp(await client.whatsappStatus(unitId)).estado;
  } catch (e: any) {
    console.error("[franquia-sales] status:", e?.status, e?.message);
    await prisma.automacaoEnvio.create({ data: { tipo: TIPO_SEM_RESPOSTA, refId: unitId, destinatario: "sistema", canal: "interno", detalhe: String(e?.message || "falha").slice(0, 250) } });
    const falhas = await prisma.automacaoEnvio.count({ where: { tipo: TIPO_SEM_RESPOSTA } });
    if (falhas >= FALHAS_PARA_AVISAR) {
      await alertarMatriz(unitId, "Status do WhatsApp da Matriz sem resposta", "⚠️ Não consigo verificar o WhatsApp da Matriz",
        "A Alizo não responde à consulta do número. Confira no painel dela se ele está conectado e se o Sales está respondendo antes de manter os anúncios no ar.");
    }
    return "sem_resposta";
  }

  await prisma.automacaoEnvio.deleteMany({ where: { tipo: TIPO_SEM_RESPOSTA } });
  if (estado !== "connected" && estado !== "unknown") {
    await alertarMatriz(unitId, `WhatsApp da Matriz: ${estado}`, "📵 WhatsApp da Matriz fora do ar",
      "O Sales não está respondendo quem chama pelos anúncios. Reconecte o número e, se demorar, pause as campanhas.");
  }
  return estado;
}
