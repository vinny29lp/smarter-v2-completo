import { describe, expect, it, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ db: {} as any, assinou: true, emailOk: true, convites: [] as any[] }));

const bate = (r: any, w: any = {}): boolean => Object.entries(w).every(([k, v]: [string, any]) => {
  if (k === "OR") return v.some((x: any) => bate(r, x));
  if (k === "NOT") return !(v as any[]).some((x) => bate(r, x));
  if (v && typeof v === "object") {
    if ("not" in v) return r[k] !== v.not;
    if ("startsWith" in v) return String(r[k] ?? "").startsWith(v.startsWith);
    if ("equals" in v) return String(r[k]).toLowerCase() === String(v.equals).toLowerCase();
  }
  return (r[k] ?? null) === v;
});
vi.mock("@/lib/prisma", () => {
  const tabela = (nome: string) => ({
    findMany: async ({ where }: any = {}) => h.db[nome].filter((r: any) => bate(r, where)),
    findUnique: async ({ where }: any) => h.db[nome].find((r: any) => bate(r, where)) ?? null,
    create: async ({ data }: any) => { const r = { id: `${nome}${h.db[nome].length + 1}`, ...(nome === "user" ? { active: true, lastLoginAt: null } : nome === "franchise" ? { status: "ATIVO" } : {}), ...data }; h.db[nome].push(r); return r; },
    createMany: async () => ({}),
    update: async ({ where, data }: any) => { const r = h.db[nome].find((x: any) => bate(x, where)); Object.assign(r, data); return r; },
    updateMany: async ({ where, data }: any) => { const a = h.db[nome].filter((r: any) => bate(r, where)); a.forEach((r: any) => Object.assign(r, data)); return { count: a.length }; },
  });
  const prisma: any = Object.fromEntries(["franquiaLead", "franchise", "user", "automacaoEnvio", "franquiaNota", "notification", "territorioOcupacao"].map((n) => [n, tabela(n)]));
  prisma.$transaction = async (fn: any) => fn(prisma);
  return { prisma };
});
vi.mock("@/lib/autentique", () => ({ buscarStatusAutentique: async () => ({ allSigned: h.assinou, signers: [{ email: "p@ensaio.test", signed: h.assinou, signedAt: "2027-01-10T12:00:00Z" }] }) }));
vi.mock("@/lib/email", () => ({ enviarManualImplantacao: async (p: any) => { h.convites.push(p); return h.emailOk; } }));
vi.mock("@/lib/alizo/provisionar", () => ({ sincronizarFranquiaAlizo: async () => {} }));

import { verificarContratosPendentes, liberarAcesso } from "./jornada";

const h24 = (horas: number) => new Date(Date.parse("2027-01-10T12:00:00Z") + horas * 3_600_000);
const cadastro = { nome: "Pessoa Ficticia", email: "p@ensaio.test", cpf: "52998224725", nomeUnidade: "Ficticia", cidade: "Cidade", uf: "SP", regioes: "Cidade" };
const contagem = () => [h.db.franchise.length, h.db.user.length, h.convites.length];

beforeEach(() => {
  h.assinou = true; h.emailOk = true; h.convites = [];
  h.db = { franquiaLead: [{ id: "l1", contratoDocId: "doc", contratoAssinadoEm: null, franchiseId: null, manualEnviadoEm: null, cadastro, email: cadastro.email, nomeCompleto: cadastro.nome, tokenPublico: "t" }], franchise: [], user: [], automacaoEnvio: [], franquiaNota: [], notification: [], territorioOcupacao: [] };
});

describe("liberação 24h após a assinatura (relógio simulado)", () => {
  it("assinatura pendente ou recusada não libera, mesmo depois de dias", async () => {
    h.assinou = false;
    await verificarContratosPendentes(h24(100));
    expect(contagem()).toEqual([0, 0, 0]);
  });
  it("antes de 24h não cria nada; depois cria uma vez só", async () => {
    await verificarContratosPendentes(h24(0.5));
    await verificarContratosPendentes(h24(23.9));
    expect(contagem()).toEqual([0, 0, 0]);
    await verificarContratosPendentes(h24(24));
    await verificarContratosPendentes(h24(24.5));
    await liberarAcesso("l1", h24(48));
    expect(contagem()).toEqual([1, 1, 1]);
    expect(h.db.franquiaLead[0].manualEnviadoEm).toEqual(h24(24));
  });
  it("execuções simultâneas não duplicam", async () => {
    await verificarContratosPendentes(h24(1));
    await Promise.all([liberarAcesso("l1", h24(25)), liberarAcesso("l1", h24(25))]);
    expect(contagem()).toEqual([1, 1, 1]);
  });
  it("assinatura invalidada durante a espera não libera", async () => {
    await verificarContratosPendentes(h24(1));
    h.assinou = false;
    await verificarContratosPendentes(h24(25));
    expect(contagem()).toEqual([0, 0, 0]);
  });
  it("falha no e-mail: acesso criado, convite pendente, nova tentativa sem duplicar", async () => {
    h.emailOk = false;
    await verificarContratosPendentes(h24(25));
    expect(h.db.franquiaLead[0].manualEnviadoEm).toBeNull();
    h.emailOk = true;
    await verificarContratosPendentes(h24(25.5));
    await verificarContratosPendentes(h24(26));
    expect([h.db.franchise.length, h.db.user.length, h.convites.length]).toEqual([1, 1, 2]);
    expect(h.convites[1].senha).toBeTruthy();
    expect(h.db.franquiaLead[0].manualEnviadoEm).toEqual(h24(25.5));
  });
  it("reaproveita o cadastro da mesma pessoa sem trocar a senha", async () => {
    h.db.franchise.push({ id: "f0", name: "Ja existe", email: cadastro.email, cpf: cadastro.cpf, status: "ATIVO" });
    h.db.user.push({ id: "u0", email: cadastro.email, role: "FRANQUEADO", franchiseId: "f0", password: "antiga", active: true, lastLoginAt: new Date() });
    await verificarContratosPendentes(h24(25));
    expect(contagem()).toEqual([1, 1, 1]);
    expect(h.db.user[0].password).toBe("antiga");
    expect(h.convites[0].senha).toBeUndefined();
  });
  it("e-mail de outra conta não é reaproveitado", async () => {
    h.db.user.push({ id: "u0", email: cadastro.email, role: "EMPRESA", franchiseId: null, password: "x", active: true });
    await verificarContratosPendentes(h24(25));
    expect(contagem()).toEqual([0, 1, 0]);
    expect(h.db.automacaoEnvio[0].detalhe).toMatch(/^manual/);
  });
});
