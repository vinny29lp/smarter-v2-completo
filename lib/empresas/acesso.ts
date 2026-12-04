/**
 * Cria o acesso (usuário EMPRESA) ao portal e envia o e-mail de boas-vindas com a senha temporária.
 * Usado pelo botão "Criar Acesso" e pela aprovação da empresa.
 */
import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { enviarBoasVindasEmpresa } from "@/lib/email";

export type ResultadoAcesso =
  | { ok: true; userId: string; emailEnviado: boolean }
  | { ok: false; motivo: "empresa_nao_encontrada" | "sem_email" | "ja_existe" | "email_em_uso" | "erro"; mensagem: string };

const appUrl = () => {
  const raw = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "";
  return raw && !raw.includes("localhost") && !raw.includes("127.0.0") ? raw.replace(/\/$/, "") : "https://sistema.smarterestagios.com.br";
};

export async function criarAcessoEmpresa(empresaId: string, opts: { franchiseId?: string | null } = {}): Promise<ResultadoAcesso> {
  try {
    const empresa = await prisma.company.findFirst({
      where: { id: empresaId, ...(opts.franchiseId ? { franchiseId: opts.franchiseId } : {}) },
      include: { users: { select: { id: true } } },
    });
    if (!empresa) return { ok: false, motivo: "empresa_nao_encontrada", mensagem: "Empresa não encontrada." };
    if (!empresa.email) return { ok: false, motivo: "sem_email", mensagem: "Empresa sem e-mail cadastrado. Adicione um e-mail à empresa antes de criar o acesso." };
    if (empresa.users.length > 0) return { ok: false, motivo: "ja_existe", mensagem: "Acesso ao portal já existe para esta empresa." };

    const senha = randomBytes(6).toString("hex") + "S1!";
    const user = await prisma.user.create({
      data: {
        name: empresa.responsavel || empresa.name, email: empresa.email, password: await bcrypt.hash(senha, 12),
        role: "EMPRESA", companyId: empresa.id, franchiseId: empresa.franchiseId, active: true,
      },
    });

    let emailEnviado = false;
    try {
      emailEnviado = await enviarBoasVindasEmpresa({
        email: empresa.email, nomeEmpresa: empresa.name, nomeResponsavel: empresa.responsavel || empresa.name, senha, loginUrl: appUrl(),
      });
    } catch (e) {
      console.warn("[acesso-empresa] falha ao enviar boas-vindas:", e);
    }
    return { ok: true, userId: user.id, emailEnviado };
  } catch (err: any) {
    if (err?.code === "P2002" && err?.meta?.target?.includes("email")) return { ok: false, motivo: "email_em_uso", mensagem: "E-mail já está em uso no sistema." };
    return { ok: false, motivo: "erro", mensagem: err?.message || "Erro ao criar acesso." };
  }
}
