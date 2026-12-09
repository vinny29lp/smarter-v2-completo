/**
 * Link público das regiões para o agente de vendas (Alizo) — só FRANQUEADORA.
 *   GET  → { ativo, url, apiUrl }  (o mesmo link pode ser copiado sempre)
 *   POST { acao: "gerar" }   → cria um link novo (o anterior deixa de funcionar)
 *   POST { acao: "revogar" } → desliga o link
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { gerarLink, linkAtivo, revogarLink } from "@/lib/territorio/linkPublico";
import { logAudit, getClientIP } from "@/lib/audit";

export const dynamic = "force-dynamic";

const APP = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "").replace(/\/$/, "");
const base = (req: Request) => (APP && !APP.includes("localhost") ? APP : new URL(req.url).origin);
const urls = (req: Request, token: string) => ({ url: `${base(req)}/franquia/regioes/${token}`, apiUrl: `${base(req)}/api/public/franquia/regioes/${token}` });

async function autorizar() {
  const session = await getServerSession(authOptions);
  if (!session) return { erro: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (session.user.role !== "FRANQUEADORA") return { erro: NextResponse.json({ error: "Acesso restrito à Franqueadora" }, { status: 403 }) };
  return { session };
}

export async function GET(req: Request) {
  try {
    const a = await autorizar(); if (a.erro) return a.erro;
    const l = await linkAtivo();
    return NextResponse.json(l ? { ativo: true, ...urls(req, l.token) } : { ativo: false });
  } catch (e) { return handleApiError(e, "TERRITORIO_LINK_GET"); }
}

export async function POST(req: Request) {
  try {
    const a = await autorizar(); if (a.erro) return a.erro;
    const { acao } = await req.json().catch(() => ({}));
    if (acao === "gerar") {
      const l = await gerarLink();
      await logAudit({ userId: a.session!.user.id, role: a.session!.user.role, acao: "TERRITORIO_LINK_GERADO", modulo: "franquia_crm", detalhes: `link público das regiões gerado (${l.id})`, ip: getClientIP(req) });
      return NextResponse.json({ ativo: true, ...urls(req, l.token) });
    }
    if (acao === "revogar") {
      const n = await revogarLink();
      await logAudit({ userId: a.session!.user.id, role: a.session!.user.role, acao: "TERRITORIO_LINK_REVOGADO", modulo: "franquia_crm", detalhes: `link público das regiões revogado (${n})`, ip: getClientIP(req) });
      return NextResponse.json({ ativo: false, revogados: n });
    }
    return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
  } catch (e) { return handleApiError(e, "TERRITORIO_LINK_POST"); }
}
