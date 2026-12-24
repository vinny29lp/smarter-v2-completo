/**
 * Integração Smarter ⇄ Alizo: gatilho de envio de lead, processamento de eventos e importação
 * de leads do Google Maps. Toda chamada passa pelo cliente (lib/alizo/client.ts); sem chave → no-op.
 */
import { avisarResposta } from "@/lib/lia/avisoResposta";
import { prisma } from "@/lib/prisma";
import { sincronizarRecrutador } from "./recrutador";
import { ehOrigemSmarter } from "./origem";
import { TEXTO_CONTATO_HUMANO, MARCADOR_CONTATO_HUMANO } from "@/lib/crm/contatoHumano";
import { decidirProspeccao, estadoPausa, detalhePausa, TIPO_PAUSA, TIPO_RETOMADA } from "./limiteProspeccao";
import { normalizarRegioes, regiaoComoTexto, regiaoDoDia } from "@/lib/onboarding/regras";
import { provisionarFranquiasPendentes } from "./provisionar";
import { tratarEventoLeadFranquia } from "@/lib/franquia/whatsapp-eventos";
import { capturarSeForFranquia, tratarEventoSales, vigiarWhatsappMatriz } from "@/lib/franquia/whatsapp-entrada";
import { passarAoSalesAposResposta } from "@/lib/crm/whatsapp-empresas-eventos";
import { LIMITE_PROSPECCAO_DIA } from "./unidadesRegras";
import { criarAlizoClient, normalizarTelefone, mascararTelefone, AlizoError } from "./client";

const CHAVE_MATRIZ = "MATRIZ";
const chaveFranquia = (franchiseId: string | null | undefined) => franchiseId || CHAVE_MATRIZ;

export async function alizoUnitIdDe(franchiseId: string | null | undefined): Promise<string | null> {
  const m = await prisma.alizoUnidade.findUnique({ where: { franchiseKey: chaveFranquia(franchiseId) } });
  return m?.alizoUnitId ?? null;
}

/** franchiseId da Smarter (null = Franqueadora/Matriz) para uma unidade da Alizo; undefined = não mapeada. */
async function franquiaDeUnidade(unitId: string | null | undefined): Promise<string | null | undefined> {
  if (!unitId) return undefined;
  const m = await prisma.alizoUnidade.findFirst({ where: { alizoUnitId: unitId } });
  if (!m) return undefined;
  return m.franchiseKey === CHAVE_MATRIZ ? null : m.franchiseKey;
}

export function gatilhoLeadsAtivo(): boolean {
  return process.env.ALIZO_GATILHO_LEADS_ATIVO === "true";
}

/**
 * Envia um lead do CRM da Smarter ao Sales Rep da Alizo. Só com consentimento (optIn) e telefone válido.
 * `primeiroContato:false` cria o lead pausado (sem disparo). `duplicate:true` conta como sucesso.
 */
export async function enviarLeadParaAlizo(leadId: string, opts: { primeiroContato: boolean }) {
  const client = criarAlizoClient();
  if (!client) return { ok: false as const, motivo: "alizo_nao_configurado" };

  const lead = await prisma.crmLead.findUnique({ where: { id: leadId } });
  if (!lead) return { ok: false as const, motivo: "lead_nao_encontrado" };
  if (!lead.optIn) return { ok: false as const, motivo: "sem_consentimento" };
  const telefone = normalizarTelefone(lead.whatsapp || lead.telefone);
  if (!telefone) return { ok: false as const, motivo: "telefone_invalido" };
  const unitId = await alizoUnitIdDe(lead.franchiseId);
  if (!unitId) return { ok: false as const, motivo: "unidade_sem_mapeamento" };

  try {
    const r = await client.criarLead({
      unit_id: unitId, name: lead.contato || lead.empresa, phone: telefone,
      email: lead.email || undefined, source: "smarter_crm", external_id: lead.id,
      notes: `Empresa: ${lead.empresa}${lead.setor ? ` · Setor: ${lead.setor}` : ""}`,
      first_contact: opts.primeiroContato,
    });
    await prisma.crmLead.update({ where: { id: lead.id }, data: { alizoLeadId: r.lead.id } });
    await prisma.crmNota.create({
      data: { leadId: lead.id, tipo: "whatsapp", texto: `🤖 Lead enviado ao Sales Rep da Alizo${r.duplicate ? " (já existia)" : ""}${r.contacted ? " — 1º contato disparado" : ""}.` },
    }).catch(() => {});
    return { ok: true as const, duplicate: r.duplicate, contacted: !!r.contacted, alizoLeadId: r.lead.id };
  } catch (e: any) {
    console.error(`[alizo] falha ao enviar lead (${mascararTelefone(telefone)}):`, e?.status, e?.message);
    return { ok: false as const, motivo: e instanceof AlizoError ? e.message : "erro_inesperado" };
  }
}

