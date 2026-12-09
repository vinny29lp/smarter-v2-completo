import { describe, it, expect } from "vitest";
import { disponibilidade, municipioPublico, fichaPublica } from "./publico";

const linha = { codigoIbge: "3550308", nome: "Taubaté", uf: "SP", populacao: 310000, empresas: 9000, potencial: "ALTO" as const, capacidade: 1, ocupadas: 0, vagas: 1, situacao: "LIVRE" as const };

describe("territorio publico", () => {
  it("rotula a disponibilidade", () => {
    expect(disponibilidade("LIVRE", 1)).toBe("Disponível: 1 vaga livre");
    expect(disponibilidade("PARCIAL", 2)).toBe("Parcialmente ocupada: 2 vagas livres");
    expect(disponibilidade("LOTADO", 0)).toBe("Indisponível");
  });
  it("município público não carrega campos financeiros", () => {
    const r: any = municipioPublico({ ...linha, estimativa: { resultadoMensal: 9999 }, pibMil: 5, crescimentoPct: 2 } as any);
    expect(Object.keys(r).sort()).toEqual(["capacidade", "codigoIbge", "disponibilidade", "empresas", "nome", "ocupadas", "populacao", "potencial", "situacao", "uf", "vagas"]);
  });
  it("ficha pública conta ocupações e não identifica ninguém", () => {
    const f: any = fichaPublica({
      ...linha, subareasTipo: "bairro",
      ocupacoes: [{ tipo: "ATIVA", quem: "Smarter X", franchiseId: "f1" }, { tipo: "RESERVADA", quem: "Reservada: Fulano", leadId: "l1" }] as any,
      subareas: [{ id: "1", nome: "Centro", tipo: "bairro", populacao: 100, pctDaCidade: 1, status: "RESERVADA", quem: "Fulano" } as any],
    });
    expect(f.unidadesAtivas).toBe(1);
    expect(f.reservasEmNegociacao).toBe(1);
    expect(JSON.stringify(f)).not.toMatch(/Smarter X|Fulano|f1|l1/);
    expect(f.bairros[0].rotulo).toBe("Reservado (em negociação)");
  });
});
