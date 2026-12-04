/**
 * Quando a empresa responde ao WhatsApp automático da Lia, o Sales (Alizo) assume a conversa.
 * Arquivo separado de lib/alizo/sync.ts (que o chama) para evitar import circular.
 */
import { prisma } from "@/lib/prisma";
import { criarAlizoClient } from "@/lib/alizo/client";
import { atendimentoAssumido, TIPO_ENVIO_EMPRESA, TIPO_PASSOU_EMPRESA, TIPO_PAUSA_EMPRESA } from "./whatsapp-empresas-regras";

export async function passarAoSalesAposResposta(lead: { id: string; alizoLeadId: string | null; ultimoContato: Date | null }): Promise<string | null> {
  if (!lead.alizoLeadId) return null;
  const marcas = await prisma.automacaoEnvio.findMany({
    where: { refId: lead.id, tipo: { in: [TIPO_PAUSA_EMPRESA, TIPO_PASSOU_EMPRESA, TIPO_ENVIO_EMPRESA] } },
    select: { tipo: true, createdAt: true },
  });
  if (!marcas.some((m) => m.tipo === TIPO_PAUSA_EMPRESA) || marcas.some((m) => m.tipo === TIPO_PASSOU_EMPRESA)) return null;
  const ultimoEnvio = marcas.filter((m) => m.tipo === TIPO_ENVIO_EMPRESA).map((m) => m.createdAt).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  // Um humano já tinha assumido depois da Lia: o Sales NÃO volta (o humano decide).
  if (atendimentoAssumido(lead.ultimoContato, ultimoEnvio)) {
    await prisma.automacaoEnvio.create({ data: { tipo: TIPO_PASSOU_EMPRESA, refId: lead.id, destinatario: "alizo", canal: "interno", detalhe: "humano_assumiu" } }).catch(() => {});
    return "humano_assumiu";
  }
  const client = criarAlizoClient();
  try {
    if (!client) throw new Error("alizo_nao_configurado");
    await client.retomarLead(lead.alizoLeadId);
  } catch (e: any) {
    console.error("[empresas-whatsapp] retomar Sales falhou:", e?.status, e?.message);
    await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "alerta", texto: "⚠️ A empresa respondeu, mas não consegui passar a conversa ao Sales. Responda manualmente no WhatsApp." } }).catch(() => {});
    return "falhou";
  }
  await prisma.crmLead.update({ where: { id: lead.id }, data: { alizoPausado: false } }).catch(() => {});
  await prisma.automacaoEnvio.create({ data: { tipo: TIPO_PASSOU_EMPRESA, refId: lead.id, destinatario: "alizo", canal: "interno", detalhe: "sales_assumiu" } }).catch(() => {});
  await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "whatsapp", texto: "🤝 A empresa respondeu. Atendimento passado ao Sales (Alizo), que continua a conversa." } }).catch(() => {});
  return "sales_assumiu";
}
