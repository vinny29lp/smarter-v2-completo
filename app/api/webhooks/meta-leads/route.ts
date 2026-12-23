/**
 * Webhook do Meta Lead Ads → CRM de Franquias.
 *  GET  : verificação do webhook (hub.mode, hub.verify_token, hub.challenge).
 *  POST : evento `leadgen` assinado (X-Hub-Signature-256). Busca os dados do formulário na Graph API
 *         e cria o lead no topo da fila do SDR. Responde 200 rápido; erros internos não derrubam o webhook.
 * Env: META_APP_SECRET, META_VERIFY_TOKEN, META_PAGE_ACCESS_TOKEN (token de página com leads_retrieval).
 */
import { NextResponse } from "next/server";
import { verificarAssinaturaMeta, leadgenIdsDoWebhook, extrairCamposMeta } from "@/lib/franquia/meta-leads";
import { ingerirLeadFranquia } from "@/lib/franquia/entrada-lead";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GRAPH = "https://graph.facebook.com/v21.0";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = process.env.META_VERIFY_TOKEN;
  if (token && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === token) {
    return new Response(u.searchParams.get("hub.challenge") || "", { status: 200 });
  }
  return NextResponse.json({ error: "Verificação recusada" }, { status: 403 });
}

export async function POST(req: Request) {
  const segredo = process.env.META_APP_SECRET;
  const pageToken = process.env.META_PAGE_ACCESS_TOKEN;
  if (!segredo || !pageToken) return NextResponse.json({ error: "Webhook não configurado" }, { status: 503 });

  const corpo = await req.text();
  if (!verificarAssinaturaMeta(corpo, req.headers.get("x-hub-signature-256"), segredo)) {
    return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
  }
  let evento: any;
  try { evento = JSON.parse(corpo); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  const resultados: Array<{ leadgenId: string; status: string }> = [];
  for (const leadgenId of leadgenIdsDoWebhook(evento)) {
    try {
      const r = await fetch(`${GRAPH}/${encodeURIComponent(leadgenId)}?fields=field_data,created_time,ad_name,form_id`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${pageToken}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) {
        console.error("[meta-leads] Graph API", r.status, leadgenId);
        resultados.push({ leadgenId, status: `graph_${r.status}` });
        continue;
      }
      const j: any = await r.json();
      const res = await ingerirLeadFranquia(extrairCamposMeta(j.field_data), {
        origem: "meta_ads",
        referencia: [j.ad_name, `form ${j.form_id || "?"}`].filter(Boolean).join(" · ").slice(0, 120),
      });
      resultados.push({ leadgenId, status: res.status });
    } catch (e: any) {
      console.error("[meta-leads] erro ao processar", leadgenId, e?.message);
      resultados.push({ leadgenId, status: "erro" });
    }
  }
  return NextResponse.json({ ok: true, resultados });
}
