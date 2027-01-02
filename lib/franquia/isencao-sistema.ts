/**
 * Isenção da primeira mensalidade do sistema (só quando está na proposta aceita).
 * Registro por unidade em automacao_envios: `detalhe` vazio = ainda não usada; depois guarda a competência
 * em que foi aplicada. Não afeta o seguro por estagiário.
 */
import { prisma } from "@/lib/prisma";

const TIPO = "FRANQUIA_ISENCAO_SISTEMA";

export async function registrarIsencao(franchiseId: string) {
  await prisma.automacaoEnvio.create({ data: { id: `frq_isencao_${franchiseId}`, tipo: TIPO, refId: franchiseId, destinatario: "sistema", canal: "interno" } });
}

/** Unidades isentas na competência informada. */
export async function isentosNaCompetencia(competencia: string): Promise<Set<string>> {
  const rs = await prisma.automacaoEnvio.findMany({ where: { tipo: TIPO, OR: [{ detalhe: null }, { detalhe: competencia }] }, select: { refId: true } });
  return new Set(rs.map((r) => r.refId));
}

export async function marcarIsencaoUsada(franchiseId: string, competencia: string) {
  await prisma.automacaoEnvio.updateMany({ where: { tipo: TIPO, refId: franchiseId, detalhe: null }, data: { detalhe: competencia } });
}
