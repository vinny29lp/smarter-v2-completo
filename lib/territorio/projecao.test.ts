import { describe, it, expect } from "vitest";
import { projetar } from "./projecao";

describe("projeção do mapa", () => {
  it("São Paulo fica abaixo e à direita de Manaus", () => {
    const sp = projetar(-23.55, -46.63)!;
    const manaus = projetar(-3.12, -60.02)!;
    expect(sp.y).toBeGreaterThan(manaus.y);
    expect(sp.x).toBeGreaterThan(manaus.x);
  });
  it("sem coordenada ou fora do Brasil não gera pino", () => {
    expect(projetar(null, -46)).toBeNull();
    expect(projetar(48.85, 2.35)).toBeNull();
  });
});