/**
 * Processa um evento da Alizo (webhook, reconciliação ou reprocessamento). Idempotente pelo id do evento:
 * só é "duplicado" se já foi PROCESSADO com sucesso; evento que falhou fica salvo (payload) e pode ser reprocessado.
 */
export async function processarEventoAlizo(ev: { id: string; type: string; unit_id?: string | null; external_id?: string | null; data?: any }) {
  const existente = await prisma.alizoEvento.findUnique({ where: { id: ev.id }, select: { status: true } });
  if (existente?.status === "processado") return { processado: false, motivo: "duplicado" };
  if (!existente) {
    try {
      await prisma.alizoEvento.create({ data: { id: ev.id, tipo: ev.type, unitId: ev.unit_id ?? null, status: "falhou", payload: ev as any } });
    } catch (e: any) {
      if (e?.code === "P2002") return { processado: false, motivo: "duplicado" };
      throw e;
    }
  }
  try {
    const r = await tratarEventoAlizo(ev);
    await prisma.alizoEvento.update({ where: { id: ev.id }, data: { status: "processado", erro: null, tentativas: { increment: 1 } } });
    return { processado: true, ...r };
  } catch (e: any) {
    await prisma.alizoEvento.update({
      where: { id: ev.id },
      data: { status: "falhou", erro: String(e?.message || "erro").replace(/Bearer\s+\S+/gi, "[oculto]").slice(0, 300), tentativas: { increment: 1 } },
    }).catch(() => {});
    throw e;
  }
}

/** Reprocessa eventos que falharam localmente (ação administrativa). */
export async function reprocessarEventosFalhos(max = 50) {
  const falhos = await prisma.alizoEvento.findMany({ where: { status: "falhou", payload: { not: null as any } }, orderBy: { createdAt: "asc" }, take: max });
  const r = { tentados: 0, ok: 0, falharam: 0 };
  for (const f of falhos) {
    r.tentados++;
    try { await processarEventoAlizo(f.payload as any); r.ok++; } catch { r.falharam++; }
  }
  return r;
}

async function notificarUnidade(franchiseId: string | null | undefined, titulo: string, mensagem: string, link = "/dashboard/alizo") {
  await avisarResposta({ franchiseId, titulo, de: "Funcionários digitais", mensagem, link, contexto: "Alerta dos funcionários digitais" })
    .catch(e => console.error("[alizo] aviso falhou:", e?.message));
}

