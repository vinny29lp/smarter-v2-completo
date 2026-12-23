import { describe, it, expect } from "vitest";
import { statusPassos, rotaLiberadaNoTreino, PASSOS } from "./regras";

const fatos = (manual: Record<string, unknown>) => statusPassos({
  franchise: { endereco: "Rua A, 100", cep: "12000-000", cidade: "Taubaté", uf: "SP", whatsapp: "12999990000" },
  regioes: [{ cidade: "Taubaté", uf: "SP" }], passosManuais: manual, alizoMapeada: false,
}).passos;

describe("treinamento do sistema", () => {
  it("cobre todas as abas do menu do franqueado", () => {
    const abas = ["", "/hoje", "/mes", "/trilha", "/resultados", "/empresas", "/kit-prospeccao", "/estudantes", "/vagas", "/processos", "/contratos",
      "/assinaturas", "/instituicoes", "/financeiro", "/crm", "/marketing", "/gamificacao", "/equipe", "/alizo", "/treinamentos"];
    const cobertas = new Set(PASSOS.filter(p => p.obrigatorio).map(p => p.acao?.href));
    expect(abas.map(a => "/dashboard" + a).filter(a => !cobertas.has(a))).toEqual([]);
  });
  it("só abre a aba da vez e as já concluídas", () => {
    const p = fatos({ compromisso: true });
    expect(rotaLiberadaNoTreino("/dashboard", p)).toBe(true);
    expect(rotaLiberadaNoTreino("/dashboard/contratos", p)).toBe(false);
    expect(rotaLiberadaNoTreino("/dashboard/hoje", p)).toBe(false);
  });
  it("libera tudo quando só falta apagar os dados de teste", () => {
    const todos = Object.fromEntries(PASSOS.filter(p => p.id !== "limpeza").map(p => [p.id, true]));
    expect(rotaLiberadaNoTreino("/dashboard/financeiro", fatos(todos))).toBe(true);
  });
});
