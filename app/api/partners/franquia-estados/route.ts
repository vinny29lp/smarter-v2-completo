/**
 * GET /api/partners/franquia-estados — estados oficiais da negociação de franquia (somente leitura).
 * Auth: Bearer exclusivo, escopo "franquia_estados", token da Matriz (sem franquia).
 *   ?leadId=…       um lead
 *   ?alizoLeadId=…  pela referência da Alizo
 *   sem filtro      leads com cadastro ou contrato, paginado (?limit=&cursor=)
 * Devolve só identificadores e datas: nenhum dado pessoal, bancário, comprovante ou conteúdo de contrato.
 * Cada resposta é o retrato atual: substitui o anterior (não há eventos fora de ordem nem reenvio).
 */
import { prisma } from "@/lib/prisma";
import { apiErr, apiOk } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticatePartnerNetworkToken } from "@/lib/partner-auth";
import { estadosDe, leadIdDaAlizo, SELECT_ESTADO } from "@/lib/franquia/estados-db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_estados");
  if (!auth) return apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED");
  if (!checkRateLimit(auth.tokenId, "partner_franquia_estados", 60, 60_000)) {
    return apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED");
  }

  const q = new URL(req.url).searchParams;
  const asOf = new Date().toISOString();
  const alizoLeadId = q.get("alizoLeadId");
  let leadId = q.get("leadId");
  if (alizoLeadId) {
    const id = await leadIdDaAlizo(alizoLeadId.slice(0, 80));
    if (!id || (leadId && leadId !== id)) return apiErr("Lead não encontrado.", 404, "PARTNER_NOT_FOUND");
    leadId = id;
  }

  const limitParam = parseInt(q.get("limit") || "50", 10);
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;
  const cursor = q.get("cursor") || undefined;
  const leads = await prisma.franquiaLead.findMany({
    where: leadId ? { id: leadId } : { OR: [{ cadastroEm: { not: null } }, { contratoDocId: { not: null } }] },
    orderBy: { id: "asc" },
    take: limit + 1,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    select: SELECT_ESTADO,
  });
  if (leadId && !leads.length) return apiErr("Lead não encontrado.", 404, "PARTNER_NOT_FOUND");
  const page = leads.slice(0, limit);

  const res = apiOk({
    asOf,
    items: await estadosDe(page),
    pagination: { hasMore: leads.length > limit, nextCursor: leads.length > limit ? page[page.length - 1].id : null },
  });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
