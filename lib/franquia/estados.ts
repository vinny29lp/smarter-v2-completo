/** Estados oficiais da negociação de franquia, expostos à Alizo. Puro: sem "@/", testável. */
import { createHash } from "crypto";

export const TIPO_PIX = "FRANQUIA_PIX_CONCILIADO";

/** Identificador estável do contrato, sem expor o id do documento no Autentique. */
export const contractIdDe = (leadId: string, contratoDocId: string) =>
  "fct_" + createHash("sha256").update(`${leadId}:${contratoDocId}`).digest("hex").slice(0, 24);

/** Identificador do Pix no extrato (E2E ou id da transação), sem espaços e em maiúsculas. */
export const normalizarIdPix = (v: unknown) => String(v ?? "").replace(/\s+/g, "").toUpperCase().slice(0, 64);
export const idPixValido = (id: string) => /^[A-Z0-9._-]{8,64}$/.test(id);

export interface LeadEstado {
  id: string;
  cadastroEm: Date | null;
  contratoDocId: string | null;
  contratoEnviadoEm: Date | null;
  contratoAssinadoEm: Date | null;
  /** criação da unidade, quando a assinatura já a ativou */
  unidadeCriadaEm?: Date | null;
}

export interface EstadoNegociacao {
  leadId: string;
  contractId: string | null;
  alizoLeadId: string | null;
  alizoLeadIds: string[];
  cadastroReceivedAt: string | null;
  contractSentAt: string | null;
  signatureValidatedAt: string | null;
  unitActivatedAt: string | null;
  pixReconciledAt: string | null;
  /** true só com contrato enviado, assinatura validada e Pix conciliado do MESMO contrato. */
  closingAllowed: boolean;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** `pix` = conciliações registradas; só conta a do contrato atual do lead. */
export function montarEstado(lead: LeadEstado, alizoLeadIds: string[], pix: Array<{ contractId: string; em: Date }>): EstadoNegociacao {
  const contractId = lead.contratoDocId ? contractIdDe(lead.id, lead.contratoDocId) : null;
  const doContrato = contractId ? pix.filter((p) => p.contractId === contractId).sort((a, b) => a.em.getTime() - b.em.getTime())[0] : undefined;
  const sent = contractId ? iso(lead.contratoEnviadoEm) : null;
  const signed = contractId ? iso(lead.contratoAssinadoEm) : null;
  const paid = iso(doContrato?.em);
  return {
    leadId: lead.id,
    contractId,
    alizoLeadId: alizoLeadIds[0] ?? null,
    alizoLeadIds,
    cadastroReceivedAt: iso(lead.cadastroEm),
    contractSentAt: sent,
    signatureValidatedAt: signed,
    unitActivatedAt: signed ? iso(lead.unidadeCriadaEm) : null,
    pixReconciledAt: paid,
    closingAllowed: !!(sent && signed && paid),
  };
}
