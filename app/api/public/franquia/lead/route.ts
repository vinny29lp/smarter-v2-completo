/**
 * POST /api/public/franquia/lead — captação de leads de franquia pela página pública (tráfego pago).
 * Entra no mesmo fluxo do Meta Ads: lead novo no topo da fila do SDR, sem duplicar por e-mail/telefone.
 */
import { NextResponse } from "next/server";
import { checkRateLimit, getClientIpFromRequest } from "@/lib/rate-limit";
import { validarLeadPublico } from "@/lib/franquia/lead-publico";
import { ingerirLeadFranquia } from "@/lib/franquia/entrada-lead";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = getClientIpFromRequest(req);
  if (!checkRateLimit(ip, "franquia_lead_publico", 5, 10 * 60_000)) {
    return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." }, { status: 429 });
  }
  const v = validarLeadPublico(await req.json().catch(() => null));
  if (!v.ok) {
    // Robô: responde como sucesso para não ensinar o que bloqueou.
    if (v.robo) return NextResponse.json({ ok: true });
    return NextResponse.json({ error: v.erro }, { status: 400 });
  }
  try {
    const r = await ingerirLeadFranquia(v.lead.dados, { origem: "trafego_pago", referencia: v.lead.referencia });
    if (r.status === "invalido") return NextResponse.json({ error: r.motivo || "Dados inválidos." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[franquia-lead-publico] erro:", e?.message);
    return NextResponse.json({ error: "Não foi possível enviar agora. Tente novamente em instantes." }, { status: 500 });
  }
}
