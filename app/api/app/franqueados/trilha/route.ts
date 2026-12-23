/**
 * GET  /api/app/franqueados/trilha — avanços das unidades novas que este usuário ainda não viu.
 * POST /api/app/franqueados/trilha — marca como vistos. Somente FRANQUEADORA.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { unidadesEmImplantacao } from "@/lib/franquia/acompanhamento";
import { novidades, resumirNovidades } from "@/lib/franquia/acompanhamento-regras";

export const dynamic = "force-dynamic";
const TIPO = "LIA_TRILHA_VISTO";

async function usuario() {
  const session = await getServerSession(authOptions);
  return session?.user?.role === "FRANQUEADORA" ? ((session.user as any).id as string) : null;
}

async function vistosDe(userId: string, franchiseId: string): Promise<string[]> {
  const r = await prisma.automacaoEnvio.findFirst({ where: { tipo: TIPO, refId: franchiseId, destinatario: userId }, orderBy: { createdAt: "desc" } });
  try { return JSON.parse(r?.detalhe || "[]"); } catch { return []; }
}

export async function GET() {
  try {
    const userId = await usuario();
    if (!userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const unidades = await unidadesEmImplantacao();
    const itens = await Promise.all(unidades.map(async u => ({
      id: u.id, nome: u.nome, novidades: resumirNovidades(novidades(await vistosDe(userId, u.id), u.marcos)),
    })));
    return NextResponse.json({ itens: itens.filter(i => i.novidades.length > 0) });
  } catch (e) { return handleApiError(e, "TRILHA_NOVIDADES_GET"); }
}

export async function POST() {
  try {
    const userId = await usuario();
    if (!userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    for (const u of await unidadesEmImplantacao()) {
      // Acumula: se a consulta à Universidade falhar uma vez, o que já foi visto não volta como novidade.
      const todos = Array.from(new Set([...(await vistosDe(userId, u.id)), ...u.marcos.map(m => m.id)]));
      await prisma.automacaoEnvio.deleteMany({ where: { tipo: TIPO, refId: u.id, destinatario: userId } });
      await prisma.automacaoEnvio.create({ data: { tipo: TIPO, refId: u.id, destinatario: userId, canal: "interno", detalhe: JSON.stringify(todos), franchiseId: u.id } });
    }
    return NextResponse.json({ ok: true });
  } catch (e) { return handleApiError(e, "TRILHA_NOVIDADES_POST"); }
}
