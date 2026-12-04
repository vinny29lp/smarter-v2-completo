import { describe, it, expect } from "vitest";
import { conflita, sugerirHorarios, lembreteDevido, mensagemReuniao, agruparPorDia, taxaComparecimento, diaBR, partesBR } from "./agenda";

const brt = (iso: string) => new Date(iso + "-03:00");

describe("conflita", () => {
  const a = { inicio: brt("2026-12-07T10:00:00"), duracaoMin: 45 };
  it("sobreposição", () => expect(conflita(a, { inicio: brt("2026-12-07T10:30:00"), duracaoMin: 45 })).toBe(true));
  it("encostar não conflita", () => expect(conflita(a, { inicio: brt("2026-12-07T10:45:00"), duracaoMin: 45 })).toBe(false));
  it("dias diferentes", () => expect(conflita(a, { inicio: brt("2026-12-08T10:00:00"), duracaoMin: 45 })).toBe(false));
});

describe("sugerirHorarios", () => {
  it("só dias úteis, 9h–17h, com antecedência", () => {
    // sexta 4/12/2026 16:00 BRT
    const agora = brt("2026-12-04T16:00:00");
    const r = sugerirHorarios([], agora, { quantidade: 4 });
    expect(r).toHaveLength(4);
    for (const d of r) {
      const p = partesBR(d);
      expect(p.diaSemana).not.toBe(0);
      expect(p.diaSemana).not.toBe(6);
      expect(p.hora).toBeGreaterThanOrEqual(9);
      expect(p.hora).toBeLessThanOrEqual(17);
      expect(d.getTime()).toBeGreaterThanOrEqual(agora.getTime() + 2 * 3_600_000);
    }
    expect(diaBR(r[0])).toBe("2026-12-07"); // pula o fim de semana
    expect(partesBR(r[0]).hora).toBe(9);
  });
  it("pula horários ocupados", () => {
    const agora = brt("2026-12-07T07:00:00");
    const r = sugerirHorarios([{ inicio: brt("2026-12-07T09:00:00"), duracaoMin: 45 }], agora, { quantidade: 2 });
    expect(partesBR(r[0]).hora).toBe(10);
  });
});

describe("lembreteDevido", () => {
  const base = { id: "1", status: "agendada", lembrete24hEm: null, lembrete2hEm: null };
  const inicio = brt("2026-12-08T10:00:00");
  it("nada com mais de 24h", () => expect(lembreteDevido({ ...base, inicio }, brt("2026-12-07T09:00:00"))).toBeNull());
  it("24h", () => expect(lembreteDevido({ ...base, inicio }, brt("2026-12-07T11:00:00"))).toBe("lembrete_24h"));
  it("não repete 24h", () => expect(lembreteDevido({ ...base, inicio, lembrete24hEm: new Date() }, brt("2026-12-07T11:00:00"))).toBeNull());
  it("2h", () => expect(lembreteDevido({ ...base, inicio }, brt("2026-12-08T08:30:00"))).toBe("lembrete_2h"));
  it("2h tem prioridade e não volta ao de 24h", () => expect(lembreteDevido({ ...base, inicio, lembrete2hEm: new Date() }, brt("2026-12-08T08:30:00"))).toBeNull());
  it("passada ou não agendada", () => {
    expect(lembreteDevido({ ...base, inicio }, brt("2026-12-08T10:30:00"))).toBeNull();
    expect(lembreteDevido({ ...base, status: "cancelada", inicio }, brt("2026-12-07T11:00:00"))).toBeNull();
  });
});

describe("mensagemReuniao", () => {
  const c = { nome: "PAULO SILVA", inicio: brt("2026-12-08T10:00:00"), formato: "online", link: "https://meet.example/abc" };
  it("confirmação com nome, horário e link", () => {
    const t = mensagemReuniao("confirmacao", c);
    expect(t).toContain("Paulo");
    expect(t).toContain("10h");
    expect(t).toContain("https://meet.example/abc");
  });
  it("sem promessa de resultado", () => {
    for (const k of ["confirmacao", "lembrete_24h", "lembrete_2h", "nao_compareceu"] as const) {
      expect(mensagemReuniao(k, c).toLowerCase()).not.toMatch(/retorno|lucro|faturamento|garant/);
    }
  });
  it("presencial não manda link", () => expect(mensagemReuniao("lembrete_2h", { ...c, formato: "presencial" })).not.toContain("meet.example"));
});

describe("agruparPorDia e taxa", () => {
  it("agrupa e ordena", () => {
    const g = agruparPorDia([
      { id: "b", inicio: brt("2026-12-08T09:00:00"), status: "agendada" },
      { id: "a", inicio: brt("2026-12-07T15:00:00"), status: "agendada" },
      { id: "c", inicio: brt("2026-12-07T10:00:00"), status: "agendada" },
    ]);
    expect(g.map((x) => x.dia)).toEqual(["2026-12-07", "2026-12-08"]);
    expect(g[0].itens.map((i) => i.id)).toEqual(["c", "a"]);
  });
  it("taxa de comparecimento", () => {
    expect(taxaComparecimento(0, 0)).toBeNull();
    expect(taxaComparecimento(3, 1)).toBe(75);
  });
});
