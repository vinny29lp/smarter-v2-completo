/** PATCH { status: PENDENTE|EM_CONTATO|JA_POSSUI|FIRMADO|CANCELADO, obs? } — o admin acerta o status do convênio (só FRANQUEADORA). */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    const b = await req.json().catch(() => ({}));
    if (!["PENDENTE", "EM_CONTATO", "JA_POSSUI", "FIRMADO", "CANCELADO", "AGUARDANDO_MINUTA"].includes(b.status)) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    const confirmado = ["JA_POSSUI", "FIRMADO"].includes(b.status);
    await prisma.institution.update({
      where: { id: params.id },
      data: {
        convenioStatus: b.status,
        ...(confirmado ? { convenioConfirmadoPor: "ADMIN", convenioConfirmadoEm: new Date() } : {}),
        ...(typeof b.obs === "string" ? { convenioObs: b.obs.slice(0, 500) } : {}),
      },
    });
    return NextResponse.json({ ok: true });
  } catch (e) { return handleApiError(e, "CONVENIO_STATUS"); }
}
