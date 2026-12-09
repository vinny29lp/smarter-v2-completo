/** Formulário público de captação de leads de franquia (tráfego pago). Puro: sem "@/", testável. */
import { limparTelefone, type DadosLeadEntrada } from "./meta-leads";

export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"] as const;

const txt = (v: unknown, n: number) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);

export interface LeadPublico { dados: DadosLeadEntrada; referencia: string }

/** Valida o corpo do formulário. `consentimento` é obrigatório (LGPD). Honeypot preenchido = robô. */
export function validarLeadPublico(b: any): { ok: true; lead: LeadPublico } | { ok: false; erro: string; robo?: boolean } {
  if (txt(b?.site, 50)) return { ok: false, erro: "Rejeitado.", robo: true };
  const nome = txt(b?.nome, 100);
  const email = txt(b?.email, 120).toLowerCase();
  const telefone = limparTelefone(b?.telefone);
  const cidade = txt(b?.cidade, 80);
  const uf = txt(b?.uf, 2).toUpperCase();
  if (nome.split(" ").filter(Boolean).length < 2 || nome.length < 5) return { ok: false, erro: "Informe seu nome e sobrenome." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, erro: "Informe um e-mail válido." };
  if (!telefone) return { ok: false, erro: "Informe um WhatsApp com DDD." };
  if (cidade.length < 2) return { ok: false, erro: "Informe a cidade de interesse." };
  if (!(UFS as readonly string[]).includes(uf)) return { ok: false, erro: "Escolha o estado." };
  if (b?.consentimento !== true) return { ok: false, erro: "Aceite receber o contato da Smarter para continuar." };
  const ref = [txt(b?.utm_source, 40), txt(b?.utm_campaign, 60)].filter(Boolean).join(" / ");
  return {
    ok: true,
    lead: { dados: { nome, email, telefone, cidade, estado: uf, extras: [{ pergunta: "Região de interesse", resposta: `${cidade}/${uf}` }] }, referencia: ref ? `página da franquia · ${ref}` : "página da franquia" },
  };
}
