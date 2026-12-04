/**
 * POST /api/partners/franquia-reunioes/[id]
 * Body: { acao: "lembrete_enviado", tipo: "lembrete_24h" | "lembrete_2h" } ou { acao: "confirmou" }
 * Auth: Bearer com escopo "franquia_crm", token de nível rede.
 */
import { apiErr, apiOk } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticatePartnerNetworkToken } from "@/lib/partner-auth";
import { ErroSdr } from "@/lib/franquia/sdr/fila";
import { confirmarPresenca, marcarLembreteEnviado } from "@/lib/franquia/agenda-db";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_crm");
  if (!auth) return apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED");
  if (!checkRateLimit(auth.tokenId, "partner_franquia_reunioes_acao", 60, 60_000)) return apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED");
  const b = await req.json().catch(() => ({}));
  try {
    if (b.acao === "confirmou") {
      await confirmarPresenca(params.id);
      return apiOk({ ok: true });
    }
    if (b.acao === "lembrete_enviado" && (b.tipo === "lembrete_24h" || b.tipo === "lembrete_2h")) {
      await marcarLembreteEnviado(params.id, b.tipo);
      return apiOk({ ok: true });
    }
    return apiErr("Ação inválida.", 400, "PARTNER_INVALID_PARAM");
  } catch (e) {
    if (e instanceof ErroSdr) return apiErr(e.message, e.status, "PARTNER_AGENDA");
    throw e;
  }
}
