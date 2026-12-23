/**
 * Treinamento da Lia: conferência das tarefas práticas e limpeza dos dados de teste.
 * Tudo que a unidade criar DEPOIS de `treino_iniciado_em` é dado de treino e é apagado no final.
 * Trava de segurança: se houver volume incompatível com treino, a limpeza se recusa a apagar.
 */
import { prisma } from "@/lib/prisma";

export type Pratica = "pratica_empresa" | "pratica_crm" | "pratica_vaga" | "pratica_estudante" | "pratica_processo" | "pratica_contrato" | "pratica_instituicao" | "pratica_equipe";

/** A unidade está no meio do treinamento: o que ela criar agora é teste e precisa ser rastreável. */
export async function unidadeEmTreino(franchiseId?: string | null): Promise<boolean> {
  if (!franchiseId || franchiseId === "FRANQUEADORA") return false;
  const f: any = await prisma.franchise.findUnique({ where: { id: franchiseId }, select: { onboardingObrigatorio: true, onboardingConcluidoEm: true, onboardingPassos: true } as any }).catch(() => null);
  return !!f?.onboardingObrigatorio && !f?.onboardingConcluidoEm && !!f?.onboardingPassos?.treino_iniciado_em;
}

/** Limite por tipo: acima disso não é treino, é uso real, e a limpeza não apaga nada. */
export const LIMITE_TREINO_POR_TIPO = 25;

export async function verificarPratica(franchiseId: string, id: Pratica, desde: Date): Promise<{ ok: boolean; detalhe: string }> {
  const f = { franchiseId, createdAt: { gte: desde } };
  let n = 0; let o = "";
  switch (id) {
    case "pratica_empresa": n = await prisma.company.count({ where: f }); o = "uma empresa"; break;
    case "pratica_crm": n = await prisma.crmLead.count({ where: f }); o = "um lead no CRM"; break;
    case "pratica_vaga": n = await prisma.vacancy.count({ where: f }); o = "uma vaga"; break;
    case "pratica_estudante": n = await prisma.student.count({ where: f }); o = "um estudante"; break;
    case "pratica_processo": n = await prisma.application.count({ where: { createdAt: { gte: desde }, vacancy: { franchiseId } } }); o = "um candidato na vaga"; break;
    case "pratica_contrato": n = await prisma.contract.count({ where: f }); o = "um contrato"; break;
    case "pratica_instituicao": n = await prisma.institution.count({ where: f }); o = "uma instituição"; break;
    case "pratica_equipe": n = await prisma.user.count({ where: { ...f, role: "FUNCIONARIO" } }); o = "um colaborador"; break;
  }
  return n > 0 ? { ok: true, detalhe: "Conferido!" } : { ok: false, detalhe: `Ainda não encontrei ${o} criado por você neste treino. Cadastre e clique em Conferir de novo.` };
}

export interface ResumoTreino { empresas: number; leads: number; vagas: number; estudantes: number; candidaturas: number; contratos: number; instituicoes: number; colaboradores: number }

export async function resumoTreino(franchiseId: string, desde: Date): Promise<ResumoTreino> {
  const f = { franchiseId, createdAt: { gte: desde } };
  const [empresas, leads, vagas, estudantes, candidaturas, contratos, instituicoes, colaboradores] = await Promise.all([
    prisma.company.count({ where: f }), prisma.crmLead.count({ where: f }), prisma.vacancy.count({ where: f }),
    prisma.student.count({ where: f }), prisma.application.count({ where: { createdAt: { gte: desde }, vacancy: { franchiseId } } }),
    prisma.contract.count({ where: f }),
    prisma.institution.count({ where: f }),
    prisma.user.count({ where: { ...f, role: "FUNCIONARIO" } }),
  ]);
  return { empresas, leads, vagas, estudantes, candidaturas, contratos, instituicoes, colaboradores };
}

