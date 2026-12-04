/**
 * WhatsApp automático da Lia para os leads de franquia (camada com banco).
 * Cada execução envia NO MÁXIMO 1 mensagem pronta da cadência do SDR pelo número conectado da Matriz (Alizo).
 * Limites: 6/dia, 1h entre envios, dia útil, 9h–18h (Brasília). Só com FRANQUIA_WHATSAPP_AUTO_ATIVO=true.
 * Sem esse flag (ou com dryRun) nada é enviado nem gravado: só mostra quem seria o próximo.
 */
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { criarAlizoClient, normalizarTelefone, mascararTelefone, AlizoError } from "@/lib/alizo/client";
import { normalizarWhatsapp } from "@/lib/alizo/whatsappRegras";
import { alizoUnitIdDe } from "@/lib/alizo/sync";
import { inicioDoDiaBR } from "./sdr/cadencia";
import { montarFila, registrarContato } from "./sdr/fila";
import {
  avaliarEnvio, chaveIdempotencia, erroEhDoLead, externalIdDoLead,
  INTERVALO_MINIMO_MS, LIMITE_DIARIO_NUMERO, PAUSA_APOS_FALHA_MS, PREFIXO_ALIZO, TIPO_ENVIO, TIPO_FALHA,
} from "./whatsapp-auto-regras";

export const automacaoAtiva = () => process.env.FRANQUIA_WHATSAPP_AUTO_ATIVO === "true";

export interface ResultadoWhatsappAuto {
  ok: boolean;
  dryRun: boolean;
  ativo: boolean;
  enviado?: { leadId: string; nome: string; passo: number; telefone: string };
  proximo?: { leadId: string; nome: string; passo: number; telefone: string; mensagem: string };
  motivo?: string;
  enviadosHoje: number;
  limiteDiario: number;
}