async function tratarEventoAlizo(ev: { id: string; type: string; unit_id?: string | null; external_id?: string | null; data?: any }): Promise<Record<string, unknown>> {
  const d = ev.data || {};
  console.log(`[alizo] evento ${ev.type} (campos: ${Object.keys(d).join(",") || "—"})`);

  // Isolamento: external_id localiza a franquia; unit_id precisa bater com o vínculo salvo.
  const ext: string | undefined = ev.external_id || d.external_id || undefined;
  let franquiaDoEvento: string | null | undefined;
  if (ext) {
    const m = await prisma.alizoUnidade.findUnique({ where: { franchiseKey: ext } });
    if (m) {
      if (ev.unit_id && m.alizoUnitId !== ev.unit_id) throw new Error("unit_id do evento diverge do vínculo da franquia");
      franquiaDoEvento = ext === CHAVE_MATRIZ ? null : ext;
    }
  }
  if (franquiaDoEvento === undefined) franquiaDoEvento = await franquiaDeUnidade(ev.unit_id);

  // ── Eventos de unidade ──
  if (ev.type === "unit.whatsapp.connected") return { acao: "whatsapp_conectado" };
  if (ev.type === "unit.whatsapp.disconnected" || ev.type === "unit.whatsapp.banned") {
    const banido = ev.type.endsWith("banned");
    await notificarUnidade(franquiaDoEvento, banido ? "🚫 WhatsApp bloqueado" : "📵 WhatsApp desconectado",
      banido ? "O número da unidade foi bloqueado pelo WhatsApp. Fale com a equipe Smarter." : "Reconecte o WhatsApp da unidade para os funcionários digitais voltarem a trabalhar.");
    return { acao: "whatsapp_alerta" };
  }
  if (ev.type === "usage.limit_reached") {
    await notificarUnidade(franquiaDoEvento, "⚠️ Limite de uso atingido", "O limite de uso dos funcionários digitais foi atingido. A operação retoma quando o limite for renovado.");
    return { acao: "limite_alertado" };
  }

  // ── Candidatos do Recrutador ──
  if (ev.type.startsWith("candidate.")) {
    const status = ev.type.replace("candidate.", "");
    const candId: string | undefined = d.candidate_id || d.candidate?.id;
    const jobId: string | undefined = d.job_id || d.job?.id;
    let app = candId ? await prisma.application.findFirst({ where: { alizoCandidateId: candId }, select: { id: true, vacancy: { select: { franchiseId: true, titulo: true } } } }) : null;
    if (!app && jobId) {
      const email = String(d.candidate?.email || d.email || "").toLowerCase();
      if (email) {
        app = await prisma.application.findFirst({
          where: { vacancy: { alizoJobId: jobId }, student: { email: { equals: email, mode: "insensitive" } } },
          select: { id: true, vacancy: { select: { franchiseId: true, titulo: true } } },
        });
      }
    }
    if (!app) return { acao: "candidato_nao_encontrado" };
    if (franquiaDoEvento && app.vacancy.franchiseId !== franquiaDoEvento) return { acao: "candidato_de_outra_unidade" };
    await prisma.application.update({ where: { id: app.id }, data: { alizoStatus: status, ...(candId ? { alizoCandidateId: candId } : {}) } });
    if (status === "interested") {
      await notificarUnidade(app.vacancy.franchiseId, "🎯 Candidato interessado", `Um candidato demonstrou interesse na vaga "${app.vacancy.titulo}". Veja em Vagas e marque o processo seletivo.`, "/dashboard/vagas");
    }
    return { acao: `candidato_${status}` };
  }

  // ── Leads ──
  const alizoLeadId: string | undefined = d.lead_id || d.lead?.id || d.id;
  if (!alizoLeadId) return { motivo: "sem_lead_id" };
  // Matriz: quem pergunta pela franquia vai para o CRM de Franquias (o Sales atende, a Lia registra).
  if (franquiaDoEvento === null && ev.type.startsWith("lead.")) {
    const s = await tratarEventoSales(ev.type, alizoLeadId, String(d.content ?? d.message?.content ?? d.text ?? "").slice(0, 500));
    if (s) return s;
  }
  const lead = await prisma.crmLead.findFirst({ where: { alizoLeadId } });
  if (!lead) {
    // Candidato a franqueado contatado pela Lia (WhatsApp automático): resposta pausa a cadência, opt-out bloqueia.
    const texto0: string = String(d.content ?? d.message?.content ?? d.text ?? "").slice(0, 500);
    const f = await tratarEventoLeadFranquia(ev.type, alizoLeadId, texto0);
    if (f) return f;
    return { motivo: "lead_nao_esta_no_crm" };
  }
  if (franquiaDoEvento !== undefined && lead.franchiseId !== franquiaDoEvento) return { motivo: "lead_de_outra_unidade" };

  const texto: string = String(d.content ?? d.message?.content ?? d.text ?? "").slice(0, 500);
  if (ev.type === "lead.message.received") {
    // Avisa a unidade dona do lead (e a franqueadora), no máx. 1 aviso a cada 30 min por lead.
    const recente = await prisma.crmNota.findFirst({
      where: { leadId: lead.id, texto: { startsWith: "💬 Lead respondeu" }, createdAt: { gte: new Date(Date.now() - 30 * 60_000) } }, select: { id: true },
    });
    await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "whatsapp", texto: `💬 Lead respondeu: ${texto || "(mensagem recebida)"}` } });
    if (!recente) {
      await avisarResposta({
        franchiseId: lead.franchiseId, titulo: "💬 Lead respondeu no WhatsApp", de: lead.empresa || lead.contato || "Lead",
        mensagem: texto || "(mensagem recebida)", link: "/dashboard/crm", contexto: "Resposta ao Sales Rep (WhatsApp)",
      }).catch(e => console.error("[alizo] aviso de resposta falhou:", e?.message));
    }
    // Empresa contatada pela Lia respondeu: o Sales assume (usa o ultimoContato de ANTES desta resposta).
    await passarAoSalesAposResposta({ id: lead.id, alizoLeadId: lead.alizoLeadId, ultimoContato: lead.ultimoContato }).catch(e => console.error("[alizo] passagem ao Sales falhou:", e?.message));
    await prisma.crmLead.update({ where: { id: lead.id }, data: { ultimoContato: new Date() } });
  } else if (ev.type === "lead.message.sent") {
    await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "whatsapp", texto: `🤖 Mensagem enviada pelo Sales Rep: ${texto || "(sem texto)"}` } });
  } else if (ev.type === "lead.deal_won") {
    await prisma.crmLead.update({
      where: { id: lead.id },
      data: { etapa: "fechado", situacao: "vendido", convertido: true, ultimoContato: new Date(), etapaChangedAt: new Date() },
    });
    await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "etapa", texto: "🏆 Negócio ganho (marcado pelo Sales Rep da Alizo)." } });
  } else if (ev.type === "lead.opted_out") {
    // Pediu para parar: nunca mais enviar e pausar o agente.
    await prisma.crmLead.update({ where: { id: lead.id }, data: { optIn: false, alizoPausado: true } });
    await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "alerta", texto: "🚫 O contato pediu para não receber mais mensagens (opt-out). Automação pausada." } });
  } else if (ev.type === "lead.invalid_number") {
    await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "alerta", texto: "⚠️ A Alizo informou que o número deste lead é inválido." } });
  } else if (ev.type === "lead.status_changed") {
    await prisma.crmNota.create({ data: { leadId: lead.id, tipo: "etapa", texto: `🤖 Situação na Alizo: ${String(d.status ?? d.new_status ?? "alterada").slice(0, 60)}` } });
  } else if (ev.type === "lead.replied") {
    await passarAoSalesAposResposta({ id: lead.id, alizoLeadId: lead.alizoLeadId, ultimoContato: lead.ultimoContato }).catch(e => console.error("[alizo] passagem ao Sales falhou:", e?.message));
    await prisma.crmLead.update({ where: { id: lead.id }, data: { ultimoContato: new Date() } });
  }
  return {};
}

