import { describe, it, expect } from "vitest";
import { trilhaEmpresa } from "./trilha";

const base = { temAcesso: false, vagas: 0, contratosAtivos: 0 };

describe("trilhaEmpresa", () => {
  it("empresa recém-cadastrada: pendente, próxima etapa é a aprovação", () => {
    const t = trilhaEmpresa({ ...base, pendente: true, status: "PENDENTE" });
    expect(t.feitas).toBe(0);
    expect(t.proxima?.chave).toBe("aprovacao");
    expect(t.total).toBe(5);
  });
  it("aprovada sem contrato: próxima etapa é o contrato", () => {
    const t = trilhaEmpresa({ ...base, pendente: false, status: "ATIVA", cpsStatus: "NAO_GERADO" });
    expect(t.feitas).toBe(1);
    expect(t.proxima?.chave).toBe("contrato");
  });
  it("contrato só conta como feito quando assinado", () => {
    expect(trilhaEmpresa({ ...base, cpsStatus: "AGUARDANDO_ASSINATURA" }).etapas[1].feita).toBe(false);
    expect(trilhaEmpresa({ ...base, cpsStatus: "ASSINADO" }).etapas[1].feita).toBe(true);
  });
  it("empresa inativa não conta como aprovada", () => {
    expect(trilhaEmpresa({ ...base, pendente: false, status: "INATIVA" }).etapas[0].feita).toBe(false);
  });
  it("trilha completa: 100% e sem próxima etapa", () => {
    const t = trilhaEmpresa({ pendente: false, status: "ATIVA", cpsStatus: "ASSINADO", temAcesso: true, vagas: 2, contratosAtivos: 1 });
    expect(t.percentual).toBe(100);
    expect(t.proxima).toBeNull();
  });
  it("empresa antiga sem contrato assinado aparece parada no contrato mesmo com estagiários", () => {
    const t = trilhaEmpresa({ pendente: false, status: "ATIVA", cpsStatus: "NAO_GERADO", temAcesso: true, vagas: 1, contratosAtivos: 3 });
    expect(t.feitas).toBe(4);
    expect(t.proxima?.chave).toBe("contrato");
  });
});
