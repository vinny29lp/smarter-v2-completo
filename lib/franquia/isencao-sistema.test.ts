import { describe, expect, it, vi, beforeEach } from "vitest";

const unidades = [
  { id: "nova", name: "Nova", mensalidade: 250, cobrarMensalidade: true, contracts: [{}, {}] },
  { id: "normal", name: "Normal", mensalidade: 250, cobrarMensalidade: true, contracts: [] },
];
let envios: any[] = []; let lancados: any[] = [];
const casa = (r: any, w: any) => r.tipo === w.tipo && (!w.refId || r.refId === w.refId) && (w.detalhe === undefined || r.detalhe === w.detalhe) && (!w.OR || w.OR.some((o: any) => r.detalhe === o.detalhe));

vi.mock("@/lib/prisma", () => ({ prisma: {
  franchise: { findMany: async () => unidades },
  financial: {
    findMany: async ({ where }: any) => lancados.filter((l) => l.competencia === where.competencia),
    create: async ({ data }: any) => { lancados.push(data); return { id: "l" + lancados.length }; },
  },
  automacaoEnvio: {
    create: async ({ data }: any) => envios.push({ detalhe: null, ...data }),
    findMany: async ({ where }: any) => envios.filter((r) => casa(r, where)),
    updateMany: async ({ where, data }: any) => { const a = envios.filter((r) => casa(r, where)); a.forEach((r) => Object.assign(r, data)); return { count: a.length }; },
  },
} }));

describe("isenção da primeira mensalidade", () => {
  beforeEach(() => { envios = []; lancados = []; });
  it("isenta só o primeiro fechamento e mantém o seguro", async () => {
    const { registrarIsencao } = await import("./isencao-sistema");
    const { fecharMes, previewFechamento } = await import("@/lib/financeiro/fechar-mes");
    await registrarIsencao("nova");
    vi.useFakeTimers({ now: new Date("2027-01-23T12:00:00Z") });
    expect((await previewFechamento()).preview.map((p) => p.total)).toEqual([26, 250]);
    await fecharMes(false); await fecharMes(false); // repetir não consome de novo nem duplica
    expect(lancados.map((l) => [l.franchiseId, l.valor]).sort()).toEqual([["normal", 250], ["nova", 26]]);
    vi.setSystemTime(new Date("2027-02-23T12:00:00Z"));
    await fecharMes(false);
    expect(lancados.slice(2).map((l) => l.valor).sort()).toEqual([250, 276]);
    vi.useRealTimers();
  });
});
