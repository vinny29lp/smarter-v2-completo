import { describe, it, expect } from "vitest";
import { acharMunicipio, vinculosDaUnidade, unidadeDeTeste } from "./vinculo";

const munis = [
  { codigoIbge: "5103403", nome: "Cuiabá", uf: "MT" },
  { codigoIbge: "3550308", nome: "São Paulo", uf: "SP" },
  { codigoIbge: "3549805", nome: "São José dos Campos", uf: "SP" },
  { codigoIbge: "3304557", nome: "Rio de Janeiro", uf: "RJ" },
  { codigoIbge: "2504801", nome: "Cuité", uf: "PB" },
];

describe("vínculo unidade → município", () => {
  it("ignora acento, caixa e sufixo /UF", () => {
    expect(acharMunicipio("Cuiabá/MT", "MT", munis)?.codigoIbge).toBe("5103403");
    expect(acharMunicipio("cuiaba", "mt", munis)?.codigoIbge).toBe("5103403");
    expect(acharMunicipio("RIo de Janeiro", "RJ", munis)?.codigoIbge).toBe("3304557");
  });
  it("não casa cidade de outro estado nem texto solto", () => {
    expect(acharMunicipio("Cuiabá", "SP", munis)).toBeNull();
    expect(acharMunicipio("Rua Leandro Pinto agua santa", "", munis)).toBeNull();
  });
  it("usa as regiões de atuação antes do cadastro", () => {
    const v = vinculosDaUnidade(
      { id: "1", name: "SJC", cidade: "Vila Adyana", uf: "SP", regioesAtuacao: [{ uf: "SP", cidade: "São José dos Campos" }] },
      munis,
    );
    expect(v).toEqual([{ codigoIbge: "3549805", bairro: null }]);
  });
  it("sem regiões cai para cidade/UF do cadastro", () => {
    const v = vinculosDaUnidade({ id: "2", name: "Cuité/PB", cidade: "Cuité", uf: "PB", regioesAtuacao: null }, munis);
    expect(v).toEqual([{ codigoIbge: "2504801", bairro: null }]);
  });
  it("guarda o bairro e não duplica", () => {
    const v = vinculosDaUnidade(
      { id: "3", name: "RJ", cidade: "Rio de Janeiro", uf: "RJ", regioesAtuacao: [{ cidade: "Rio de Janeiro", bairro: "Tijuca" }, { cidade: "Rio de Janeiro", bairro: "Tijuca" }] },
      munis,
    );
    expect(v).toEqual([{ codigoIbge: "3304557", bairro: "Tijuca" }]);
  });
  it("unidade de ensaio/teste não ocupa território", () => {
    expect(unidadeDeTeste("Smarter Ensaio Niterói")).toBe(true);
    expect(unidadeDeTeste("Usuario Teste")).toBe(true);
    expect(unidadeDeTeste("Unidade Montes Claros/MG")).toBe(false);
    expect(vinculosDaUnidade({ id: "4", name: "Usuario Teste", cidade: "Cuité", uf: "PB", regioesAtuacao: null }, munis)).toEqual([]);
  });
});
