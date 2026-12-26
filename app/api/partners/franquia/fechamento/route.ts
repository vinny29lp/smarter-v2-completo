/**
 * POST /api/partners/franquia/fechamento — a Alizo pede o fechamento; a Lia confere e envia o contrato (uma única vez).
 * GET  /api/partners/franquia/fechamento?alizoLeadId=… — situação atual, derivada do banco.
 * Auth: Bearer, escopo "franquia_fechamento", token da Matriz.
 */
import { apiErr, apiOk } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticatePartnerNetworkToken } from "@/lib/partner-auth";
import { leadIdDaAlizo } from "@/lib/franquia/estados-db";
import { pedirFechamento, statusFechamento } from "@/lib/franquia/fechamento";
import { logAudit, getClientIP } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function entrar(req: Request, chave: string, limite: number) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_fechamento");
  if (!auth) return { erro: apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED") };
  if (!checkRateLimit(auth.tokenId, chave, limite, 60_000)) return { erro: apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED") };
  return { auth };
}

const texto = (v: unknown, n = 80) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function GET(req: Request) {
  const e = await entrar(req, "partner_franquia_fechamento_read", 60);
  if (e.erro) return e.erro;
  const alizoLeadId = texto(new URL(req.url).searchParams.get("alizoLeadId"));
  const leadId = alizoLeadId ? await leadIdDaAlizo(alizoLeadId) : null;
  const s = leadId ? await statusFechamento(leadId) : null;
  if (!s) return apiErr("Lead não encontrado.", 404, "PARTNER_NOT_FOUND");
  return apiOk({ alizoLeadId, ...s });
}

export async function POST(req: Request) {
  const e = await entrar(req, "partner_franquia_fechamento_write", 20);
  if (e.erro) return e.erro;
  const b = await req.json().catch(() => null);
  const alizoLeadId = texto(b?.alizoLeadId);
  const codigoIbge = texto(b?.territorio?.codigoIbge, 7);
  const codigo = texto(b?.condicao?.codigo, 60);
  const valor = Number(b?.condicao?.valor);
  if (!alizoLeadId || !codigo || !(valor > 0) || !/^\d{7}$/.test(codigoIbge)) {
    return apiErr("Informe alizoLeadId, condicao {projeto, codigo, valor} e territorio {codigoIbge, bairro?}.", 400, "PARTNER_INVALID_PARAM");
  }
  const leadId = await leadIdDaAlizo(alizoLeadId);
  if (!leadId) return apiErr("Lead não encontrado.", 404, "PARTNER_NOT_FOUND");
  const r = await pedirFechamento(leadId, {
    requestId: texto(b?.requestId) || undefined,
    condicao: { projeto: texto(b?.condicao?.projeto, 40), codigo, valor },
    territorio: { codigoIbge, bairro: texto(b?.territorio?.bairro) || undefined },
  });
  logAudit({ role: "PARTNER", acao: "FRANQUIA_FECHAMENTO_PEDIDO", modulo: "franquia-crm", detalhes: `lead:${leadId} | ${r.status} | tokenId:${e.auth!.tokenId}`, ip: getClientIP(req) });
  return apiOk({ alizoLeadId, ...r });
}
