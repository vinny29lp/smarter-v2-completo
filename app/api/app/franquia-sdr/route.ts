/** GET /api/app/franquia-sdr — fila do dia do SDR, indicadores e funil. Só FRANQUEADORA. */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { montarFila } from "@/lib/franquia/sdr/fila";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito à Franqueadora" }, { status: 403 });
    return NextResponse.json(await montarFila());
  } catch (e) {
    return handleApiError(e, "FRANQUIA_SDR_FILA");
  }
}