export async function rodarWhatsappFranquia(opts: { dryRun?: boolean; agora?: Date } = {}): Promise<ResultadoWhatsappAuto> {
  const agora = opts.agora ?? new Date();
  const ativo = automacaoAtiva();
  // Sem o flag ligado, nunca envia: vira simulação.
  const dryRun = !!opts.dryRun || !ativo;
  const base = { dryRun, ativo, limiteDiario: LIMITE_DIARIO_NUMERO };

  const [enviadosHoje, ultimo] = await Promise.all([
    prisma.automacaoEnvio.count({ where: { tipo: TIPO_ENVIO, createdAt: { gte: inicioDoDiaBR(agora) } } }),
    prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_ENVIO }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  const aval = avaliarEnvio({ agora, enviadosHoje, ultimoEnvioEm: ultimo?.createdAt ?? null });
  if (!aval.ok) return { ok: true, ...base, enviadosHoje, motivo: aval.motivo };

  const client = criarAlizoClient();
  const unitId = await alizoUnitIdDe(null); // número da Matriz
  if (!dryRun) {
    if (!client) return { ok: false, ...base, enviadosHoje, motivo: "alizo_nao_configurado" };
    if (!unitId) return { ok: false, ...base, enviadosHoje, motivo: "matriz_sem_unidade_alizo" };
    try {
      const w = normalizarWhatsapp(await client.whatsappStatus(unitId));
      if (w.estado !== "connected") return { ok: false, ...base, enviadosHoje, motivo: `whatsapp_${w.estado}` };
    } catch (e: any) {
      return { ok: false, ...base, enviadosHoje, motivo: `whatsapp_status_falhou_${e?.status ?? "rede"}` };
    }
  }

  const falhas = await prisma.automacaoEnvio.findMany({
    where: { tipo: TIPO_FALHA, createdAt: { gte: new Date(agora.getTime() - PAUSA_APOS_FALHA_MS) } }, select: { refId: true },
  });
  const comFalha = new Set(falhas.map((f) => f.refId));

  const fila = await montarFila({ agora });
  const candidatos = fila.itens
    .filter((i) => i.canal === "whatsapp" && i.mensagem && i.mensagem.length <= 2000 && !comFalha.has(i.leadId))
    .map((i) => ({ i, fone: normalizarTelefone(i.telefone) }))
    .filter((c) => !!c.fone);
  if (!candidatos.length) return { ok: true, ...base, enviadosHoje, motivo: "fila_sem_whatsapp_pendente" };

  if (dryRun) {
    const { i, fone } = candidatos[0];
    return {
      ok: true, ...base, enviadosHoje, motivo: ativo ? "simulacao" : "automacao_desligada",
      proximo: { leadId: i.leadId, nome: i.nome, passo: i.cadencia.passo, telefone: mascararTelefone(fone), mensagem: i.mensagem },
    };
  }

  for (const { i, fone } of candidatos.slice(0, 3)) {
    // Reserva o envio antes de falar com a Alizo; se outra execução reservou antes, desiste.
    const reservaId = nanoid();
    await prisma.automacaoEnvio.create({
      data: { id: reservaId, tipo: TIPO_ENVIO, refId: i.leadId, destinatario: `${PREFIXO_ALIZO}pendente`, canal: "whatsapp", detalhe: `Passo ${i.cadencia.passo}/${i.cadencia.total} (${i.chave})` },
    });
    const outra = await prisma.automacaoEnvio.findFirst({
      where: { tipo: TIPO_ENVIO, id: { not: reservaId }, createdAt: { gte: new Date(agora.getTime() - INTERVALO_MINIMO_MS) } }, select: { id: true },
    });
    const totalHoje = await prisma.automacaoEnvio.count({ where: { tipo: TIPO_ENVIO, createdAt: { gte: inicioDoDiaBR(agora) } } });
    if (outra || totalHoje > LIMITE_DIARIO_NUMERO) {
      await prisma.automacaoEnvio.delete({ where: { id: reservaId } }).catch(() => {});
      return { ok: true, ...base, enviadosHoje, motivo: "outra_execucao_em_andamento" };
    }

    try {
      const lead = await prisma.franquiaLead.findUnique({ where: { id: i.leadId }, select: { nomeCompleto: true, email: true, cidade: true, optIn: true, situacao: true, cadenciaPausada: true } });
      if (!lead || !lead.optIn || lead.situacao !== "ativo" || lead.cadenciaPausada) throw new AlizoError(409, "Lead não está mais apto ao contato.");
      const criado = await client!.criarLead({
        unit_id: unitId!, name: lead.nomeCompleto, phone: fone!, email: lead.email || undefined,
        source: "smarter_franquia", external_id: externalIdDoLead(i.leadId),
        notes: `Candidato a franqueado${lead.cidade && !/^\d+$/.test(lead.cidade) ? ` · ${lead.cidade}` : ""}`,
        first_contact: false,
      });
      const alizoLeadId = criado.lead.id;
      const env = await client!.enviarMensagem(alizoLeadId, i.mensagem, chaveIdempotencia(i.leadId, i.cadencia.passo));
      if (!env.ok || (env.channels?.length && !env.channels.some((c) => c.ok))) throw new AlizoError(502, "A Alizo não confirmou o envio.");

      await prisma.automacaoEnvio.update({ where: { id: reservaId }, data: { destinatario: `${PREFIXO_ALIZO}${alizoLeadId}` } });
      await registrarContato(i.leadId, "whatsapp", agora);
      await prisma.franquiaNota.create({
        data: { id: nanoid(), leadId: i.leadId, tipo: "whatsapp", texto: `🤖 A Lia enviou o WhatsApp automático (passo ${i.cadencia.passo}/${i.cadencia.total}): "${i.mensagem.slice(0, 280)}${i.mensagem.length > 280 ? "…" : ""}"` },
      }).catch(() => {});
      return { ok: true, ...base, enviadosHoje: enviadosHoje + 1, enviado: { leadId: i.leadId, nome: i.nome, passo: i.cadencia.passo, telefone: mascararTelefone(fone) } };
    } catch (e: any) {
      await prisma.automacaoEnvio.delete({ where: { id: reservaId } }).catch(() => {});
      const status: number | undefined = e instanceof AlizoError ? e.status : undefined;
      console.error(`[franquia-whatsapp] falha (${mascararTelefone(fone)}):`, status, String(e?.message || "").replace(/Bearer\s+\S+/gi, "[oculto]").slice(0, 200));
      if (!erroEhDoLead(status)) return { ok: false, ...base, enviadosHoje, motivo: `falha_canal_${status ?? "rede"}` };
      // Problema do lead (ex.: número inválido): deixa de fora por 3 dias e tenta o próximo.
      await prisma.automacaoEnvio.create({
        data: { tipo: TIPO_FALHA, refId: i.leadId, destinatario: "alizo", canal: "whatsapp", detalhe: String(e?.message || "falha").slice(0, 250) },
      }).catch(() => {});
      await prisma.franquiaNota.create({
        data: { id: nanoid(), leadId: i.leadId, tipo: "alerta", texto: `⚠️ WhatsApp automático não saiu: ${String(e?.message || "falha").slice(0, 200)}. A Lia tenta de novo em 3 dias; contate manualmente se preferir.` },
      }).catch(() => {});
    }
  }
  return { ok: true, ...base, enviadosHoje, motivo: "candidatos_com_falha" };
}
