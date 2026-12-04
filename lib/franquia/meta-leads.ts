/**
 * Leads do Meta Ads (Lead Ads) → CRM de Franquias. Funções puras (sem "@/").
 * O Meta avisa por webhook só o `leadgen_id`; os dados do formulário vêm da Graph API em `field_data`.
 */
import crypto from "crypto";

/** Confere o X-Hub-Signature-256 ("sha256=<hex>") do corpo bruto com o segredo do app Meta. */
export function verificarAssinaturaMeta(corpo: string, cabecalho: string | null, segredo: string): boolean {
  if (!cabecalho || !segredo || !cabecalho.startsWith("sha256=")) return false;
  const esperado = crypto.createHmac("sha256", segredo).update(corpo).digest();
  const recebido = Buffer.from(cabecalho.slice(7), "hex");
  return recebido.length === esperado.length && crypto.timingSafeEqual(recebido, esperado);
}

export interface DadosLeadEntrada {
  nome: string;
  email: string | null;
  telefone: string | null;
  cidade: string | null;
  estado: string | null;
  /** respostas extras do formulário (capital, prazo etc.), em texto, para a anotação */
  extras: Array<{ pergunta: string; resposta: string }>;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const chave = (s: string) => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Telefone do formulário → só dígitos, sem o "+55" duplicado; null se não parecer telefone BR. */
export function limparTelefone(t: string | null | undefined): string | null {
  let d = String(t || "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : null;
}

const texto = (v: unknown, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Converte `field_data` do Meta ([{name, values:[...]}]) nos campos do lead. Tolera nomes em português. */
export function extrairCamposMeta(fieldData: unknown): DadosLeadEntrada {
  const lista = Array.isArray(fieldData) ? fieldData : [];
  const out: DadosLeadEntrada = { nome: "", email: null, telefone: null, cidade: null, estado: null, extras: [] };
  let primeiro = "", sobrenome = "";
  for (const f of lista) {
    const nomeCampo = texto((f as any)?.name, 120);
    const valor = texto(Array.isArray((f as any)?.values) ? (f as any).values[0] : (f as any)?.values);
    if (!nomeCampo || !valor) continue;
    const k = chave(nomeCampo);
    if (k === "full_name" || k === "nome_completo" || k === "nome") out.nome = valor;
    else if (k === "first_name" || k === "primeiro_nome") primeiro = valor;
    else if (k === "last_name" || k === "sobrenome") sobrenome = valor;
    else if (k === "email" || k === "e_mail" || k === "work_email") out.email = valor.toLowerCase();
    else if (k === "phone_number" || k === "phone" || k === "telefone" || k === "celular" || k === "whatsapp" || k === "work_phone_number") out.telefone = limparTelefone(valor);
    else if (k === "city" || k === "cidade") out.cidade = valor;
    else if (k === "state" || k === "estado" || k === "uf") out.estado = valor;
    else out.extras.push({ pergunta: nomeCampo.replace(/_/g, " "), resposta: valor });
  }
  if (!out.nome) out.nome = `${primeiro} ${sobrenome}`.trim();
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) out.email = null;
  return out;
}

/** Extrai os `leadgen_id` de um corpo de webhook do Meta (page → leadgen). */
export function leadgenIdsDoWebhook(corpo: any): string[] {
  const ids: string[] = [];
  if (corpo?.object !== "page") return ids;
  for (const e of Array.isArray(corpo.entry) ? corpo.entry : []) {
    for (const c of Array.isArray(e?.changes) ? e.changes : []) {
      if (c?.field === "leadgen" && c?.value?.leadgen_id) ids.push(String(c.value.leadgen_id));
    }
  }
  return [...new Set(ids)];
}
