/**
 * Agenda de reuniões de venda de franquia. Só FRANQUEADORA.
 * GET  ?dias=45            reuniões, indicadores e horários livres sugeridos
 * POST { acao, ... }
 *   agendar   { leadId, quando: ISO, duracaoMin?, formato?, link? }   (também remarca)
 *   resultado { id, resultado: "realizada" | "nao_compareceu" | "cancelada", observacao? }
 *   confirmar { id }
 *   lembrete  { id, tipo: "lembrete_24h" | "lembrete_2h" }            marca lembrete como enviado
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { ErroSdr } from "@/lib/franquia/sdr/fila";
import { agendarReuniao, confirmarPresenca, horariosLivres, listarAgenda, marcarLembreteEnviado, registrarResultado } from "@/lib/franquia/agenda-db";

export const dynamic = "force-dynamic";

async function autorizar() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito à Franqueadora" }, { status: 403 });
  return null;
}

export async function GET(req: Request) {
  try {
    const negado = await autorizar();
    if (negado) return negado;
    const dias = parseInt(new URL(req.url).searchParams.get("dias") || "45", 10);
    const [agenda, livres] = await Promise.all([listarAgenda({ dias: Number.isFinite(dias) ? Math.min(Math.max(dias, 1), 120) : 45 }), horariosLivres(8)]);
    return NextResponse.json({ ...agenda, horariosLivres: livres });
  } catch (e) {
    return handleApiError(e, "FRANQUIA_AGENDA_LISTAR");
  }
}

export async function POST(req: Request) {
  try {
    const negado = await autorizar();
    if (negado) return negado;
    const b = await req.json().catch(() => ({}));
    switch (b.acao) {
      case "agendar":
        return NextResponse.json({ ok: true, ...(await agendarReuniao(String(b.leadId || ""), new Date(String(b.quando)), { duracaoMin: b.duracaoMin, formato: b.formato, link: b.link })) });
      case "resultado": {
        if (!["realizada", "nao_compareceu", "cancelada"].includes(b.resultado)) return NextResponse.json({ error: "Resultado inválido." }, { status: 400 });
        return NextResponse.json(await registrarResultado(String(b.id || ""), b.resultado, typeof b.observacao === "string" ? b.observacao : null));
      }
      case "confirmar":
        await confirmarPresenca(String(b.id || ""));
        return NextResponse.json({ ok: true });
      case "lembrete": {
        if (b.tipo !== "lembrete_24h" && b.tipo !== "lembrete_2h") return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
        await marcarLembreteEnviado(String(b.id || ""), b.tipo);
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof ErroSdr) return NextResponse.json({ error: e.message }, { status: e.status });
    return handleApiError(e, "FRANQUIA_AGENDA_ACAO");
  }
}
