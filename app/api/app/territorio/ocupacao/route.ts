/**
 * POST   /api/app/territorio/ocupacao  — vincula unidade (ou reserva para um lead) a um município/bairro
 * DELETE /api/app/territorio/ocupacao?id=  — remove o vínculo
 * Só FRANQUEADORA.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { capacidade } from "@/lib/territorio/capacidade";

async function admin() {
  const session = await getServerSession(authOptions);
  if (!session) return { erro: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (session.user.role !== "FRANQUEADORA") return { erro: NextResponse.json({ error: "Acesso restrito à Franqueadora" }, { status: 403 }) };
  return { session };
}

export async function POST(req: Request) {
  try {
    const a = await admin();
    if (a.erro) return a.erro;
    const body = await req.json().catch(() => ({}));
    const codigoIbge = String(body.codigoIbge || "");
    const franchiseId = body.franchiseId ? String(body.franchiseId) : null;
    const leadId = body.leadId ? String(body.leadId) : null;
    const bairro = body.bairro ? String(body.bairro).trim().slice(0, 120) : null;
    const observacao = body.observacao ? String(body.observacao).trim().slice(0, 500) : null;
    if (!franchiseId && !leadId) return NextResponse.json({ error: "Informe a unidade ou o lead." }, { status: 400 });

    const muni = await prisma.territorioMunicipio.findUnique({ where: { codigoIbge } });
    if (!muni) return NextResponse.json({ error: "Município não encontrado." }, { status: 404 });

    const ja = await prisma.territorioOcupacao.findMany({ where: { codigoIbge } });
    if (ja.some((o) => (franchiseId && o.franchiseId === franchiseId && (o.bairro || "") === (bairro || "")) || (leadId && o.leadId === leadId && (o.bairro || "") === (bairro || "")))) {
      return NextResponse.json({ error: "Esse vínculo já existe." }, { status: 409 });
    }
    const cap = capacidade(muni.populacao);
    if (cap > 0 && ja.length >= cap && body.forcar !== true) {
      return NextResponse.json(
        { error: `${muni.nome} já está com a capacidade cheia (${ja.length} de ${cap}). Confirme para ultrapassar o limite do contrato.`, codigo: "CAPACIDADE_CHEIA" },
        { status: 409 },
      );
    }
    const tipo = franchiseId ? "ATIVA" : "RESERVADA";
    const o = await prisma.territorioOcupacao.create({ data: { codigoIbge, franchiseId, leadId, bairro, tipo, observacao } });
    return NextResponse.json(o, { status: 201 });
  } catch (e) {
    return handleApiError(e, "TERRITORIO_OCUPACAO_CREATE");
  }
}

export async function DELETE(req: Request) {
  try {
    const a = await admin();
    if (a.erro) return a.erro;
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
    await prisma.territorioOcupacao.deleteMany({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, "TERRITORIO_OCUPACAO_DELETE");
  }
}
