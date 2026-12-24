import { describe, it, expect } from "vitest";
import { codigoDoAnuncio, ehInteresseEmFranquia } from "./whatsapp-entrada-regras";

describe("interesse em franquia no WhatsApp", () => {
  it.each([
    "Quero saber mais sobre a franquia",
    "Olá, tenho interesse na franquia [sp01]",
    "Quanto custa a franquia?",
    "quero ser franqueado",
    "A franquia está disponível na minha cidade?",
  ])("reconhece: %s", (t) => expect(ehInteresseEmFranquia([t])).toBe(true));

  it.each([
    "Preciso de um estagiário",
    "Sou de uma franquia do Boticário e quero contratar estagiário",
    "oi",
    "",
  ])("ignora: %s", (t) => expect(ehInteresseEmFranquia([t])).toBe(false));

  it("vale qualquer mensagem da conversa", () => expect(ehInteresseEmFranquia(["oi", "queria informações da franquia"])).toBe(true));

  it("lê o código do anúncio", () => {
    expect(codigoDoAnuncio(["Quero saber da franquia [sp01]"])).toBe("sp01");
    expect(codigoDoAnuncio(["franquia ref: taub_2"])).toBe("taub_2");
    expect(codigoDoAnuncio(["quero a franquia"])).toBeNull();
  });
});
