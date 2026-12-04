/**
 * GET /api/cron/empresas-whatsapp — WhatsApp automático da Lia para empresas do CRM das unidades.
 * Por unidade (número conectado dela): 1 envio por rodada, 6/dia, 1h entre envios, dia útil 9h–18h (BRT).
 * A Lia só faz a saída; se a empresa responde, o Sales (Alizo) assume.
 * Só envia de verdade com EMPRESAS_WHATSAPP_AUTO_ATIVO=true na Vercel. ?dryRun=true simula (nada enviado nem gravado).
 */
import { NextResponse } from "next/server";
import { rodarWhatsappEmpresas } from "@/lib/crm/whatsapp-empresas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const isCron = !!cronSecret && req.headers.get("authorization") === `Bearer ${cronSecret}`;
  if (!isCron) {
    const { getServerSession } = await import("next-auth");
    const { authOptions } = await import("@/lib/auth");
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "FRANQUEADORA") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dryRun = new URL(req.url).searchParams.get("dryRun") === "true";
  try {
    const r = await rodarWhatsappEmpresas({ dryRun });
    console.log("[empresas-whatsapp]", JSON.stringify({ dryRun: r.dryRun, ativo: r.ativo, ok: r.ok, enviados: r.enviados, unidades: r.unidades.length }));
    return NextResponse.json(r);
  } catch (e: any) {
    console.error("[empresas-whatsapp] erro:", e?.message);
    return NextResponse.json({ error: "Falha no WhatsApp automático das empresas" }, { status: 500 });
  }
}