/**
 * Rotina periódica: (1) importa leads novos/atualizados do Google Maps para o CRM da unidade;
 * (2) reconcilia eventos perdidos via GET /events (deduplicado).
 */
export async function sincronizarAlizo(opts: { horas?: number } = {}) {
  const client = criarAlizoClient();
  if (!client) return { ok: false, motivo: "alizo_nao_configurado" };
  const desde = new Date(Date.now() - (opts.horas ?? 2) * 3_600_000).toISOString();
  const resumo = { importados: 0, ignorados: 0, eventos: 0, erros: 0, enviados: 0, franquia: 0 };

  const todas = await prisma.alizoUnidade.findMany();
  // Franquias bloqueadas/inativas têm a unidade desativada na Alizo (responde 404): não consulta leads delas.
  const bloqueadas = new Set((await prisma.franchise.findMany({
    where: { id: { in: todas.map(m => m.franchiseKey) }, OR: [{ acessoBloqueado: true }, { status: { not: "ATIVO" } }] }, select: { id: true },
  })).map(f => f.id));
  const unidades = todas.filter(u => !bloqueadas.has(u.franchiseKey));
  for (const u of unidades) {
    try {
      const franchiseId = u.franchiseKey === CHAVE_MATRIZ ? null : u.franchiseKey;
      let before: string | undefined;
      for (let pagina = 0; pagina < 5; pagina++) {
        const r = await client.listarLeads({ unit_id: u.alizoUnitId, updated_since: desde, before, limit: 100 });
        for (const l of r.leads) {
          // Leads criados pela própria Smarter voltam com source smarter_* — já estão no CRM.
          if (ehOrigemSmarter(l.source)) { resumo.ignorados++; continue; }
          const maps = l.source === "google_maps";
          const existe = await prisma.crmLead.findFirst({ where: { alizoLeadId: l.id }, select: { id: true, origem: true, etapa: true, situacao: true } });
          // Matriz: conversa sobre comprar a franquia vai para o CRM de Franquias, mesmo que tenha começado só com um "oi".
          if (franchiseId === null && !maps && (!existe || (existe.origem === "whatsapp" && existe.etapa === "novo_lead" && existe.situacao === "ativo"))) {
            if (await capturarSeForFranquia(client, l)) { resumo.franquia++; continue; }
          }
          if (existe) { resumo.ignorados++; continue; }
          const fone = normalizarTelefone(l.phone);
          // Mesmo contato já cadastrado na unidade (ex.: digitado pela equipe)? Só vincula, não duplica.
          if (!maps && fone) {
            const ult = fone.slice(-9);
            const mesmo = await prisma.crmLead.findFirst({
              where: { franchiseId, situacao: "ativo", alizoLeadId: null, OR: [{ whatsapp: { contains: ult } }, { telefone: { contains: ult } }] },
              select: { id: true },
            });
            if (mesmo) {
              await prisma.crmLead.update({ where: { id: mesmo.id }, data: { alizoLeadId: l.id } });
              resumo.ignorados++; continue;
            }
          }
          await prisma.crmLead.create({
            data: {
              empresa: l.company_name || l.name || `Contato WhatsApp (${(fone || l.phone || "").slice(-4)})`,
              contato: l.company_name ? l.name : null,
              telefone: l.phone, whatsapp: l.phone, email: l.email, franchiseId,
              origem: maps ? "google_maps" : "whatsapp", etapa: "novo_lead", etapaChangedAt: new Date(), alizoLeadId: l.id,
              anotacao: maps ? (l.notes || null) : `Contato recebido por WhatsApp (${l.source}). ${l.notes || ""}`.trim(),
              // Quem escreve para a unidade pede o contato: conversa iniciada pelo próprio lead.
              ...(maps ? {} : { optIn: true, optInAt: new Date() }),
              // Empresa trazida pelo Sales numa franquia: o franqueado precisa fazer o contato humano (Central de Ações).
              ...(maps && franchiseId ? { proximaAcao: TEXTO_CONTATO_HUMANO, retornoAt: new Date() } : {}),
            },
          });
          resumo.importados++;
        }
        if (!r.next_before || r.leads.length === 0) break;
        before = r.next_before;
      }
    } catch (e: any) {
      resumo.erros++;
      console.error("[alizo-sync] unidade falhou:", e?.status, e?.message);
    }
  }

  // Leads do CRM com aceite que ainda não foram ao Sales Rep (formulário, tráfego pago, cadastro): recupera falhas.
  if (gatilhoLeadsAtivo()) {
    try {
      const mapa = await prisma.alizoUnidade.findMany({ select: { franchiseKey: true } });
      const donos = mapa.map(m => (m.franchiseKey === CHAVE_MATRIZ ? null : m.franchiseKey));
      const pendentes = await prisma.crmLead.findMany({
        where: {
          optIn: true, alizoLeadId: null, situacao: "ativo", convertido: false,
          origem: { not: "google_maps" }, createdAt: { gte: new Date(Date.now() - 3 * 86_400_000) },
          franchiseId: { in: donos as any }, OR: [{ whatsapp: { not: null } }, { telefone: { not: null } }],
        },
        select: { id: true, whatsapp: true, telefone: true }, orderBy: { createdAt: "asc" }, take: 20,
      });
      for (const l of pendentes) {
        if (!normalizarTelefone(l.whatsapp || l.telefone)) continue;
        const r = await enviarLeadParaAlizo(l.id, { primeiroContato: true });
        if (r.ok) resumo.enviados++;
      }
    } catch (e: any) {
      resumo.erros++;
      console.error("[alizo-sync] envio de leads falhou:", e?.message);
    }
  }

  try {
    const ev = await client.eventos({ since: desde, limit: 100 });
    for (const e of ev.events) {
      const r = await processarEventoAlizo({ id: e.id, type: e.type, unit_id: e.unit_id, external_id: (e as any).external_id, data: e.data });
      if (r.processado) resumo.eventos++;
    }
  } catch (e: any) {
    resumo.erros++;
    console.error("[alizo-sync] eventos falhou:", e?.status, e?.message);
  }
  const matriz = todas.find(u => u.franchiseKey === CHAVE_MATRIZ);
  const whatsappMatriz = matriz ? await vigiarWhatsappMatriz(client, matriz.alizoUnitId).catch((e: any) => { console.error("[franquia-sales] status:", e?.message); return "erro"; }) : null;
  const provisao = await provisionarFranquiasPendentes().catch((e: any) => { console.error("[alizo-provisionar]", e?.message); return { erro: true }; });
  const prospeccao = await prospeccaoRegional().catch((e: any) => { console.error("[alizo-prospeccao]", e?.message); return { erro: true }; });
  const recrutador = await sincronizarRecrutador().catch((e: any) => { console.error("[alizo-recrutador]", e?.message); return { erro: true }; });
  return { ok: true, ...resumo, whatsappMatriz, provisao, prospeccao, recrutador };
}

