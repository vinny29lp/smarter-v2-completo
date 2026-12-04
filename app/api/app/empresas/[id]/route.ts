import { prisma } from "@/lib/prisma";
import { arquivarEmpresa } from "@/lib/lixeira";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { handleApiError } from "@/lib/api-response";
import { soDigitosCnpj, empresaComCnpj, mensagemCnpjDuplicado } from "@/lib/empresas/cnpj";
import { logAudit, getClientIP } from "@/lib/audit";
import { criarAcessoEmpresa } from "@/lib/empresas/acesso";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role || "";
  const franchiseId = session.user.franchiseId;

  const empresa = await prisma.company.findUnique({
    where: { id: params.id },
    include: {
      franchise: true,
      contracts: { include: { student: true, documents: true }, orderBy: { createdAt: "desc" } },
      vacancies: { include: { _count: { select: { applications: true } } }, orderBy: { createdAt: "desc" } },
      crmLeads: { orderBy: { updatedAt: "desc" }, take: 10 },
      financials: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!empresa) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Ownership check for GET: FRANQUEADO só vê empresas da própria unidade,
  // exceto empresas migradas (origem=MIGRADO), que são visíveis a todas.
  if (role !== "FRANQUEADORA" && empresa.franchiseId !== franchiseId && (empresa as any).origem !== "MIGRADO") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ empresa });
  } catch (e) {
    return handleApiError(e, "EMPRESA_ID_GET");
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = session.user.role || "";
  const franchiseId = session.user.franchiseId;
  const body = await req.json();

  // SEC-M05: Ownership check antecipado — aplica-se a TODAS as ações para FRANQUEADO/FUNCIONARIO
  if (role !== "FRANQUEADORA") {
    const existing = await prisma.company.findUnique({ where: { id: params.id }, select: { franchiseId: true } });
    if (!existing || existing.franchiseId !== franchiseId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  // Alterar senha do usuário da empresa — requer FRANQUEADORA ou FRANQUEADO
  if (body.action === "change_password") {
    if (!["FRANQUEADORA", "FRANQUEADO", "FUNCIONARIO"].includes(role)) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
    }
    if (!body.userId || !body.password) {
      return NextResponse.json({ error: "userId e password são obrigatórios" }, { status: 400 });
    }
    // SEC: o userId alvo TEM que ser o usuário desta empresa (params.id). Sem esta amarração,
    // um body.userId arbitrário permitiria trocar a senha de qualquer conta (account takeover).
    const alvo = await prisma.user.findFirst({ where: { id: body.userId, companyId: params.id }, select: { id: true } });
    if (!alvo) {
      return NextResponse.json({ error: "Usuário não encontrado para esta empresa." }, { status: 404 });
    }
    const hash = await bcrypt.hash(body.password, 10);
    await prisma.user.update({ where: { id: alvo.id }, data: { password: hash } });
    return NextResponse.json({ ok: true });
  }

  // Alterar e-mail de login da empresa — requer FRANQUEADORA ou FRANQUEADO
  if (body.action === "change_email") {
    if (!["FRANQUEADORA", "FRANQUEADO", "FUNCIONARIO"].includes(role)) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
    }
    if (!body.userId || !body.email) {
      return NextResponse.json({ error: "userId e email são obrigatórios" }, { status: 400 });
    }
    // SEC: mesma amarração do change_password — vincula o alvo ao usuário desta empresa.
    const alvo = await prisma.user.findFirst({ where: { id: body.userId, companyId: params.id }, select: { id: true } });
    if (!alvo) {
      return NextResponse.json({ error: "Usuário não encontrado para esta empresa." }, { status: 404 });
    }
    await prisma.user.update({ where: { id: alvo.id }, data: { email: body.email } });
    return NextResponse.json({ ok: true });
  }

  // Troca de CNPJ: não pode virar o CNPJ de outra empresa (com ou sem pontuação)
  if (body.cnpj) {
    const dup = await empresaComCnpj(soDigitosCnpj(body.cnpj), params.id);
    if (dup) return NextResponse.json({ error: mensagemCnpjDuplicado(dup, (session.user as any).franchiseId) }, { status: 409 });
  }

  // Atualização geral de dados da empresa: só a equipe (a empresa não pode se aprovar nem alterar o cadastro por aqui)
  if (!["FRANQUEADORA", "FRANQUEADO", "FUNCIONARIO"].includes(role)) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  }
  const eraPendente = body.pendente === false
    ? (await prisma.company.findUnique({ where: { id: params.id }, select: { pendente: true } }))?.pendente === true
    : false;
  const empresa = await prisma.company.update({
    where: { id: params.id },
    data: {
      ...(body.status    !== undefined ? { status: body.status }       : {}),
      ...(body.pendente  !== undefined ? { pendente: body.pendente }   : {}),
      ...(body.name      !== undefined ? { name: body.name }           : {}),
      ...(body.razaoSocial ? { razaoSocial: body.razaoSocial }        : {}),
      ...(body.cnpj      ? { cnpj: body.cnpj }                        : {}),
      ...(body.email     ? { email: body.email }                       : {}),
      ...(body.telefone  ? { telefone: body.telefone }                 : {}),
      ...(body.responsavel ? { responsavel: body.responsavel }         : {}),
      ...(body.cargoResponsavel ? { cargoResponsavel: body.cargoResponsavel } : {}),
      ...(body.cidade    ? { cidade: body.cidade }                     : {}),
      ...(body.uf        ? { uf: body.uf }                             : {}),
      ...(body.endereco  ? { endereco: body.endereco }                 : {}),
      ...(body.setor     ? { setor: body.setor }                       : {}),
      ...(body.site      ? { site: body.site }                         : {}),
    },
  });

  logAudit({
    userId: session.user.id, role, franchiseId: franchiseId || undefined,
    acao: body.status !== undefined ? `EMPRESA_STATUS_${body.status}` : "EMPRESA_EDITADA",
    modulo: "empresas",
    detalhes: `empresa:${params.id} | nome:${empresa.name}`,
    ip: getClientIP(req),
  });

  // Aprovação: já cria o acesso ao portal e manda o e-mail de boas-vindas (se falhar, a aprovação vale e a equipe cria à mão)
  let acesso: { criado: boolean; emailEnviado?: boolean; motivo?: string; mensagem?: string } | undefined;
  if (eraPendente && body.status !== "INATIVA" && body.status !== "PENDENTE") {
    const r = await criarAcessoEmpresa(params.id);
    acesso = r.ok ? { criado: true, emailEnviado: r.emailEnviado } : { criado: false, motivo: r.motivo, mensagem: r.mensagem };
    if (!r.ok && r.motivo !== "ja_existe") console.warn("[aprovar-empresa] acesso não criado:", r.motivo);
  }

  return NextResponse.json({ empresa, acesso });
  } catch (e) {
    return handleApiError(e, "EMPRESA_ID_PATCH");
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "FRANQUEADORA") {
    return NextResponse.json({ error: "Apenas FRANQUEADORA pode excluir empresas" }, { status: 403 });
  }

  const empresa = await prisma.company.findUnique({
    where: { id: params.id },
    include: {
      contracts: true,
      vacancies: true,
    },
  });
  if (!empresa) return NextResponse.json({ error: "Empresa não encontrada" }, { status: 404 });

  // Foto dos dados antes de apagar (empresa + contratos + vagas saem juntos) — ver ESTUDANTE_EXCLUIDO.
  const snapshotEmpresa = {
    id: empresa.id, nome: empresa.name, razaoSocial: (empresa as any).razaoSocial, cnpj: (empresa as any).cnpj,
    email: (empresa as any).email, responsavel: (empresa as any).responsavel, telefone: (empresa as any).telefone,
    cidade: (empresa as any).cidade, uf: (empresa as any).uf, franchiseId: (empresa as any).franchiseId,
    contratos: empresa.contracts.map((c: any) => ({ id: c.id, numero: c.numero, status: c.status, studentId: c.studentId, bolsa: c.bolsa, inicio: c.dataInicio, fim: c.dataFim })),
    vagas: empresa.vacancies.map((v: any) => ({ id: v.id, titulo: v.titulo, status: v.status })),
  };

  await prisma.$transaction(async (tx) => {
    // #27 — cópia completa na lixeira (restaurável por 90 dias) ANTES de apagar
    await arquivarEmpresa(tx, params.id, session.user.id);
    // Delete evaluations linked to contracts
    await tx.evaluation.deleteMany({ where: { contract: { companyId: params.id } } });
    // Delete internship documents linked to contracts
    await tx.internshipDocument.deleteMany({ where: { contract: { companyId: params.id } } });
    // Delete financials linked to contracts
    await tx.financial.deleteMany({ where: { contract: { companyId: params.id } } });
    // Delete contracts
    await tx.contract.deleteMany({ where: { companyId: params.id } });
    // Delete applications for this company's vacancies
    for (const vaga of empresa.vacancies) {
      await tx.application.deleteMany({ where: { vacancyId: vaga.id } });
    }
    // Delete vacancies
    await tx.vacancy.deleteMany({ where: { companyId: params.id } });
    // Delete CRM leads linked to this company
    await tx.crmLead.deleteMany({ where: { companyId: params.id } });
    // Delete financials directly linked to the company (sem contrato)
    await tx.financial.deleteMany({ where: { companyId: params.id } });
    // Delete the user accounts linked to this company
    await tx.user.deleteMany({ where: { companyId: params.id } });
    // Delete the company
    await tx.company.delete({ where: { id: params.id } });
  }, { timeout: 30_000 });

  await logAudit({
    userId: session.user.id,
    role: session.user.role || "",
    acao: "EMPRESA_EXCLUIDA",
    modulo: "empresas",
    detalhes: `snapshot:${JSON.stringify(snapshotEmpresa).slice(0, 3500)}`,
    ip: getClientIP(req),
  });

  return NextResponse.json({ ok: true });
}
