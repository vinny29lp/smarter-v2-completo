import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { ImprimirBotao } from "./ImprimirBotao";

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
  const [qrParceria, qrCadastro] = await Promise.all([
    QRCode.toDataURL(`${APP_URL}/parceria${ref}`, { width: 520, margin: 1 }),
    QRCode.toDataURL(`${APP_URL}/cadastro/empresa${ref}`, { width: 520, margin: 1 }),
  ]);
  const contato = [f?.whatsapp || f?.telefone, f?.email, f?.instagram].filter(Boolean);
  return (
    <div className="folder">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print { .no-print { display: none !important; } body { background: #fff !important; } }
        .folder { max-width: 190mm; margin: 0 auto; font-family: Arial, Helvetica, sans-serif; color: #0f172a; }
        .folder h1 { font-size: 30px; margin: 0 0 6px; color: #0f2a5e; }
        .folder h2 { font-size: 15px; margin: 0 0 4px; color: #0f2a5e; }
        .folder .topo { background: #0f2a5e; color: #fff; border-radius: 14px; padding: 22px 26px; }
        .folder .topo p { margin: 4px 0 0; color: #cbd5e1; font-size: 14px; }
        .folder ul { margin: 14px 0; padding-left: 20px; font-size: 14px; line-height: 1.7; }
        .folder .qrs { display: flex; gap: 18px; margin-top: 18px; }
        .folder .qr { flex: 1; border: 2px solid #0f2a5e; border-radius: 14px; padding: 14px; text-align: center; }
        .folder .qr img { width: 100%; max-width: 62mm; }
        .folder .qr p { margin: 4px 0 0; font-size: 12px; color: #475569; }
        .folder .rodape { margin-top: 18px; padding-top: 12px; border-top: 3px solid #f5c400; font-size: 13px; }
      `}</style>
      <div className="no-print" style={{ margin: "12px 0" }}><ImprimirBotao /></div>
      <div className="topo">
        <h1 style={{ color: "#fff" }}>Estagiários para a sua empresa, sem burocracia</h1>
        <p>Smarter Estágios{f ? ` — unidade ${f.name}` : ""}</p>
      </div>
      <ul>
        <li>Selecionamos candidatos e a empresa escolhe quem quer entrevistar.</li>
        <li>Cuidamos do contrato, do seguro e do acompanhamento do estagiário.</li>
        <li>Tudo conforme a Lei do Estágio (Lei nº 11.788/2008).</li>
        <li>Cadastro rápido, sem custo para cadastrar.</li>
      </ul>
      <div className="qrs">
        <div className="qr"><h2>Conheça como funciona</h2><img src={qrParceria} alt="QR code da apresentação" /><p>Aponte a câmera do celular</p></div>
        <div className="qr"><h2>Cadastre sua empresa</h2><img src={qrCadastro} alt="QR code do cadastro" /><p>Leva cerca de 2 minutos</p></div>
      </div>
      <div className="rodape">
        <strong>Fale com a gente{f ? ` — ${f.cidade}/${f.uf}` : ""}</strong>
        <div style={{ marginTop: 4 }}>{contato.length ? contato.join("  ·  ") : "sistema.smarterestagios.com.br"}</div>
      </div>
    </div>
  );
}
