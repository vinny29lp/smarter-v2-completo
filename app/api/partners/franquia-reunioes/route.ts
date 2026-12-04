/**
 * Agenda de reuniões de franquia para o agente Sales.
 * GET  /api/partners/franquia-reunioes
 *   Devolve reuniões agendadas, os lembretes devidos agora (com a mensagem pronta) e horários livres para propor ao lead.
 * POST /api/partners/franquia-reunioes
 *   Body: { leadId, quando: ISO, duracaoMin?, formato?: "online"|"presencial", link? } — agenda (ou remarca) e devolve a mensagem de confirmação.
 * Depois de mandar um lembrete: POST /api/partners/franquia-reunioes/[id] { acao: "lembrete_enviado", tipo } ou { acao: "confirmou" }.
 * Auth: Bearer com escopo "franquia_crm", token de nível rede.
 */
import { apiErr, apiOk } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { logAudit, getClientIP } from "@/lib/audit";
import { authenticatePartnerNetworkToken } from "@/lib/partner-auth";
import { ErroSdr } from "@/lib/franquia/sdr/fila";
import { agendarReuniao, horariosLivres, listarAgenda } from "@/lib/franquia/agenda-db";
import { mensagemReuniao } from "@/lib/franquia/agenda";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_crm");
  if (!auth) return apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED");
  if (!checkRateLimit(auth.tokenId, "partner_franquia_reunioes_read", 30, 60_000)) return apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED");
  const agora = new Date();
  const [agenda, livres] = await Promise.all([listarAgenda({ dias: 30, de: agora, agora }), horariosLivres(8, agora)]);
  const agendadas = agenda.itens.filter((i) => i.status === "agendada");
  return apiOk({
    reunioes: agendadas.map((i) => ({
      id: i.id, leadId: i.leadId, nome: i.nome, telefone: i.telefone, cidade: i.cidade, inicio: i.inicio, duracaoMin: i.duracaoMin,
      formato: i.formato, link: i.link, confirmada: !!i.confirmadaEm,
    })),
    lembretes: agendadas.filter((i) => i.lembreteDevido).map((i) => ({
      reuniaoId: i.id, leadId: i.leadId, nome: i.nome, telefone: i.telefone, tipo: i.lembreteDevido,
      mensagem: mensagemReuniao(i.lembreteDevido!, { nome: i.nome, inicio: i.inicio, formato: i.formato, link: i.link }),
    })),
    horariosLivres: livres,
  });
}

export async function POST(req: Request) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_crm");
  if (!auth) return apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED");
  if (!checkRateLimit(auth.tokenId, "partner_franquia_reunioes_write", 30, 60_000)) return apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED");
  const b = await req.json().catch(() => null);
  if (!b || typeof b.leadId !== "string" || !b.quando) return apiErr("Informe leadId e quando.", 400, "PARTNER_INVALID_PARAM");
  try {
    const r = await agendarReuniao(b.leadId, new Date(String(b.quando)), { duracaoMin: b.duracaoMin, formato: b.formato, link: b.link });
    logAudit({ role: "PARTNER", acao: "FRANQUIA_REUNIAO_AGENDADA_PARCEIRO", modulo: "franquia-crm", detalhes: `lead:${b.leadId} | reuniao:${r.id} | tokenId:${auth.tokenId}`, ip: getClientIP(req) });
    return apiOk(r, 201);
  } catch (e) {
    if (e instanceof ErroSdr) return apiErr(e.message, e.status, "PARTNER_AGENDA");
    throw e;
  }
}