/**
 * Sales (Victor) prospecta SOMENTE na região de atuação da franquia: 1 região por dia (rotação), uma vez por dia por unidade.
 * Só roda para unidades mapeadas na Alizo cujo assistente de primeiro acesso foi concluído (ou franquias antigas que já têm região).
 * Falha da Alizo é registrada e tentada de novo no dia seguinte — nunca bloqueia o sync.
 */
export async function prospeccaoRegional(opts: { max?: number; agora?: Date; somenteFranquia?: string } = {}) {
  const client = criarAlizoClient();
  if (!client) return { ok: false, motivo: "alizo_nao_configurado" };
  const agora = opts.agora ?? new Date();
  const resumo = { unidades: 0, capturados: 0, erros: 0, pausadas: 0, aguardandoSales: 0 };
  const mapa = await prisma.alizoUnidade.findMany({ where: { franchiseKey: { not: CHAVE_MATRIZ } } });
  if (mapa.length === 0) return { ok: true, ...resumo };
  const franquias: any[] = await prisma.franchise.findMany({
    where: { id: { in: mapa.map(m => m.franchiseKey).filter(k => !opts.somenteFranquia || k === opts.somenteFranquia) }, status: "ATIVO", acessoBloqueado: false },
  });
  const inicioDia = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate()));
  const feitosHoje = new Set((await prisma.automacaoEnvio.findMany({
    where: { tipo: "ALIZO_PROSPECCAO", createdAt: { gte: inicioDia } }, select: { refId: true },
  })).map(x => x.refId));

  for (const f of franquias) {
    if (resumo.unidades >= (opts.max ?? 5)) break;
    if (feitosHoje.has(f.id)) continue;
    const liberada = f.onboardingConcluidoEm || !f.onboardingObrigatorio;
    const regioes = normalizarRegioes(f.regioesAtuacao);
    const regiao = regiaoDoDia(regioes, agora);
    if (!liberada || !regiao) continue;
    // Trava de custo: com 60 empresas do Sales esperando contato, não busca mais até a unidade tratar 40.
    const pendentes = await prisma.crmLead.count({
      where: { franchiseId: f.id, origem: "google_maps", situacao: "ativo", convertido: false, reuniaoAt: null, proximaAcao: { startsWith: MARCADOR_CONTATO_HUMANO } },
    });
    const ultimaTrava = await prisma.automacaoEnvio.findFirst({
      where: { refId: f.id, tipo: { in: [TIPO_PAUSA, TIPO_RETOMADA] } }, orderBy: { createdAt: "desc" }, select: { tipo: true, detalhe: true },
    });
    const decisao = decidirProspeccao(pendentes, estadoPausa(ultimaTrava));
    if (decisao.acao === "pausar" || decisao.acao === "bloqueada") {
      if (decisao.acao === "pausar") {
        await prisma.automacaoEnvio.create({
          data: { tipo: TIPO_PAUSA, refId: f.id, destinatario: "alizo", canal: "interno", detalhe: detalhePausa(pendentes), franchiseId: f.id },
        }).catch(() => {});
      }
      resumo.pausadas++;
      continue;
    }
    if (decisao.acao === "retomar") {
      await prisma.automacaoEnvio.create({
        data: { tipo: TIPO_RETOMADA, refId: f.id, destinatario: "alizo", canal: "interno", detalhe: `pendentes=${pendentes}`, franchiseId: f.id },
      }).catch(() => {});
    }
    const unitId = mapa.find(m => m.franchiseKey === f.id)!.alizoUnitId;
    resumo.unidades++;
    let detalhe = "";
    try {
      await client.salvarPerfilProspeccao({ unit_id: unitId, mode: "general", region: regiaoComoTexto(regiao, f.uf), general_sector: null });
      const r = await client.rodarProspeccao(unitId);
      resumo.capturados += r.captured || 0;
      // Limite de 15 novas empresas/dia/unidade: a Alizo aplica; se vier mais, fica registrado para auditoria.
      if ((r.captured || 0) > LIMITE_PROSPECCAO_DIA) console.warn(`[alizo-prospeccao] unidade devolveu ${r.captured} (> ${LIMITE_PROSPECCAO_DIA}/dia)`);
      detalhe = `Prospecção em ${regiaoComoTexto(regiao, f.uf)}: ${r.captured ?? 0} capturadas`;
    } catch (e: any) {
      if (e?.status === 409) {
        // Sales Rep ainda não contratado/ativo na Alizo: NÃO gasta a tentativa do dia (tenta de novo no próximo ciclo)
        // e não ocupa vaga no limite por rodada. Registra no máx. 1 aviso por dia para auditoria.
        resumo.unidades--; resumo.aguardandoSales++;
        console.warn("[alizo-prospeccao] aguardando ativação do Sales na Alizo:", f.name, String(e?.message || "").slice(0, 100));
        const jaAvisou = await prisma.automacaoEnvio.findFirst({ where: { tipo: "ALIZO_PROSPECCAO_AGUARDA", refId: f.id, createdAt: { gte: inicioDia } }, select: { id: true } });
        if (!jaAvisou) await prisma.automacaoEnvio.create({
          data: { tipo: "ALIZO_PROSPECCAO_AGUARDA", refId: f.id, destinatario: "alizo", canal: "interno", detalhe: `Aguardando ativação do Sales na Alizo (409): ${String(e?.message || "").slice(0, 120)}`, franchiseId: f.id },
        }).catch(() => {});
        continue;
      }
      resumo.erros++;
      detalhe = `ERRO na prospecção (${e?.status ?? "rede"}): ${String(e?.message || "").slice(0, 120)}`;
      console.error("[alizo-prospeccao] unidade falhou:", e?.status, e?.message);
    }
    await prisma.automacaoEnvio.create({
      data: { tipo: "ALIZO_PROSPECCAO", refId: f.id, destinatario: "alizo", canal: "interno", detalhe: detalhe.slice(0, 300), franchiseId: f.id },
    }).catch(() => {});
  }
  return { ok: true, ...resumo };
}
