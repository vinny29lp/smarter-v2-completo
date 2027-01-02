/**
 * Envio do contrato de franquia ao Autentique, usado pelo botão da Matriz e pela Lia (pedido da Alizo).
 * Uma trava por lead (id fixo em automacao_envios) garante um único envio mesmo com pedidos repetidos ou simultâneos.
 * Se o provedor não confirmar, a trava fica: só uma pessoa (botão da Matriz) pode tentar de novo.
 */
import { prisma } from "@/lib/prisma";
import { enviarParaAutentique } from "@/lib/autentique";
import { enderecoDoCadastro } from "./contratoTemplate";
import { gerarContratoPdf } from "./contratoPdf";
import type { CadastroFranquia } from "./cadastro";

export const TIPO_TRAVA = "FRANQUIA_CONTRATO_ENVIO";
export const travaId = (leadId: string) => `frq_envio_${leadId}`;
const PRAZO_ENVIANDO_MS = 5 * 60_000;

export interface Trava { status: "enviando" | "falha" | "enviado"; docId?: string; erro?: string; condicao?: string; requestId?: string }

export async function lerTrava(leadId: string): Promise<(Trava & { em: Date; parada: boolean }) | null> {
  const r = await prisma.automacaoEnvio.findUnique({ where: { id: travaId(leadId) } });
  if (!r) return null;
  let t: Trava = { status: "enviando" };
  try { t = JSON.parse(r.detalhe || "{}"); } catch { /* trata como envio sem confirmação */ }
  return { ...t, em: r.createdAt, parada: t.status === "enviando" && Date.now() - r.createdAt.getTime() > PRAZO_ENVIANDO_MS };
}

export type ResultadoEnvio =
  | { resultado: "enviado" | "ja_enviado"; docId: string }
  | { resultado: "em_andamento" | "falha_envio" | "envio_sem_confirmacao" };

async function gravarEnvio(leadId: string, docId: string) {
  await prisma.franquiaLead.update({ where: { id: leadId }, data: { contratoDocId: docId, contratoEnviadoEm: new Date(), etapa: "contrato_enviado", etapaChangedAt: new Date() } });
  await prisma.franquiaNota.create({ data: { leadId, tipo: "etapa", texto: "Contrato de franquia enviado para assinatura (Autentique)." } }).catch(() => {});
}

export async function enviarContratoFranquia(
  leadId: string,
  opts: { origem: "matriz" | "alizo"; condicao?: string; requestId?: string },
): Promise<ResultadoEnvio> {
  const lead = await prisma.franquiaLead.findUnique({ where: { id: leadId } });
  if (!lead) throw new Error("Lead não encontrado.");
  if (lead.contratoDocId) return { resultado: "ja_enviado", docId: lead.contratoDocId };

  const meta = { condicao: opts.condicao, requestId: opts.requestId };
  const salvar = (t: Trava) => prisma.automacaoEnvio.update({ where: { id: travaId(leadId) }, data: { detalhe: JSON.stringify({ ...meta, ...t }) } });
  const travar = () => prisma.automacaoEnvio.create({ data: { id: travaId(leadId), tipo: TIPO_TRAVA, refId: leadId, destinatario: opts.origem, canal: "autentique", detalhe: JSON.stringify({ ...meta, status: "enviando" }) } });

  try {
    await travar();
  } catch (e: any) {
    if (e?.code !== "P2002") throw e;
    const t = await lerTrava(leadId);
    // O provedor já confirmou e só faltou gravar no lead: completa sem reenviar.
    if (t?.docId) { await gravarEnvio(leadId, t.docId); return { resultado: "ja_enviado", docId: t.docId }; }
    const retomavel = !t || t.status === "falha" || t.parada;
    if (!retomavel) return { resultado: "em_andamento" };
    if (opts.origem !== "matriz") return { resultado: t?.status === "falha" ? "falha_envio" : "envio_sem_confirmacao" };
    // Só quem remover exatamente a trava que leu pode tentar de novo (evita dois cliques simultâneos).
    if (t && !(await prisma.automacaoEnvio.deleteMany({ where: { id: travaId(leadId), createdAt: t.em } })).count) return { resultado: "em_andamento" };
    try { await travar(); } catch (e2: any) { if (e2?.code === "P2002") return { resultado: "em_andamento" }; throw e2; }
  }

  const c = lead.cadastro as unknown as CadastroFranquia;
  let pdf: Buffer;
  try {
    pdf = await gerarContratoPdf({ cadastro: c, regiao: lead.contratoRegiao, valor: lead.valorInvestimento, formaPagamento: lead.contratoFormaPagamento, enderecoCompleto: (lead.cadastro as any)?.enderecoCompleto || enderecoDoCadastro(c), isencaoSistema: (lead.cadastro as any)?.isencaoSistema === true });
  } catch (e) {
    await prisma.automacaoEnvio.deleteMany({ where: { id: travaId(leadId) } }); // nada saiu
    throw e;
  }

  const signatarios = [{ email: c.email, nome: c.nome, action: "SIGN" as const }];
  const smarter = (process.env.FRANQUIA_SIGNATARIO_EMAIL || "").trim();
  if (smarter) signatarios.push({ email: smarter, nome: process.env.FRANQUIA_SIGNATARIO_NOME || "Smarter Estágios", action: "SIGN" });

  let docId: string;
  try {
    const doc = await enviarParaAutentique(`Contrato de Franquia — ${c.nomeUnidade}`, "", signatarios, { buffer: pdf, nomeOriginal: "Contrato-de-Franquia-Smarter.pdf" });
    if (!doc?.id) throw new Error("Provedor não devolveu o documento.");
    docId = doc.id;
  } catch (e: any) {
    console.error("[franquia-contrato] envio não confirmado:", leadId, e?.message);
    await salvar({ status: "falha", erro: String(e?.message || "erro").slice(0, 200) });
    return { resultado: "falha_envio" };
  }

  await salvar({ status: "enviado", docId });
  await gravarEnvio(leadId, docId);
  return { resultado: "enviado", docId };
}
