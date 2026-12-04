/**
 * WhatsApp automático da Lia para EMPRESAS do CRM das unidades (camada com banco).
 * Cada unidade usa o próprio número conectado: no máximo 6/dia e 1h entre envios (por unidade), dia útil 9h–18h.
 * A Lia só manda a mensagem de saída (até 3 passos); se a empresa responde, o Sales (Alizo) assume.
 * Só envia de verdade com EMPRESAS_WHATSAPP_AUTO_ATIVO=true; sem isso (ou com dryRun) apenas simula.
 */
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { criarAlizoClient, mascararTelefone, AlizoError } from "@/lib/alizo/client";
import { normalizarWhatsapp } from "@/lib/alizo/whatsappRegras";
import { enviarLeadParaAlizo } from "@/lib/alizo/sync";
import { inicioDoDiaBR } from "@/lib/franquia/sdr/cadencia";
import { linkApresentacao } from "./contatoHumano";
import { avaliarEnvio, erroEhDoLead, INTERVALO_MINIMO_MS, LIMITE_DIARIO_NUMERO, PAUSA_APOS_FALHA_MS, PREFIXO_ALIZO } from "@/lib/franquia/whatsapp-auto-regras";
import {
  atendimentoAssumido, celularDoLead, chaveIdempotenciaEmpresa, mensagemEmpresa, nomeEmpresaValido, passoDevidoEmpresa,
  MAX_ENVIOS_POR_RODADA, TIPO_ENVIO_EMPRESA, TIPO_FALHA_EMPRESA, TIPO_PASSOU_EMPRESA, TIPO_PAUSA_EMPRESA, TIPO_PULADO_EMPRESA, TOTAL_PASSOS_EMPRESA,
} from "./whatsapp-empresas-regras";

const _raw = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
const APP_URL = _raw && !_raw.includes("localhost") && !_raw.includes("127.0.0") ? _raw.replace(/\/$/, "") : "https://sistema.smarterestagios.com.br";

export const empresasAtivo = () => process.env.EMPRESAS_WHATSAPP_AUTO_ATIVO === "true";

interface Candidato { leadId: string; empresa: string; fone: string; passo: number; mensagem: string; alizoLeadId: string | null; optIn: boolean; alizoPausado: boolean; enviados: number }
export interface ResultadoEmpresas {
  ok: boolean; dryRun: boolean; ativo: boolean; motivo?: string;
  unidades: Array<{ unidade: string; motivo?: string; enviadosHoje: number; enviado?: { leadId: string; empresa: string; passo: number; telefone: string }; proximo?: { empresa: string; passo: number; telefone: string; mensagem: string } }>;
  enviados: number;
}

async function candidatosDaUnidade(f: { id: string; cidade: string }, agora: Date): Promise<Candidato[]> {
  const leads = await prisma.crmLead.findMany({
    where: { franchiseId: f.id, situacao: "ativo", convertido: false, OR: [{ etapa: "novo_lead" }, { etapa: null }] },
    select: { id: true, empresa: true, contato: true, whatsapp: true, telefone: true, origem: true, optIn: true, alizoLeadId: true, alizoPausado: true, ultimoContato: true },
    orderBy: { createdAt: "asc" }, take: 300,
  });
  const comCelular = leads.filter((l) => nomeEmpresaValido(l.empresa) && celularDoLead(l.whatsapp, l.telefone) && (l.origem === "google_maps" || l.optIn === true) && (l.alizoLeadId || l.optIn === true));
  if (!comCelular.length) return [];
  const ids = comCelular.map((l) => l.id);
  const [marcas, optOuts] = await Promise.all([
    prisma.automacaoEnvio.findMany({
      where: { refId: { in: ids }, tipo: { in: [TIPO_ENVIO_EMPRESA, TIPO_PAUSA_EMPRESA, TIPO_PASSOU_EMPRESA, TIPO_PULADO_EMPRESA, TIPO_FALHA_EMPRESA] } },
      select: { refId: true, tipo: true, createdAt: true },
    }),
    prisma.crmNota.findMany({ where: { leadId: { in: ids }, texto: { startsWith: "🚫 O contato pediu" } }, select: { leadId: true } }),
  ]);
  const optOut = new Set(optOuts.map((n) => n.leadId));
  const porLead = new Map<string, typeof marcas>();
  for (const m of marcas) porLead.set(m.refId, [...(porLead.get(m.refId) || []), m]);

  const out: Array<Candidato & { ordem: number }> = [];
  for (const l of comCelular) {
    if (optOut.has(l.id)) continue;
    const ms = porLead.get(l.id) || [];
    if (ms.some((m) => m.tipo === TIPO_PULADO_EMPRESA || m.tipo === TIPO_PASSOU_EMPRESA)) continue;
    if (ms.some((m) => m.tipo === TIPO_FALHA_EMPRESA && agora.getTime() - m.createdAt.getTime() < PAUSA_APOS_FALHA_MS)) continue;
    const envios = ms.filter((m) => m.tipo === TIPO_ENVIO_EMPRESA).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const ultimo = envios[0]?.createdAt ?? null;
    const temPausaNossa = ms.some((m) => m.tipo === TIPO_PAUSA_EMPRESA);
    if (envios.length === 0) {
      if (l.ultimoContato || l.alizoPausado) continue; // já trabalhado ou pausado por humano
    } else {
      if (atendimentoAssumido(l.ultimoContato, ultimo) || !temPausaNossa) continue;
    }
    const passo = passoDevidoEmpresa(envios.length, ultimo, agora);
    if (!passo) continue;
    out.push({
      leadId: l.id, empresa: l.empresa, fone: celularDoLead(l.whatsapp, l.telefone)!, passo, alizoLeadId: l.alizoLeadId, optIn: l.optIn === true,
      alizoPausado: l.alizoPausado, enviados: envios.length,
      mensagem: mensagemEmpresa(passo, { empresa: l.empresa, contato: l.contato, unidadeCidade: f.cidade, link: passo === 1 ? linkApresentacao(APP_URL, f.id) : null }),
      ordem: envios.length > 0 ? 0 : 1,
    });
  }
  return out.sort((a, b) => a.ordem - b.ordem);
}

