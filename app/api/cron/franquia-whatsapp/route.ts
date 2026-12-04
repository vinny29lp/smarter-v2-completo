/**
 * GET /api/cron/franquia-whatsapp — WhatsApp automático da Lia para candidatos a franqueado.
 * No máximo 1 mensagem por execução; 6/dia pelo número conectado da Matriz, 1h entre envios, dia útil 9h–18h (BRT).
 * Só envia de verdade com FRANQUIA_WHATSAPP_AUTO_ATIVO=true na Vercel (desligar = tirar a variável, sem deploy).
 * ?dryRun=true mostra quem seria o próximo, sem enviar nem gravar.
 * Agendado de hora em hora, seg–sex (vercel.json, UTC).
 */
import { NextResponse } from "next/server";
import { rodarWhatsappFranquia } from "@/lib/franquia/whatsapp-auto";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const isCron = !!cronSecret && req.headers.get("authorization") === `Bearer ${cronSecret}`;
  if (!isCron) {
    const { getServerSession } = await import("next-auth");
    const { authOptions } = await import("@/lib/auth");
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== "FRANQUEADORA") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const dryRun = new URL(req.url).searchParams.get("dryRun") === "true";
  try {
    const r = await rodarWhatsappFranquia({ dryRun });
    console.log("[franquia-whatsapp]", JSON.stringify({ dryRun: r.dryRun, ativo: r.ativo, ok: r.ok, motivo: r.motivo, enviado: !!r.enviado, hoje: r.enviadosHoje }));
    return NextResponse.json(r);
  } catch (e: any) {
    console.error("[franquia-whatsapp] erro:", e?.message);
    return NextResponse.json({ error: "Falha no WhatsApp automático" }, { status: 500 });
  }
}
