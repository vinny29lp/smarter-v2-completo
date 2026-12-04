import { describe, it, expect } from "vitest";
import { cidadeBonita, ehCelularBR, celularDoLead, passoDevidoEmpresa, atendimentoAssumido, mensagemEmpresa, nomeEmpresaCurto, nomeEmpresaValido, TOTAL_PASSOS_EMPRESA } from "./whatsapp-empresas-regras";

const d = (s: string) => new Date(s + "T12:00:00Z");

describe("celular x fixo", () => {
  it("aceita celular com e sem DDI/máscara", () => {
    expect(ehCelularBR("(31) 98765-4321")).toBe(true);
    expect(ehCelularBR("+55 31 98765-4321")).toBe(true);
    expect(ehCelularBR("5531987654321")).toBe(true);
  });
  it("recusa fixo, vazio e curto", () => {
    expect(ehCelularBR("(31) 3345-6789")).toBe(false);
    expect(ehCelularBR("553133456789")).toBe(false);
    expect(ehCelularBR("")).toBe(false);
    expect(ehCelularBR(null)).toBe(false);
    expect(ehCelularBR("98765")).toBe(false);
  });
  it("escolhe o primeiro número que é celular", () => {
    expect(celularDoLead("(31) 3345-6789", "(31) 98765-4321")).toBe("(31) 98765-4321");
    expect(celularDoLead("(31) 3345-6789", "(31) 3345-0000")).toBeNull();
  });
});

describe("cadência de 3 passos", () => {
  it("começa pelo 1", () => expect(passoDevidoEmpresa(0, null, d("2026-12-07"))).toBe(1));
  it("passo 2 só depois de 7 dias", () => {
    expect(passoDevidoEmpresa(1, d("2026-12-07"), d("2026-12-13"))).toBeNull();
    expect(passoDevidoEmpresa(1, d("2026-12-07"), d("2026-12-14"))).toBe(2);
  });
  it("passo 3 só depois de 14 dias do segundo", () => {
    expect(passoDevidoEmpresa(2, d("2026-12-14"), d("2026-12-27"))).toBeNull();
    expect(passoDevidoEmpresa(2, d("2026-12-14"), d("2026-12-28"))).toBe(3);
  });
  it("termina no 3", () => {
    expect(TOTAL_PASSOS_EMPRESA).toBe(3);
    expect(passoDevidoEmpresa(3, d("2026-12-28"), d("2027-03-01"))).toBeNull();
  });
});

describe("atendimento assumido", () => {
  it("contato depois do envio para a Lia", () => expect(atendimentoAssumido(d("2026-12-09"), d("2026-12-07"))).toBe(true));
  it("contato antes do envio não conta", () => expect(atendimentoAssumido(d("2026-12-01"), d("2026-12-07"))).toBe(false));
  it("sem contato", () => expect(atendimentoAssumido(null, d("2026-12-07"))).toBe(false));
});

describe("textos", () => {
  const c = { empresa: "Padaria Pão Quente", contato: "MARIA SILVA", unidadeCidade: "Lorena", link: "https://x/parceria?ref=1" };
  it("passo 1 cita a empresa, a unidade, o link e o descadastro", () => {
    const m = mensagemEmpresa(1, c);
    expect(m).toContain("Olá, Maria!");
    expect(m).toContain("Padaria Pão Quente");
    expect(m).toContain("unidade Lorena");
    expect(m).toContain("https://x/parceria?ref=1");
    expect(m).toContain("não receber mensagens");
  });
  it("sem contato usa saudação simples", () => expect(mensagemEmpresa(2, { empresa: "ABC" }).startsWith("Olá! ")).toBe(true));
  it("nenhum texto promete economia, prazo ou retorno", () => {
    for (const p of [1, 2, 3]) expect(mensagemEmpresa(p, c)).not.toMatch(/\d+\s?%|econom|garant|retorno em|menor custo/i);
  });
  it("passo inválido devolve vazio e cabe na Alizo", () => {
    expect(mensagemEmpresa(9, c)).toBe("");
    for (const p of [1, 2, 3]) expect(mensagemEmpresa(p, c).length).toBeLessThan(2000);
  });
});

describe("cidadeBonita", () => {
  it("converte CAIXA ALTA e mantém o que já está bom", () => {
    expect(cidadeBonita("PEDERNEIRAS")).toBe("Pederneiras");
    expect(cidadeBonita("SÃO JOSÉ DOS CAMPOS")).toBe("São José dos Campos");
    expect(cidadeBonita("Belo Horizonte")).toBe("Belo Horizonte");
  });
});

describe("nome da empresa na mensagem", () => {
  it("tira espaços sobrando", () => expect(nomeEmpresaCurto("Moda ")).toBe("Moda"));
  it("mantém nomes normais, mesmo com hífen", () => expect(nomeEmpresaCurto("CP - Coletores Pederneiras")).toBe("CP - Coletores Pederneiras"));
  it("corta descrição longa no primeiro separador", () => {
    expect(nomeEmpresaCurto("WI Serviços /Fabricação de Equipamentos para Caldeira Alta e baixa Pressão, Caldeiraria,Manutenção")).toBe("WI Serviços");
  });
  it("corta no limite quando não há separador", () => expect(nomeEmpresaCurto("Empresa de Transportes Rodoviarios de Cargas Pesadas e Perigosas do Sul").length).toBeLessThanOrEqual(45));
  it("a mensagem usa o nome curto", () => expect(mensagemEmpresa(1, { empresa: "Moda " })).toContain("para a Moda?"));
  it("nome com menos de 3 letras é inválido", () => {
    expect(nomeEmpresaValido("Am")).toBe(false);
    expect(nomeEmpresaValido("3M")).toBe(false);
    expect(nomeEmpresaValido("LCJ Group")).toBe(true);
  });
});