export async function rodarWhatsappEmpresas(opts: { dryRun?: boolean; agora?: Date; somenteFranquia?: string } = {}): Promise<ResultadoEmpresas> {
  const agora = opts.agora ?? new Date();
  const ativo = empresasAtivo();
  const dryRun = !!opts.dryRun || !ativo;
  const res: ResultadoEmpresas = { ok: true, dryRun, ativo, unidades: [], enviados: 0 };

  const janela = avaliarEnvio({ agora, enviadosHoje: 0, ultimoEnvioEm: null });
  if (!janela.ok) return { ...res, motivo: janela.motivo };

  const franquias = await prisma.franchise.findMany({
    where: {
      status: "ATIVO", acessoBloqueado: false, ...(opts.somenteFranquia ? { id: opts.somenteFranquia } : {}),
      OR: [{ onboardingConcluidoEm: { not: null } }, { onboardingObrigatorio: false }],
    } as any,
    select: { id: true, name: true, cidade: true },
  });
  const mapa = new Map((await prisma.alizoUnidade.findMany({ where: { franchiseKey: { in: franquias.map((f) => f.id) } } })).map((m) => [m.franchiseKey, m.alizoUnitId]));
  const hoje = await prisma.automacaoEnvio.findMany({
    where: { tipo: TIPO_ENVIO_EMPRESA, createdAt: { gte: inicioDoDiaBR(agora) } }, select: { franchiseId: true, createdAt: true },
  });
  const client = criarAlizoClient();
  const inicio = Date.now();

  for (const f of franquias) {
    if (res.enviados >= MAX_ENVIOS_POR_RODADA || Date.now() - inicio > 45_000) break;
    const meus = hoje.filter((h) => h.franchiseId === f.id);
    const ultimoEnvioEm = meus.reduce<Date | null>((a, h) => (!a || h.createdAt > a ? h.createdAt : a), null);
    const aval = avaliarEnvio({ agora, enviadosHoje: meus.length, ultimoEnvioEm });
    if (!aval.ok) { if (aval.motivo !== "intervalo" && aval.motivo !== "limite_diario") continue; res.unidades.push({ unidade: f.name, motivo: aval.motivo, enviadosHoje: meus.length }); continue; }
    const unitId = mapa.get(f.id);
    if (!unitId) { res.unidades.push({ unidade: f.name, motivo: "unidade_sem_alizo", enviadosHoje: meus.length }); continue; }
    const cands = await candidatosDaUnidade(f, agora);
    if (!cands.length) continue;

    if (dryRun) {
      const c = cands[0];
      res.unidades.push({ unidade: f.name, motivo: ativo ? "simulacao" : "automacao_desligada", enviadosHoje: meus.length, proximo: { empresa: c.empresa, passo: c.passo, telefone: mascararTelefone(c.fone), mensagem: c.mensagem } });
      continue;
    }
    if (!client) return { ...res, ok: false, motivo: "alizo_nao_configurado" };
    try {
      const w = normalizarWhatsapp(await client.whatsappStatus(unitId));
      if (w.estado !== "connected") { res.unidades.push({ unidade: f.name, motivo: `whatsapp_${w.estado}`, enviadosHoje: meus.length }); continue; }
    } catch (e: any) { res.unidades.push({ unidade: f.name, motivo: `whatsapp_status_falhou_${e?.status ?? "rede"}`, enviadosHoje: meus.length }); continue; }

    let feito = false;
    for (const c of cands.slice(0, 3)) {
      const reservaId = nanoid();
      await prisma.automacaoEnvio.create({
        data: { id: reservaId, tipo: TIPO_ENVIO_EMPRESA, refId: c.leadId, destinatario: `${PREFIXO_ALIZO}pendente`, canal: "whatsapp", franchiseId: f.id, detalhe: `Passo ${c.passo}/${TOTAL_PASSOS_EMPRESA}` },
      });
      const [outra, total] = await Promise.all([
        prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO_ENVIO_EMPRESA, franchiseId: f.id, id: { not: reservaId }, createdAt: { gte: new Date(agora.getTime() - INTERVALO_MINIMO_MS) } }, select: { id: true } }),
        prisma.automacaoEnvio.count({ where: { tipo: TIPO_ENVIO_EMPRESA, franchiseId: f.id, createdAt: { gte: inicioDoDiaBR(agora) } } }),
      ]);
      if (outra || total > LIMITE_DIARIO_NUMERO) {
        await prisma.automacaoEnvio.delete({ where: { id: reservaId } }).catch(() => {});
        res.unidades.push({ unidade: f.name, motivo: "outra_execucao_em_andamento", enviadosHoje: meus.length });
        break;
      }
      let pausamos = false;
      let alizoLeadId = c.alizoLeadId;
      try {
        if (!alizoLeadId) {
          const r = await enviarLeadParaAlizo(c.leadId, { primeiroContato: false });
          if (!r.ok) throw new AlizoError(422, `Lead não foi ao Sales: ${r.motivo}`);
          alizoLeadId = r.alizoLeadId;
        }
        if (c.enviados === 0) {
          // Já houve conversa na Alizo (ex.: o Sales fez o primeiro contato)? Então a Lia não repete.
          const conv = await client.mensagens(alizoLeadId!, { limit: 1 });
          if (conv.messages.length > 0) {
            await prisma.automacaoEnvio.create({ data: { tipo: TIPO_PULADO_EMPRESA, refId: c.leadId, destinatario: "alizo", canal: "interno", detalhe: "ja_havia_conversa_na_alizo", franchiseId: f.id } }).catch(() => {});
            await prisma.automacaoEnvio.delete({ where: { id: reservaId } }).catch(() => {});
            continue;
          }
          // A Lia só faz a saída: pausa o robô até a empresa responder.
          try { await client.pausarLead(alizoLeadId!); pausamos = true; } catch (e: any) { if (e?.status !== 409) throw e; }
        }
        const env = await client.enviarMensagem(alizoLeadId!, c.mensagem, chaveIdempotenciaEmpresa(c.leadId, c.passo));
        if (!env.ok || (env.channels?.length && !env.channels.some((x) => x.ok))) throw new AlizoError(502, "A Alizo não confirmou o envio.");
        await prisma.automacaoEnvio.update({ where: { id: reservaId }, data: { destinatario: `${PREFIXO_ALIZO}${alizoLeadId}` } });
        if (c.enviados === 0) {
          await prisma.automacaoEnvio.create({ data: { tipo: TIPO_PAUSA_EMPRESA, refId: c.leadId, destinatario: "alizo", canal: "interno", detalhe: "Sales pausado ate a empresa responder", franchiseId: f.id } }).catch(() => {});
          await prisma.crmLead.update({ where: { id: c.leadId }, data: { alizoPausado: true, alizoLeadId } }).catch(() => {});
        }
        await prisma.crmNota.create({
          data: { leadId: c.leadId, tipo: "whatsapp", texto: `🤖 A Lia enviou o WhatsApp (passo ${c.passo}/${TOTAL_PASSOS_EMPRESA}): "${c.mensagem.slice(0, 280)}${c.mensagem.length > 280 ? "…" : ""}"${c.passo === TOTAL_PASSOS_EMPRESA ? " Última mensagem automática; sem resposta, a decisão passa para a unidade." : ""}` },
        }).catch(() => {});
        res.enviados++; feito = true;
        res.unidades.push({ unidade: f.name, enviadosHoje: meus.length + 1, enviado: { leadId: c.leadId, empresa: c.empresa, passo: c.passo, telefone: mascararTelefone(c.fone) } });
        break;
      } catch (e: any) {
        await prisma.automacaoEnvio.delete({ where: { id: reservaId } }).catch(() => {});
        if (pausamos && alizoLeadId) await client.retomarLead(alizoLeadId).catch(() => {});
        const status: number | undefined = e instanceof AlizoError ? e.status : e?.status;
        console.error(`[empresas-whatsapp] falha (${mascararTelefone(c.fone)}):`, status, String(e?.message || "").replace(/Bearer\s+\S+/gi, "[oculto]").slice(0, 200));
        if (!erroEhDoLead(status)) { res.unidades.push({ unidade: f.name, motivo: `falha_canal_${status ?? "rede"}`, enviadosHoje: meus.length }); res.ok = false; break; }
        await prisma.automacaoEnvio.create({ data: { tipo: TIPO_FALHA_EMPRESA, refId: c.leadId, destinatario: "alizo", canal: "whatsapp", franchiseId: f.id, detalhe: String(e?.message || "falha").slice(0, 250) } }).catch(() => {});
        await prisma.crmNota.create({ data: { leadId: c.leadId, tipo: "alerta", texto: `⚠️ WhatsApp automático não saiu: ${String(e?.message || "falha").slice(0, 200)}. A Lia tenta de novo em 3 dias; contate manualmente se preferir.` } }).catch(() => {});
      }
    }
    if (!feito && !res.unidades.some((u) => u.unidade === f.name)) res.unidades.push({ unidade: f.name, motivo: "candidatos_sem_envio", enviadosHoje: meus.length });
  }
  return res;
}
