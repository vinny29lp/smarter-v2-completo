import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { estadoInicial, pedir, simular, situacao, type Acao, type EstadoSandbox } from "./sandbox-regras";

const agora = new Date("2027-01-10T12:00:00Z");
const pedido = { condicao: { projeto: "PROJETO_EXPANSAO", codigo: "SANDBOX-EXPANSAO", valor: 6000 }, territorio: { codigoIbge: "9999999" } };
const passos = (...a: Acao[]) => a.reduce<EstadoSandbox>((e, x) => simular(e, x, agora)!, { ...estadoInicial(), linkAt: agora.toISOString() });

describe("sandbox de fechamento", () => {
  it("segue a sequência e não duplica o envio", () => {
    let e = passos("cadastro", "entregar_cof");
    expect(pedir("sbx-1", e, pedido, agora).resposta.status).toBe("aguardando_prazo_cof");
    e = pedir("sbx-1", simular(e, "avancar_prazo", agora)!, pedido, agora).estado;
    e = pedir("sbx-1", e, pedido, agora).estado;
    expect(situacao("sbx-1", e)).toMatchObject({ status: "aguardando_assinatura", sandbox: { envios: 1 } });
    e = simular(simular(e, "assinar", agora)!, "ativar", agora)!;
    expect(situacao("sbx-1", e)).toMatchObject({ status: "unidade_ativada", closingAllowed: false });
    expect(situacao("sbx-1", simular(e, "conciliar_pix", agora)!).closingAllowed).toBe(true);
  });
  it("centavos e território ocupado viram revisão", () => {
    const e = passos("cadastro", "entregar_cof", "avancar_prazo");
    expect(pedir("sbx-1", e, { ...pedido, condicao: { ...pedido.condicao, valor: 600000 } }, agora).resposta.reviewReasons).toEqual(["valor_diferente_da_condicao"]);
    expect(pedir("sbx-1", e, { ...pedido, territorio: { codigoIbge: "9999997" } }, agora).resposta.reviewReasons).toEqual(["territorio_sem_vaga"]);
  });
  it("não aceita passo fora de ordem", () => {
    expect(simular(estadoInicial(), "assinar", agora)).toBeNull();
    expect(simular(estadoInicial(), "conciliar_pix", agora)).toBeNull();
  });
  it("não importa nada que envie, cobre ou grave dados reais", () => {
    const arquivos = ["lib/franquia/sandbox-regras.ts", "lib/franquia/sandbox.ts", ...["link-cadastro", "fechamento", "simular"].map((r) => `app/api/partners/franquia-sandbox/${r}/route.ts`)];
    for (const a of arquivos) {
      const s = readFileSync(a, "utf8");
      const imports = s.match(/^import .*$/gm)!.join("\n");
      expect(imports).not.toMatch(/autentique|lib\/email|lib\/alizo|franquia\/(fechamento"|jornada|contrato)/i);
      expect(s).not.toMatch(/fetch\(|sendMail|enviarPara|import\(/);
      for (const [, modelo] of s.matchAll(/prisma\.(\w+)/g)) expect(modelo).toBe("automacaoEnvio");
    }
  });
});
