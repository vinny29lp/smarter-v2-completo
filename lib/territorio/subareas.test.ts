import { describe, it, expect } from "vitest";
import { statusDasSubareas } from "./subareas";

const subs = [
  { id: "1", nome: "Icaraí", tipo: "BAIRRO", populacao: 80_000 },
  { id: "2", nome: "Centro", tipo: "BAIRRO", populacao: 20_000 },
  { id: "3", nome: "São Francisco", tipo: "BAIRRO", populacao: null },
];

describe("status dos bairros", () => {
  it("bairro escolhido por unidade fica ocupado, por lead fica reservado", () => {
    const r = statusDasSubareas(subs, 400_000, [{ bairro: "icarai", tipo: "ATIVA", quem: "Unidade X" }, { bairro: "Centro", tipo: "RESERVADA", quem: "Reservada: Ana" }], false);
    expect(r[0]).toMatchObject({ status: "OCUPADA", quem: "Unidade X" });
    expect(r[1]).toMatchObject({ status: "RESERVADA" });
    expect(r[2].status).toBe("DISPONIVEL");
  });
  it("cidade lotada deixa os bairros livres sem vaga", () => {
    const r = statusDasSubareas(subs, 400_000, [], true);
    expect(r.every((x) => x.status === "SEM_VAGA")).toBe(true);
  });
  it("calcula o percentual da cidade", () => {
    const r = statusDasSubareas(subs, 400_000, [], false);
    expect(r[0].pctDaCidade).toBe(20);
    expect(r[2].pctDaCidade).toBeNull();
  });
});
