import { describe, it, expect } from "vitest";
import { avaliarEnvio, horaBR, diaSemanaBR, chaveIdempotencia, erroEhDoLead, LIMITE_DIARIO_NUMERO } from "./whatsapp-auto-regras";

// 2026-12-07 é segunda-feira. 12:00Z = 09:00 em Brasília.
const seg = (hBR: number, min = 0) => new Date(Date.UTC(2026, 11, 7, hBR + 3, min));

describe("avaliarEnvio", () => {
  it("libera em dia útil, no horário, sem envios", () => {
    expect(avaliarEnvio({ agora: seg(9), enviadosHoje: 0, ultimoEnvioEm: null })).toEqual({ ok: true });
  });
  it("horário de Brasília, não UTC", () => {
    expect(horaBR(new Date("2026-12-07T12:00:00Z"))).toBe(9);
    expect(diaSemanaBR(new Date("2026-12-07T02:00:00Z"))).toBe(0); // 23h de domingo em Brasília
  });
  it("bloqueia fora do horário (antes das 9h e a partir das 18h)", () => {
    expect(avaliarEnvio({ agora: seg(8, 59), enviadosHoje: 0, ultimoEnvioEm: null })).toEqual({ ok: false, motivo: "fora_do_horario" });
    expect(avaliarEnvio({ agora: seg(18), enviadosHoje: 0, ultimoEnvioEm: null })).toEqual({ ok: false, motivo: "fora_do_horario" });
    expect(avaliarEnvio({ agora: seg(17, 59), enviadosHoje: 0, ultimoEnvioEm: null })).toEqual({ ok: true });
  });
  it("bloqueia sábado e domingo", () => {
    const sab = new Date(Date.UTC(2026, 11, 12, 13)); // sábado 10h BR
    const dom = new Date(Date.UTC(2026, 11, 13, 13));
    expect(avaliarEnvio({ agora: sab, enviadosHoje: 0, ultimoEnvioEm: null })).toEqual({ ok: false, motivo: "fim_de_semana" });
    expect(avaliarEnvio({ agora: dom, enviadosHoje: 0, ultimoEnvioEm: null })).toEqual({ ok: false, motivo: "fim_de_semana" });
  });
  it("limite de 6 por dia", () => {
    expect(LIMITE_DIARIO_NUMERO).toBe(6);
    expect(avaliarEnvio({ agora: seg(15), enviadosHoje: 5, ultimoEnvioEm: seg(13) })).toEqual({ ok: true });
    expect(avaliarEnvio({ agora: seg(15), enviadosHoje: 6, ultimoEnvioEm: seg(13) })).toEqual({ ok: false, motivo: "limite_diario" });
  });
  it("intervalo de 1h (com 5 min de folga do agendador)", () => {
    const ult = seg(10, 0);
    expect(avaliarEnvio({ agora: seg(10, 30), enviadosHoje: 1, ultimoEnvioEm: ult })).toEqual({ ok: false, motivo: "intervalo" });
    expect(avaliarEnvio({ agora: seg(10, 54), enviadosHoje: 1, ultimoEnvioEm: ult })).toEqual({ ok: false, motivo: "intervalo" });
    expect(avaliarEnvio({ agora: seg(10, 56), enviadosHoje: 1, ultimoEnvioEm: ult })).toEqual({ ok: true });
  });
});

describe("auxiliares", () => {
  it("chave de idempotência por lead e passo", () => {
    expect(chaveIdempotencia("abc", 3)).toBe("franquia-abc-p3");
  });
  it("erro do lead x erro do canal", () => {
    expect(erroEhDoLead(400)).toBe(true);
    expect(erroEhDoLead(404)).toBe(true);
    expect(erroEhDoLead(422)).toBe(true);
    expect(erroEhDoLead(401)).toBe(false);
    expect(erroEhDoLead(429)).toBe(false);
    expect(erroEhDoLead(500)).toBe(false);
    expect(erroEhDoLead(undefined)).toBe(false);
  });
});
