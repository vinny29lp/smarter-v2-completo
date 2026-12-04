import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { criarAcessoEmpresa } from "@/lib/empresas/acesso";

// POST — criar acesso ao portal para uma empresa
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session || !["FRANQUEADORA", "FRANQUEADO", "FUNCIONARIO"].includes(session.user.role || "")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const r = await criarAcessoEmpresa(params.id, { franchiseId: session.user.franchiseId });
  if (r.ok) return NextResponse.json({ ok: true, userId: r.userId, emailEnviado: r.emailEnviado });
  const status = r.motivo === "empresa_nao_encontrada" ? 404 : r.motivo === "sem_email" ? 400 : r.motivo === "erro" ? 500 : 409;
  return NextResponse.json({ error: r.mensagem }, { status });
}
