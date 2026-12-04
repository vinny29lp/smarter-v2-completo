/**
 * POST /api/partners/franquia-leads/[id]/contato
 * O agente registra o contato feito e o sistema agenda o próximo passo da cadência.
 * Body: { canal: "whatsapp" | "email" | "ligacao", respondeu?: boolean, observacao?: string }
 *  - respondeu = true: a cadência para e o lead passa para atendimento humano.
 * Auth: Bearer com escopo "franquia_crm", token de nível rede.
 */
import { apiErr, apiOk } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { logAudit, getClientIP } from "@/lib/audit";
import { authenticatePartnerNetworkToken } from "@/lib/partner-auth";
import { ErroSdr, marcarRespondeu, registrarContato } from "@/lib/franquia/sdr/fila";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_crm");
  if (!auth) return apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED");
  if (!checkRateLimit(auth.tokenId, "partner_franquia_contato_write", 60, 60_000)) {
    return apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED");
  }
  const b = await req.json().catch(() => ({}));
  if (b.canal !== "whatsapp" && b.canal !== "email" && b.canal !== "ligacao") {
    return apiErr("Canal inválido.", 400, "PARTNER_INVALID_PARAM");
  }
  try {
    const r = await registrarContato(params.id, b.canal);
    if (b.respondeu === true) await marcarRespondeu(params.id, typeof b.observacao === "string" ? b.observacao.slice(0, 300) : null);
    logAudit({ role: "PARTNER", acao: "FRANQUIA_SDR_CONTATO_PARCEIRO", modulo: "franquia-crm", detalhes: `lead:${params.id} | canal:${b.canal} | tokenId:${auth.tokenId}`, ip: getClientIP(req) });
    return apiOk({ ...r, respondeu: b.respondeu === true });
  } catch (e) {
    if (e instanceof ErroSdr) return apiErr(e.message, e.status, "PARTNER_SDR");
    throw e;
  }
}
