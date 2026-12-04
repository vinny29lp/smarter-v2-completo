import { describe, it, expect } from "vitest";
import { fraseRegiao, mensagemWhatsApp, primeiroNome, roteiroLigacao } from "./mensagens";

const ctx = { nome: "Maria Souza", cidade: "Niterói", vagas: 2, populacao: 481_749, empresas: 21_000 };
const CHAVES = ["abertura", "mercado_regiao", "convite_reuniao", "encerramento", "resgate_abertura", "resgate_regiao"];

describe("região na mensagem", () => {
  it("com vaga cita população, empresas e vagas", () => {
    expect(fraseRegiao(ctx)).toContain("2 vagas de unidade");
    expect(fraseRegiao(ctx)).toContain("481.749 habitantes");
  });
  it("vaga no singular", () => {
    expect(fraseRegiao({ ...ctx, vagas: 1 })).toContain("1 vaga de unidade");
  });
  it("sem vaga avisa e oferece região vizinha", () => {
    expect(fraseRegiao({ ...ctx, vagas: 0 })).toContain("limite de unidades");
  });
  it("sem dado não inventa", () => {
    expect(fraseRegiao({ ...ctx, vagas: null })).toBe("");
    expect(fraseRegiao({ nome: "Ana", vagas: 3 })).toBe("");
  });
});

describe("textos do WhatsApp", () => {
  it("todas as chaves da cadência têm texto", () => {
    for (const k of CHAVES) expect(mensagemWhatsApp(k, ctx).length).toBeGreaterThan(40);
  });
  it("usa só o primeiro nome", () => {
    expect(mensagemWhatsApp("abertura", ctx)).toContain("Olá, Maria!");
    expect(mensagemWhatsApp("abertura", ctx)).not.toContain("Souza");
  });
  it("nenhuma mensagem promete retorno, prazo de retorno ou faturamento", () => {
    for (const k of CHAVES) {
      const t = mensagemWhatsApp(k, ctx).toLowerCase();
      expect(t).not.toMatch(/retorno (do|sobre|em)|payback|garant|lucro|sem limite|meses? de retorno|faturamento de/);
    }
  });
  it("menciona a COF onde apresenta condições", () => {
    expect(mensagemWhatsApp("mercado_regiao", ctx)).toContain("COF");
  });
  it("chave desconhecida volta vazio", () => {
    expect(mensagemWhatsApp("nada", ctx)).toBe("");
  });
});

describe("roteiro da ligação", () => {
  it("traz capital da COF e o aviso para não prometer retorno", () => {
    const r = roteiroLigacao(ctx);
    expect(r).toContain("R$ 27,3 mil");
    expect(r).toContain("Não prometa retorno");
    expect(r).toContain("2 vagas");
  });
});

describe("primeiro nome", () => {
  it("arruma CAIXA ALTA e minúsculas, mantém o que já está bem escrito", () => {
    expect(primeiroNome("PAULO HENRIQUE")).toBe("Paulo");
    expect(primeiroNome("joão silva")).toBe("João");
    expect(primeiroNome("ÉRICA SOUZA")).toBe("Érica");
    expect(primeiroNome("Maria Souza")).toBe("Maria");
    expect(primeiroNome("  ")).toBe("");
  });
  it("a mensagem usa o nome arrumado", () => {
    expect(mensagemWhatsApp("abertura", { nome: "PAULO SOUZA" })).toContain("Olá, Paulo!");
  });
});

import { nomeParaSaudacao } from "./mensagens";
describe("nomeParaSaudacao", () => {
  it("usa o primeiro nome de pessoas", () => {
    expect(nomeParaSaudacao("Abel Cavalcante")).toBe("Abel");
    expect(nomeParaSaudacao("MARCELO")).toBe("Marcelo");
    expect(nomeParaSaudacao("andre costa")).toBe("Andre");
    expect(nomeParaSaudacao("Jedson e Nicolas")).toBe("Jedson");
    expect(nomeParaSaudacao("Dr. Marcio")).toBe("Marcio");
  });
  it("não usa nome de empresa, teste ou lixo", () => {
    for (const n of ["EXPRESSO POTENCIA LTDA", "BOA COMPRA SUPERMERCADO LTDA", "dmr educação profissionalizante eirelli epp", "J&LD ensino ltda",
      "46.123.556 TIAGO SOUZA BICUDO", "Não identificado", "felipe teste", "jfjrj", "", "x", "we can provide high-quality leads for your cleaning business"]) {
      expect(nomeParaSaudacao(n)).toBe("");
    }
  });
  it("mensagem de empresa começa só com Olá!", () => {
    const m = mensagemWhatsApp("resgate_abertura", { nome: "EXPRESSO POTENCIA LTDA", cidade: "Baixo Guandu", vagas: 1, populacao: 30674, empresas: 725 });
    expect(m.startsWith("Olá! Aqui é da Smarter")).toBe(true);
    expect(m).not.toContain("Expresso");
  });
  it("mensagem de pessoa continua com o nome", () => {
    expect(mensagemWhatsApp("abertura", { nome: "Camila" }).startsWith("Olá, Camila!")).toBe(true);
  });
});
