/**
 * Lia lê e responde e-mails. Entra pelo webhook da Resend (resposta a um e-mail automático da Lia, identificado
 * pelo endereço rastreável lia+<envioId>@...). Sempre avisa a unidade; só responde sozinha com a flag
 * LIA_RESPOSTA_EMAIL_ATIVA=true e dentro das travas (sem auto-resposta, sem assunto sensível, máx. 3/semana).
 */
import { prisma } from "@/lib/prisma";
import { sendMail, getApiKey } from "@/lib/email";
import { callAIChat } from "@/lib/aiService";
import { formatarBaseLegalParaPrompt } from "@/lib/lia/leiEstagio";
import { formatarConhecimentoSistemaParaPrompt } from "@/lib/lia/sistemaSmarter";
import { avisarResposta, unidadeValida } from "@/lib/lia/avisoResposta";
import { tokenOptOut } from "@/lib/automacao/token";
import { normalizarEmail } from "@/lib/automacao/regras";
import {
  templateLiaEmail, linksPorTipo, linkDoTopico, enderecoResposta, extrairEnvioId, esc, remetenteLia, htmlParaTexto, type Topico, type LinkUtil,
} from "@/lib/automacao/emailBrand";
import { identificarContato, abrirCaixa, type Contato } from "@/lib/lia/caixa";
import { promptIES, lerDecisaoIES, dizJaTerConvenio, convenioConfirmado, STATUS_CONVENIO_EM_CONTATO } from "@/lib/lia/iesEmail";
import { enviarDocConvenio } from "@/lib/lia/convenioStorage";
import {
  limparTextoResposta, detectarOptOut, deveEscalar, ehAutoResposta, podeResponderAutomaticamente,
  assuntoResposta, emailDe, lerDecisaoIA,
} from "@/lib/lia/emailInbound";

const _raw = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
const APP_URL = _raw && !_raw.includes("localhost") && !_raw.includes("127.0.0") ? _raw.replace(/\/$/, "") : "https://sistema.smarterestagios.com.br";

export const respostaAutomaticaAtiva = () => process.env.LIA_RESPOSTA_EMAIL_ATIVA === "true";

const TOPICOS_VALIDOS: Topico[] = ["portal", "solicitar_vaga", "avaliacoes", "estagiarios", "documentos", "financeiro", "vagas", "curriculo", "candidaturas", "cadastro_estudante", "cadastro_empresa", "site"];
const LINK_PAINEL: Record<string, string> = {
  ASSINATURA: "/dashboard/contratos", RENOVACAO: "/dashboard/contratos", AVALIACAO: "/dashboard/contratos",
  CRM_FOLLOWUP: "/dashboard/crm", REATIVACAO: "/dashboard/empresas", PORTAL_ATIVACAO: "/dashboard/empresas",
  CONVENIO_IES: "/dashboard/ies", RELATORIO_IES: "/dashboard/contratos",
  AVALIACAO_SEMESTRAL: "/dashboard/contratos", FIM_ESTAGIO_EMPRESA: "/dashboard/contratos", FIM_ESTAGIO_ESTUDANTE: "/dashboard/contratos",
  PESQUISA_EMPRESA: "/dashboard/contratos", PESQUISA_ESTUDANTE: "/dashboard/contratos", VAGA_PARADA: "/dashboard/vagas", RETORNO_EMPRESA: "/dashboard/processos", PROSPECCAO: "/dashboard/crm",
  CONVITE_VAGA: "/dashboard/processos", ENTREVISTA_LEMBRETE: "/dashboard/processos",
};

/** Respostas a estes e-mails exigem decisão humana da unidade: a Lia só confirma o recebimento. */
const TIPOS_SO_UNIDADE = new Set(["AVALIACAO_SEMESTRAL", "FIM_ESTAGIO_EMPRESA", "FIM_ESTAGIO_ESTUDANTE", "PESQUISA_EMPRESA", "PESQUISA_ESTUDANTE", "VAGA_PARADA", "RETORNO_EMPRESA", "PROSPECCAO"]);

export interface EventoRecebido { emailId: string; messageId?: string | null; from: string; to: string[]; subject?: string | null }

