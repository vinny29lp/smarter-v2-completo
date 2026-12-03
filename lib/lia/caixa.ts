/** Caixa da Lia: tudo que ela recebe e não resolve sozinha (ou resolveu e o admin acompanha). */
import { prisma } from "@/lib/prisma";

export type ContatoTipo = "IES" | "EMPRESA" | "ESTUDANTE" | "OUTRO";

export interface Contato { tipo: ContatoTipo; id: string | null; nome: string | null; franchiseId: string | null; instituicaoId: string | null }

/** Descobre quem escreveu, pelo e-mail: IES, empresa, estudante ou desconhecido. */
export async function identificarContato(email: string): Promise<Contato> {
  const e = (email || "").trim().toLowerCase();
  const vazio: Contato = { tipo: "OUTRO", id: null, nome: null, franchiseId: null, instituicaoId: null };
  if (!e) return vazio;
  const ci = { equals: e, mode: "insensitive" as const };
  const [ies, emp, est] = await Promise.all([
    prisma.institution.findFirst({ where: { OR: [{ email: ci }, { assinanteEmail: ci }] }, select: { id: true, name: true, franchiseId: true } }).catch(() => null),
    prisma.company.findFirst({ where: { email: ci }, select: { id: true, name: true, franchiseId: true } }).catch(() => null),
    prisma.student.findFirst({ where: { email: ci }, select: { id: true, name: true, franchiseId: true } }).catch(() => null),
  ]);
  if (ies) return { tipo: "IES", id: ies.id, nome: ies.name, franchiseId: ies.franchiseId, instituicaoId: ies.id };
  if (emp) return { tipo: "EMPRESA", id: emp.id, nome: emp.name, franchiseId: emp.franchiseId, instituicaoId: null };
  if (est) return { tipo: "ESTUDANTE", id: est.id, nome: est.name, franchiseId: est.franchiseId, instituicaoId: null };
  return vazio;
}

export async function abrirCaixa(d: {
  status: "AGUARDA_HUMANO" | "RESOLVIDA_LIA"; contato: Contato; remetente: string; assunto?: string | null; texto: string;
  messageId?: string | null; envioId?: string | null; franchiseId?: string | null; intencao?: string | null; motivo?: string | null;
  resumoIA?: string | null; rascunhoIA?: string | null; acaoLia?: string | null; instituicaoId?: string | null;
}) {
  const item = await prisma.liaCaixa.create({
    data: {
      status: d.status, contatoTipo: d.contato.tipo, contatoId: d.contato.id, contatoNome: d.contato.nome,
      remetente: d.remetente, assunto: d.assunto?.slice(0, 200) || null, texto: d.texto.slice(0, 4000),
      messageId: d.messageId || null, envioId: d.envioId || null, franchiseId: d.franchiseId || null,
      instituicaoId: d.instituicaoId || d.contato.instituicaoId, intencao: d.intencao || null, motivo: d.motivo || null,
      resumoIA: d.resumoIA?.slice(0, 400) || null, rascunhoIA: d.rascunhoIA?.slice(0, 2000) || null, acaoLia: d.acaoLia || null,
    },
  });
  // O aviso (sino + e-mail) já foi feito por avisarResposta; a tela grande do admin é alimentada por esta caixa.
  return item;
}

export async function pendentesCaixa() {
  return prisma.liaCaixa.count({ where: { status: "AGUARDA_HUMANO" } });
}
