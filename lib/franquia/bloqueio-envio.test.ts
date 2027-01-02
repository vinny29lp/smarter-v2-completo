import { describe, expect, it, vi, beforeAll } from "vitest";

const h = vi.hoisted(() => ({ enviar: vi.fn() }));
const lead = { id: "l1", cadastro: { nome: "Pessoa Ficticia" }, contratoDocId: null, franchiseId: null, contratoAssinadoEm: null, valorInvestimento: 6000, contratoFormaPagamento: "Pix" };

vi.mock("@/lib/prisma", () => ({ prisma: {
  franquiaLead: { findUnique: async () => lead },
  franchise: { findUnique: async () => null },
  automacaoEnvio: { findUnique: async () => null, findFirst: async () => null, findMany: async () => [] },
} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "u", role: "FRANQUEADORA" } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("./contrato-envio", async (original) => ({ ...(await original<any>()), enviarContratoFranquia: h.enviar, lerTrava: async () => null }));
vi.mock("@/lib/franquia/contrato-envio", async (original) => ({ ...(await original<any>()), enviarContratoFranquia: h.enviar, lerTrava: async () => null }));

describe("com as variáveis que existem hoje na produção", () => {
  // Só FRANQUIA_CONTRATO_LIBERADO existe; supõe o pior caso, com valor "true".
  beforeAll(() => {
    vi.stubEnv("FRANQUIA_CONTRATO_LIBERADO", "true");
    for (const v of ["FRANQUIA_CONTRATO_VERSAO_APROVADA", "FRANQUIA_FECHAMENTO_AUTO_ATIVO", "FRANQUIA_FECHAMENTO_LEADS", "FRANQUIA_CONDICOES_APROVADAS"]) vi.stubEnv(v, "");
  });

  it("o envio manual é recusado", async () => {
    const { POST } = await import("@/app/api/app/franquia-crm/[id]/jornada/route");
    const r = await POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ acao: "contrato" }) }), { params: { id: "l1" } });
    expect(r.status).toBe(409);
    expect((await r.json()).error).toContain("ainda não foi aprovada");
    expect(h.enviar).not.toHaveBeenCalled();
  });

  it("o pedido automático responde automacao_desligada", async () => {
    const { pedirFechamento } = await import("./fechamento");
    const r = await pedirFechamento("l1", { condicao: { projeto: "PROJETO_EXPANSAO", codigo: "EXPANSAO-6000", valor: 6000 }, territorio: { codigoIbge: "3554102" } });
    expect(r.status).toBe("automacao_desligada");
    expect(h.enviar).not.toHaveBeenCalled();
  });

  it("a lista de leads autorizados está vazia", async () => {
    const { leadLiberado } = await import("./fechamento-regras");
    expect(leadLiberado(process.env.FRANQUIA_FECHAMENTO_LEADS, "l1")).toBe(false);
  });
});
