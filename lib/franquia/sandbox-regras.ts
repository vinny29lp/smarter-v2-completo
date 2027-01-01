/**
 * Simulação do fechamento de franquia para a Alizo testar o Victor. Tudo em memória/JSON:
 * não toca em leads, território, unidades, Autentique, e-mail nem cobrança. Puro e testável.
 */
import { conferirCof, conferirCondicao, conferirTerritorio, PROJETO_EXPANSAO } from "./fechamento-regras";

export const PREFIXO = "sbx-";
export const CONDICAO_TESTE = { codigo: "SANDBOX-EXPANSAO", valor: 6000, formaPagamento: "Pix à vista (simulado)" };
/** Municípios inexistentes no IBGE, só para a simulação. */
export const TERRITORIOS_TESTE: Record<string, { capacidade: number; ocupacoes: { bairro: string | null }[]; bairros: string[] }> = {
  "9999999": { capacidade: 1, ocupacoes: [], bairros: [] },
  "9999998": { capacidade: 3, ocupacoes: [{ bairro: "Centro" }], bairros: ["Centro", "Jardim"] },
  "9999997": { capacidade: 1, ocupacoes: [{ bairro: null }], bairros: [] },
};

export interface EstadoSandbox {
  linkAt?: string; cadastroAt?: string; cofAt?: string; contractSentAt?: string; signatureValidatedAt?: string;
  unitActivatedAt?: string; pixReconciledAt?: string; envios: number; falharEnvio?: boolean; falhou?: boolean; revisao: string[];
}
export const estadoInicial = (): EstadoSandbox => ({ envios: 0, revisao: [] });

export function situacao(alizoLeadId: string, e: EstadoSandbox) {
  const [status, reviewReasons]: [string, string[]] =
    e.unitActivatedAt ? ["unidade_ativada", []]
    : e.signatureValidatedAt ? ["revisao_humana", ["ativacao_da_unidade_nao_confirmada"]]
    : e.contractSentAt ? ["aguardando_assinatura", []]
    : e.falhou ? ["revisao_humana", ["falha_no_envio"]]
    : e.revisao.length ? ["revisao_humana", e.revisao]
    : [e.cadastroAt ? "pronto_para_pedido" : "aguardando_cadastro", []];
  return {
    alizoLeadId, leadId: `lead_${alizoLeadId}`,
    status, reviewReasons,
    contractId: e.contractSentAt ? `fct_sandbox_${alizoLeadId}` : null,
    contractSentAt: e.contractSentAt ?? null,
    signatureValidatedAt: e.signatureValidatedAt ?? null,
    unitActivatedAt: e.unitActivatedAt ?? null,
    pixReconciledAt: e.pixReconciledAt ?? null,
    closingAllowed: !!(e.contractSentAt && e.signatureValidatedAt && e.pixReconciledAt),
    sandbox: { envios: e.envios },
  };
}

export interface PedidoSandbox { condicao: { projeto: string; codigo: string; valor: number }; territorio: { codigoIbge: string; bairro?: string } }

export function pedir(alizoLeadId: string, e: EstadoSandbox, p: PedidoSandbox, agora: Date): { estado: EstadoSandbox; resposta: ReturnType<typeof situacao> & { availableAt?: string } } {
  const sem = (estado: EstadoSandbox) => ({ estado, resposta: situacao(alizoLeadId, estado) });
  if (e.contractSentAt || e.falhou || !e.cadastroAt) return sem(e); // repetir nunca refaz

  const motivos: string[] = [];
  if (p.condicao.projeto !== PROJETO_EXPANSAO) motivos.push("projeto_nao_reconhecido");
  motivos.push(...conferirCondicao([CONDICAO_TESTE], p.condicao, {}, agora).motivos);
  const cof = conferirCof(e.cofAt ? [{ versao: "sandbox", em: new Date(e.cofAt) }] : [], "sandbox", agora);
  if (!cof.ok && cof.motivo !== "aguardando_prazo_cof") motivos.push(cof.motivo);
  const t = TERRITORIOS_TESTE[p.territorio.codigoIbge];
  if (!t) motivos.push("municipio_inexistente");
  else motivos.push(...conferirTerritorio({ capacidade: t.capacidade, ocupacoes: t.ocupacoes, bairro: p.territorio.bairro, bairrosConhecidos: t.bairros }));

  if (motivos.length) return sem({ ...e, revisao: motivos });
  if (!cof.ok && cof.motivo === "aguardando_prazo_cof") {
    const r = sem({ ...e, revisao: [] });
    return { estado: r.estado, resposta: { ...r.resposta, status: "aguardando_prazo_cof", availableAt: cof.liberadoEm.toISOString() } };
  }
  if (e.falharEnvio) return sem({ ...e, revisao: [], falharEnvio: false, falhou: true });
  return sem({ ...e, revisao: [], contractSentAt: agora.toISOString(), envios: e.envios + 1 });
}

export const ACOES = ["cadastro", "entregar_cof", "avancar_prazo", "falhar_proximo_envio", "assinar", "ativar", "conciliar_pix", "reiniciar"] as const;
export type Acao = (typeof ACOES)[number];

/** Passo que na vida real é feito pelo candidato, pelo Autentique ou pela Matriz. null = fora de ordem. */
export function simular(e: EstadoSandbox, acao: Acao, agora: Date): EstadoSandbox | null {
  const t = agora.toISOString();
  switch (acao) {
    case "reiniciar": return estadoInicial();
    case "falhar_proximo_envio": return { ...e, falharEnvio: true };
    case "cadastro": return e.linkAt ? { ...e, cadastroAt: e.cadastroAt ?? t, revisao: [] } : null;
    case "entregar_cof": return e.linkAt ? { ...e, cofAt: e.cofAt ?? t, revisao: [] } : null;
    case "avancar_prazo": return e.cofAt ? { ...e, cofAt: new Date(agora.getTime() - 11 * 86_400_000).toISOString(), revisao: [] } : null;
    case "assinar": return e.contractSentAt ? { ...e, signatureValidatedAt: e.signatureValidatedAt ?? t } : null;
    case "ativar": return e.signatureValidatedAt ? { ...e, unitActivatedAt: e.unitActivatedAt ?? t } : null;
    case "conciliar_pix": return e.contractSentAt ? { ...e, pixReconciledAt: e.pixReconciledAt ?? t } : null;
  }
}
