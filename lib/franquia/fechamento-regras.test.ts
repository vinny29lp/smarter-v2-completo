import { describe, expect, it } from "vitest";
import { conferirCof, conferirCondicao, conferirTerritorio, leadLiberado, lerCondicoes } from "./fechamento-regras";

const agora = new Date("2027-01-20T12:00:00Z");
const lista = lerCondicoes('[{"codigo":"EXP","valor":6000,"formaPagamento":"Pix à vista","validaAte":"2027-12-31"}]');

describe("condição comercial", () => {
  it("sem configuração nada é aprovado", () => {
    expect(lerCondicoes(undefined)).toEqual([]);
    expect(lerCondicoes("lixo")).toEqual([]);
    expect(conferirCondicao([], { codigo: "EXP", valor: 6000 }, {}, agora).motivos).toEqual(["condicao_nao_aprovada"]);
  });
  it("aceita só o valor aprovado e coerente com o CRM", () => {
    expect(conferirCondicao(lista, { codigo: "EXP", valor: 6000 }, {}, agora).motivos).toEqual([]);
    expect(conferirCondicao(lista, { codigo: "EXP", valor: 5000 }, {}, agora).motivos).toContain("valor_diferente_da_condicao");
    expect(conferirCondicao(lista, { codigo: "EXP", valor: 6000 }, { valor: 17000 }, agora).motivos).toEqual(["valor_diferente_do_crm"]);
    expect(conferirCondicao(lista, { codigo: "EXP", valor: 6000 }, {}, new Date("2028-02-01")).motivos).toEqual(["condicao_vencida"]);
  });
});

describe("COF", () => {
  const v = "07/2026";
  it("exige registro, versão e 10 dias da primeira entrega", () => {
    expect(conferirCof([], v, agora)).toEqual({ ok: false, motivo: "cof_sem_registro" });
    expect(conferirCof([{ versao: "01/2026", em: new Date("2026-01-01") }], v, agora)).toEqual({ ok: false, motivo: "cof_versao_divergente" });
    expect(conferirCof([{ versao: v, em: new Date("2027-01-15T12:00:00Z") }], v, agora)).toMatchObject({ motivo: "aguardando_prazo_cof" });
    expect(conferirCof([{ versao: v, em: new Date("2027-01-10T12:00:00Z") }], v, agora)).toEqual({ ok: true });
  });
});

describe("território", () => {
  const base = { capacidade: 1, ocupacoes: [], bairrosConhecidos: [] as string[] };
  it("cidade pequena", () => {
    expect(conferirTerritorio(base)).toEqual([]);
    expect(conferirTerritorio({ ...base, ocupacoes: [{ bairro: null }] })).toEqual(["territorio_sem_vaga"]);
    expect(conferirTerritorio({ ...base, capacidade: 0 })).toEqual(["territorio_sem_vaga"]);
  });
  it("cidade com várias vagas exige bairro livre", () => {
    const c = { capacidade: 3, bairrosConhecidos: ["Centro", "Icaraí"] };
    expect(conferirTerritorio({ ...c, ocupacoes: [] })).toEqual(["bairro_obrigatorio"]);
    expect(conferirTerritorio({ ...c, ocupacoes: [], bairro: "icarai" })).toEqual([]);
    expect(conferirTerritorio({ ...c, ocupacoes: [{ bairro: "Icaraí" }], bairro: "Icarai" })).toEqual(["territorio_bairro_ocupado"]);
    expect(conferirTerritorio({ ...c, ocupacoes: [{ bairro: null }], bairro: "Centro" })).toEqual(["territorio_demarcacao_indefinida"]);
    expect(conferirTerritorio({ ...c, ocupacoes: [], bairro: "Marte" })).toEqual(["bairro_desconhecido"]);
  });
});

describe("trava por lead do envio automático", () => {
  it("sem lista ninguém é liberado", () => {
    expect(leadLiberado(undefined, "a")).toBe(false);
    expect(leadLiberado("b, c", "a")).toBe(false);
    expect(leadLiberado("b, a", "a")).toBe(true);
    expect(leadLiberado("*", "a")).toBe(true);
  });
});
