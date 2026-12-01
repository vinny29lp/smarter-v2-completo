import { describe, it, expect } from "vitest";
import { limparCidade, chaveCidade, ufValida, variantesCidade, mesmaCidade } from "./regiao";

describe("região", () => {
  it("normaliza cidade", () => {
    expect(limparCidade("Cuiabá/MT")).toBe("Cuiabá");
    expect(chaveCidade("  SÃO  José dos Campos ")).toBe("sao jose dos campos");
    expect(mesmaCidade("Cuité ", "CUITE")).toBe(true);
    expect(mesmaCidade("", "")).toBe(false);
    expect(mesmaCidade("Lorena", "Guaratinguetá")).toBe(false);
  });
  it("valida UF", () => {
    expect(ufValida("sp")).toBe("SP");
    expect(ufValida("GU")).toBeNull();
    expect(ufValida(null)).toBeNull();
  });
  it("variantes com e sem acento", () => {
    expect(variantesCidade("Cuité")).toEqual(["Cuité", "Cuite"]);
    expect(variantesCidade("Lorena")).toEqual(["Lorena"]);
    expect(variantesCidade(null)).toEqual([]);
  });
});
