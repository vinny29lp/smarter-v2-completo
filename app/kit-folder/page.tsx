import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { ImprimirBotao } from "./ImprimirBotao";
import { FolderView } from "./FolderView";

export const dynamic = "force-dynamic";

const rawUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
const APP_URL = rawUrl && !rawUrl.includes("localhost") && !rawUrl.includes("127.0.0") ? rawUrl.replace(/\/$/, "") : "https://sistema.smarterestagios.com.br";

export default async function FolderPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!["FRANQUEADORA", "FRANQUEADO", "FUNCIONARIO"].includes(session.user.role || "")) redirect("/dashboard");
  const franchiseId = (session.user as any).franchiseId as string | undefined;
  const f = franchiseId ? await prisma.franchise.findUnique({ where: { id: franchiseId }, select: { name: true, cidade: true, uf: true, whatsapp: true, telefone: true, email: true, instagram: true } }) : null;
  const ref = franchiseId ? `?ref=${franchiseId}` : "";
  const opts = { width: 640, margin: 0, errorCorrectionLevel: "M" as const, color: { dark: "#0D2B5C", light: "#FFFFFF" } };
  const [qrCadastro, qrApresentacao] = await Promise.all([
    QRCode.toDataURL(`${APP_URL}/cadastro/empresa${ref}`, opts),
    QRCode.toDataURL(`${APP_URL}/parceria${ref}`, opts),
  ]);
  const contato = f ? [f.whatsapp || f.telefone, f.email, f.instagram].filter((c): c is string => !!c) : [];
  return (
    <div style={{ background: "#e2e8f0", padding: "8mm 0" }}>
      <div className="no-print" style={{ maxWidth: "210mm", margin: "0 auto 10px", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <ImprimirBotao />
        <span style={{ fontSize: 12, color: "#475569" }}>2 páginas A4 (frente e verso). Na impressão, escolha “Frente e verso” e ative “Gráficos de segundo plano”.</span>
      </div>
      <FolderView
        unidade={f ? { nome: f.name, cidade: f.cidade, uf: f.uf, contato } : null}
        qrCadastro={qrCadastro}
        qrApresentacao={qrApresentacao}
      />
    </div>
  );
}
