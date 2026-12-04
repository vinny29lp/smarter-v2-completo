import { describe, it, expect } from "vitest";
import { normalizarUF, resolverLocal } from "./local";

const munis = [
  { codigoIbge: "3549904", nome: "São José do Rio Preto", uf: "SP" },
  { codigoIbge: "3304557", nome: "Rio de Janeiro", uf: "RJ" },
  { codigoIbge: "3303302", nome: "Niterói", uf: "RJ" },
  { codigoIbge: "3550308", nome: "São Paulo", uf: "SP" },
  { codigoIbge: "2111300", nome: "São Luís", uf: "MA" },
  { codigoIbge: "4202008", nome: "Bom Jesus", uf: "SC" },
  { codigoIbge: "2602605", nome: "Bom Jesus", uf: "PE" },
];

describe("UF do lead", () => {
  it("aceita sigla e nome por extenso", () => {
    expect(normalizarUF("rj")).toBe("RJ");
    expect(normalizarUF("Rio de Janeiro")).toBe("RJ");
    expect(normalizarUF("Espírito Santo")).toBe("ES");
    expect(normalizarUF("Distrito Federal")).toBe("DF");
  });
  it("lixo vira null", () => {
    expect(normalizarUF("GU")).toBeNull();
    expect(normalizarUF("")).toBeNull();
    expect(normalizarUF(null)).toBeNull();
  });
});

describe("local do lead", () => {
  it("código do IBGE no campo cidade", () => {
    expect(resolverLocal("3549904", "SP", munis)?.nome).toBe("São José do Rio Preto");
    expect(resolverLocal("9999999", "SP", munis)).toBeNull();
  });
  it("nome + estado por extenso", () => {
    expect(resolverLocal("Rio de Janeiro", "Rio de Janeiro", munis)?.codigoIbge).toBe("3304557");
  });
  it("cidade com /UF embutida", () => {
    expect(resolverLocal("Niterói/RJ", null, munis)?.codigoIbge).toBe("3303302");
  });
  it("sem UF só resolve quando o nome é único", () => {
    expect(resolverLocal("Niterói", null, munis)?.codigoIbge).toBe("3303302");
    expect(resolverLocal("Bom Jesus", null, munis)).toBeNull();
  });
  it("vazio não resolve", () => {
    expect(resolverLocal("", "SP", munis)).toBeNull();
  });
});
