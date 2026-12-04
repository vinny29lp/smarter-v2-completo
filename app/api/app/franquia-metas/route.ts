/**
 * Metas de venda de franquia por região. Só FRANQUEADORA.
 * GET  ?ano=2027&tl=0.1&tq=0.6&tr=0.2   painel (metas, progresso, funil, onde anunciar). tl/tq/tr = taxas do funil (0–1), opcionais.
 * POST { acao: "salvar", escopo: "BRASIL" | "UF", chave?: "RJ", ano, metaVendas, observacao? } | { acao: "remover", id }
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { ErroSdr } from "@/lib/franquia/sdr/fila";
import { painelMetas, removerMeta, salvarMeta } from "@/lib/franquia/metas-db";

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
    const q = new URL(req.url).searchParams;
    const ano = parseInt(q.get("ano") || "", 10) || new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0);
    const num = (k: string) => (q.get(k) ? Number(q.get(k)) : undefined);
    return NextResponse.json(await painelMetas(ano, { leadParaQualificado: num("tl"), qualificadoParaReuniao: num("tq"), reuniaoParaVenda: num("tr") }));
  } catch (e) {
    return handleApiError(e, "FRANQUIA_METAS_PAINEL");
  }
}

export async function POST(req: Request) {
  try {
    const negado = await autorizar();
    if (negado) return negado;
    const b = await req.json().catch(() => ({}));
    if (b.acao === "salvar") {
      if (b.escopo !== "BRASIL" && b.escopo !== "UF") return NextResponse.json({ error: "Escopo inválido." }, { status: 400 });
      const m = await salvarMeta(b.escopo, typeof b.chave === "string" ? b.chave : null, Number(b.ano), Number(b.metaVendas), typeof b.observacao === "string" ? b.observacao : null);
      return NextResponse.json({ ok: true, id: m.id });
    }
    if (b.acao === "remover") {
      await removerMeta(String(b.id || ""));
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (e) {
    if (e instanceof ErroSdr) return NextResponse.json({ error: e.message }, { status: e.status });
    return handleApiError(e, "FRANQUIA_METAS_ACAO");
  }
}
