import { describe, it, expect } from "vitest";
import { capacidade, vagasLivres, situacao, crescimentoAnualPct, potencial, estimativaPorUnidade } from "./capacidade";

describe("capacidade por habitantes", () => {
  it("1 unidade a cada 200 mil, mínimo 1", () => {
    expect(capacidade(19_000)).toBe(1);
    expect(capacidade(199_999)).toBe(1);
    expect(capacidade(200_000)).toBe(1);
    expect(capacidade(399_999)).toBe(1);
    expect(capacidade(400_000)).toBe(2);
    expect(capacidade(6_211_223)).toBe(31);
  });
  it("sem população não há capacidade", () => {
    expect(capacidade(null)).toBe(0);
    expect(capacidade(0)).toBe(0);
  });
  it("vagas livres nunca ficam negativas", () => {
    expect(vagasLivres(600_000, 1)).toBe(2);
    expect(vagasLivres(50_000, 3)).toBe(0);
  });
  it("situação do território", () => {
    expect(situacao(50_000, 0)).toBe("LIVRE");
    expect(situacao(50_000, 1)).toBe("LOTADO");
    expect(situacao(900_000, 1)).toBe("PARCIAL");
    expect(situacao(900_000, 4)).toBe("LOTADO");
    expect(situacao(null, 0)).toBe("SEM_DADOS");
  });
});

describe("crescimento e potencial", () => {
  it("crescimento anual composto 2010→2022", () => {
    expect(crescimentoAnualPct(6_320_446, 6_211_223)).toBeLessThan(0);
    expect(crescimentoAnualPct(6_876, 19_128)).toBeGreaterThan(8);
    expect(crescimentoAnualPct(null, 100)).toBeNull();
  });
  it("potencial considera tamanho e crescimento", () => {
    expect(potencial(10_000, 0)).toBe("ALTO");
    expect(potencial(3_000, 0)).toBe("MEDIO");
    expect(potencial(3_200, -1)).toBe("MEDIO");
    expect(potencial(3_000, -1)).toBe("BAIXO");
    expect(potencial(2_100, 2)).toBe("MEDIO");
    expect(potencial(500, null)).toBe("BAIXO");
  });
  it("estimativa por unidade divide o mercado pela capacidade", () => {
    const uma = estimativaPorUnidade(10_000, 150_000);
    const quatro = estimativaPorUnidade(40_000, 800_000);
    expect(uma.empresasQueContratam).toBe(200);
    expect(quatro.empresasQueContratam).toBe(200);
    expect(uma.estagiarios).toBe(400);
    expect(uma.receitaMensal).toBe(56_000);
    expect(uma.resultadoMensal).toBe(400 * (140 - 13));
  });
});

import { projecaoRede, ltvContrato } from "./capacidade";

describe("projeção de vendas e LTV", () => {
  const p = { vendasAno: 24, taxaFranquia: 11_000, contratosPorUnidade: 10, mesesVida: 60 };
  it("recorrência por unidade = R$250 + R$13 por contrato", () => {
    expect(projecaoRede(p, 5800).recorrenciaMensalPorUnidade).toBe(380);
  });
  it("receita do ano 1 conta 6 meses de recorrência; no regime, 12", () => {
    const r = projecaoRede(p, 5800);
    expect(r.receitaTaxasAno).toBe(264_000);
    expect(r.receitaAno1).toBe(264_000 + 24 * 380 * 6);
    expect(r.receitaAnualRegime).toBe(264_000 + 24 * 380 * 12);
  });
  it("LTV da unidade = taxa + recorrência × meses", () => {
    expect(projecaoRede(p, 5800).ltvUnidade).toBe(11_000 + 380 * 60);
  });
  it("anos para preencher depende do ritmo", () => {
    expect(projecaoRede(p, 240).anosParaPreencher).toBe(10);
    expect(projecaoRede({ ...p, vendasAno: 0 }, 240).anosParaPreencher).toBeNull();
  });
  it("LTV do contrato", () => {
    expect(ltvContrato(121.59, 14.6)).toBe(1775);
  });
});
