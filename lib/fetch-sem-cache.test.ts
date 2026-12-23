/**
 * O Next 14 guarda a resposta de fetch (inclusive POST com Authorization) quando a chamada não diz o contrário.
 * Foi o que congelou o status de assinatura no Autentique. Toda chamada externa abaixo precisa de no-store.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";

const ARQUIVOS = ["lib/autentique.ts", "lib/email.ts", "lib/aiService.ts", "app/api/ies/[token]/minuta-propria/route.ts"];

describe("chamadas externas sem cache do Next", () => {
  it.each(ARQUIVOS)("%s", (arquivo) => {
    const codigo = readFileSync(arquivo, "utf8");
    const chamadas = codigo.split(/await fetch\(/).slice(1).filter(c => !c.startsWith("qrCodePixUrl"));
    expect(chamadas.length).toBeGreaterThan(0);
    for (const c of chamadas) expect(c.slice(0, 300)).toContain('cache: "no-store"');
  });
});
