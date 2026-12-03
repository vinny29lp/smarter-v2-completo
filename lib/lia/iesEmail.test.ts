import { describe, it, expect } from "vitest";
import { dizJaTerConvenio, lerDecisaoIES, convenioConfirmado } from "./iesEmail";

describe("IES por e-mail", () => {
  it("detecta convênio já existente", () => {
    expect(dizJaTerConvenio("Bom dia! Já temos convênio entre as instituições.")).toBe(true);
    expect(dizJaTerConvenio("O convênio já existente continua vigente")).toBe(true);
  });
  it("não confunde negação", () => {
    expect(dizJaTerConvenio("Não temos convênio com vocês ainda")).toBe(false);
    expect(dizJaTerConvenio("Não tenho conhecimento a respeito deste convênio. Preciso de mais informação.")).toBe(false);
  });
  it("lê decisão da IA e força humano em intenções que exigem", () => {
    const d = lerDecisaoIES('```json\n{"intencao":"pede_documento","precisaHumano":false,"resumo":"quer CNPJ","resposta":"ok"}\n```');
    expect(d?.intencao).toBe("pede_documento");
    expect(d?.precisaHumano).toBe(true);
    expect(lerDecisaoIES('{"intencao":"ja_possui_convenio","precisaHumano":false}')?.precisaHumano).toBe(false);
    expect(lerDecisaoIES("lixo")).toBeNull();
    expect(lerDecisaoIES('{"intencao":"xyz"}')?.intencao).toBe("outro");
  });
  it("status confirmados", () => {
    expect(convenioConfirmado("JA_POSSUI")).toBe(true);
    expect(convenioConfirmado("FIRMADO")).toBe(true);
    expect(convenioConfirmado("PENDENTE")).toBe(false);
  });
});
