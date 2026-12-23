/** Situação de implantação das unidades novas, para o painel da Franqueadora. */
import { prisma } from "@/lib/prisma";
import { statusUniversidade } from "@/lib/universidade";
import { statusPassos, normalizarRegioes, CHAVE_TREINO_INICIADO } from "@/lib/onboarding/regras";
import { montarEtapas, marcos, type Etapa, type Marco, type FatosImplantacao } from "./acompanhamento-regras";

const DIAS_VISIVEL_APOS_LIBERAR = 60;

export interface UnidadeImplantacao { id: string; nome: string; responsavel: string; liberada: boolean; etapas: Etapa[]; marcos: Marco[] }

export async function unidadesEmImplantacao(): Promise<UnidadeImplantacao[]> {
  const corte = new Date(Date.now() - DIAS_VISIVEL_APOS_LIBERAR * 86_400_000);
  const unidades: any[] = await prisma.franchise.findMany({
    where: {
      AND: [
        { OR: [{ quizObrigatorio: true }, { onboardingObrigatorio: true }] },
        { OR: [{ onboardingConcluidoEm: null }, { onboardingConcluidoEm: { gte: corte } }] },
      ],
    } as any,
    include: { users: { where: { role: "FRANQUEADO" }, take: 1, select: { email: true, lastLoginAt: true } } },
  });
  return Promise.all(unidades.map(async (f) => {
    const user = f.users[0];
    const [lead, tentativas, universidade, abertura] = await Promise.all([
      prisma.franquiaLead.findFirst({ where: { franchiseId: f.id }, select: { contratoAssinadoEm: true, manualEnviadoEm: true } }),
      prisma.treinamentoTentativa.count({ where: { franchiseId: f.id } }),
      user?.email ? statusUniversidade(user.email) : Promise.resolve(null),
      prisma.monthOpening.findFirst({ where: { franchiseId: f.id }, select: { id: true } }),
    ]);
    const passosManuais = (f.onboardingPassos as any) || {};
    const st = statusPassos({ franchise: f, regioes: normalizarRegioes(f.regioesAtuacao), passosManuais, alizoMapeada: false, mesAberto: !!abertura });
    const fatos: FatosImplantacao = {
      contratoAssinadoEm: lead?.contratoAssinadoEm ?? null,
      manualEnviadoEm: lead?.manualEnviadoEm ?? null,
      primeiroAcessoEm: user?.lastLoginAt ?? null,
      universidade, provaTentativas: tentativas, provaAprovadaEm: f.quizAprovadoEm ?? null,
      treinoIniciadoEm: passosManuais[CHAVE_TREINO_INICIADO] ? new Date(passosManuais[CHAVE_TREINO_INICIADO]) : null,
      passos: st.passos, liberadoEm: f.onboardingConcluidoEm ?? null, mesAberto: !!abertura,
    };
    return { id: f.id, nome: f.name, responsavel: f.responsavel, liberada: !!f.onboardingConcluidoEm, etapas: montarEtapas(fatos), marcos: marcos(fatos) };
  }));
}
