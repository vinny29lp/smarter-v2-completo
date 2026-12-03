/** Lia × IES por e-mail: regras puras (sem "@/", testáveis). */

export type IntencaoIES = "ja_possui_convenio" | "quer_assinar" | "pede_documento" | "pede_informacao" | "nao_conhece" | "recusa" | "outro";
export const INTENCOES_IES: IntencaoIES[] = ["ja_possui_convenio", "quer_assinar", "pede_documento", "pede_informacao", "nao_conhece", "recusa", "outro"];

export interface DecisaoIES { intencao: IntencaoIES; precisaHumano: boolean; resumo: string; resposta: string }

/** Convênio considerado resolvido: a Lia nunca mais envia convite/lembrete. */
export const STATUS_CONVENIO_CONFIRMADO = ["FIRMADO", "JA_POSSUI"];
/** Em conversa com humano: a Lia pausa os lembretes automáticos. */
export const STATUS_CONVENIO_EM_CONTATO = "EM_CONTATO";

export function convenioConfirmado(status?: string | null) { return STATUS_CONVENIO_CONFIRMADO.includes(String(status || "")); }

/** Heurística de reserva (quando a IA falha): a IES diz que JÁ tem convênio. Ignora negações ("não temos convênio"). */
export function dizJaTerConvenio(texto: string): boolean {
  const t = texto.toLowerCase();
  if (/(n[aã]o|nunca|ainda n[aã]o)\s+(\S+\s+){0,3}(temos|tem|possu\S*|h[aá]|existe)\s+(\S+\s+){0,2}conv[eê]nio/.test(t)) return false;
  if (/n[aã]o (tenho|temos) conhecimento/.test(t)) return false;
  return /(j[aá]\s+(temos|tem|possu\S*|existe|h[aá]|firmamos|assinamos)\s+(\S+\s+){0,3}conv[eê]nio)|(conv[eê]nio\s+(j[aá]\s+)?(existente|vigente|ativo|firmado|em vigor))|(j[aá] (somos|estamos) conveniad)/.test(t);
}

export function promptIES(p: { nomeIES: string; statusAtual: string; temLink: boolean }): string {
  return `Você é a Lia, assistente da Smarter Estágios. Uma instituição de ensino (${p.nomeIES}) respondeu por e-mail ao nosso pedido de convênio de estágio (status atual no sistema: ${p.statusAtual}).

Classifique a mensagem e devolva APENAS um JSON:
{"intencao":"ja_possui_convenio|quer_assinar|pede_documento|pede_informacao|nao_conhece|recusa|outro","precisaHumano":true|false,"resumo":"1 frase com o que a pessoa quer","resposta":"rascunho de resposta cordial em português, máx. 110 palavras, sem markdown, assinado como equipe Smarter Estágios"}

REGRAS
- "ja_possui_convenio": diz que JÁ existe convênio/parceria vigente com a Smarter (ou pede para desconsiderar por já ter). Negações ("não temos convênio", "não tenho conhecimento") NÃO são isso: use "nao_conhece".
- "quer_assinar": quer prosseguir/assinar${p.temLink ? " (o link do portal será anexado automaticamente)" : ""}.
- "pede_documento": pede qualquer documento (CNPJ, certidões, minuta, contrato social, modelo de termo etc.).
- "pede_informacao": dúvida sobre como funciona, custos, prazos, responsável.
- "recusa": não quer o convênio.
- precisaHumano = true sempre que pedirem documento, negociarem, fizerem pergunta que você não sabe, ou em qualquer dúvida. Só use false para "ja_possui_convenio" claro e "quer_assinar".
- Nunca invente documentos, valores, prazos ou dados. Não escreva URLs. Se a mensagem estiver confusa, use "outro" com precisaHumano true.`;
}

export function lerDecisaoIES(txt: string): DecisaoIES | null {
  try {
    const bruto = txt.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const j = JSON.parse(bruto);
    const intencao = INTENCOES_IES.includes(j.intencao) ? (j.intencao as IntencaoIES) : "outro";
    const simples = intencao === "ja_possui_convenio" || intencao === "quer_assinar";
    return { intencao, precisaHumano: simples ? !!j.precisaHumano : true, resumo: String(j.resumo || "").slice(0, 300), resposta: String(j.resposta || "").slice(0, 1500) };
  } catch { return null; }
}
