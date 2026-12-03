import { describe, it, expect } from "vitest";
import { fichaTexto } from "./ficha";

const base = {
  nome: "Niterói", uf: "RJ", populacao: 481749, empresas: 21000, crescimentoPct: 0.1, capacidade: 2, vagas: 1,
  situacao: "PARCIAL", potencial: "ALTO",
  estimativa: { empresasQueContratam: 210, estagiarios: 420, receitaMensal: 58800, resultadoMensal: 53340 },
};

describe("texto da ficha", () => {
  it("traz cidade, vagas e ressalva de estimativa", () => {
    const t = fichaTexto(base);
    expect(t).toContain("Niterói/RJ");
    expect(t).toContain("Cabem 2 unidade(s)");
    expect(t).toContain("sem garantia");
  });
  it("com bairro mostra situação e % da cidade", () => {
    const t = fichaTexto({ ...base, subarea: { nome: "Icaraí", tipo: "BAIRRO", populacao: 80000, pctDaCidade: 16.6, status: "OCUPADA", quem: "Smarter Niterói" } });
    expect(t).toContain("Icaraí (bairro)");
    expect(t).toContain("já ocupada por outra unidade (Smarter Niterói)");
    expect(t).toContain("16,6% da cidade");
  });
  it("distrito é chamado de distrito", () => {
    const t = fichaTexto({ ...base, nome: "São Paulo", subarea: { nome: "Mooca", tipo: "DISTRITO", populacao: 90000, pctDaCidade: null, status: "DISPONIVEL" } });
    expect(t).toContain("Mooca (distrito)");
    expect(t).toContain("disponível");
  });
});
