/**
 * POST /api/app/lia-caixa/[id]/responder (multipart) — o admin escreve a resposta, anexa arquivos e/ou documentos da Smarter.
 * Campos: texto, arquivos (File[]), docs (JSON com ids de SmarterDocumento). Só FRANQUEADORA.
 */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { sendMail } from "@/lib/email";
import { templateLiaEmail, enderecoResposta, esc, htmlParaTexto } from "@/lib/automacao/emailBrand";
import { tokenOptOut } from "@/lib/automacao/token";
import { assuntoResposta } from "@/lib/lia/emailInbound";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const MAX_TOTAL = 12 * 1024 * 1024;
const _raw = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
const APP_URL = _raw && !_raw.includes("localhost") && !_raw.includes("127.0.0") ? _raw.replace(/\/$/, "") : "https://sistema.smarterestagios.com.br";

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.role !== "FRANQUEADORA") return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    const item = await prisma.liaCaixa.findUnique({ where: { id: params.id } });
    if (!item) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });

    const form = await req.formData();
    const texto = String(form.get("texto") || "").trim();
    if (texto.length < 3) return NextResponse.json({ error: "Escreva a resposta." }, { status: 400 });

    const anexos: { filename: string; content: string }[] = [];
    let total = 0;
    for (const f of form.getAll("arquivos")) {
      if (!(f instanceof File) || f.size === 0) continue;
      total += f.size;
      if (total > MAX_TOTAL) return NextResponse.json({ error: "Os anexos passam de 12 MB no total." }, { status: 400 });
      anexos.push({ filename: f.name, content: Buffer.from(await f.arrayBuffer()).toString("base64") });
    }
    let ids: string[] = [];
    try { ids = JSON.parse(String(form.get("docs") || "[]")); } catch {}
    if (ids.length) {
      const docs = await prisma.smarterDocumento.findMany({ where: { id: { in: ids }, ativo: true } });
      for (const d of docs) {
        try {
          const r = await fetch(d.url, { signal: AbortSignal.timeout(15000) });
          if (!r.ok) continue;
          const buf = Buffer.from(await r.arrayBuffer());
          total += buf.length;
          if (total > MAX_TOTAL) return NextResponse.json({ error: "Os anexos passam de 12 MB no total." }, { status: 400 });
          const ext = (d.url.split("?")[0].split(".").pop() || "pdf").slice(0, 5);
          anexos.push({ filename: `${d.nome}.${ext}`, content: buf.toString("base64") });
        } catch { /* documento indisponível: segue sem ele */ }
      }
    }

    // Rastreio: a próxima resposta da pessoa volta para a Lia e para esta caixa.
    const rastreio = await prisma.automacaoEnvio.create({ data: { tipo: "ADMIN_RESPOSTA", refId: item.id, destinatario: item.remetente, canal: "email", detalhe: `Resposta do admin (${session.user.name || "admin"})` } });
    const replyTo = enderecoResposta(process.env.LIA_EMAIL_RESPOSTAS, rastreio.id);
    const optoutUrl = `${APP_URL}/optout?e=${encodeURIComponent(item.remetente)}&t=${tokenOptOut(item.remetente)}`;
    const corpo = texto.split(/\n{2,}/).map(p => `<p>${esc(p.trim()).replace(/\n/g, "<br/>")}</p>`).join("") + `<p>Atenciosamente,<br/>Equipe Smarter Estágios</p>`;
    const html = templateLiaEmail({ titulo: "Resposta da equipe Smarter", corpo, app: APP_URL, optoutUrl, links: [] });
    const headers = item.messageId ? { "In-Reply-To": item.messageId, References: item.messageId } : undefined;
    const ok = await sendMail(item.remetente, assuntoResposta(item.assunto), html, anexos.length ? anexos : undefined, undefined, { text: htmlParaTexto(html), ...(replyTo ? { replyTo } : {}), ...(headers ? { headers } : {}) });
    if (!ok) return NextResponse.json({ error: "Não foi possível enviar o e-mail agora. Tente de novo." }, { status: 502 });

    await prisma.liaCaixa.update({
      where: { id: item.id },
      data: { status: "RESPONDIDA", respostaTexto: texto, respostaPor: session.user.name || session.user.email || "admin", respostaEm: new Date(), respostaAnexos: anexos.map(a => a.filename) },
    });
    return NextResponse.json({ ok: true, anexos: anexos.length });
  } catch (e) { return handleApiError(e, "LIA_CAIXA_RESPONDER"); }
}