/** Apaga TUDO que a unidade criou desde o início do treino. Devolve o que removeu. */
export async function limparDadosTreino(franchiseId: string, desde: Date): Promise<ResumoTreino> {
  const antes = await resumoTreino(franchiseId, desde);
  const excedeu = Object.values(antes).some(v => v > LIMITE_TREINO_POR_TIPO);
  if (excedeu) throw new Error("Há muitos registros criados desde o início do treino. Para sua segurança a limpeza automática não foi feita; fale com a Smarter.");

  const f = { franchiseId, createdAt: { gte: desde } };
  const [empresas, leads, vagas, estudantes, contratos] = await Promise.all([
    prisma.company.findMany({ where: f, select: { id: true } }),
    prisma.crmLead.findMany({ where: f, select: { id: true } }),
    prisma.vacancy.findMany({ where: f, select: { id: true } }),
    prisma.student.findMany({ where: f, select: { id: true, userId: true } }),
    prisma.contract.findMany({ where: f, select: { id: true } }),
  ]);
  const empId = empresas.map(x => x.id), leadId = leads.map(x => x.id), vagaId = vagas.map(x => x.id),
    estId = estudantes.map(x => x.id), estUserId = estudantes.map(x => x.userId).filter(Boolean) as string[], conId = contratos.map(x => x.id);

  // Contratos de teste podem ter sido criados com empresa/estudante fora da janela? Não: só se vierem do treino. Mas vagas/contratos
  // que apontam para o que será apagado também saem (mesma unidade), para não violar chaves.
  const conExtra = await prisma.contract.findMany({
    where: { franchiseId, OR: [{ companyId: { in: empId } }, { studentId: { in: estId } }] }, select: { id: true },
  });
  const todosContratos = Array.from(new Set([...conId, ...conExtra.map(x => x.id)]));
  const vagaExtra = await prisma.vacancy.findMany({ where: { franchiseId, companyId: { in: empId } }, select: { id: true } });
  const todasVagas = Array.from(new Set([...vagaId, ...vagaExtra.map(x => x.id)]));

  await prisma.$transaction(async tx => {
    await tx.evaluation.deleteMany({ where: { contractId: { in: todosContratos } } });
    await tx.internshipDocument.deleteMany({ where: { contractId: { in: todosContratos } } });
    await tx.financial.deleteMany({ where: { OR: [{ contractId: { in: todosContratos } }, { companyId: { in: empId } }] } });
    await tx.contract.deleteMany({ where: { id: { in: todosContratos } } });
    await tx.application.deleteMany({ where: { OR: [{ vacancyId: { in: todasVagas } }, { studentId: { in: estId } }] } });
    await tx.vacancy.deleteMany({ where: { id: { in: todasVagas } } });
    await tx.discTest.deleteMany({ where: { studentId: { in: estId } } });
    await tx.student.deleteMany({ where: { id: { in: estId } } });
    await tx.user.deleteMany({ where: { id: { in: estUserId }, role: "ESTUDANTE" } });
    await tx.crmTask.deleteMany({ where: { leadId: { in: leadId } } });
    await tx.crmLead.deleteMany({ where: { id: { in: leadId } } });
    await tx.supportCase.deleteMany({ where: { companyId: { in: empId } } });
    await tx.vagaSolicitacao.deleteMany({ where: { companyId: { in: empId } } });
    await tx.user.deleteMany({ where: { companyId: { in: empId }, role: "EMPRESA" } });
    await tx.company.deleteMany({ where: { id: { in: empId } } });
    await tx.institution.deleteMany({ where: f });
    const colaboradores = (await tx.user.findMany({ where: { ...f, role: "FUNCIONARIO" }, select: { id: true } })).map(x => x.id);
    await tx.employee.deleteMany({ where: { userId: { in: colaboradores } } });
    await tx.notification.deleteMany({ where: { userId: { in: colaboradores } } });
    await tx.activityLog.deleteMany({ where: { userId: { in: colaboradores } } });
    await tx.user.deleteMany({ where: { id: { in: colaboradores } } });
  }, { timeout: 30_000 });

  return antes;
}
