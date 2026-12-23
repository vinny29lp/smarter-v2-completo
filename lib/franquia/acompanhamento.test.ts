import { describe, it, expect } from "vitest";
import { montarEtapas, marcos, novidades, resumirNovidades, type FatosImplantacao } from "./acompanhamento-regras";

const vazio: FatosImplantacao = { contratoAssinadoEm: null, manualEnviadoEm: null, primeiroAcessoEm: null, universidade: null,
  provaTentativas: 0, provaAprovadaEm: null, treinoIniciadoEm: null, passos: [], liberadoEm: null, mesAberto: false };

describe("acompanhamento de implantação", () => {
  it("unidade recém-criada não tem nada feito além do contrato", () => {
    const e = montarEtapas({ ...vazio, contratoAssinadoEm: new Date() });
    expect(e.filter(x => x.feito).map(x => x.id)).toEqual(["contrato"]);
  });
  it("resume muitas etapas em uma linha", () => {
    const passos = [1, 2, 3].map(n => ({ id: `passo:${n}`, texto: `Concluiu a etapa “E${n}”` }));
    expect(resumirNovidades([{ id: "prova", texto: "Passou na prova final" }, ...passos])).toEqual(
      ["Passou na prova final", "Concluiu 3 etapas do treinamento do sistema (a mais recente: “E3”)"]);
  });
  it("só conta como novidade o que a Matriz ainda não viu", () => {
    const antes = marcos({ ...vazio, contratoAssinadoEm: new Date(), universidade: { feitos: 3, total: 29, concluido: false } });
    const depois = marcos({ ...vazio, contratoAssinadoEm: new Date(), universidade: { feitos: 9, total: 29, concluido: false } });
    expect(novidades(antes.map(m => m.id), depois).map(m => m.id)).toEqual(["uni:9"]);
    expect(novidades(depois.map(m => m.id), depois)).toEqual([]);
  });
});
