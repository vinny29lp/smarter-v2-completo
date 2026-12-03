/** Documento de convênio da IES — PRIVADO, só FRANQUEADORA. GET → URL assinada (2 min). POST (multipart "arquivo") → anexa. DELETE → remove. */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { enviarDocConvenio, urlAssinadaConvenio, removerDocConvenio } from "@/lib/lia/convenioStorage";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const TIPOS = ["application/pdf", "image/png", "image/jpeg", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];

async function admin() { const s = await getServerSession(authOptions); return s?.user?.role === "FRANQUEADORA" ? s : null; }

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    if (!(await admin())) return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    const ies = await prisma.institution.findUnique({ where: { id: params.id }, select: { convenioDocPath: true, convenioDocNome: true } });
    if (!ies?.convenioDocPath) return NextResponse.json({ error: "Nenhum documento anexado." }, { status: 404 });
    const url = await urlAssinadaConvenio(ies.convenioDocPath);
    if (!url) return NextResponse.json({ error: "Não foi possível abrir o documento." }, { status: 500 });
    return NextResponse.json({ url, nome: ies.convenioDocNome });
  } catch (e) { return handleApiError(e, "CONVENIO_DOC_GET"); }
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    if (!(await admin())) return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    const ies = await prisma.institution.findUnique({ where: { id: params.id }, select: { id: true, convenioDocPath: true } });
    if (!ies) return NextResponse.json({ error: "IES não encontrada." }, { status: 404 });
    const f = (await req.formData()).get("arquivo");
    if (!(f instanceof File) || f.size === 0) return NextResponse.json({ error: "Nenhum arquivo enviado." }, { status: 400 });
    if (f.size > 12 * 1024 * 1024) return NextResponse.json({ error: "Arquivo muito grande (máx. 12 MB)." }, { status: 400 });
    if (!TIPOS.includes(f.type)) return NextResponse.json({ error: "Use PDF, imagem ou Word." }, { status: 400 });
    const path = await enviarDocConvenio(ies.id, f.name, f.type, Buffer.from(await f.arrayBuffer()));
    if (ies.convenioDocPath) await removerDocConvenio(ies.convenioDocPath);
    await prisma.institution.update({ where: { id: ies.id }, data: { convenioDocPath: path, convenioDocNome: f.name, convenioDocEm: new Date() } });
    return NextResponse.json({ ok: true, nome: f.name });
  } catch (e) { return handleApiError(e, "CONVENIO_DOC_POST"); }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    if (!(await admin())) return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
    const ies = await prisma.institution.findUnique({ where: { id: params.id }, select: { convenioDocPath: true } });
    if (ies?.convenioDocPath) await removerDocConvenio(ies.convenioDocPath);
    await prisma.institution.update({ where: { id: params.id }, data: { convenioDocPath: null, convenioDocNome: null, convenioDocEm: null } });
    return NextResponse.json({ ok: true });
  } catch (e) { return handleApiError(e, "CONVENIO_DOC_DELETE"); }
}
