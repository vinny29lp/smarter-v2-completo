/**
 * GET /api/partners/franquia-leads/fila
 * Fila do dia do SDR de franquias para o agente Sales: quem contatar agora, por qual
 * canal, com a mensagem pronta (já com os dados da região do lead).
 * Query: limit (padrão 20, máximo 50), canal (whatsapp | email | ligacao).
 * Depois de contatar, registre em POST /api/partners/franquia-leads/[id]/contato.
 * Auth: Bearer com escopo "franquia_crm", token de nível rede.
 */
import { apiErr, apiOk } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticatePartnerNetworkToken } from "@/lib/partner-auth";
import { montarFila } from "@/lib/franquia/sdr/fila";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authenticatePartnerNetworkToken(req, "franquia_crm");
  if (!auth) return apiErr("Não autorizado.", 401, "PARTNER_UNAUTHORIZED");
  if (!checkRateLimit(auth.tokenId, "partner_franquia_fila_read", 30, 60_000)) {
    return apiErr("Muitas requisições. Tente novamente em instantes.", 429, "PARTNER_RATE_LIMITED");
  }
  const u = new URL(req.url);
  const lim = parseInt(u.searchParams.get("limit") || "20", 10);
  const limite = Number.isFinite(lim) ? Math.min(Math.max(lim, 1), 50) : 20;
  const canal = u.searchParams.get("canal");

  const { itens, kpis } = await montarFila();
  const filtrados = itens.filter((i) => !canal || i.canal === canal).slice(0, limite);
  return apiOk({
    itens: filtrados.map((i) => ({
      leadId: i.leadId,
      nome: i.nome,
      telefone: i.telefone,
      email: i.email,
      cidade: i.local ? `${i.local.nome}/${i.local.uf}` : i.cidadeInformada,
      vagasNaCidade: i.local ? i.local.vagas : null,
      temperatura: i.temperatura,
      score: i.score,
      etapa: i.etapa,
      canal: i.canal,
      passo: i.cadencia.passo,
      totalPassos: i.cadencia.total,
      cadencia: i.cadencia.tipo,
      mensagem: i.mensagem,
      motivo: i.motivo,
    })),
    resumo: { naFila: kpis.naFilaHoje, limiteDiario: kpis.limiteDiario, iniciosHoje: kpis.iniciosHoje },
  });
}
