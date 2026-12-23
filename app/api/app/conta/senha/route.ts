/** POST /api/app/conta/senha — o próprio usuário troca a senha, informando a atual. */
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const id = (session?.user as any)?.id as string | undefined;
    if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!checkRateLimit(id, "trocar_senha", 5, 60_000)) return NextResponse.json({ error: "Muitas tentativas. Aguarde um minuto." }, { status: 429 });
    const { atual, nova } = await req.json().catch(() => ({}));
    if (typeof atual !== "string" || typeof nova !== "string" || nova.length < 8) return NextResponse.json({ error: "A nova senha precisa ter pelo menos 8 caracteres." }, { status: 400 });
    const user = await prisma.user.findUnique({ where: { id }, select: { password: true } });
    if (!user || !(await bcrypt.compare(atual, user.password))) return NextResponse.json({ error: "A senha atual não confere." }, { status: 400 });
    await prisma.user.update({ where: { id }, data: { password: await bcrypt.hash(nova, 10) } });
    return NextResponse.json({ ok: true });
  } catch (e) { return handleApiError(e, "TROCAR_SENHA"); }
}
