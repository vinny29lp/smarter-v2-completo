import { describe, it, expect } from "vitest";
import crypto from "crypto";
import { verificarAssinaturaMeta, extrairCamposMeta, limparTelefone, leadgenIdsDoWebhook } from "./meta-leads";

describe("verificarAssinaturaMeta", () => {
  const corpo = '{"a":1}';
  const sig = "sha256=" + crypto.createHmac("sha256", "segredo").update(corpo).digest("hex");
  it("aceita assinatura correta", () => expect(verificarAssinaturaMeta(corpo, sig, "segredo")).toBe(true));
  it("rejeita corpo alterado, segredo errado e cabeçalho ausente", () => {
    expect(verificarAssinaturaMeta('{"a":2}', sig, "segredo")).toBe(false);
    expect(verificarAssinaturaMeta(corpo, sig, "outro")).toBe(false);
    expect(verificarAssinaturaMeta(corpo, null, "segredo")).toBe(false);
    expect(verificarAssinaturaMeta(corpo, "sha256=zz", "segredo")).toBe(false);
  });
});

describe("limparTelefone", () => {
  it("remove +55 e máscara", () => {
    expect(limparTelefone("+55 (21) 99999-8888")).toBe("21999998888");
    expect(limparTelefone("2133334444")).toBe("2133334444");
  });
  it("rejeita lixo", () => {
    expect(limparTelefone("123")).toBeNull();
    expect(limparTelefone(null)).toBeNull();
  });
});

describe("extrairCamposMeta", () => {
  it("mapeia campos padrão e guarda perguntas extras", () => {
    const r = extrairCamposMeta([
      { name: "full_name", values: ["ZZ Fulano de Tal"] },
      { name: "email", values: ["Fulano@Exemplo.com"] },
      { name: "phone_number", values: ["+5521999998888"] },
      { name: "city", values: ["Niterói"] },
      { name: "state", values: ["RJ"] },
      { name: "quanto_voce_tem_para_investir?", values: ["De 30 a 60 mil"] },
    ]);
    expect(r).toMatchObject({ nome: "ZZ Fulano de Tal", email: "fulano@exemplo.com", telefone: "21999998888", cidade: "Niterói", estado: "RJ" });
    expect(r.extras).toEqual([{ pergunta: "quanto voce tem para investir?", resposta: "De 30 a 60 mil" }]);
  });
  it("monta nome de first/last e tolera lixo", () => {
    expect(extrairCamposMeta([{ name: "first_name", values: ["Ana"] }, { name: "last_name", values: ["Lima"] }]).nome).toBe("Ana Lima");
    expect(extrairCamposMeta(null).nome).toBe("");
    expect(extrairCamposMeta([{ name: "email", values: ["nao-e-email"] }]).email).toBeNull();
  });
});

describe("leadgenIdsDoWebhook", () => {
  it("extrai ids únicos de leadgen", () => {
    const corpo = { object: "page", entry: [{ changes: [{ field: "leadgen", value: { leadgen_id: "1" } }, { field: "leadgen", value: { leadgen_id: "1" } }, { field: "feed", value: {} }] }] };
    expect(leadgenIdsDoWebhook(corpo)).toEqual(["1"]);
    expect(leadgenIdsDoWebhook({ object: "user" })).toEqual([]);
  });
});
