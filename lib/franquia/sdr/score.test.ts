import { describe, it, expect } from "vitest";
import { calcularScore, podeQualificar } from "./score";

const base = { temTelefone: true, temEmail: true, localResolvido: true, vagasNaCidade: 3, origem: "meta_ads", optIn: true };

describe("score do lead", () => {
  it("lead de tráfego pago com contato e vaga na cidade é morno", () => {
    const r = calcularScore(base);
    expect(r.score).toBe(10 + 5 + 5 + 15 + 5);
    expect(r.temperatura).toBe("MORNO");
  });
  it("capital, prazo e perfil esquentam", () => {
    const r = calcularScore({ ...base, qualificacao: { capital: "30k_60k", prazo: "ate_90d", perfil: "empreendedor", dedicacao: "integral" } });
    expect(r.score).toBe(40 + 20 + 10 + 5 + 5);
    expect(r.temperatura).toBe("QUENTE");
  });
  it("cidade sem vaga derruba", () => {
    const r = calcularScore({ ...base, vagasNaCidade: 0 });
    expect(r.score).toBe(10 + 5 + 5 - 25 + 5);
    expect(r.temperatura).toBe("FRIO");
  });
  it("sem consentimento não pontua", () => {
    expect(calcularScore({ ...base, optIn: false })).toMatchObject({ score: 0, temperatura: "FRIO" });
  });
  it("engajamento com a apresentação soma", () => {
    const r = calcularScore({ ...base, apresentacaoAberta: true, cofBaixada: true, visualizacoes: 3 });
    expect(r.score).toBe(40 + 10 + 15 + 5);
  });
  it("nunca passa de 100 nem fica abaixo de 0", () => {
    expect(calcularScore({ ...base, vagasNaCidade: 0, localResolvido: false, temTelefone: false, temEmail: false, origem: null, qualificacao: { capital: "ate_15k" } }).score).toBe(0);
    expect(calcularScore({ ...base, origem: "indicacao", qualificacao: { capital: "acima_60k", prazo: "ate_30d", perfil: "ja_tem_empresa", dedicacao: "integral" }, apresentacaoAberta: true, cofBaixada: true, visualizacoes: 5 }).score).toBe(100);
  });
  it("cada ponto traz o motivo", () => {
    expect(calcularScore(base).motivos).toContain("+15 há vaga de unidade na cidade");
  });
});

describe("pode qualificar", () => {
  it("exige capital compatível, prazo e vaga", () => {
    expect(podeQualificar({ capital: "30k_60k", prazo: "ate_90d" }, 2).ok).toBe(true);
    expect(podeQualificar({ prazo: "ate_90d" }, 2).ok).toBe(false);
    expect(podeQualificar({ capital: "ate_15k", prazo: "ate_30d" }, 2).ok).toBe(false);
    expect(podeQualificar({ capital: "30k_60k" }, 2).motivo).toMatch(/quanto tempo/);
    expect(podeQualificar({ capital: "30k_60k", prazo: "ate_30d" }, 0).motivo).toMatch(/sem vaga/);
  });
  it("vaga desconhecida não bloqueia", () => {
    expect(podeQualificar({ capital: "acima_60k", prazo: "ate_30d" }, null).ok).toBe(true);
  });
});