interface AnexoRecebido { id?: string; filename: string; content_type?: string; download_url?: string }
async function buscarConteudo(emailId: string): Promise<{ texto: string; headers: Record<string, string>; anexos: AnexoRecebido[] } | null> {
  // Ler e-mails recebidos exige chave com acesso total (a chave de envio costuma ser restrita a "enviar").
  const key = process.env.RESEND_RECEIVING_API_KEY || (await getApiKey());
  if (!key) return null;
  try {
    const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, {
      cache: "no-store", headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) { console.error("[lia-email] buscar conteúdo falhou:", r.status); return null; }
    const j: any = await r.json();
    const texto = j.text || String(j.html || "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
    const anexos: AnexoRecebido[] = Array.isArray(j.attachments) ? j.attachments.filter((a: any) => a?.filename).map((a: any) => ({ id: a.id, filename: String(a.filename), content_type: a.content_type, download_url: a.download_url })) : [];
    return { texto: String(texto || ""), headers: j.headers && typeof j.headers === "object" ? j.headers : {}, anexos };
  } catch (e: any) { console.error("[lia-email] buscar conteúdo erro:", e?.message); return null; }
}

async function enviarResposta(p: { para: string; assunto: string; titulo: string; corpoHtml: string; links: LinkUtil[]; envioId: string; messageId?: string | null; tipoOriginal: string; franchiseId: string | null; detalhe: string }) {
  const optoutUrl = `${APP_URL}/optout?e=${encodeURIComponent(p.para)}&t=${tokenOptOut(p.para)}`;
  const html = templateLiaEmail({ titulo: p.titulo, corpo: p.corpoHtml, app: APP_URL, optoutUrl, links: p.links });
  const replyTo = enderecoResposta(process.env.LIA_EMAIL_RESPOSTAS, p.envioId);
  const headers = p.messageId ? { "In-Reply-To": p.messageId, References: p.messageId } : undefined;
  const ok = await sendMail(p.para, p.assunto, html, undefined, remetenteLia(), { text: htmlParaTexto(html), ...(replyTo ? { replyTo } : {}), ...(headers ? { headers } : {}) });
  if (ok) {
    await prisma.automacaoEnvio.create({
      data: { tipo: "EMAIL_LIA_RESPOSTA", refId: p.envioId, destinatario: p.para, detalhe: p.detalhe.slice(0, 300), franchiseId: p.franchiseId },
    }).catch(() => {});
  }
  return ok;
}

const paragrafos = (t: string) => t.split(/\n{2,}/).map(x => `<p>${esc(x.trim()).replace(/\n/g, "<br/>")}</p>`).join("");

function promptEmail(contexto: "EMPRESA" | "ESTUDANTE", tipoOriginal: string) {
  return `Você é a Lia, assistente digital da Smarter Estágios, respondendo POR E-MAIL a ${contexto === "EMPRESA" ? "uma empresa" : "um estudante"} que respondeu a um aviso automático seu (tipo: ${tipoOriginal}).

REGRAS
- Português do Brasil, tom humano e cordial, direto ao ponto, no máximo 130 palavras, sem enrolação e sem repetir a pergunta. Não use markdown.
- Responda SOMENTE o que está coberto pelo conhecimento abaixo. Se não souber, se faltar dado, se pedir valores/preços/prazos específicos, negociar, ou se for algo pessoal/contratual/jurídico complexo: use acao "encaminhar" (a equipe da unidade assume).
- Nunca invente links, valores, datas, nem prometa nada em nome da unidade. Nunca peça senha, documentos pessoais ou dados bancários.
- Os links úteis são anexados automaticamente: escolha em "topicos" os que ajudam (valores possíveis: ${TOPICOS_VALIDOS.join(", ")}). Não escreva URLs no texto.
- Devolva APENAS um JSON: {"acao":"responder"|"encaminhar","resumo":"1 frase com o que a pessoa quer","resposta":"texto para o e-mail (parágrafos separados por linha em branco). Mesmo ao encaminhar, preencha com um RASCUNHO de resposta para o humano revisar","topicos":["..."]}

${formatarBaseLegalParaPrompt()}

${formatarConhecimentoSistemaParaPrompt()}`;
}

/** Baixa o primeiro PDF/documento anexado ao e-mail recebido (best-effort). */
async function baixarPrimeiroAnexo(emailId: string, anexos: AnexoRecebido[]): Promise<{ nome: string; tipo: string; buffer: Buffer } | null> {
  const key = process.env.RESEND_RECEIVING_API_KEY || (await getApiKey());
  if (!key || !anexos.length) return null;
  const aceito = anexos.find(a => /pdf|word|officedocument|image\//i.test(a.content_type || a.filename) || /\.(pdf|docx?|png|jpe?g)$/i.test(a.filename)) || anexos[0];
  try {
    let url = aceito.download_url;
    if (!url && aceito.id) {
      const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(aceito.id)}`, { cache: "no-store", headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) });
      if (r.ok) url = ((await r.json()) as any).download_url;
    }
    if (!url) return null;
    const f = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!f.ok) return null;
    const buffer = Buffer.from(await f.arrayBuffer());
    if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) return null;
    return { nome: aceito.filename, tipo: aceito.content_type || "application/octet-stream", buffer };
  } catch (e: any) { console.error("[lia-email] anexo:", e?.message); return null; }
}

const EH_SISTEMA = /^(lia|contato|noreply|no-reply)(\+[^@]*)?@smarterestagios\.com\.br$/i;

export interface OpcoesProcessar { conteudo?: { texto: string; headers?: Record<string, string>; anexos?: AnexoRecebido[] } }

export async function processarRespostaEmail(ev: EventoRecebido, opts: OpcoesProcessar = {}): Promise<{ ok: boolean; motivo: string }> {
  const remetente = emailDe(ev.from);
  if (!remetente || EH_SISTEMA.test(remetente)) return { ok: true, motivo: "remetente_sistema" };

  const envioId = extrairEnvioId(ev.to);
  const original = envioId ? await prisma.automacaoEnvio.findUnique({ where: { id: envioId } }) : null;
  if (original && original.tipo.startsWith("EMAIL_")) return { ok: true, motivo: "envio_desconhecido" };
  const tipoOriginal = original?.tipo || "CONTATO_DIRETO";

  const chave = ev.messageId || ev.emailId;
  const jaFeito = await prisma.automacaoEnvio.findFirst({ where: { tipo: "EMAIL_RESPOSTA", refId: chave }, select: { id: true } });
  if (jaFeito) return { ok: true, motivo: "duplicado" };

  const conteudo = opts.conteudo ? { texto: opts.conteudo.texto, headers: opts.conteudo.headers || {}, anexos: opts.conteudo.anexos || [] } : await buscarConteudo(ev.emailId);
  const texto = limparTextoResposta(conteudo?.texto);
  const contato: Contato = await identificarContato(remetente);
  let franchiseId = unidadeValida(original?.franchiseId);
  if (original?.tipo === "CRM_FOLLOWUP") {
    const lead = await prisma.crmLead.findUnique({ where: { id: original.refId }, select: { franchiseId: true } }).catch(() => null);
    if (lead) franchiseId = unidadeValida(lead.franchiseId);
  }
  if (!franchiseId) franchiseId = unidadeValida(contato.franchiseId);
  const instituicaoId = contato.instituicaoId || (original && ["CONVENIO_IES", "RELATORIO_IES"].includes(original.tipo) && original.refId ? original.refId : null);

  // Registra primeiro (deduplicação + contagem semanal) — mesmo se algo falhar depois, não repete.
  await prisma.automacaoEnvio.create({
    data: { tipo: "EMAIL_RESPOSTA", refId: chave, destinatario: remetente, canal: "email", detalhe: (texto || "(sem texto)").slice(0, 300), franchiseId },
  });

  if (ehAutoResposta({ de: remetente, assunto: ev.subject, headers: conteudo?.headers })) return { ok: true, motivo: "auto_resposta" };
  if (!texto) return { ok: true, motivo: "sem_texto" };

  // 1) Quem precisa saber fica sabendo (sino + e-mail) e o CRM guarda a resposta
  const painel = original ? (LINK_PAINEL[original.tipo] || "/dashboard") : (instituicaoId ? "/dashboard/ies" : "/dashboard/lia-caixa");
  await avisarResposta({ franchiseId, titulo: "📩 Resposta a um e-mail da Lia", de: remetente, mensagem: texto, link: painel, contexto: original ? "Resposta a um e-mail automático da Lia" : "E-mail recebido pela Lia" });
  if (original?.tipo === "CRM_FOLLOWUP") {
    await prisma.crmNota.create({ data: { leadId: original.refId, tipo: "email", texto: `📩 Respondeu por e-mail: ${texto.slice(0, 600)}` } }).catch(() => {});
  }

  // 2) Descadastro: atende na hora (LGPD), mesmo com a resposta automática desligada
  if (detectarOptOut(texto)) {
    const email = normalizarEmail(remetente);
    await prisma.contatoOptOut.upsert({ where: { email }, create: { email, motivo: "pediu por e-mail" }, update: {} });
    if (respostaAutomaticaAtiva()) {
      await enviarResposta({ para: remetente, assunto: assuntoResposta(ev.subject), titulo: "Pronto, atendido", corpoHtml: "<p>Tudo certo: você não receberá mais avisos automáticos da Lia. Se mudar de ideia ou precisar de algo, é só falar com a nossa equipe.</p>", links: [], envioId: await idRastreio(original?.id, remetente, chave), messageId: ev.messageId, tipoOriginal, franchiseId, detalhe: "Confirmação de descadastro" });
    }
    return { ok: true, motivo: "descadastrado" };
  }

  const rastreio = await idRastreio(original?.id, remetente, chave);
  const semana = new Date(Date.now() - 7 * 86_400_000);
  const respostasRecentes = await prisma.automacaoEnvio.count({ where: { tipo: "EMAIL_LIA_RESPOSTA", destinatario: remetente, createdAt: { gte: semana } } });
  const podeResponder = respostaAutomaticaAtiva() && podeResponderAutomaticamente(respostasRecentes);
  const assunto = assuntoResposta(ev.subject);

  const confirmar = (porQuem: string) => podeResponder
    ? enviarResposta({
        para: remetente, assunto, titulo: "Recebemos sua mensagem",
        corpoHtml: `<p>Obrigada pelo retorno! Já passei a sua mensagem para ${porQuem}, que responde em breve.</p>`,
        links: [], envioId: rastreio, messageId: ev.messageId, tipoOriginal, franchiseId, detalhe: "Encaminhado a um humano",
      })
    : Promise.resolve(false);

  // 3) IES: a Lia entende a intenção, atualiza o cadastro e chama o admin quando precisa
  if (contato.tipo === "IES" || (original && ["CONVENIO_IES", "RELATORIO_IES"].includes(original.tipo))) {
    return tratarIES({ ev, texto, remetente, contato, instituicaoId, franchiseId, rastreio, tipoOriginal, podeResponder, assunto, anexos: conteudo?.anexos || [], confirmar });
  }

  const desconhecido = contato.tipo === "OUTRO" && !original;
  const semUnidade = !franchiseId;
  const quem = semUnidade ? "equipe da Smarter" : "equipe da sua unidade";

  // 4) Resposta automática desligada ou remetente desconhecido: tudo vai para a caixa do admin
  if (!respostaAutomaticaAtiva() || desconhecido) {
    await abrirCaixa({ status: "AGUARDA_HUMANO", contato, remetente, assunto: ev.subject, texto, messageId: ev.messageId, envioId: rastreio, franchiseId, motivo: desconhecido ? "Remetente não cadastrado no sistema" : "Resposta automática desligada" });
    return { ok: true, motivo: desconhecido ? "caixa_desconhecido" : "caixa_automatica_desligada" };
  }

  // 5) Travas: assunto sensível, e-mail que só humano resolve, remetente diferente do destinatário original, limite semanal
  const mesmoRemetente = !original || normalizarEmail(original.destinatario) === normalizarEmail(remetente);
  const regra = deveEscalar(texto) ? "Assunto sensível (financeiro/jurídico/reclamação)"
    : TIPOS_SO_UNIDADE.has(tipoOriginal) ? "Resposta a um aviso que exige decisão humana"
    : !mesmoRemetente ? "Respondido por outra pessoa que não o destinatário original"
    : !podeResponderAutomaticamente(respostasRecentes) ? "Limite semanal de respostas automáticas atingido" : null;

  const decisao = await decidirIA({ contato, tipoOriginal, ev, texto, franchiseId });

  if (regra || !decisao || decisao.acao === "encaminhar" || !decisao.resposta.trim()) {
    await abrirCaixa({
      status: "AGUARDA_HUMANO", contato, remetente, assunto: ev.subject, texto, messageId: ev.messageId, envioId: rastreio, franchiseId,
      motivo: regra || (decisao ? "Pergunta fora do que a Lia pode responder sozinha" : "A Lia não conseguiu interpretar a mensagem"),
      resumoIA: decisao?.resumo || null, rascunhoIA: decisao?.resposta || null,
    });
    if (mesmoRemetente) await confirmar(quem);
    return { ok: true, motivo: regra ? "encaminhado_regra" : "encaminhado_ia" };
  }

  const extras = decisao.topicos.filter((t): t is Topico => (TOPICOS_VALIDOS as string[]).includes(t));
  const vistos = new Set<string>();
  const unicos = extras.map(t => linkDoTopico(t, APP_URL)).filter(l => (vistos.has(l.href) ? false : (vistos.add(l.href), true)));
  const ok = await enviarResposta({
    para: remetente, assunto, titulo: "Sobre a sua mensagem", corpoHtml: paragrafos(decisao.resposta),
    links: unicos.length ? unicos : linksPorTipo(tipoOriginal, APP_URL), envioId: rastreio, messageId: ev.messageId, tipoOriginal, franchiseId, detalhe: `IA respondeu: ${decisao.resposta.slice(0, 120)}`,
  });
  await abrirCaixa({
    status: "RESOLVIDA_LIA", contato, remetente, assunto: ev.subject, texto, messageId: ev.messageId, envioId: rastreio, franchiseId,
    resumoIA: decisao.resumo, rascunhoIA: decisao.resposta, acaoLia: ok ? "A Lia respondeu sozinha" : "A Lia tentou responder, mas o envio falhou",
  });
  return { ok: true, motivo: "respondido" };
}

/** Garante um identificador rastreável para o Reply-To: a próxima resposta da pessoa volta para a Lia. */
async function idRastreio(envioOriginal: string | undefined, remetente: string, chave: string): Promise<string> {
  if (envioOriginal) return envioOriginal;
  const r = await prisma.automacaoEnvio.create({ data: { tipo: "LIA_CONTATO", refId: chave, destinatario: remetente, canal: "email", detalhe: "Conversa iniciada pelo contato" } });
  return r.id;
}

async function decidirIA(p: { contato: Contato; tipoOriginal: string; ev: EventoRecebido; texto: string; franchiseId: string | null }) {
  try {
    const r = await callAIChat({
      franchiseId: p.franchiseId || "FRANQUEADORA", tipoUso: "lia_email",
      systemPrompt: promptEmail(p.contato.tipo === "ESTUDANTE" || ["CONVITE_VAGA", "ENTREVISTA_LEMBRETE"].includes(p.tipoOriginal) ? "ESTUDANTE" : "EMPRESA", p.tipoOriginal),
      messages: [{ role: "user", content: `Assunto original: ${p.ev.subject || "(sem assunto)"}\n\nMensagem recebida:\n${p.texto}` }],
      maxTokens: 600, temperature: 0.4,
    });
    return lerDecisaoIA(r.content);
  } catch (e: any) { console.error("[lia-email] IA falhou:", e?.message); return null; }
}

async function tratarIES(p: {
  ev: EventoRecebido; texto: string; remetente: string; contato: Contato; instituicaoId: string | null; franchiseId: string | null;
  rastreio: string; tipoOriginal: string; podeResponder: boolean; assunto: string; anexos: AnexoRecebido[]; confirmar: (quem: string) => Promise<unknown>;
}): Promise<{ ok: boolean; motivo: string }> {
  const ies = p.instituicaoId ? await prisma.institution.findUnique({ where: { id: p.instituicaoId }, select: { id: true, name: true, convenioStatus: true, token: true, franchiseId: true } }) : null;
  const contato: Contato = p.contato.tipo === "IES" ? p.contato : { tipo: "IES", id: ies?.id || null, nome: ies?.name || null, franchiseId: ies?.franchiseId || null, instituicaoId: ies?.id || null };
  const base = { contato, remetente: p.remetente, assunto: p.ev.subject, texto: p.texto, messageId: p.ev.messageId, envioId: p.rastreio, franchiseId: p.franchiseId, instituicaoId: ies?.id || null };

  let decisao = null as ReturnType<typeof lerDecisaoIES>;
  try {
    const r = await callAIChat({
      franchiseId: p.franchiseId || "FRANQUEADORA", tipoUso: "lia_email",
      systemPrompt: promptIES({ nomeIES: ies?.name || "a instituição", statusAtual: ies?.convenioStatus || "desconhecido", temLink: !!ies?.token }),
      messages: [{ role: "user", content: `Assunto: ${p.ev.subject || "(sem assunto)"}\n\nMensagem recebida:\n${p.texto}` }],
      maxTokens: 500, temperature: 0.2,
    });
    decisao = lerDecisaoIES(r.content);
  } catch (e: any) { console.error("[lia-email] IA (IES) falhou:", e?.message); }
  // IA indisponível: a regra de reserva ainda reconhece "já temos convênio"
  if (!decisao && dizJaTerConvenio(p.texto)) decisao = { intencao: "ja_possui_convenio", precisaHumano: false, resumo: "A IES informa que já possui convênio.", resposta: "" };

  // A) Já tem convênio: grava no cadastro, a Lia para de cobrar e o admin enxerga (e anexa o documento)
  if (decisao?.intencao === "ja_possui_convenio" && ies && !convenioConfirmado(ies.convenioStatus)) {
    let anexado = false;
    const anexo = await baixarPrimeiroAnexo(p.ev.emailId, p.anexos);
    let docPath: string | null = null;
    if (anexo) { try { docPath = await enviarDocConvenio(ies.id, anexo.nome, anexo.tipo, anexo.buffer); anexado = true; } catch (e: any) { console.error("[lia-email] salvar anexo:", e?.message); } }
    await prisma.institution.update({
      where: { id: ies.id },
      data: {
        convenioStatus: "JA_POSSUI", convenioConfirmadoPor: "LIA_EMAIL", convenioConfirmadoEm: new Date(), convenioObs: p.texto.slice(0, 500),
        ...(docPath ? { convenioDocPath: docPath, convenioDocNome: anexo!.nome, convenioDocEm: new Date() } : {}),
      },
    });
    if (p.podeResponder) {
      await enviarResposta({
        para: p.remetente, assunto: p.assunto, titulo: "Convênio confirmado",
        corpoHtml: `<p>Muito obrigada pelo retorno! Registrei aqui que a <b>${esc(ies.name)}</b> já possui convênio com a Smarter e não enviarei mais pedidos.</p>${anexado ? "" : "<p>Se puder, responda este e-mail anexando a cópia do convênio vigente (PDF), para a nossa equipe arquivar no cadastro.</p>"}`,
        links: [], envioId: p.rastreio, messageId: p.ev.messageId, tipoOriginal: p.tipoOriginal, franchiseId: p.franchiseId, detalhe: "Confirmação de convênio já existente",
      });
    }
    await abrirCaixa({ status: "RESOLVIDA_LIA", ...base, intencao: "ja_possui_convenio", resumoIA: decisao.resumo, acaoLia: `Marcou o convênio como "já existente"${anexado ? " e guardou o documento enviado" : ""}. Os lembretes foram encerrados.` });
    return { ok: true, motivo: "ies_ja_possui_convenio" };
  }

  // B) Quer assinar: manda o link do portal
  if (decisao?.intencao === "quer_assinar" && !decisao.precisaHumano && ies?.token && p.podeResponder) {
    await enviarResposta({
      para: p.remetente, assunto: p.assunto, titulo: "Vamos formalizar o convênio",
      corpoHtml: "<p>Que ótimo! A assinatura é online e leva poucos minutos:</p>", links: [{ rotulo: "Assinar o convênio", href: `${APP_URL}/ies/${ies.token}` }],
      envioId: p.rastreio, messageId: p.ev.messageId, tipoOriginal: p.tipoOriginal, franchiseId: p.franchiseId, detalhe: "Link do portal de convênio",
    });
    await abrirCaixa({ status: "RESOLVIDA_LIA", ...base, intencao: "quer_assinar", resumoIA: decisao.resumo, acaoLia: "Enviou o link do portal para a IES assinar." });
    return { ok: true, motivo: "ies_quer_assinar" };
  }

  // C) Qualquer outra coisa (documento, dúvida, recusa, não conhece, confuso): decisão humana
  if (ies && ies.convenioStatus === "PENDENTE") {
    await prisma.institution.update({ where: { id: ies.id }, data: { convenioStatus: STATUS_CONVENIO_EM_CONTATO } }).catch(() => {});
  }
  await abrirCaixa({
    status: "AGUARDA_HUMANO", ...base, intencao: decisao?.intencao || "outro",
    motivo: decisao?.intencao === "pede_documento" ? "A IES pediu documento" : decisao?.intencao === "recusa" ? "A IES recusou, decisão humana" : "A IES fez uma pergunta ou pedido que a Lia não resolve sozinha",
    resumoIA: decisao?.resumo || null, rascunhoIA: decisao?.resposta || null,
    acaoLia: ies?.convenioStatus === "PENDENTE" ? "Pausou os lembretes automáticos de convênio até a equipe responder." : null,
  });
  await p.confirmar("a equipe da Smarter");
  return { ok: true, motivo: "ies_encaminhado" };
}
