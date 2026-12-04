import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { KitClient } from "./KitClient";

export const dynamic = "force-dynamic";

const rawUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
const APP_URL = rawUrl && !rawUrl.includes("localhost") && !rawUrl.includes("127.0.0") ? rawUrl.replace(/\/$/, "") : "https://sistema.smarterestagios.com.br";

export default async function KitProspeccaoPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const role = session.user.role;
  if (!["FRANQUEADORA", "FRANQUEADO", "FUNCIONARIO"].includes(role || "")) redirect("/dashboard");
  const franchiseId = (session.user as any).franchiseId as string | undefined;
  const f = franchiseId ? await prisma.franchise.findUnique({ where: { id: franchiseId }, select: { name: true, cidade: true } }) : null;
  const ref = franchiseId ? `?ref=${franchiseId}` : "";
  return (
    <KitClient
      unidade={f ? { nome: f.name, cidade: f.cidade } : null}
      nomeUsuario={session.user.name || ""}
      linkParceria={`${APP_URL}/parceria${ref}`}
      linkCadastro={`${APP_URL}/cadastro/empresa${ref}`}
    />
  );
}
