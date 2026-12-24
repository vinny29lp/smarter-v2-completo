import { describe, it, expect } from "vitest";
import { contractIdDe, idPixValido, montarEstado, normalizarIdPix } from "./estados";

const d = new Date("2027-01-10T12:00:00Z");
const base = { id: "lead-a", cadastroEm: d, contratoDocId: null, contratoEnviadoEm: null, contratoAssinadoEm: null };
const enviado = { ...base, contratoDocId: "doc-a", contratoEnviadoEm: d };
const assinado = { ...enviado, contratoAssinadoEm: d };
const pixA = { contractId: contractIdDe("lead-a", "doc-a"), em: d };
const pixOutro = { contractId: contractIdDe("lead-b", "doc-b"), em: d };

describe("estados da negociação de franquia", () => {
  it.each([
    ["cadastro sem envio", base, [], false],
    ["contrato enviado", enviado, [], false],
    ["assinatura sem Pix", assinado, [], false],
    ["Pix sem assinatura", enviado, [pixA], false],
    ["confirmações de contratos diferentes", assinado, [pixOutro], false],
    ["assinatura + Pix do mesmo contrato", assinado, [pixA], true],
  ])("%s", (_, lead, pix, fecha) => expect(montarEstado(lead as any, [], pix as any).closingAllowed).toBe(fecha));

  it("o que não ocorreu é null", () => {
    const e = montarEstado(base, [], [pixA]);
    expect([e.contractId, e.contractSentAt, e.signatureValidatedAt, e.pixReconciledAt, e.alizoLeadId]).toEqual([null, null, null, null, null]);
  });
  it("contractId é estável, opaco e muda com outro documento", () => {
    expect(contractIdDe("lead-a", "doc-a")).toMatch(/^fct_[0-9a-f]{24}$/);
    expect(contractIdDe("lead-a", "doc-a")).toBe(contractIdDe("lead-a", "doc-a"));
    expect(contractIdDe("lead-a", "doc-a")).not.toBe(contractIdDe("lead-a", "doc-novo"));
  });
  it("identificador do Pix", () => {
    expect(normalizarIdPix(" e123 456789 ")).toBe("E123456789");
    expect(idPixValido("E123456789")).toBe(true);
    expect(idPixValido("abc")).toBe(false);
  });
});
