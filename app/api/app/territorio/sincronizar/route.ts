/** POST /api/app/territorio/sincronizar — liga as unidades ativas aos municípios pelo cadastro. Só FRANQUEADORA. */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { sincronizarUnidades } from "@/lib/territorio/consulta";

export async function POST() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito à Franqueadora" }, { status: 403 });
    return NextResponse.json(await sincronizarUnidades());
  } catch (e) {
    return handleApiError(e, "TERRITORIO_SYNC");
  }
}
