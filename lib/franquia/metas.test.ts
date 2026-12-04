import { describe, it, expect } from "vitest";
import { fracaoDoAno, progressoMeta, taxasDoFunil, necessidadeParaMeta, alvosDeTrafego, regioesSemVagaComLeads, TAXAS_PADRAO } from "./metas";

const d = (s: string) => new Date(s + "T12:00:00Z");

describe("progressoMeta", () => {
  it("ano passado e futuro", () => {
    expect(fracaoDoAno(2026, d("2027-03-01"))).toBe(1);
    expect(fracaoDoAno(2027, d("2026-12-03"))).toBe(0);
  });
  it("batida", () => expect(progressoMeta(4, 4, 2027, d("2027-03-01")).status).toBe("batida"));
  it("futura", () => expect(progressoMeta(10, 0, 2027, d("2026-12-03")).status).toBe("futura"));
  it("no ritmo e atrasada no meio do ano", () => {
    const meio = d("2027-07-02");
    expect(progressoMeta(10, 5, 2027, meio).status).toBe("no_ritmo");
    const p = progressoMeta(10, 2, 2027, meio);
    expect(p.status).toBe("atrasada");
    expect(p.restante).toBe(8);
    expect(p.pct).toBe(20);
    expect(p.esperadoAteHoje).toBeCloseTo(5, 0);
  });
  it("meta zero não quebra", () => expect(progressoMeta(0, 0, 2027, d("2027-03-01")).pct).toBe(0));
});

describe("taxasDoFunil", () => {
  it("amostra pequena usa premissa", () => {
    const r = taxasDoFunil({ leads: 10, qualificados: 5, reunioes: 2, vendidos: 1 });
    expect(r.taxas).toEqual(TAXAS_PADRAO);
    expect(Object.values(r.origem).every((o) => o === "premissa")).toBe(true);
  });
  it("amostra suficiente usa observado, por passo", () => {
    const r = taxasDoFunil({ leads: 400, qualificados: 40, reunioes: 10, vendidos: 1 });
    expect(r.taxas.leadParaQualificado).toBeCloseTo(0.1);
    expect(r.origem.leadParaQualificado).toBe("observado");
    expect(r.taxas.qualificadoParaReuniao).toBeCloseTo(0.25);
    expect(r.origem.reuniaoParaVenda).toBe("premissa"); // só 10 reuniões
  });
  it("sem resultado no passo cai na premissa", () => expect(taxasDoFunil({ leads: 400, qualificados: 0, reunioes: 0, vendidos: 0 }).origem.leadParaQualificado).toBe("premissa"));
});

describe("necessidadeParaMeta", () => {
  it("funil padrão: 1 venda = 5 reuniões, 9 qualificados, 90 leads", () => {
    expect(necessidadeParaMeta(1, TAXAS_PADRAO)).toEqual({ reunioes: 5, qualificados: 9, leads: 90 });
  });
  it("nada a vender", () => expect(necessidadeParaMeta(0, TAXAS_PADRAO)).toEqual({ reunioes: 0, qualificados: 0, leads: 0 }));
});

describe("alvosDeTrafego", () => {
  const regs = [
    { codigoIbge: "1", nome: "Grande sem lead", uf: "SP", empresas: 20000, vagas: 4, leadsAtivos: 0 },
    { codigoIbge: "2", nome: "Grande saturada", uf: "SP", empresas: 20000, vagas: 4, leadsAtivos: 30 },
    { codigoIbge: "3", nome: "Pequena", uf: "SP", empresas: 200, vagas: 1, leadsAtivos: 0 },
    { codigoIbge: "4", nome: "Lotada", uf: "SP", empresas: 50000, vagas: 0, leadsAtivos: 3 },
  ];
  it("ordena por mercado/vaga e desconta leads, ignora lotada e pequena", () => {
    const r = alvosDeTrafego(regs);
    expect(r.map((x) => x.nome)).toEqual(["Grande sem lead", "Grande saturada"]);
    expect(r[0].score).toBeGreaterThan(r[1].score);
    expect(r[0].motivo).toContain("nenhum lead ativo");
  });
  it("sem vaga com leads", () => expect(regioesSemVagaComLeads(regs).map((x) => x.nome)).toEqual(["Lotada"]));
});
