/** Regras puras: quem chamou a Matriz no WhatsApp quer a franquia? Sem "@/", testável. */

const INTERESSE = [
  /franqueado|franqueada|franquear/i,
  /franquia\s+(da\s+)?smarter/i,
  /(sobre|quero|queria|gostaria|interesse|interessad[oa]|abrir|comprar|adquirir|investir|valor|pre[cç]o|custa|custo|informa[cç][aãoõ]\w*|como funciona)[^.?!\n]{0,60}franquia/i,
  /franquia[^.?!\n]{0,60}(valor|pre[cç]o|custa|investimento|dispon[ií]vel|na minha (cidade|regi[aã]o))/i,
];
/** Empresa que É uma franquia e procura estagiário não é candidata a franqueado. */
const EMPRESA_QUE_E_FRANQUIA = /(sou|somos|trabalho|empresa [eé])[^.?!\n]{0,25}\bfranquia/i;

export function ehInteresseEmFranquia(textos: Array<string | null | undefined>): boolean {
  return textos.some((t) => {
    const s = String(t || "");
    if (!s || EMPRESA_QUE_E_FRANQUIA.test(s)) return false;
    return INTERESSE.some((r) => r.test(s));
  });
}

/** Código do anúncio na mensagem pré-preenchida: "[sp01]", "cód: sp01" ou "ref sp01". */
export function codigoDoAnuncio(textos: Array<string | null | undefined>): string | null {
  for (const t of textos) {
    const m = /\[([A-Za-z0-9_-]{2,30})\]|\b(?:c[oó]d(?:igo)?|ref)\b[.:\s]+([A-Za-z0-9_-]{2,30})/i.exec(String(t || ""));
    if (m) return m[1] || m[2];
  }
  return null;
}
