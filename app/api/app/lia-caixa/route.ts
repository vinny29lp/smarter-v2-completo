/** GET /api/app/lia-caixa — caixa da Lia (só FRANQUEADORA). ?resumo=1 → contagem + 5 itens (alerta de tela grande). ?status=AGUARDA_HUMANO|RESOLVIDA_LIA|RESPONDIDA|DESCARTADA|todas */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    const { searchParams } = new URL(req.url);
    if (searchParams.get("resumo")) {
      const [pendentes, itens] = await Promise.all([
        prisma.liaCaixa.count({ where: { status: "AGUARDA_HUMANO" } }),
        prisma.liaCaixa.findMany({ where: { status: "AGUARDA_HUMANO" }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, contatoTipo: true, contatoNome: true, remetente: true, assunto: true, resumoIA: true, motivo: true, createdAt: true } }),
      ]);
      return NextResponse.json({ pendentes, itens });
    }
    const status = searchParams.get("status") || "AGUARDA_HUMANO";
    const itens = await prisma.liaCaixa.findMany({
      where: status === "todas" ? {} : { status },
      orderBy: { createdAt: "desc" }, take: 200,
    });
    const contagem = await prisma.liaCaixa.groupBy({ by: ["status"], _count: { _all: true } });
    return NextResponse.json({ itens, contagem: Object.fromEntries(contagem.map(c => [c.status, c._count._all])) });
  } catch (e) { return handleApiError(e, "LIA_CAIXA_GET"); }
}
