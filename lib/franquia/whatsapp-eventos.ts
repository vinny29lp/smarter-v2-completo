/**
 * Eventos da Alizo sobre leads de franquia enviados pela Lia (WhatsApp automático).
 * Resposta do lead para a cadência na hora; pedido para parar bloqueia qualquer novo contato.
 * Fica separado de lib/alizo/sync.ts para evitar import circular.
 */
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { avisarResposta } from "@/lib/lia/avisoResposta";
import { criarAlizoClient } from "@/lib/alizo/client";
import { marcarRespondeu } from "./sdr/fila";
import { PREFIXO_ALIZO, TIPO_ENVIO } from "./whatsapp-auto-regras";

/** Devolve null quando o lead da Alizo não é um candidato a franqueado (o chamador segue o fluxo normal). */
export async function tratarEventoLeadFranquia(tipo: string, alizoLeadId: string, texto: string): Promise<Record<string, unknown> | null> {
  const envio = await prisma.automacaoEnvio.findFirst({
    where: { tipo: TIPO_ENVIO, destinatario: `${PREFIXO_ALIZO}${alizoLeadId}` }, select: { refId: true },
  });
  if (!envio) return null;
  const leadId = envio.refId;
  const lead = await prisma.franquiaLead.findUnique({ where: { id: leadId }, select: { id: true, nomeCompleto: true, situacao: true, cadenciaPausada: true } });
  if (!lead) return { motivo: "lead_de_franquia_removido" };

  if (tipo === "lead.message.received" || tipo === "lead.replied") {
    // A Lia só faz a mensagem de saída: na primeira resposta a cadência para e o Sales (Alizo) assume a conversa.
    if (lead.situacao === "ativo" && !lead.cadenciaPausada) {
      await marcarRespondeu(leadId, texto ? `"${texto.slice(0, 200)}"` : null).catch(() => {});
      let passou = false;
      try { await criarAlizoClient()?.retomarLead(alizoLeadId); passou = !!criarAlizoClient(); } catch (e: any) { console.error("[franquia-whatsapp] retomar Sales falhou:", e?.status, e?.message); }
      await prisma.franquiaNota.create({
        data: { id: nanoid(), leadId, tipo: passou ? "whatsapp" : "alerta", texto: passou ? "🤝 Atendimento passado ao Sales (Alizo), que continua a conversa." : "⚠️ Não consegui passar a conversa ao Sales. Responda este lead manualmente no WhatsApp." },
      }).catch(() => {});
    }
    if (tipo === "lead.message.received") {
      await avisarResposta({
        franchiseId: null, titulo: "💬 Candidato a franqueado respondeu no WhatsApp", de: lead.nomeCompleto,
        mensagem: texto || "(mensagem recebida)", link: "/dashboard/franquia-crm/sdr", contexto: "WhatsApp automático da Lia (franquia)",
      }).catch((e) => console.error("[franquia-whatsapp] aviso de resposta falhou:", e?.message));
    }
    return { acao: "franquia_respondeu" };
  }
  if (tipo === "lead.message.sent") {
    // Depois da resposta do lead, registra o que o Sales respondeu (a saída da própria Lia já tem nota).
    if (lead.cadenciaPausada && texto) {
      await prisma.franquiaNota.create({ data: { id: nanoid(), leadId, tipo: "whatsapp", texto: `🤖 Sales respondeu: ${texto.slice(0, 400)}` } }).catch(() => {});
    }
    return { acao: "franquia_sales_respondeu" };
  }
  if (tipo === "lead.opted_out") {
    await prisma.franquiaLead.update({ where: { id: leadId }, data: { optIn: false, cadenciaPausada: true, cadenciaProximoEm: null } });
    await prisma.franquiaNota.create({ data: { id: nanoid(), leadId, tipo: "alerta", texto: "🚫 O contato pediu para não receber mais mensagens (opt-out). Nenhum contato automático será feito." } });
    return { acao: "franquia_opt_out" };
  }
  if (tipo === "lead.invalid_number") {
    await prisma.franquiaNota.create({ data: { id: nanoid(), leadId, tipo: "alerta", texto: "⚠️ A Alizo informou que o número deste lead é inválido." } });
    return { acao: "franquia_numero_invalido" };
  }
  return { acao: "franquia_evento_ignorado" };
}
