import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({ envios: [] as any[], emails: [] as string[], status: null as any, opcoes: null as any }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    automacaoEnvio: {
      create: async ({ data }: any) => { db.envios.push(data); return data; },
      count: async ({ where }: any) => db.envios.filter((e) => e.tipo === where.tipo).length,
      findFirst: async ({ where }: any) => db.envios.find((e) => e.tipo === where.tipo) ?? null,
      deleteMany: async ({ where }: any) => { db.envios = db.envios.filter((e) => e.tipo !== where.tipo); },
    },
    user: { findMany: async () => [{ id: "m", email: "matriz@ensaio.test" }] },
    notification: { createMany: async () => ({}) },
  },
}));
vi.mock("@/lib/email", () => ({ sendMail: async (_: string, assunto: string) => { db.emails.push(assunto); return true; }, baseInterno: (_: string, c: string) => c }));
vi.mock("@/lib/alizo/client", () => ({
  criarAlizoClient: (o: any) => { db.opcoes = o; return { whatsappStatus: async () => { if (db.status instanceof Error) throw db.status; return db.status; } }; },
}));
vi.mock("./entrada-lead", () => ({ ingerirLeadFranquia: async () => ({}) }));

import { vigiarWhatsappMatriz } from "./whatsapp-entrada";

beforeEach(() => { db.envios = []; db.emails = []; });

describe("vigia do WhatsApp da Matriz", () => {
  it("consulta uma vez só, com espera curta", async () => {
    db.status = { status: "connected" };
    await vigiarWhatsappMatriz("u");
    expect(db.opcoes).toEqual({ timeoutMs: 5000, maxTentativas: 1 });
    expect(db.emails).toHaveLength(0);
  });

  it("avisa só na 3ª falha seguida, e uma vez por dia", async () => {
    db.status = new Error("timeout");
    await vigiarWhatsappMatriz("u"); await vigiarWhatsappMatriz("u");
    expect(db.emails).toHaveLength(0);
    await vigiarWhatsappMatriz("u"); await vigiarWhatsappMatriz("u");
    expect(db.emails).toEqual(["⚠️ Não consigo verificar o WhatsApp da Matriz"]);
  });

  it("uma resposta no meio zera a contagem", async () => {
    db.status = new Error("timeout");
    await vigiarWhatsappMatriz("u"); await vigiarWhatsappMatriz("u");
    db.status = { status: "connected" }; await vigiarWhatsappMatriz("u");
    db.status = new Error("timeout"); await vigiarWhatsappMatriz("u");
    expect(db.emails).toHaveLength(0);
  });

  it("avisa na hora quando desconectado", async () => {
    db.status = { status: "disconnected" };
    await vigiarWhatsappMatriz("u");
    expect(db.emails).toEqual(["📵 WhatsApp da Matriz fora do ar"]);
  });
});
