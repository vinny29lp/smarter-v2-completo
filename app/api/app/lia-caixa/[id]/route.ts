/** GET: item + histórico da mesma pessoa + documentos da Smarter. PATCH { status: "DESCARTADA" | "RESPONDIDA" } (só FRANQUEADORA). */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

async function admin() {
  const session = await getServerSession(authOptions);
  return session?.user?.role === "FRANQUEADORA" ? session : null;
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    if (!(await admin())) return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    const item = await prisma.liaCaixa.findUnique({ where: { id: params.id } });
    if (!item) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
    const [historico, documentos, ies] = await Promise.all([
      prisma.liaCaixa.findMany({ where: { remetente: item.remetente, id: { not: item.id } }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, createdAt: true, status: true, assunto: true, texto: true, respostaTexto: true } }),
      prisma.smarterDocumento.findMany({ where: { ativo: true }, orderBy: { ordem: "asc" }, select: { id: true, nome: true, tipo: true, vigencia: true } }),
      item.instituicaoId ? prisma.institution.findUnique({ where: { id: item.instituicaoId }, select: { id: true, name: true, convenioStatus: true } }) : null,
    ]);
    return NextResponse.json({ item, historico, documentos, ies });
  } catch (e) { return handleApiError(e, "LIA_CAIXA_ITEM"); }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    if (!(await admin())) return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    const { status } = await req.json().catch(() => ({}));
    if (!["DESCARTADA", "RESPONDIDA"].includes(status)) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    await prisma.liaCaixa.update({ where: { id: params.id }, data: { status } });
    return NextResponse.json({ ok: true });
  } catch (e) { return handleApiError(e, "LIA_CAIXA_PATCH"); }
}
