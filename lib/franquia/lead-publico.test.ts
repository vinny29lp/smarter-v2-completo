import { describe, it, expect } from "vitest";
import { validarLeadPublico } from "./lead-publico";

const ok = { nome: "Maria Souza", email: "Maria@Exemplo.com", telefone: "(21) 99999-8888", cidade: "Niterói", uf: "rj", consentimento: true };

describe("validarLeadPublico", () => {
  it("aceita e normaliza", () => {
    const r = validarLeadPublico({ ...ok, utm_source: "facebook", utm_campaign: "franquia_dez" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lead.dados).toMatchObject({ nome: "Maria Souza", email: "maria@exemplo.com", telefone: "21999998888", cidade: "Niterói", estado: "RJ" });
      expect(r.lead.referencia).toBe("página da franquia · facebook / franquia_dez");
    }
  });
  it("exige nome e sobrenome, e-mail, WhatsApp, cidade, UF e consentimento", () => {
    expect(validarLeadPublico({ ...ok, nome: "Maria" }).ok).toBe(false);
    expect(validarLeadPublico({ ...ok, email: "x" }).ok).toBe(false);
    expect(validarLeadPublico({ ...ok, telefone: "123" }).ok).toBe(false);
    expect(validarLeadPublico({ ...ok, cidade: "" }).ok).toBe(false);
    expect(validarLeadPublico({ ...ok, uf: "XX" }).ok).toBe(false);
    expect(validarLeadPublico({ ...ok, consentimento: false }).ok).toBe(false);
  });
  it("honeypot preenchido é robô", () => {
    const r = validarLeadPublico({ ...ok, site: "http://spam" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.robo).toBe(true);
  });
});
