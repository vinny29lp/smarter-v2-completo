import { describe, it, expect } from "vitest";
import { escolherCadencia, proximoPassoEm, ajustarDiaUtil, devidoAgora, totalDePassos, CADENCIAS } from "./cadencia";

const d = (s: string) => new Date(s);

describe("escolha da cadência", () => {
  it("lead recente é NOVO, parado há semanas é RESGATE", () => {
    const agora = d("2026-12-03T15:00:00Z");
    expect(escolherCadencia(d("2026-12-02T10:00:00Z"), agora)).toBe("NOVO");
    expect(escolherCadencia(d("2026-08-14T10:00:00Z"), agora)).toBe("RESGATE");
  });
  it("as cadências têm passos numerados em sequência e começam agora", () => {
    for (const t of ["NOVO", "RESGATE"] as const) {
      expect(CADENCIAS[t].map((p) => p.n)).toEqual(CADENCIAS[t].map((_, i) => i + 1));
      expect(CADENCIAS[t][0].diasDepois).toBe(0);
      expect(CADENCIAS[t][CADENCIAS[t].length - 1].chave).toBe("encerramento");
    }
  });
});

describe("dias úteis", () => {
  it("sábado e domingo vão para segunda", () => {
    expect(ajustarDiaUtil(d("2026-12-05T15:00:00Z")).toISOString()).toBe("2026-12-07T15:00:00.000Z"); // sábado
    expect(ajustarDiaUtil(d("2026-12-06T15:00:00Z")).toISOString()).toBe("2026-12-07T15:00:00.000Z"); // domingo
    expect(ajustarDiaUtil(d("2026-12-04T15:00:00Z")).toISOString()).toBe("2026-12-04T15:00:00.000Z"); // sexta
  });
  it("próximo passo soma os dias e respeita o fim de semana", () => {
    // quinta + 2 dias = sábado → segunda
    expect(proximoPassoEm("NOVO", 2, d("2026-12-03T15:00:00Z"))!.toISOString()).toBe("2026-12-07T15:00:00.000Z");
  });
  it("depois do último passo não há próximo", () => {
    expect(proximoPassoEm("NOVO", totalDePassos("NOVO"))).toBeNull();
  });
});

describe("o que o lead precisa agora", () => {
  const base = { situacao: "ativo", optIn: true, cadenciaPausada: false, cadenciaTipo: null, cadenciaPasso: 0, cadenciaProximoEm: null, criadoEm: d("2026-08-14T10:00:00Z") };
  const agora = d("2026-12-03T15:00:00Z");
  it("lead nunca contatado começa pelo passo 1 da cadência certa", () => {
    const r = devidoAgora(base, agora)!;
    expect(r).toMatchObject({ tipo: "RESGATE", inicio: true });
    expect(r.passo.n).toBe(1);
  });
  it("passo seguinte só aparece quando chega a hora", () => {
    const em = { ...base, cadenciaTipo: "RESGATE", cadenciaPasso: 1 };
    expect(devidoAgora({ ...em, cadenciaProximoEm: d("2026-12-04T10:00:00Z") }, agora)).toBeNull();
    const r = devidoAgora({ ...em, cadenciaProximoEm: d("2026-12-02T15:00:00Z") }, agora)!;
    expect(r.passo.n).toBe(2);
    expect(r.atrasoHoras).toBe(24);
    expect(r.inicio).toBe(false);
  });
  it("pausado, sem consentimento, perdido ou concluído não aparecem", () => {
    expect(devidoAgora({ ...base, cadenciaPausada: true }, agora)).toBeNull();
    expect(devidoAgora({ ...base, optIn: false }, agora)).toBeNull();
    expect(devidoAgora({ ...base, situacao: "perdido" }, agora)).toBeNull();
    expect(devidoAgora({ ...base, cadenciaTipo: "RESGATE", cadenciaPasso: 5, cadenciaProximoEm: null }, agora)).toBeNull();
  });
});

import { inicioDoDiaBR } from "./cadencia";

describe("início do dia em Brasília", () => {
  it("antes das 3h UTC ainda é o dia anterior em Brasília", () => {
    expect(inicioDoDiaBR(new Date("2026-12-03T02:00:00Z")).toISOString()).toBe("2026-12-02T03:00:00.000Z");
    expect(inicioDoDiaBR(new Date("2026-12-03T15:00:00Z")).toISOString()).toBe("2026-12-03T03:00:00.000Z");
  });
});
