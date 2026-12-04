/** POST /api/app/franquia-sdr/normalizar — resolve o município de cada lead e recalcula score. Só FRANQUEADORA. */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { normalizarLeads } from "@/lib/franquia/sdr/fila";

export async function POST() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito à Franqueadora" }, { status: 403 });
    return NextResponse.json(await normalizarLeads());
  } catch (e) {
    return handleApiError(e, "FRANQUIA_SDR_NORMALIZAR");
  }
}
