/**
 * POST /api/partners/franquia/link-cadastro { alizoLeadId } — links pessoais do lead vinculado à Alizo.
 * materialUrl (apresentação + COF, registra a entrega) e cadastroUrl (cadastro no próprio lead).
 * Auth: Bearer, escopo "franquia_fechamento", token da Matriz. As URLs contêm token: não registrar em log.
 */
import { prisma } from "@/lib/prisma";
import { apiErr, apiOk } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticatePartnerNetworkToken } from "@/lib/partner-auth";
import { leadIdDaAlizo } from "@/lib/franquia/estados-db";
import { gerarToken, APP_URL } from "@/lib/franquia/jornada";
import { novoPrazo, linkValido } from "@/lib/franquia/link";
import { logAudit, getClientIP } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_fechamento");
  if (!auth) return apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED");
  if (!checkRateLimit(auth.tokenId, "partner_franquia_link", 30, 60_000)) return apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED");

  const b = await req.json().catch(() => null);
  const alizoLeadId = typeof b?.alizoLeadId === "string" ? b.alizoLeadId.trim().slice(0, 80) : "";
  if (!alizoLeadId) return apiErr("Informe alizoLeadId.", 400, "PARTNER_INVALID_PARAM");
  const leadId = await leadIdDaAlizo(alizoLeadId);
  const lead = leadId ? await prisma.franquiaLead.findUnique({ where: { id: leadId }, select: { id: true, situacao: true, contratoDocId: true, tokenPublico: true, linkExpiraEm: true } }) : null;
  if (!lead) return apiErr("Lead não encontrado.", 404, "PARTNER_NOT_FOUND");
  if (lead.contratoDocId) return apiErr("O contrato deste lead já foi enviado.", 409, "CONTRATO_JA_ENVIADO");
  if (lead.situacao === "perdido") return apiErr("Lead marcado como perdido. Precisa de revisão da Matriz.", 409, "LEAD_PERDIDO");

  const token = lead.tokenPublico || gerarToken();
  let expira = lead.linkExpiraEm;
  if (!lead.tokenPublico || !expira || !linkValido(expira)) {
    expira = novoPrazo();
    await prisma.franquiaLead.update({ where: { id: lead.id }, data: { tokenPublico: token, linkExpiraEm: expira } });
  }
  logAudit({ role: "PARTNER", acao: "FRANQUIA_LINK_PESSOAL_ENTREGUE", modulo: "franquia-crm", detalhes: `lead:${lead.id} | tokenId:${auth.tokenId}`, ip: getClientIP(req) });
  const res = apiOk({ leadId: lead.id, alizoLeadId, materialUrl: `${APP_URL}/franquia/p/${token}`, cadastroUrl: `${APP_URL}/franquia/cadastro/${token}`, expiresAt: expira.toISOString() });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
